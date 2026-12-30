// Works out the best way to lay out a rummy hand. Shared by the rules, the scoring and the
// computer players, so all three always agree on what counts as a finished hand.
//
// A card is { id, rank, suit }. Printed jokers have rank 'JOKER' and no suit. Every card of the
// wild rank is a joker too, but may still stand for itself inside a pure sequence.
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SUITS = ['♠', '♥', '♦', '♣'];
const NUMBER = new Map(RANKS.map((r, i) => [r, i + 1]));

const isJoker = (card, wild) => card.rank === 'JOKER' || card.rank === wild;
function cardPoints(card, wild) {
    if (isJoker(card, wild)) return 0;
    const n = NUMBER.get(card.rank);
    return n === 1 || n > 10 ? 10 : n;
}

// Every way to choose one entry from each list.
const product = (lists) => lists.reduce((all, list) => all.flatMap((head) => list.map((x) => [...head, x])), [[]]);
const maskOf = (slots) => slots.reduce((m, i) => (i === null ? m : m | (1 << i)), 0);

// All useful melds in the hand. slots holds card positions in display order, null for a joker.
// Runs longer than five are left out: they split into shorter ones that count for more.
function findMelds(cards, wild) {
    const jokers = cards.filter((c) => isJoker(c, wild)).length;
    const at = new Map(); // "suit rank" -> positions; the ace is found at 1 and at 14
    cards.forEach((c, i) => {
        if (c.rank === 'JOKER') return;
        const n = NUMBER.get(c.rank);
        for (const spot of n === 1 ? [1, 14] : [n]) {
            const key = `${c.suit}${spot}`;
            at.set(key, [...(at.get(key) || []), i]);
        }
    });
    const melds = [];
    const seen = new Set();
    const add = (kind, slots, top = null) => {
        const mask = maskOf(slots);
        const used = slots.filter((i) => i === null).length;
        // A run is worth at least as much as a set, so one entry per choice of cards will do.
        const key = `${kind === 'pure' ? 'p' : 'x'}${mask}:${used}`;
        if (seen.has(key)) return;
        seen.add(key);
        melds.push({ kind, slots, mask, jokers: used, top });
    };

    for (const suit of SUITS) {
        for (let length = 3; length <= 5; length++) {
            for (let low = 1; low + length <= 15; low++) {
                const spots = Array.from({ length }, (_, k) => at.get(`${suit}${low + k}`) || []);
                const top = low + length - 1;
                if (spots.every((s) => s.length)) for (const slots of product(spots)) add('pure', slots, top);
                if (!jokers) continue;
                const options = spots.map((s, k) => {
                    const plain = s.filter((i) => !isJoker(cards[i], wild));
                    // A joker on the end of a longer run adds nothing: spare jokers fit anywhere.
                    return length > 3 && (k === 0 || k === length - 1) ? plain : [...plain, null];
                });
                for (const slots of product(options)) {
                    const used = slots.filter((i) => i === null).length;
                    if (used && used <= jokers && used < length) add('sequence', slots, top);
                }
            }
        }
    }
    for (const rank of RANKS) {
        if (rank === wild) continue;
        const bySuit = SUITS.map((suit) => [...(at.get(`${suit}${NUMBER.get(rank)}`) || []), undefined]);
        for (const pick of product(bySuit)) {
            const slots = pick.filter((i) => i !== undefined);
            if (slots.length >= 3) add('set', slots);
            else if (slots.length === 2 && jokers) add('set', [...slots, null]);
        }
    }
    return melds;
}

// Cheapest layout. loose(card) prices a card left over, meld(kind, points) a group, and
// end(pure, sequences, jokersLeft) the finished layout, where Infinity forbids it.
function search(cards, wild, melds, { loose, meld = () => 0, end }) {
    const plain = cards.map((c, i) => i).filter((i) => !isJoker(cards[i], wild));
    const wildMask = maskOf(cards.map((c, i) => (isJoker(c, wild) ? i : null)));
    const jokers = cards.length - plain.length;
    const bits = (m) => { let n = 0; for (let x = m; x; x &= x - 1) n++; return n; };
    const starting = new Map(plain.map((i) => [i, []]));
    for (const m of melds) {
        const first = plain.find((i) => m.mask & (1 << i));
        const points = m.slots.reduce((sum, i) => sum + (i === null ? 0 : cardPoints(cards[i], wild)), 0);
        starting.get(first).push({ ...m, price: meld(m.kind, points), wilds: bits(m.mask & wildMask) });
    }
    const memo = new Map();
    function best(done, used, pure, sequences) {
        const key = done | (used << 14) | (pure << 18) | (sequences << 19);
        const known = memo.get(key);
        if (known) return known;
        const next = plain.find((i) => !(done & (1 << i)));
        const spare = jokers - bits(done & wildMask) - used;
        let result;
        if (next === undefined) {
            result = { cost: end(Boolean(pure), sequences, spare), step: null };
        } else {
            const rest = best(done | (1 << next), used, pure, sequences);
            result = { cost: loose(cards[next]) + rest.cost, step: next, rest };
            for (const m of starting.get(next)) {
                if (m.mask & done || m.jokers + m.wilds > spare) continue;
                const run = m.kind !== 'set';
                const after = best(done | m.mask, used + m.jokers, pure || m.kind === 'pure' ? 1 : 0, Math.min(2, sequences + (run ? 1 : 0)));
                const cost = m.price + after.cost;
                if (cost < result.cost) result = { cost, step: m, rest: after };
            }
        }
        memo.set(key, result);
        return result;
    }
    const top = best(0, 0, 0, 0);
    if (top.cost === Infinity) return null;
    const groups = [];
    const left = [];
    for (let node = top; node.step !== null; node = node.rest) {
        if (typeof node.step === 'number') left.push(cards[node.step]); else groups.push(node.step);
    }
    // Hand real jokers to the gaps; printed ones first, whatever is left over is spare.
    const taken = groups.reduce((m, g) => m | g.mask, 0);
    const pool = cards.filter((c, i) => isJoker(c, wild) && !(taken & (1 << i))).sort((a, b) => (b.rank === 'JOKER') - (a.rank === 'JOKER'));
    return {
        cost: top.cost,
        groups: groups.map((g) => ({ kind: g.kind, top: g.top, cards: g.slots.map((i) => (i === null ? pool.shift() : cards[i])) })),
        loose: left,
        spare: pool
    };
}

const ORDER = { pure: 0, sequence: 1, set: 2 };
const total = (cards, wild) => cards.reduce((sum, c) => sum + cardPoints(c, wild), 0);
const finished = (pure, sequences) => (pure && sequences >= 2 ? 0 : Infinity);

// A finished hand: every card in a run or a set, two runs, one of them without a joker.
// Returns the groups, or null.
function completeHand(cards, wild, melds = findMelds(cards, wild)) {
    const found = search(cards, wild, melds, { loose: () => Infinity, end: finished });
    if (!found) return null;
    const groups = found.groups.sort((a, b) => ORDER[a.kind] - ORDER[b.kind]);
    if (found.spare.length) {
        // Spare jokers extend the second run, which does not have to be pure.
        const run = groups.filter((g) => g.kind !== 'set')[1];
        const above = Math.min(found.spare.length, 14 - run.top);
        run.cards = [...found.spare.slice(above), ...run.cards, ...found.spare.slice(0, above)];
        run.kind = 'sequence';
    }
    return groups.map(({ kind, cards: list }) => ({ kind, cards: list }));
}

// The layout that costs least if someone else finishes now, with its price in points.
// Until there is a pure run every card counts; until there are two runs only the pure one is safe.
const MAX_POINTS = 80;
function arrange(cards, wild) {
    const melds = findMelds(cards, wild);
    const loose = (c) => cardPoints(c, wild);
    const all = total(cards, wild);
    const two = search(cards, wild, melds, { loose, end: finished });
    const one = search(cards, wild, melds, {
        loose: (c) => loose(c) * 1001,
        meld: (kind, points) => (kind === 'pure' ? 0 : points * 1000),
        end: (pure, sequences) => (pure && sequences === 1 ? 0 : Infinity)
    });
    const none = search(cards, wild, melds, { loose, end: () => 0 });
    const candidates = [
        two && { layout: two, points: two.cost },
        one && { layout: one, points: Math.floor(one.cost / 1000) },
        { layout: none, points: all }
    ].filter(Boolean);
    const { layout, points } = candidates.reduce((a, b) => (b.points < a.points ? b : a));
    const groups = layout.groups.sort((a, b) => ORDER[a.kind] - ORDER[b.kind]).map(({ kind, cards: list }) => ({ kind, cards: list }));
    for (const suit of SUITS) {
        const list = layout.loose.filter((c) => c.suit === suit).sort((a, b) => NUMBER.get(a.rank) - NUMBER.get(b.rank));
        if (list.length) groups.push({ kind: 'loose', cards: list });
    }
    if (layout.spare.length) groups.push({ kind: 'jokers', cards: layout.spare });
    return { groups, points: Math.min(MAX_POINTS, points) };
}

module.exports = { RANKS, SUITS, NUMBER, MAX_POINTS, isJoker, cardPoints, findMelds, search, completeHand, arrange };
