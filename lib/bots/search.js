// Iterative-deepening alpha-beta over small immutable positions, bounded by a node budget so a
// "hard" bot costs the server a few milliseconds, never an unbounded search.
//
// rules: { turn(p), moves(p), play(p, move), winner(p), score(p, me) }
//   winner -> 0 | 1 | 'draw' | null

const WIN = 1e6;

function search(rules, root, { nodes, depth: maxDepth = 12 }) {
    const me = rules.turn(root);
    let budget = nodes;

    const value = (p, depth, alpha, beta) => {
        if (--budget < 0) throw search.OUT;
        const w = rules.winner(p);
        if (w !== null) return w === 'draw' ? 0 : (w === me ? WIN + depth : -WIN - depth);
        if (depth === 0) return rules.score(p, me);
        const maximize = rules.turn(p) === me;
        let best = maximize ? -Infinity : Infinity;
        for (const move of rules.moves(p)) {
            const v = value(rules.play(p, move), depth - 1, alpha, beta);
            if (maximize) {
                if (v > best) best = v;
                if (best > alpha) alpha = best;
            } else {
                if (v < best) best = v;
                if (best < beta) beta = best;
            }
            if (alpha >= beta) break;
        }
        return best;
    };

    let ranked = rules.moves(root).map((move) => ({ move, v: 0 }));
    if (ranked.length < 2) return ranked;
    try {
        for (let depth = 1; depth <= maxDepth; depth++) {
            // Full window per root move keeps every score exact, so easier bots can pick a near miss.
            const next = ranked.map(({ move }) => ({ move, v: value(rules.play(root, move), depth - 1, -Infinity, Infinity) }));
            ranked = next.sort((a, b) => b.v - a.v);
            if (Math.abs(ranked[0].v) >= WIN) break;
        }
    } catch (err) {
        if (err !== search.OUT) throw err;
    }
    return ranked;
}
search.OUT = new Error('search budget spent');

// Strong players take the best move; weaker ones look less far and sometimes pick at random.
function choose(rules, position, bot, { nodes = [60, 700, 5000], depth = [1, 3, 12], blunder = [0.35, 0.08, 0] } = {}) {
    const all = rules.moves(position);
    if (!all.length) return null;
    if (bot.chance(bot.byLevel(...blunder))) return bot.pick(all);
    const ranked = search(rules, position, { nodes: bot.byLevel(...nodes), depth: bot.byLevel(...depth) });
    const top = ranked.filter((r) => r.v === ranked[0].v);
    return bot.pick(top).move;
}

module.exports = { search, choose };
