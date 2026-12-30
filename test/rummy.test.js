const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const Rummy = require('../games/rummy');
const { RANKS, SUITS, NUMBER, isJoker, completeHand, arrange } = require('../lib/melds');
const { playOut } = require('./support/play-out');

let nextId = 1000;
// "7♠ 8♠ JOKER" -> cards
const hand = (text) => text.split(/\s+/).map((t) => (t === 'JOKER' ? { id: nextId++, rank: t, suit: null } : { id: nextId++, rank: t.slice(0, -1), suit: t.slice(-1) }));
const show = (cards) => cards.map((c) => c.rank + (c.suit || '')).join(' ');
function seeded(seed) {
    let s = seed;
    return () => {
        s = (s + 0x6d2b79f5) | 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// Written from the rules alone, sharing nothing with the solver.
function runOk(cards, wild, pure) {
    if (cards.length < 3) return false;
    for (let low = 1; low + cards.length <= 15; low++) {
        const spot = (c, i) => { const n = NUMBER.get(c.rank); return n === low + i || (n === 1 && low + i === 14); };
        const naturals = cards.filter((c, i) => c.rank !== 'JOKER' && spot(c, i));
        for (const suit of SUITS) {
            const fits = cards.every((c, i) => (c.suit === suit && spot(c, i)) || (!pure && isJoker(c, wild)));
            if (fits && naturals.length) return true;
        }
    }
    return false;
}
function setOk(cards, wild) {
    const plain = cards.filter((c) => !isJoker(c, wild));
    return cards.length >= 3 && cards.length <= 4 && plain.length > 0
        && new Set(plain.map((c) => c.rank)).size === 1 && new Set(plain.map((c) => c.suit)).size === plain.length;
}
function assertGroups(groups, cards, wild) {
    assert.deepEqual(groups.flatMap((g) => g.cards.map((c) => c.id)).sort(), cards.map((c) => c.id).sort(), 'every card appears once');
    for (const g of groups) {
        if (g.kind === 'pure') assert.ok(runOk(g.cards, wild, true), `not a pure run: ${show(g.cards)}, wild ${wild}`);
        if (g.kind === 'sequence') assert.ok(runOk(g.cards, wild, false), `not a run: ${show(g.cards)}, wild ${wild}`);
        if (g.kind === 'set') assert.ok(setOk(g.cards, wild), `not a set: ${show(g.cards)}, wild ${wild}`);
    }
}
function assertFinished(groups, cards, wild) {
    assertGroups(groups, cards, wild);
    assert.ok(groups.every((g) => ['pure', 'sequence', 'set'].includes(g.kind)));
    assert.ok(groups.some((g) => g.kind === 'pure'), 'has a pure run');
    assert.ok(groups.filter((g) => g.kind !== 'set').length >= 2, 'has two runs');
}

describe('Rummy hands', () => {
    const yes = {
        'two runs and two sets': ['A♠ 2♠ 3♠ 7♥ 8♥ 9♥ 10♥ K♠ K♥ K♦ 4♠ 4♥ 4♣', '6'],
        'ace above the king': ['Q♠ K♠ A♠ 7♥ 8♥ 9♥ 10♥ 3♠ 3♥ 3♦ 4♠ 4♥ 4♣', '6'],
        'a printed joker in the second run': ['A♠ 2♠ 3♠ 7♥ 8♥ JOKER 10♥ K♠ K♥ K♦ 4♠ 4♥ 4♣', '6'],
        'the wild card standing for itself keeps a run pure': ['5♠ 6♠ 7♠ 9♥ 10♥ JOKER K♠ K♥ K♦ 4♠ 4♥ 4♣ 4♦', '6'],
        'one run of thirteen': ['A♠ 2♠ 3♠ 4♠ 5♠ 6♠ 7♠ 8♠ 9♠ 10♠ J♠ Q♠ K♠', '6'],
        'spare jokers join the second run': ['A♠ 2♠ 3♠ 7♥ 8♥ 9♥ K♠ K♥ K♦ K♣ 6♠ 6♥ JOKER', '6'],
        'duplicates from the second deck': ['7♥ 8♥ 9♥ 7♥ 8♥ 9♥ K♠ K♥ K♦ 4♠ 4♥ 4♣ 4♦', '6']
    };
    for (const [name, [text, wild]] of Object.entries(yes)) {
        it(`accepts ${name}`, () => {
            const cards = hand(text);
            const groups = completeHand(cards, wild);
            assert.ok(groups, 'should be finished');
            assertFinished(groups, cards, wild);
            assert.equal(arrange(cards, wild).points, 0);
        });
    }

    const no = {
        'no run without a joker': ['A♠ 2♠ JOKER 7♥ 8♥ JOKER 10♥ K♠ K♥ K♦ 4♠ 4♥ 4♣', '6'],
        'only one run': ['A♠ 2♠ 3♠ 7♠ 7♥ 7♦ 7♣ K♠ K♥ K♦ 4♠ 4♥ 4♣', '6'],
        'a set with the same suit twice': ['A♠ 2♠ 3♠ 7♥ 8♥ 9♥ 10♥ K♠ K♠ K♦ 4♠ 4♥ 4♣', '6'],
        'a run round the corner': ['K♠ A♠ 2♠ 7♥ 8♥ 9♥ 10♥ J♥ 5♥ 4♠ 4♥ 4♣ 4♦', '6'],
        'one card left over': ['A♠ 2♠ 3♠ 7♥ 8♥ 9♥ K♠ K♥ K♦ 4♠ 4♥ 4♣ 9♦', '6']
    };
    for (const [name, [text, wild]] of Object.entries(no)) {
        it(`refuses ${name}`, () => assert.equal(completeHand(hand(text), wild), null));
    }

    it('counts everything without a pure run, and only the rest once there are two runs', () => {
        assert.equal(arrange(hand('A♠ 2♠ JOKER 2♥ 3♦ 4♣ 2♣ 3♥ 5♦ 7♣ 9♠ 9♥ J♦'), '6').points, 66);
        assert.equal(arrange(hand('A♠ 2♠ 3♠ 2♥ 3♦ 4♣ 2♣ 3♥ 5♦ 7♣ 9♠ 9♥ J♦'), '8').points, 54);
        assert.equal(arrange(hand('A♠ 2♠ 3♠ 7♥ 8♥ 9♥ K♠ K♥ K♦ 4♠ 4♥ 9♣ J♦'), '6').points, 23, 'the four of spades extends a run');
        assert.equal(arrange(hand('K♠ K♠ Q♥ Q♥ J♦ J♦ 10♣ 10♣ 9♠ 9♠ 8♥ 8♥ A♦'), '2').points, 80, 'never more than 80');
    });

    // Build finished hands out of random groups; the solver has to find a layout for each.
    it('finds a layout for any hand that was built as a finished one', () => {
        const rng = seeded(42);
        const int = (n) => Math.floor(rng() * n);
        const run = (n, jokers) => {
            const low = 1 + int(15 - n);
            const suit = SUITS[int(4)];
            const cards = Array.from({ length: n }, (_, i) => RANKS[(low + i - 1) % 13] + suit);
            for (let j = 0; j < jokers; j++) cards[int(n)] = 'JOKER';
            return cards;
        };
        const set = (n, jokers) => {
            const rank = RANKS[int(13)];
            const cards = SUITS.map((s) => rank + s).sort(() => rng() - 0.5).slice(0, n);
            if (jokers) cards[0] = 'JOKER';
            return cards;
        };
        for (let i = 0; i < 400; i++) {
            const sizes = [[3, 3, 3, 4], [4, 3, 3, 3], [5, 5, 3], [3, 6, 4], [7, 3, 3], [4, 5, 4]][int(6)];
            const cards = hand(sizes.flatMap((n, k) => (k === 0 ? run(n, 0) : k === 1 || n > 4 ? run(n, int(3)) : [run, set][int(2)](n, int(2)))).join(' '));
            const wild = RANKS[int(13)];
            const groups = completeHand(cards, wild);
            assert.ok(groups, `missed ${show(cards)}, wild ${wild}`);
            assertFinished(groups, cards, wild);
        }
    });

    it('never shows an illegal group or loses a card, whatever the hand', () => {
        for (let seed = 1; seed <= 300; seed++) {
            const deck = Rummy.freshDeck(seeded(seed));
            const wild = RANKS[seed % 13];
            const cards = deck.slice(0, 13 + (seed % 2));
            const { groups, points } = arrange(cards, wild);
            assertGroups(groups, cards, wild);
            assert.ok(points >= 0 && points <= 80);
        }
    });
});

function table(n = 3, options = {}) {
    const seats = Array.from({ length: n }, (_, i) => ({ id: `s${i}`, emit() {} }));
    return new Rummy('r', seats, 0, { rng: seeded(5), ...options });
}
// Player 0 needs one more card; everyone else holds whatever is left.
function nearlyDone(n = 3) {
    const game = table(n);
    game.wild = '6';
    game.hands[0] = hand('A♠ 2♠ 3♠ 7♥ 8♥ 9♥ 10♥ K♠ K♥ K♦ 4♠ 4♥ 9♦');
    game.layouts[0] = null;
    game.open = hand('4♣');
    return game;
}

describe('Rummy at the table', () => {
    it('deals 13 cards each from two decks for two to five players', () => {
        for (let n = 2; n <= 5; n++) {
            const game = table(n);
            assert.ok(game.hands.every((h) => h.length === 13));
            const all = [...game.hands.flat(), ...game.closed, ...game.open, game.wildCard];
            assert.equal(new Set(all.map((c) => c.id)).size, 106);
            assert.equal(isJoker(game.topCard, game.wild), false);
        }
    });

    it('makes you take one card, then discard one, and goes round the table', () => {
        const game = table(3);
        assert.match(game.makeMove(1, { action: 'draw', from: 'closed' }).message, /Not your turn/);
        assert.equal(game.makeMove(0, { action: 'discard', card: game.hands[0][0].id }).valid, false);
        assert.equal(game.makeMove(0, { action: 'draw', from: 'closed' }).valid, true);
        assert.equal(game.makeMove(0, { action: 'draw', from: 'closed' }).valid, false);
        assert.equal(game.makeMove(0, { action: 'discard', card: game.hands[1][0].id }).valid, false, 'somebody else’s card');
        for (const p of [0, 1, 2]) {
            assert.equal(game.activePlayerIndex, p);
            if (p) game.makeMove(p, { action: 'draw', from: 'closed' });
            assert.equal(game.makeMove(p, { action: 'discard', card: game.hands[p][0].id }).valid, true);
            assert.equal(game.hands[p].length, 13);
        }
        assert.equal(game.activePlayerIndex, 0);
    });

    it('does not let you put back the card you just took, or take a joker', () => {
        const game = table(2);
        const top = game.topCard;
        assert.equal(game.makeMove(0, { action: 'draw', from: 'open' }).valid, true);
        assert.match(game.makeMove(0, { action: 'discard', card: top.id }).message, /just took/);
        game.makeMove(0, { action: 'discard', card: game.hands[0][0].id });
        game.open.push(...hand('JOKER'));
        assert.match(game.makeMove(1, { action: 'draw', from: 'open' }).message, /joker/);
    });

    it('shuffles the discards back in when the closed pile runs out', () => {
        const game = table(2);
        game.open = [...game.closed.splice(0), ...game.open];
        const top = game.topCard;
        const under = game.open.length - 1;
        assert.equal(game.makeMove(0, { action: 'draw', from: 'closed' }).valid, true);
        assert.equal(game.topCard, top);
        assert.equal(game.closed.length, under - 1);
    });

    it('a finished hand wins, the rest count their cards', () => {
        const game = nearlyDone(3);
        assert.equal(game.getStateForPlayer(0).finishing, null);
        game.makeMove(0, { action: 'draw', from: 'open' });
        const spare = game.hands[0].find((c) => c.rank === '9' && c.suit === '♦');
        assert.equal(game.getStateForPlayer(0).finishing, spare.id, 'the hand says it is ready');
        assert.match(game.makeMove(0, { action: 'declare', card: game.hands[0][0].id }).message, /not finished/);
        assert.equal(game.isGameOver, false);
        assert.equal(game.makeMove(0, { action: 'declare', card: spare.id }).valid, true);
        assert.deepEqual([game.isGameOver, game.winner, game.results[0].points], [true, 0, 0]);
        assert.ok(game.results.slice(1).every((r) => r.points > 0 && r.points <= 80));
        assert.equal(game.makeMove(1, { action: 'draw', from: 'closed' }).valid, false);
    });

    it('nobody can see what others hold or drew from the closed pile', () => {
        const game = table(4);
        game.makeMove(0, { action: 'draw', from: 'closed' });
        const theirs = game.hands[0].map((c) => c.id);
        for (const p of [1, 2, 3]) {
            const state = game.getStateForPlayer(p);
            const ids = [...JSON.stringify(state).matchAll(/"id":(\d+)/g)].map((m) => Number(m[1]));
            const visible = new Set([...game.hands[p].map((c) => c.id), game.topCard.id, game.wildCard.id]);
            assert.ok(ids.every((id) => visible.has(id)));
            assert.ok(!ids.some((id) => theirs.includes(id)));
            assert.equal(state.drawn, null);
            assert.equal(state.finishing, null);
            assert.equal(state.results, null);
        }
    });

    it('when the clock runs out the turn is played, and the next one is shorter', () => {
        const game = table(3);
        game.started = true;
        game.timeLeft = 1;
        game.tick();
        assert.deepEqual([game.activePlayerIndex, game.phase, game.hands[0].length], [1, 'draw', 13]);
        assert.equal(game.lastAction.auto, true);
        assert.equal(game.timeLeft, Rummy.TURN_SECONDS);
        // After taking the open card, that card cannot be the one thrown away.
        const taken = game.topCard.id;
        if (game.makeMove(1, { action: 'draw', from: 'open' }).valid) {
            game.timeLeft = 1;
            game.tick();
            assert.notEqual(game.lastAction.card.id, taken);
        }
        game.activePlayerIndex = 2;
        game.switchTurn();
        assert.equal(game.timeLeft, Rummy.IDLE_TURN_SECONDS);
        game.makeMove(0, { action: 'draw', from: 'closed' });
        assert.equal(game.idle[0], false);
    });

    it('has no clock with one person and computers, and none while paused', () => {
        const game = table(3);
        game.started = true;
        game.paused = true;
        game.tick();
        assert.equal(game.timeLeft, Rummy.TURN_SECONDS);
        game.paused = false;
        game.players[1].isBot = game.players[2].isBot = true;
        game.tick();
        assert.equal(game.timeLeft, Rummy.TURN_SECONDS);
        assert.equal(game.getStateForPlayer(0).clock, null);
    });
});

describe('Rummy computer players', () => {
    for (let n = 2; n <= 5; n++) {
        it(`${n} of them finish with a legal hand`, () => {
            for (let seed = 1; seed <= 4; seed++) {
                const levels = Array.from({ length: n }, (_, i) => ['easy', 'normal', 'hard'][(i + seed) % 3]);
                const r = playOut('rummy', levels, seed);
                assert.equal(r.over, true);
                assert.deepEqual(r.rejected, levels.map(() => 0));
                assert.ok(r.slowest < 250, `a move took ${Math.round(r.slowest)} ms`);
                const { groups } = r.game.results[r.winner];
                assertFinished(groups, groups.flatMap((g) => g.cards), r.game.wild);
            }
        });
    }

    it('hard beats easy most of the time', () => {
        const { random } = Math; // deals come from Math.random: pin them so the result is repeatable
        Math.random = seeded(11);
        try {
            let hard = 0;
            for (let seed = 1; seed <= 30; seed++) if (playOut('rummy', ['hard', 'easy'], seed).winner === 0) hard++;
            assert.ok(hard >= 18, `hard won only ${hard}/30`);
        } finally { Math.random = random; }
    });
});
