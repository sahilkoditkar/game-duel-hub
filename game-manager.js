const { roomCode, token: newToken } = require('./lib/ids');
const { BotPlayer, LEVELS: BOT_LEVELS } = require('./lib/bot-player');

// Game registry is derived from the shared catalog (public/js/catalog.js), which the
// browser also loads to build the lobby. Add new games there.
const CATALOG = require('./public/js/catalog.js');
const GAME_REGISTRY = {};
for (const game of CATALOG.GAMES) {
    GAME_REGISTRY[game.id] = { module: `./games/${game.id}`, special: game.special, label: game.label, category: game.category };
}

// How long a disconnected player keeps their seat before the room gives up on them.
const RECONNECT_GRACE_MS = 120 * 1000; // long enough to take a phone call
const WAITING_GRACE_FACTOR = 5;
// If a client never reports ready (old cached script, etc.), start timed games anyway.
const READY_FALLBACK_MS = 5000;

// Rooms nobody has touched for this long are closed.
const IDLE_ROOM_MS = 45 * 60 * 1000;
const MAX_ROOMS = 5000;
const REACTIONS = 6;

function sanitizeName(name, fallback) {
    if (typeof name !== 'string') return fallback;
    // Drop control, format and bidi-override characters that could garble the other player's screen.
    const cleaned = [...name.replace(/\s+/g, ' ').replace(/\p{C}/gu, '').trim()].slice(0, 16).join('').trim();
    return cleaned || fallback;
}

function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

class GameManager {
    constructor(io, options = {}) {
        this.io = io;
        this.rooms = new Map(); // roomId -> room
        this.socketRoom = new Map(); // socket.id -> roomId
        this.graceMs = options.graceMs !== undefined ? options.graceMs : RECONNECT_GRACE_MS;
        this.readyFallbackMs = options.readyFallbackMs !== undefined ? options.readyFallbackMs : READY_FALLBACK_MS;
        this.idleMs = options.idleMs !== undefined ? options.idleMs : IDLE_ROOM_MS;
        this.maxRooms = options.maxRooms !== undefined ? options.maxRooms : MAX_ROOMS;
        this.botSpeed = options.botSpeed !== undefined ? options.botSpeed : 1;
        this.log = options.log || (() => {});
        this.sweeper = null;
    }

    startSweeper(intervalMs = 60 * 1000) {
        this.stop();
        this.sweeper = setInterval(() => this.sweepIdleRooms(), intervalMs);
        if (this.sweeper.unref) this.sweeper.unref();
    }

    stop() {
        if (this.sweeper) clearInterval(this.sweeper);
        this.sweeper = null;
    }

    sweepIdleRooms(now = Date.now()) {
        for (const [roomId, room] of this.rooms) {
            if (now - (room.lastActive || 0) < this.idleMs) continue;
            this.io.to(roomId).emit('room_closed', 'This room was closed after a long break');
            this.destroyRoom(roomId);
        }
    }

    // Tear a room down completely: timers, bots, socket mappings.
    destroyRoom(roomId) {
        const room = this.rooms.get(roomId);
        if (!room) return;
        room.players.forEach((p, i) => {
            this.clearGrace(room, i);
            this.socketRoom.delete(p.id);
            if (p.isBot) p.stop();
            if (typeof p.leave === 'function') p.leave(roomId);
        });
        if (room.readyFallback) clearTimeout(room.readyFallback);
        if (room.game && typeof room.game.cleanup === 'function') room.game.cleanup();
        room.game = null;
        this.rooms.delete(roomId);
        this.log('debug', 'room destroyed', { roomId });
    }

    bots(room) {
        return room.players.map((p) => (p.isBot ? p.level : null));
    }

    findRoomIdForSocket(socket) {
        return this.socketRoom.get(socket.id) || null;
    }

    // A connected socket that starts/joins another room leaves its old one immediately (no grace).
    leaveCurrentRoom(socket) {
        const existing = this.findRoomIdForSocket(socket);
        if (!existing) return;
        const room = this.rooms.get(existing);
        if (!room) {
            this.socketRoom.delete(socket.id);
            return;
        }
        const index = room.players.indexOf(socket);
        if (index === -1) {
            this.socketRoom.delete(socket.id);
            return;
        }
        this.removePlayer(existing, index, 'left');
    }

    leaveRoom(socket) {
        this.leaveCurrentRoom(socket);
        socket.emit('left_room');
    }

    // Join someone already waiting for this game, or open a public room and wait.
    quickMatch(socket, gameType, playerName) {
        if (!GAME_REGISTRY[gameType]) {
            socket.emit('error', 'Unknown game type');
            return;
        }
        for (const [roomId, room] of this.rooms) {
            if (room.public && room.type === gameType && room.players.length === 1
                && !room.disconnected[0] && room.players[0] !== socket) {
                this.joinRoom(socket, roomId, playerName);
                return;
            }
        }
        this.createRoom(socket, gameType, playerName, { public: true });
    }

    // options.bot: 'easy' | 'normal' | 'hard' seats a computer player and starts at once.
    createRoom(socket, gameType, playerName, options = {}) {
        if (!GAME_REGISTRY[gameType]) {
            socket.emit('error', 'Unknown game type');
            return;
        }

        if (options.bot !== undefined && !BOT_LEVELS.includes(options.bot)) {
            socket.emit('error', 'Unknown difficulty');
            return;
        }

        this.leaveCurrentRoom(socket);

        if (this.rooms.size >= this.maxRooms) {
            socket.emit('error', 'The server is full right now, please try again in a minute');
            return;
        }

        let roomId;
        do {
            roomId = roomCode();
        } while (this.rooms.has(roomId));

        const name = sanitizeName(playerName, 'Player 1');
        const token = newToken();

        this.rooms.set(roomId, {
            players: [socket],
            tokens: [token],
            names: [name, 'Player 2'],
            disconnected: [false, false],
            graceTimers: [null, null],
            ready: [false, false],
            game: null,
            type: gameType,
            status: 'waiting',
            scores: [0, 0],
            playAgain: [false, false],
            lastStarterIndex: null,
            lastMakerIndex: null,
            usedWords: [],
            public: Boolean(options.public),
            proposal: null,
            lastActive: Date.now()
        });
        this.socketRoom.set(socket.id, roomId);
        socket.join(roomId);
        socket.emit('room_created', { roomId, gameType, playerIndex: 0, names: [name, 'Player 2'], token, public: Boolean(options.public) });
        this.log('debug', 'room created', { roomId, gameType });

        if (options.bot) {
            const bot = new BotPlayer(this, roomId, options.bot, { speed: this.botSpeed });
            this.joinRoom(bot, roomId, bot.name);
        }
    }

    joinRoom(socket, roomId, playerName) {
        if (typeof roomId !== 'string') {
            socket.emit('error', 'Room not found');
            return;
        }
        roomId = roomId.trim().toUpperCase();

        const room = this.rooms.get(roomId);
        if (!room) {
            socket.emit('error', 'Room not found');
            return;
        }

        const existing = this.findRoomIdForSocket(socket);
        if (existing === roomId) {
            socket.emit('error', 'You are already in this room');
            return;
        }

        if (room.players.length >= 2) {
            const someoneReconnecting = room.disconnected.some(Boolean);
            socket.emit('error', someoneReconnecting
                ? 'Room is full (a player is reconnecting)'
                : 'Room is full');
            return;
        }

        this.leaveCurrentRoom(socket);

        const token = newToken();
        room.names[1] = sanitizeName(playerName, 'Player 2');
        room.players.push(socket);
        room.tokens[1] = token;
        room.disconnected[1] = false;
        room.scores[1] = 0;
        this.socketRoom.set(socket.id, roomId);
        socket.join(roomId);
        room.status = 'ready';
        room.playAgain = [false, false];

        room.lastActive = Date.now();

        this.io.to(roomId).emit('player_joined', { names: room.names });

        socket.emit('room_joined', {
            roomId,
            gameType: room.type,
            playerIndex: 1,
            names: room.names,
            token
        });

        this.log('debug', 'player joined', { roomId });

        this.startGame(roomId, 0);

        // The host may be mid-reconnect: say so instead of letting the board look stuck.
        if (room.disconnected[0]) {
            if (room.game && typeof room.game.pause === 'function') room.game.pause();
            socket.emit('opponent_disconnected', {
                playerIndex: 0, names: room.names, graceSeconds: Math.round(this.graceMs / 1000)
            });
        }
    }

    // A client that lost its connection comes back with the token it was given.
    rejoinRoom(socket, roomId, token) {
        if (typeof roomId !== 'string' || typeof token !== 'string') {
            socket.emit('rejoin_failed', 'Your previous game has ended');
            return;
        }
        roomId = roomId.trim().toUpperCase();
        const room = this.rooms.get(roomId);
        if (!room) {
            socket.emit('rejoin_failed', 'Your previous game has ended');
            return;
        }
        const index = room.tokens.indexOf(token);
        if (index === -1 || !room.players[index]) {
            socket.emit('rejoin_failed', 'Your previous game has ended');
            return;
        }

        const old = room.players[index];
        if (old !== socket) {
            // Take over the seat (also covers a duplicated tab reusing the same token).
            this.socketRoom.delete(old.id);
            if (typeof old.leave === 'function') old.leave(roomId);
            room.players[index] = socket; // in place: the game holds this same array
        }

        this.clearGrace(room, index);
        room.disconnected[index] = false;
        this.socketRoom.set(socket.id, roomId);
        socket.join(roomId);
        room.lastActive = Date.now();

        socket.emit('room_rejoined', {
            roomId,
            gameType: room.type,
            playerIndex: index,
            names: room.names,
            scores: room.scores,
            token,
            status: room.status
        });

        if (room.game) {
            socket.emit('game_start', {
                roomId,
                playerIndex: index,
                gameType: room.type,
                names: room.names,
                bots: this.bots(room),
                initialState: room.game.getStateForPlayer(index),
                resumed: true
            });
            socket.emit('score_update', room.scores);
            socket.emit('play_again_status', { ready: room.playAgain, names: room.names });
            if (!room.disconnected.some(Boolean) && typeof room.game.resume === 'function') {
                room.game.resume();
            }
        }

        room.players.forEach((p, i) => {
            if (i !== index) p.emit('opponent_reconnected', { playerIndex: index, names: room.names });
        });

        const other = room.players[1 - index];
        if (other && !other.isBot && room.disconnected[1 - index]) {
            socket.emit('opponent_disconnected', {
                playerIndex: 1 - index, names: room.names, graceSeconds: Math.round(this.graceMs / 1000)
            });
        }
        this.log('debug', 'player rejoined', { roomId, index });
    }

    startGame(roomId, startingPlayerIndex = 0) {
        const room = this.rooms.get(roomId);
        if (!room || room.players.length !== 2) return;

        this.log('debug', 'game starting', { roomId, type: room.type });

        if (room.game && typeof room.game.cleanup === 'function') {
            room.game.cleanup();
        }
        if (room.readyFallback) {
            clearTimeout(room.readyFallback);
            room.readyFallback = null;
        }

        room.lastStarterIndex = startingPlayerIndex;
        room.playAgain = [false, false];
        room.ready = room.players.map((p) => Boolean(p.isBot));
        room.proposal = null;
        room.status = 'playing';

        const entry = GAME_REGISTRY[room.type];
        if (!entry) {
            this.log('error', 'unknown game type', { type: room.type });
            return;
        }

        const GameClass = require(entry.module);

        if (entry.special === 'hangman') {
            if (!room.usedWords) room.usedWords = [];
            room.game = new GameClass(roomId, room.players, startingPlayerIndex, room.usedWords);
            if (room.game.word) room.usedWords.push(room.game.word);
        } else if (entry.special === 'mastermind') {
            room.game = new GameClass(roomId, room.players, startingPlayerIndex, room.lastMakerIndex);
            room.lastMakerIndex = room.game.makerIndex;
        } else if (entry.special === 'wordchain') {
            room.game = new GameClass(roomId, room.players, startingPlayerIndex, this.io);
        } else {
            room.game = new GameClass(roomId, room.players, startingPlayerIndex);
        }
        // Checks that only make sense against real clients (e.g. superhuman typing speed).
        room.game.strict = true;

        room.game.onGameOver = () => {
            if (room.game.winner !== 'draw' && room.game.winner !== null) {
                room.scores[room.game.winner]++;
            }
            this.io.to(roomId).emit('score_update', room.scores);
        };

        room.players.forEach((p, index) => {
            p.emit('game_start', {
                roomId,
                playerIndex: index,
                gameType: room.type,
                names: room.names,
                bots: this.bots(room),
                initialState: room.game.getStateForPlayer(index)
            });
        });

        const game = room.game;
        setTimeout(() => {
            if (room.game !== game) return;
            game.emitState();
            this.io.to(roomId).emit('score_update', room.scores);
        }, 0);

        // Timed games wait for both clients to report ready, with a fallback so nobody hangs.
        if (typeof game.start === 'function') {
            room.readyFallback = setTimeout(() => {
                room.readyFallback = null;
                if (room.game === game) game.start();
            }, this.readyFallbackMs);
        }
    }

    handleReady(socket, data) {
        if (!isPlainObject(data)) return;
        const room = this.rooms.get(data.roomId);
        if (!room || !room.game) return;
        const playerIndex = room.players.indexOf(socket);
        if (playerIndex === -1) return;

        room.ready[playerIndex] = true;
        if (room.ready[0] && room.ready[1] && typeof room.game.start === 'function') {
            if (room.readyFallback) {
                clearTimeout(room.readyFallback);
                room.readyFallback = null;
            }
            room.game.start();
        }
    }

    handleMove(socket, data) {
        if (!isPlainObject(data)) {
            socket.emit('invalid_move', 'Invalid move');
            return;
        }
        const { roomId, move } = data;
        const room = this.rooms.get(roomId);

        if (!room || !room.game) return;

        const playerIndex = room.players.indexOf(socket);
        if (playerIndex === -1) return;

        if (!isPlainObject(move)) {
            socket.emit('invalid_move', 'Invalid move');
            return;
        }

        if (room.disconnected.some(Boolean)) {
            socket.emit('invalid_move', 'Opponent is reconnecting, hold on...');
            return;
        }

        room.lastActive = Date.now();
        let result;
        try {
            result = room.game.makeMove(playerIndex, move);
        } catch (err) {
            this.log('error', 'move failed', { roomId, type: room.type, err: String(err && err.stack || err) });
            result = { valid: false, message: 'Invalid move' };
        }
        if (!result || !result.valid) {
            socket.emit('invalid_move', (result && result.message) || 'Invalid move');
        }
    }

    handleRestart(socket, data) {
        if (!isPlainObject(data)) return;
        const { roomId } = data;
        const room = this.rooms.get(roomId);
        if (!room || room.players.length !== 2) return;

        const playerIndex = room.players.indexOf(socket);
        if (playerIndex === -1) return;

        if (!room.game || !room.game.isGameOver) return;

        if (!room.playAgain) room.playAgain = [false, false];
        room.playAgain[playerIndex] = true;
        room.players.forEach((p, i) => { if (p.isBot) room.playAgain[i] = true; });
        room.lastActive = Date.now();

        this.io.to(roomId).emit('play_again_status', {
            ready: room.playAgain,
            names: room.names
        });

        if (!(room.playAgain[0] && room.playAgain[1])) {
            return;
        }

        this.startGame(roomId, this.nextStarter(room));
    }

    // Two players who enjoyed one game can switch to another without a new room code.
    proposeGame(socket, gameType) {
        const roomId = this.findRoomIdForSocket(socket);
        const room = this.rooms.get(roomId);
        if (!room || room.players.length !== 2) return;
        if (!GAME_REGISTRY[gameType]) {
            socket.emit('error', 'Unknown game type');
            return;
        }
        if (room.game && !room.game.isGameOver) {
            socket.emit('error', 'Finish this game first');
            return;
        }
        const by = room.players.indexOf(socket);
        const other = room.players[1 - by];
        room.lastActive = Date.now();
        // A computer always agrees; so does a player who already suggested the same game.
        const agreed = other.isBot
            || (room.proposal && room.proposal.by !== by && room.proposal.gameType === gameType);
        if (agreed) {
            this.switchGame(roomId, gameType);
            return;
        }
        room.proposal = { by, gameType };
        socket.emit('proposal_sent', { gameType });
        other.emit('game_proposed', { gameType, names: room.names });
    }

    answerProposal(socket, accept) {
        const roomId = this.findRoomIdForSocket(socket);
        const room = this.rooms.get(roomId);
        if (!room || !room.proposal) return;
        const index = room.players.indexOf(socket);
        if (index === -1 || index === room.proposal.by) return;
        const { by, gameType } = room.proposal;
        room.proposal = null;
        if (accept) this.switchGame(roomId, gameType);
        else if (room.players[by]) room.players[by].emit('proposal_declined', { gameType });
    }

    switchGame(roomId, gameType) {
        const room = this.rooms.get(roomId);
        const starter = this.nextStarter(room);
        room.type = gameType;
        room.lastMakerIndex = null;
        this.startGame(roomId, starter);
    }

    // Preset reactions only: no free text means nothing to moderate.
    react(socket, id) {
        if (!Number.isInteger(id) || id < 0 || id >= REACTIONS) return;
        const roomId = this.findRoomIdForSocket(socket);
        const room = this.rooms.get(roomId);
        if (!room) return;
        const from = room.players.indexOf(socket);
        room.players.forEach((p) => p.emit('reaction', { from, id }));
    }

    // The loser of the last game moves first; on a draw the start alternates.
    nextStarter(room) {
        const last = room.lastStarterIndex === null || room.lastStarterIndex === undefined
            ? 0
            : room.lastStarterIndex;
        const game = room.game;
        if (game && game.isGameOver && game.winner !== 'draw' && game.winner !== null && room.type !== 'hangman') {
            return 1 - game.winner;
        }
        return 1 - last;
    }

    clearGrace(room, index) {
        if (room.graceTimers && room.graceTimers[index]) {
            clearTimeout(room.graceTimers[index]);
            room.graceTimers[index] = null;
        }
    }

    // Network drop: keep the seat for a while so the player can come back.
    handleDisconnect(socket) {
        const mappedRoomId = this.socketRoom.get(socket.id);
        this.socketRoom.delete(socket.id);

        const roomsToScan = mappedRoomId ? [[mappedRoomId, this.rooms.get(mappedRoomId)]] : [...this.rooms];

        for (const [roomId, room] of roomsToScan) {
            if (!room) continue;
            const index = room.players.indexOf(socket);
            if (index === -1) continue;

            if (this.graceMs <= 0) {
                this.removePlayer(roomId, index, 'timeout');
                return;
            }

            room.disconnected[index] = true;
            if (room.game && typeof room.game.pause === 'function') {
                room.game.pause();
            }

            room.players.forEach((p, i) => {
                if (i !== index) {
                    p.emit('opponent_disconnected', {
                        playerIndex: index,
                        names: room.names,
                        graceSeconds: Math.round(this.graceMs / 1000)
                    });
                }
            });

            this.clearGrace(room, index);
            // A host alone in a room is probably in a chat app sending the invite, and phones
            // drop the socket the moment the browser goes to the background. Wait much longer.
            const wait = room.players.length === 1 ? this.graceMs * WAITING_GRACE_FACTOR : this.graceMs;
            room.graceTimers[index] = setTimeout(() => {
                room.graceTimers[index] = null;
                // Only remove if this very socket still holds the seat (a rejoin replaces it).
                if (room.players[index] === socket) {
                    this.removePlayer(roomId, index, 'timeout');
                }
            }, wait);
            return;
        }
    }

    // Permanently free a seat. The remaining player (if any) becomes player 0 and keeps
    // their own name and score; the room becomes joinable again with the same code.
    removePlayer(roomId, index, reason = 'left') {
        const room = this.rooms.get(roomId);
        if (!room) return;
        const socket = room.players[index];
        if (!socket) return;

        // Nobody human left behind: close the room instead of leaving a bot waiting forever.
        if (room.players.every((p, i) => i === index || p.isBot)) {
            this.destroyRoom(roomId);
            return;
        }

        // The other player may be mid-reconnect: keep their grace timer pointing at their new seat.
        const other = room.players[1 - index];
        const otherAway = Boolean(other && room.disconnected[1 - index]);
        this.clearGrace(room, 1 - index);
        this.clearGrace(room, index);
        this.socketRoom.delete(socket.id);
        if (typeof socket.leave === 'function') socket.leave(roomId);

        room.players.splice(index, 1); // in place: the game holds this same array
        room.tokens.splice(index, 1);
        room.names.splice(index, 1);
        room.scores.splice(index, 1);
        const hasRemaining = room.players.length > 0;
        room.names = [hasRemaining ? room.names[0] : 'Player 1', 'Player 2'];
        room.scores = [hasRemaining ? room.scores[0] : 0, 0];
        room.disconnected = [otherAway, false];
        room.graceTimers = [null, null];
        room.ready = [false, false];
        room.proposal = null;
        if (otherAway) {
            room.graceTimers[0] = setTimeout(() => {
                room.graceTimers[0] = null;
                if (room.players[0] === other) this.removePlayer(roomId, 0, 'timeout');
            }, this.graceMs);
        }

        if (room.game && typeof room.game.cleanup === 'function') {
            room.game.cleanup();
        }
        if (room.readyFallback) {
            clearTimeout(room.readyFallback);
            room.readyFallback = null;
        }
        room.game = null;
        room.status = 'waiting';
        room.playAgain = [false, false];
        room.lastStarterIndex = null;
        room.lastMakerIndex = null; // seat indexes changed; role alternation restarts

        room.players.forEach((p, i) => {
            p.emit('player_left', {
                playerIndex: index,
                yourIndex: i,
                reason,
                names: room.names,
                scores: room.scores
            });
        });

        this.log('debug', 'player removed', { roomId, reason });
    }
}

module.exports = GameManager;
module.exports.GAME_REGISTRY = GAME_REGISTRY;
module.exports.RECONNECT_GRACE_MS = RECONNECT_GRACE_MS;
