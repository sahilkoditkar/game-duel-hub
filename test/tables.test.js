// Rooms with more than two seats.
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const GameManager = require('../game-manager');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function world(options) {
    const members = new Map();
    const io = { to: (id) => ({ emit: (event, data) => { for (const s of members.get(id) || []) s.emit(event, data); } }) };
    const gm = new GameManager(io, { botSpeed: 1e6, ...options });
    const socket = (id) => ({
        id, events: [],
        emit(event, data) { this.events.push([event, JSON.parse(JSON.stringify(data === undefined ? null : data))]); },
        join(room) { if (!members.has(room)) members.set(room, new Set()); members.get(room).add(this); },
        leave(room) { if (members.has(room)) members.get(room).delete(this); },
        got(event) { return this.events.filter(([e]) => e === event).map(([, d]) => d); },
        last(event) { return this.got(event).at(-1); }
    });
    // The first name hosts; the game starts by itself when all seats are taken.
    const table = (seats, ...names) => {
        const people = names.map((n) => socket(n));
        gm.createRoom(people[0], 'rummy', names[0], { seats });
        const id = people[0].last('room_created').roomId;
        people.slice(1).forEach((p, i) => gm.joinRoom(p, id, names[i + 1]));
        return { people, id, room: gm.rooms.get(id) };
    };
    return { gm, socket, table };
}
const end = (room, winner = 0) => { room.game.finish(winner, room.game.hands[winner][0], []); room.game.emitState(); };

describe('Tables for more than two', () => {
    it('starts by itself when the last seat is taken, and not before', () => {
        const { gm, socket, table } = world();
        const { people: [a, b], id, room } = table(3, 'Asha', 'Ben');
        assert.equal(room.game, null);
        assert.deepEqual([a.last('player_joined').joined, a.last('player_joined').seats], [2, 3]);
        const c = socket('c');
        gm.joinRoom(c, id, 'Cleo');
        assert.deepEqual([a, b, c].map((s) => s.last('game_start').playerIndex), [0, 1, 2]);
        assert.deepEqual(c.last('game_start').names, ['Asha', 'Ben', 'Cleo']);
        const d = socket('d');
        gm.joinRoom(d, id, 'Dev');
        assert.match(d.last('error'), /full/);
        gm.destroyRoom(id);
    });

    it('only allows sizes the game can be played at', () => {
        const { gm, socket } = world();
        const a = socket('a');
        for (const [type, seats] of [['rummy', 6], ['rummy', 1], ['rummy', '3'], ['rummy', 2.5], ['nim', 3]]) {
            gm.createRoom(a, type, 'A', { seats });
            gm.quickMatch(a, type, 'A', { seats });
        }
        assert.equal(a.got('error').length, 10);
        assert.equal(gm.rooms.size, 0);
    });

    it('lets the host, and nobody else, start with the people who are there', () => {
        const { gm, table } = world();
        const { people: [a, b, c], id, room } = table(5, 'Asha', 'Ben', 'Cleo');
        gm.startEarly(b);
        assert.match(b.last('error'), /host/);
        assert.equal(room.game, null);
        gm.startEarly(a);
        assert.equal(room.game.players.length, 3);
        assert.deepEqual(c.last('game_start').names, ['Asha', 'Ben', 'Cleo']);
        assert.deepEqual(room.scores, [0, 0, 0]);
        gm.destroyRoom(id);
    });

    it('needs two people to start, or computers in the empty seats', () => {
        const { gm, table } = world();
        const { people: [a], id, room } = table(4, 'Asha');
        gm.startEarly(a);
        assert.match(a.last('error'), /one more/);
        gm.startEarly(a, { bot: 'hard' });
        const { names, bots } = a.last('game_start');
        assert.equal(new Set(names).size, 4, 'computers have different names');
        assert.deepEqual(bots, [null, 'hard', 'hard', 'hard']);
        gm.leaveRoom(a);
        assert.equal(gm.rooms.has(id), false, 'computers do not play among themselves');
        assert.ok(room);
    });

    it('people behind somebody who leaves the waiting room move up', () => {
        const { gm, socket, table } = world();
        const { people: [a, b, c], id, room } = table(4, 'Asha', 'Ben', 'Cleo');
        gm.leaveRoom(a);
        assert.deepEqual([b.last('player_left').yourIndex, c.last('player_left').yourIndex], [0, 1]);
        assert.deepEqual(room.names, ['Ben', 'Cleo', 'Player 3', 'Player 4']);
        // Cleo's token has to follow them to the new seat.
        gm.handleDisconnect(c);
        const c2 = socket('c2');
        gm.rejoinRoom(c2, id, c.last('room_joined').token);
        assert.equal(c2.last('room_rejoined').playerIndex, 1);
        gm.startEarly(b);
        assert.equal(room.game.players.length, 2);
        gm.destroyRoom(id);
    });

    it('someone who drops out while waiting loses the right seat even after others moved up', async () => {
        const { gm, table } = world({ graceMs: 10 });
        const { people: [a, b, c], id, room } = table(4, 'Asha', 'Ben', 'Cleo');
        gm.handleDisconnect(b);
        gm.leaveRoom(a);
        await wait(90);
        assert.deepEqual(room.players, [c]);
        assert.equal(room.names[0], 'Cleo');
        gm.destroyRoom(id);
    });

    it('matches strangers into one table, whatever size they asked for', () => {
        const { gm, socket } = world();
        const [a, b, c, d] = ['a', 'b', 'c', 'd'].map(socket);
        gm.quickMatch(a, 'rummy', 'A', { seats: 3 });
        gm.quickMatch(b, 'rummy', 'B', { seats: 5 });
        assert.equal(gm.rooms.size, 1);
        gm.quickMatch(c, 'rummy', 'C', { seats: 3 });
        assert.equal(c.last('game_start').names.length, 3);
        gm.quickMatch(d, 'rummy', 'D', { seats: 3 });
        assert.equal(gm.rooms.size, 2, 'a running game takes nobody in');
        for (const id of [...gm.rooms.keys()]) gm.destroyRoom(id);
    });
});

describe('Somebody goes missing from a bigger table', () => {
    it('a computer takes over from whoever leaves, for good', () => {
        const { gm, socket, table } = world();
        const { people: [a, b, c], id, room } = table(3, 'Asha', 'Ben', 'Cleo');
        const { game } = room;
        const cards = game.hands[1].map((x) => x.id);
        gm.leaveRoom(b);
        assert.equal(room.game, game, 'same game');
        assert.deepEqual(game.hands[1].map((x) => x.id), cards);
        assert.equal(game.players[1].isBot, true);
        const note = a.last('seat_taken');
        assert.deepEqual([note.playerIndex, note.was, note.reason, note.bots], [1, 'Ben', 'left', [null, 'normal', null]]);
        assert.equal(b.got('seat_taken').length, 0);
        const again = socket('b2');
        gm.rejoinRoom(again, id, b.last('room_joined').token);
        assert.equal(again.got('rejoin_failed').length, 1);
        assert.ok(c);
        gm.destroyRoom(id);
    });

    it('the others keep playing while someone reconnects', () => {
        const { gm, table } = world({ graceMs: 1000 });
        const { people: [a, b, c], id, room } = table(3, 'Asha', 'Ben', 'Cleo');
        gm.handleDisconnect(c);
        assert.equal(a.last('opponent_disconnected').playerIndex, 2);
        gm.handleMove(a, { roomId: id, move: { action: 'draw', from: 'closed' } });
        assert.equal(room.game.phase, 'discard');
        assert.equal(b.got('invalid_move').length, 0);
        gm.destroyRoom(id);
    });

    it('someone away too long gets their hand, name and wins back from the computer', async () => {
        const { gm, socket, table } = world({ graceMs: 10 });
        const { people: [a, b], id, room } = table(3, 'Asha', 'Ben', 'Cleo');
        room.scores[1] = 2;
        gm.handleDisconnect(b);
        await wait(40);
        assert.equal(room.players[1].isBot, true);
        const bot = room.players[1];
        const b2 = socket('b2');
        gm.rejoinRoom(b2, id, b.last('room_joined').token);
        assert.equal(room.game.players[1], b2);
        assert.equal(bot.stopped, true);
        assert.deepEqual([room.names[1], room.scores[1]], ['Ben', 2]);
        assert.deepEqual(a.last('opponent_reconnected').bots, [null, null, null]);
        assert.equal(b2.last('game_start').initialState.groups.flatMap((g) => g.cards).length, 13);
        gm.destroyRoom(id);
    });

    it('closes the table when the last person is gone', () => {
        const { gm, table } = world();
        const { people, id } = table(3, 'Asha', 'Ben', 'Cleo');
        for (const p of people) gm.leaveRoom(p);
        assert.equal(gm.rooms.has(id), false);
        assert.equal([...gm.socketRoom.values()].length, 0);
    });
});

describe('Playing again at a bigger table', () => {
    it('waits for everyone, and the start goes round', () => {
        const { gm, table } = world();
        const { people: [a, b, c], id, room } = table(3, 'Asha', 'Ben', 'Cleo');
        const first = room.game;
        end(room, 2);
        assert.deepEqual(room.scores, [0, 0, 1]);
        gm.handleRestart(a, { roomId: id });
        gm.handleRestart(b, { roomId: id });
        assert.equal(room.game, first);
        gm.handleRestart(c, { roomId: id });
        assert.notEqual(room.game, first);
        assert.equal(room.game.activePlayerIndex, 1);
        gm.destroyRoom(id);
    });

    it('does not hang on somebody who leaves instead of answering', () => {
        const { gm, table } = world();
        const { people: [a, b, c], id, room } = table(3, 'Asha', 'Ben', 'Cleo');
        const first = room.game;
        end(room);
        gm.handleRestart(a, { roomId: id });
        gm.handleRestart(b, { roomId: id });
        gm.leaveRoom(c);
        assert.notEqual(room.game, first);
        gm.destroyRoom(id);
    });

    it('two can switch to rummy and back, three cannot switch', () => {
        const { gm, table } = world();
        const { people: [a, b], id, room } = table(2, 'Asha', 'Ben');
        end(room);
        gm.proposeGame(a, 'nim');
        gm.answerProposal(b, true);
        assert.equal(room.type, 'nim');
        const three = table(3, 'X', 'Y', 'Z');
        end(three.room);
        gm.proposeGame(three.people[0], 'nim');
        assert.match(three.people[0].last('error'), /two/);
        gm.destroyRoom(id);
        gm.destroyRoom(three.id);
    });
});
