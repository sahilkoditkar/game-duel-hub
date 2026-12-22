const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const GameManager = require('../game-manager');
const Checkers = require('../games/checkers');
const Bingo = require('../games/bingo');
const Typing = require('../games/typing');

// A tiny stand-in for socket.io: rooms deliver to whoever joined them.
function world(options) {
    const members = new Map();
    const io = { to: (id) => ({ emit: (event, data) => { for (const s of members.get(id) || []) s.emit(event, data); } }) };
    const gm = new GameManager(io, options);
    const socket = (id) => ({
        id, events: [],
        emit(event, data) { this.events.push([event, data]); },
        join(room) { if (!members.has(room)) members.set(room, new Set()); members.get(room).add(this); },
        leave(room) { if (members.has(room)) members.get(room).delete(this); },
        got(event) { return this.events.filter(([e]) => e === event).map(([, d]) => d); },
        last(event) { return this.got(event).at(-1); }
    });
    const pair = (type = 'nim') => {
        const [a, b] = [socket('a'), socket('b')];
        gm.createRoom(a, type, 'Asha');
        const id = a.last('room_created').roomId;
        gm.joinRoom(b, id, 'Ben');
        return { a, b, id, room: gm.rooms.get(id) };
    };
    return { gm, socket, pair };
}
// Player 0 empties the board except one stone, player 1 takes it and loses.
function finishNim(room) {
    room.game.gameState.rows = [1, 0, 0, 0];
    room.game.makeMove(room.game.activePlayerIndex, { row: 0, count: 1 });
}

describe('Leaving', () => {
    it('tells the other player at once and keeps the room open under the same code', () => {
        const { gm, socket, pair } = world();
        const { a, b, id, room } = pair();
        gm.leaveRoom(a);
        assert.equal(a.got('left_room').length, 1);
        assert.deepEqual([b.last('player_left').reason, b.last('player_left').yourIndex], ['left', 0]);
        assert.equal(b.got('opponent_disconnected').length, 0, 'no pretend reconnect countdown');
        assert.deepEqual(room.names, ['Ben', 'Player 2']);
        const c = socket('c');
        gm.joinRoom(c, id, 'Cleo');
        assert.deepEqual(c.last('game_start').names, ['Ben', 'Cleo']);
        gm.destroyRoom(id);
    });

    it('a leaver cannot use the old token to come back', () => {
        const { gm, socket, pair } = world();
        const { a, id } = pair();
        const { token } = a.last('room_created');
        gm.leaveRoom(a);
        const again = socket('a2');
        gm.rejoinRoom(again, id, token);
        assert.equal(again.got('rejoin_failed').length, 1);
        gm.destroyRoom(id);
    });

    it('closes the room when only a computer player is left', () => {
        const { gm, socket } = world();
        const a = socket('a');
        gm.createRoom(a, 'nim', 'Asha', { bot: 'easy' });
        assert.equal(gm.rooms.size, 1);
        gm.leaveRoom(a);
        assert.equal(gm.rooms.size, 0);
    });
});

describe('Phones dropping the connection', () => {
    it('a host waiting alone gets five times longer than a player mid-game', async () => {
        const { gm, socket } = world({ graceMs: 30 });
        const a = socket('a');
        gm.createRoom(a, 'nim', 'Asha');
        gm.handleDisconnect(a);
        await new Promise((r) => setTimeout(r, 80));
        assert.equal(gm.rooms.size, 1, 'still there while they send the invite');
        await new Promise((r) => setTimeout(r, 110));
        assert.equal(gm.rooms.size, 0);
    });

    it('a guest can join while the host is away, and both end up in the game', () => {
        const { gm, socket } = world({ graceMs: 1000 });
        const [a, b, a2] = ['a', 'b', 'a2'].map(socket);
        gm.createRoom(a, 'nim', 'Asha');
        const { roomId, token } = a.last('room_created');
        gm.handleDisconnect(a);
        gm.joinRoom(b, roomId, 'Ben');
        assert.equal(b.got('opponent_disconnected').length, 1);
        gm.rejoinRoom(a2, roomId, token);
        assert.equal(a2.last('game_start').resumed, true);
        assert.equal(b.got('opponent_reconnected').length, 1);
        gm.destroyRoom(roomId);
    });
});

describe('Finding an opponent', () => {
    it('pairs two people who want the same game', () => {
        const { gm, socket } = world();
        const [a, b] = [socket('a'), socket('b')];
        gm.quickMatch(a, 'pig', 'Asha');
        assert.equal(a.last('room_created').public, true);
        gm.quickMatch(b, 'pig', 'Ben');
        assert.equal(gm.rooms.size, 1);
        assert.deepEqual(a.last('game_start').names, ['Asha', 'Ben']);
        gm.destroyRoom(a.last('room_created').roomId);
    });

    it('never drops a stranger into a private room, another game or an absent host', () => {
        const { gm, socket } = world({ graceMs: 1000 });
        const [friend, other, away, me] = ['f', 'o', 'w', 'm'].map(socket);
        gm.createRoom(friend, 'pig', 'Private');
        gm.quickMatch(other, 'nim', 'Other game');
        gm.quickMatch(away, 'pig', 'Away');
        gm.handleDisconnect(away);
        gm.quickMatch(me, 'pig', 'Me');
        assert.equal(me.got('game_start').length, 0);
        assert.equal(me.last('room_created').public, true);
        for (const id of [...gm.rooms.keys()]) gm.destroyRoom(id);
    });
});

describe('Rematch and switching game', () => {
    it('the other player has to agree, and the score carries over', () => {
        const { gm, pair } = world();
        const { a, b, room, id } = pair();
        gm.proposeGame(a, 'reversi');
        assert.match(a.last('error'), /Finish this game/);
        finishNim(room);
        const scores = [...room.scores];
        gm.proposeGame(a, 'reversi');
        assert.equal(room.type, 'nim');
        assert.equal(b.last('game_proposed').gameType, 'reversi');
        gm.answerProposal(a, true);
        assert.equal(room.type, 'nim', 'you cannot accept your own suggestion');
        gm.answerProposal(b, true);
        assert.equal(room.type, 'reversi');
        assert.deepEqual(room.scores, scores);
        assert.equal(b.last('game_start').gameType, 'reversi');
        gm.destroyRoom(id);
    });

    it('declining keeps the game and tells the proposer', () => {
        const { gm, pair } = world();
        const { a, b, room, id } = pair();
        finishNim(room);
        gm.proposeGame(a, 'pig');
        gm.answerProposal(b, false);
        assert.equal(room.type, 'nim');
        assert.equal(a.last('proposal_declined').gameType, 'pig');
        gm.destroyRoom(id);
    });

    it('a computer always agrees to switch and to rematch', () => {
        const { gm, socket } = world();
        const a = socket('a');
        gm.createRoom(a, 'nim', 'Asha', { bot: 'hard' });
        const { roomId } = a.last('room_created');
        const room = gm.rooms.get(roomId);
        finishNim(room);
        gm.handleRestart(a, { roomId });
        assert.equal(a.got('game_start').length, 2);
        finishNim(room);
        gm.proposeGame(a, 'chomp');
        assert.equal(room.type, 'chomp');
        gm.destroyRoom(roomId);
    });
});

describe('Limits and clean-up', () => {
    it('only known reactions are passed on', () => {
        const { gm, pair } = world();
        const { a, b, id } = pair();
        for (const bad of [-1, 6, 1.5, '0', null, {}]) gm.react(a, bad);
        assert.equal(b.got('reaction').length, 0);
        gm.react(a, 0);
        assert.deepEqual(b.last('reaction'), { from: 0, id: 0 });
        gm.destroyRoom(id);
    });

    it('names lose control and direction characters and stop at 16', () => {
        const { gm, socket } = world();
        const a = socket('a');
        gm.createRoom(a, 'nim', '\u202Eevil\u0000  name\nthat is far too long');
        assert.equal(a.last('room_created').names[0], 'evil name that i');
        gm.createRoom(a, 'nim', '\u200B\u202E');
        assert.equal(a.last('room_created').names[0], 'Player 1');
        gm.destroyRoom(a.last('room_created').roomId);
    });

    it('refuses new rooms past the cap', () => {
        const { gm, socket } = world({ maxRooms: 1 });
        gm.createRoom(socket('a'), 'nim', 'A');
        const b = socket('b');
        gm.createRoom(b, 'nim', 'B');
        assert.match(b.last('error'), /full/);
        assert.equal(gm.rooms.size, 1);
        gm.destroyRoom([...gm.rooms.keys()][0]);
    });

    it('closes rooms nobody has touched, and only those', () => {
        const { gm, pair } = world({ idleMs: 1000 });
        const { a, id, room } = pair();
        gm.sweepIdleRooms(room.lastActive + 999);
        assert.equal(gm.rooms.size, 1);
        gm.sweepIdleRooms(room.lastActive + 1000);
        assert.equal(gm.rooms.size, 0);
        assert.equal(a.got('room_closed').length, 1);
        assert.equal(gm.socketRoom.size, 0, id);
    });
});

describe('Nothing hidden reaches the wrong player', () => {
    const seats = () => ['secret-a', 'secret-b'].map((id) => ({ id, events: [], emit(e, d) { this.events.push(d); } }));

    it('bingo: you receive your own card only, until the game ends', () => {
        const game = new Bingo('r', seats(), 0);
        assert.equal(game.getStateForPlayer(0).boards[1], null);
        assert.equal(game.getStateForPlayer(1).boards[0], null);
        assert.ok(game.getStateForPlayer(1).boards[1]);
        game.isGameOver = true;
        assert.ok(game.getStateForPlayer(0).boards[1]);
    });

    it('no game sends socket ids', () => {
        for (const type of Object.keys(GameManager.GAME_REGISTRY)) {
            const Game = require(`../games/${type}`);
            const game = new Game('r', seats(), 0, null);
            assert.ok(!JSON.stringify([game.getStateForPlayer(0), game.getStateForPlayer(1)]).includes('secret-'), type);
            if (game.cleanup) game.cleanup();
        }
    });
});

describe('Rules that changed', () => {
    it('checkers is a draw after 40 quiet moves each', () => {
        const game = new Checkers('r', [{ emit() {} }, { emit() {} }], 0);
        game.gameState.board = Array.from({ length: 8 }, () => Array(8).fill(null));
        game.gameState.board[0][1] = { player: 0, king: true };
        game.gameState.board[7][6] = { player: 1, king: true };
        const shuffle = [[[0, 1], [1, 0]], [[7, 6], [6, 7]], [[1, 0], [0, 1]], [[6, 7], [7, 6]]];
        for (let i = 0; i < 80; i++) {
            assert.equal(game.isGameOver, false, `move ${i}`);
            const [[fromRow, fromCol], [toRow, toCol]] = shuffle[i % 4];
            assert.equal(game.makeMove(i % 2, { fromRow, fromCol, toRow, toCol }).valid, true);
        }
        assert.equal(game.winner, 'draw');
    });

    it('typing race rejects a sentence that arrives faster than anyone can type', () => {
        const game = new Typing('r', [{ emit() {} }, { emit() {} }], 0);
        game.strict = true;
        game.start();
        assert.match(game.makeMove(0, { text: game.sentence }).message, /faster/);
        assert.equal(game.isGameOver, false);
        assert.equal(game.makeMove(0, { text: game.sentence.slice(0, 10) }).valid, true);
        game.cleanup();
    });
});
