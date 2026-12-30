const { roomCode, token: newToken } = require('./lib/ids');
const { BotPlayer, LEVELS: BOT_LEVELS, nameFor } = require('./lib/bot-player');

// Game registry is derived from the shared catalog (public/js/catalog.js), which the
// browser also loads to build the lobby. Add new games there.
const CATALOG = require('./public/js/catalog.js');
const GAME_REGISTRY = {};
for (const game of CATALOG.GAMES) {
    GAME_REGISTRY[game.id] = { module: `./games/${game.id}`, special: game.special, label: game.label, category: game.category, seats: game.seats || [2, 2] };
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

const fill = (n, value) => Array(n).fill(value);
// Empty seats read "Player 3" until somebody sits down.
const padNames = (names, seats) => Array.from({ length: seats }, (_, i) => names[i] || `Player ${i + 1}`);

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

    // With two players the game waits for whoever dropped out. A bigger table plays on: their
    // turns run out on the clock, and a computer takes the seat if they stay away.
    isHeld(room) {
        return room.players.length <= 2 && room.disconnected.some(Boolean);
    }

    awayNotice(room, index) {
        return { playerIndex: index, names: room.names, graceSeconds: Math.round(this.graceMs / 1000) };
    }

    // How many people the table is for, or null if the game cannot be played that way.
    tableSize(gameType, wanted) {
        const [min, max] = GAME_REGISTRY[gameType].seats;
        if (wanted === undefined || wanted === null) return min;
        return Number.isInteger(wanted) && wanted >= min && wanted <= max ? wanted : null;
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

    // Join people already waiting for this game, or open a public room and wait. A table of the
    // size you asked for comes first, but any table beats waiting alone.
    quickMatch(socket, gameType, playerName, options = {}) {
        if (!GAME_REGISTRY[gameType]) {
            socket.emit('error', 'Unknown game type');
            return;
        }
        const seats = this.tableSize(gameType, options.seats);
        if (seats === null) {
            socket.emit('error', 'That number of players does not work for this game');
            return;
        }
        const open = [...this.rooms].filter(([, room]) => room.public && room.type === gameType && !room.game
            && room.players.length < room.seats && room.players.some((_, i) => !room.disconnected[i]) && !room.players.includes(socket));
        const match = open.find(([, room]) => room.seats === seats) || open[0];
        if (match) this.joinRoom(socket, match[0], playerName);
        else this.createRoom(socket, gameType, playerName, { public: true, seats });
    }

    // options.seats: how many players, for games that allow more than two.
    // options.bot: 'easy' | 'normal' | 'hard' fills the other seats with computers and starts at once.
    createRoom(socket, gameType, playerName, options = {}) {
        if (!GAME_REGISTRY[gameType]) {
            socket.emit('error', 'Unknown game type');
            return;
        }

        if (options.bot !== undefined && !BOT_LEVELS.includes(options.bot)) {
            socket.emit('error', 'Unknown difficulty');
            return;
        }

        const seats = this.tableSize(gameType, options.seats);
        if (seats === null) {
            socket.emit('error', 'That number of players does not work for this game');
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
            seats,
            tokens: [token],
            names: padNames([name], seats),
            disconnected: fill(seats, false),
            graceTimers: fill(seats, null),
            ready: fill(seats, false),
            game: null,
            type: gameType,
            status: 'waiting',
            scores: fill(seats, 0),
            playAgain: fill(seats, false),
            lastStarterIndex: null,
            lastMakerIndex: null,
            usedWords: [],
            public: Boolean(options.public),
            proposal: null,
            lastActive: Date.now()
        });
        this.socketRoom.set(socket.id, roomId);
        socket.join(roomId);
        socket.emit('room_created', {
            roomId, gameType, playerIndex: 0, names: padNames([name], seats), token, public: Boolean(options.public), joined: 1, seats
        });
        this.log('debug', 'room created', { roomId, gameType });

        if (options.bot) this.fillWithBots(roomId, options.bot);
    }

    // Taking the last seat starts the game.
    fillWithBots(roomId, level) {
        const room = this.rooms.get(roomId);
        for (let empty = room.seats - room.players.length; empty > 0; empty--) {
            const taken = room.names.slice(0, room.players.length);
            const bot = new BotPlayer(this, roomId, level, { speed: this.botSpeed, name: nameFor(level, taken) });
            this.joinRoom(bot, roomId, bot.name);
        }
    }

    // The host need not wait for a full table: play with whoever is here, or fill up with computers.
    startEarly(socket, { bot } = {}) {
        const roomId = this.findRoomIdForSocket(socket);
        const room = this.rooms.get(roomId);
        if (!room || room.game) return;
        if (room.players[0] !== socket) {
            socket.emit('error', 'Only the host can start the game');
            return;
        }
        if (bot !== undefined) {
            if (!BOT_LEVELS.includes(bot)) socket.emit('error', 'Unknown difficulty');
            else this.fillWithBots(roomId, bot);
            return;
        }
        if (room.players.length < GAME_REGISTRY[room.type].seats[0]) {
            socket.emit('error', 'Wait for at least one more player');
            return;
        }
        room.seats = room.players.length;
        for (const list of ['names', 'scores', 'disconnected', 'graceTimers']) room[list].length = room.seats;
        this.beginGame(roomId);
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

        if (room.players.length >= room.seats) {
            const someoneReconnecting = room.disconnected.some(Boolean);
            socket.emit('error', someoneReconnecting
                ? 'Room is full (a player is reconnecting)'
                : 'Room is full');
            return;
        }

        this.leaveCurrentRoom(socket);

        const token = newToken();
        const index = room.players.length;
        room.names[index] = sanitizeName(playerName, `Player ${index + 1}`);
        room.players.push(socket);
        room.tokens[index] = token;
        room.disconnected[index] = false;
        room.scores[index] = 0;
        this.socketRoom.set(socket.id, roomId);
        socket.join(roomId);
        const full = room.players.length === room.seats;
        if (full) room.status = 'ready';
        room.lastActive = Date.now();

        const table = { names: room.names, joined: room.players.length, seats: room.seats };
        this.io.to(roomId).emit('player_joined', table);
        socket.emit('room_joined', { roomId, gameType: room.type, playerIndex: index, token, public: room.public, ...table });

        this.log('debug', 'player joined', { roomId });

        if (full) this.beginGame(roomId);
    }

    // First game at this table.
    beginGame(roomId) {
        const room = this.rooms.get(roomId);
        this.startGame(roomId, 0);
        // Somebody may be mid-reconnect: say so instead of letting the board look stuck.
        if (this.isHeld(room) && room.game && typeof room.game.pause === 'function') room.game.pause();
        room.disconnected.forEach((away, i) => {
            if (!away) return;
            this.startGrace(roomId, i); // the long wait was for the invite, not for the game
            room.players.forEach((p, j) => { if (j !== i) p.emit('opponent_disconnected', this.awayNotice(room, i)); });
        });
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
            if (old.standsInFor) {
                // Away so long that a computer was playing this hand. Take it back.
                room.names = room.names.map((n, i) => (i === index ? old.standsInFor.name : n));
                room.scores[index] += old.standsInFor.score;
                room.playAgain[index] = false;
                this.io.to(roomId).emit('score_update', room.scores);
            }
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
            status: room.status,
            public: room.public,
            joined: room.players.length,
            seats: room.seats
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
            if (!this.isHeld(room) && typeof room.game.resume === 'function') {
                room.game.resume();
            }
        }

        room.players.forEach((p, i) => {
            if (i !== index) p.emit('opponent_reconnected', { playerIndex: index, names: room.names, bots: this.bots(room) });
        });

        room.players.forEach((p, i) => {
            if (i !== index && room.disconnected[i]) socket.emit('opponent_disconnected', this.awayNotice(room, i));
        });
        this.log('debug', 'player rejoined', { roomId, index });
    }

    startGame(roomId, startingPlayerIndex = 0) {
        const room = this.rooms.get(roomId);
        if (!room || room.players.length < 2) return;

        this.log('debug', 'game starting', { roomId, type: room.type });

        if (room.game && typeof room.game.cleanup === 'function') {
            room.game.cleanup();
        }
        if (room.readyFallback) {
            clearTimeout(room.readyFallback);
            room.readyFallback = null;
        }

        room.lastStarterIndex = startingPlayerIndex;
        room.playAgain = room.players.map(() => false);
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
        this.startClockIfReady(room);
    }

    startClockIfReady(room) {
        if (room.players.every((_, i) => room.ready[i]) && typeof room.game.start === 'function') {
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

        if (this.isHeld(room)) {
            socket.emit('invalid_move', 'Opponent is reconnecting, hold on...');
            return;
        }

        // Computers do not count, or a table everybody walked away from would never close.
        if (!socket.isBot) room.lastActive = Date.now();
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
        if (!room || room.players.length < 2) return;

        const playerIndex = room.players.indexOf(socket);
        if (playerIndex === -1) return;

        if (!room.game || !room.game.isGameOver) return;

        if (!room.playAgain) room.playAgain = room.players.map(() => false);
        room.playAgain[playerIndex] = true;
        room.players.forEach((p, i) => { if (p.isBot) room.playAgain[i] = true; });
        room.lastActive = Date.now();
        this.rematchIfAgreed(roomId);
    }

    rematchIfAgreed(roomId) {
        const room = this.rooms.get(roomId);
        this.io.to(roomId).emit('play_again_status', { ready: room.playAgain, names: room.names });
        if (room.players.every((_, i) => room.playAgain[i])) this.startGame(roomId, this.nextStarter(room));
    }

    // Two players who enjoyed one game can switch to another without a new room code.
    proposeGame(socket, gameType) {
        const roomId = this.findRoomIdForSocket(socket);
        const room = this.rooms.get(roomId);
        if (!room || room.players.length < 2) return;
        if (!GAME_REGISTRY[gameType]) {
            socket.emit('error', 'Unknown game type');
            return;
        }
        if (room.players.length > 2) {
            socket.emit('error', 'Only a table for two can switch games');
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
    // At a bigger table the start simply goes round.
    nextStarter(room) {
        const last = room.lastStarterIndex === null || room.lastStarterIndex === undefined
            ? 0
            : room.lastStarterIndex;
        const game = room.game;
        if (room.players.length > 2) return (last + 1) % room.players.length;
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
            if (room.game && this.isHeld(room) && typeof room.game.pause === 'function') {
                room.game.pause();
            }

            room.players.forEach((p, i) => {
                if (i !== index) p.emit('opponent_disconnected', this.awayNotice(room, index));
            });

            this.startGrace(roomId, index);
            return;
        }
    }

    startGrace(roomId, index) {
        const room = this.rooms.get(roomId);
        const socket = room.players[index];
        this.clearGrace(room, index);
        // Someone waiting for a game is probably in a chat app sending the invite, and phones
        // drop the socket the moment the browser goes to the background. Wait much longer.
        const wait = room.game ? this.graceMs : this.graceMs * WAITING_GRACE_FACTOR;
        room.graceTimers[index] = setTimeout(() => {
            // Seats move up when somebody leaves, and a rejoin puts a new socket in the seat.
            const seat = room.players.indexOf(socket);
            if (seat === -1) return;
            room.graceTimers[seat] = null;
            this.removePlayer(roomId, seat, 'timeout');
        }, wait);
    }

    // Somebody left a bigger table mid-game: a computer plays on so the others can finish.
    takeOver(roomId, index, reason) {
        const room = this.rooms.get(roomId);
        const socket = room.players[index];
        const was = room.names[index];
        this.clearGrace(room, index);
        this.socketRoom.delete(socket.id);
        if (typeof socket.leave === 'function') socket.leave(roomId);

        const bot = new BotPlayer(this, roomId, 'normal', { speed: this.botSpeed, name: nameFor('normal', room.names) });
        // A lost connection can still come back for the seat; leaving gives it up.
        if (reason === 'timeout') bot.standsInFor = { name: was, score: room.scores[index] };
        else room.tokens[index] = newToken();
        room.players[index] = bot; // in place: the game holds this same array
        room.names = room.names.map((n, i) => (i === index ? bot.name : n));
        room.scores[index] = 0;
        room.disconnected[index] = false;
        this.socketRoom.set(bot.id, roomId);

        this.io.to(roomId).emit('seat_taken', { playerIndex: index, was, reason, names: room.names, bots: this.bots(room) });
        this.io.to(roomId).emit('score_update', room.scores);
        bot.emit('game_start', { playerIndex: index, gameType: room.type, initialState: room.game.getStateForPlayer(index) });
        room.ready[index] = true;
        this.log('debug', 'computer took over', { roomId, index, reason });
        if (room.game.isGameOver) {
            room.playAgain[index] = true;
            this.rematchIfAgreed(roomId);
        } else {
            this.startClockIfReady(room);
            room.game.emitState(); // the clock stops once only one person is left
        }
    }

    // Permanently free a seat. Whoever sat behind it moves up and keeps their own name and
    // score; the room becomes joinable again with the same code.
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

        if (room.game && room.players.length > 2) {
            this.takeOver(roomId, index, reason);
            return;
        }

        this.clearGrace(room, index);
        this.socketRoom.delete(socket.id);
        if (typeof socket.leave === 'function') socket.leave(roomId);

        // In place for players: the game holds this same array.
        for (const list of [room.players, room.tokens, room.names, room.scores, room.disconnected, room.graceTimers]) list.splice(index, 1);
        room.names = padNames(room.names.slice(0, room.players.length), room.seats);
        room.scores = [...room.scores.slice(0, room.players.length), ...fill(room.seats - room.players.length, 0)];
        room.disconnected.push(false);
        room.graceTimers.push(null);
        room.ready = fill(room.seats, false);
        room.proposal = null;

        if (room.game && typeof room.game.cleanup === 'function') {
            room.game.cleanup();
        }
        if (room.readyFallback) {
            clearTimeout(room.readyFallback);
            room.readyFallback = null;
        }
        room.game = null;
        room.status = 'waiting';
        room.playAgain = fill(room.seats, false);
        room.lastStarterIndex = null;
        room.lastMakerIndex = null; // seat indexes changed; role alternation restarts

        room.players.forEach((p, i) => {
            p.emit('player_left', {
                playerIndex: index,
                yourIndex: i,
                reason,
                names: room.names,
                scores: room.scores,
                joined: room.players.length,
                seats: room.seats
            });
        });

        this.log('debug', 'player removed', { roomId, reason });
    }
}

module.exports = GameManager;
module.exports.GAME_REGISTRY = GAME_REGISTRY;
module.exports.RECONNECT_GRACE_MS = RECONNECT_GRACE_MS;
