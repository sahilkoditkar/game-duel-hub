// Rummy: price every hand by how far it is from finished, then make the cheapest move.
const { NUMBER, isJoker, cardPoints, findMelds, search } = require('../melds');

// How much a leftover card is helped by its best partner among the other leftovers.
function promise(card, loose) {
    let best = 0;
    const n = NUMBER.get(card.rank);
    for (const other of loose) {
        if (other === card) continue;
        const m = NUMBER.get(other.rank);
        if (other.suit === card.suit) {
            const gap = Math.min(Math.abs(n - m), n === 1 ? 14 - m : 99, m === 1 ? 14 - n : 99);
            if (gap === 1) best = Math.max(best, 5);
            else if (gap === 2) best = Math.max(best, 3);
        } else if (n === m) best = Math.max(best, 3);
    }
    return best;
}

function price(cards, wild) {
    const { cost, loose } = search(cards, wild, findMelds(cards, wild), {
        loose: (c) => 10 + cardPoints(c, wild) * 0.25,
        end: (pure, runs, spare) => (pure ? 0 : 24) + (runs >= 2 ? 0 : 11) - spare * 7
    });
    return cost - loose.reduce((sum, c) => sum + promise(c, loose), 0);
}

// The best card to throw from a 14-card hand, and what the hand is then worth.
function bestThrow(cards, wild, keep, noise = () => 0) {
    let best = null;
    for (const card of cards) {
        if (card.id === keep) continue;
        const cost = price(cards.filter((c) => c !== card), wild) + (isJoker(card, wild) ? 60 : 0) + noise();
        if (!best || cost < best.cost) best = { card, cost };
    }
    return best;
}

module.exports = {
    delay: (s, bot) => (s.phase === 'draw' ? 900 : 1100) + bot.random() * 900,
    key: (s) => `${s.activePlayerIndex}${s.phase}`,
    move(s, bot) {
        const hand = s.groups.flatMap((g) => g.cards);
        if (s.phase === 'draw') {
            // Beginners mostly forget the open pile.
            const looks = s.canTakeOpen && bot.chance(bot.byLevel(0.35, 0.9, 1));
            const gain = looks ? price(hand, s.wild) - bestThrow([...hand, s.topCard], s.wild, s.topCard.id).cost : 0;
            return { action: 'draw', from: gain > bot.byLevel(12, 8, 6) ? 'open' : 'closed' };
        }
        if (s.finishing !== null) return { action: 'declare', card: s.finishing };
        const slip = bot.byLevel(45, 14, 0);
        const keep = s.drawn.from === 'open' ? s.drawn.id : null;
        return { action: 'discard', card: bestThrow(hand, s.wild, keep, () => bot.random() * slip).card.id };
    }
};
