const GameManager = require('../../game-manager');
const { BotPlayer } = require('../../lib/bot-player');

const io = { to() { return { emit() {} }; } };

// Small deterministic PRNG so a failure can be replayed.
function seeded(seed) {
    let s = seed;
    return () => {
        s = (s + 0x6d2b79f5) | 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// Drive a match between two bots by hand, without waiting on real clocks.
function playOut(type, levels, seed) {
    const gm = new GameManager(io, { graceMs: 0, readyFallbackMs: 1e6 });
    const random = seeded(seed);
    const bots = levels.map((level) => new BotPlayer(gm, 'R', level, { random }));
    for (const b of bots) b.schedule = () => { b.timer = null; };
    gm.rooms.set('R', {
        players: bots, seats: bots.length, tokens: bots.map((_, i) => `t${i}`), names: bots.map((_, i) => `P${i}`),
        disconnected: bots.map(() => false), graceTimers: bots.map(() => null), ready: bots.map(() => false),
        game: null, type, status: 'ready', scores: bots.map(() => 0), playAgain: bots.map(() => false), usedWords: []
    });
    gm.startGame('R', seed % bots.length);
    const room = gm.rooms.get('R');
    const { game } = room;
    if (room.readyFallback) clearTimeout(room.readyFallback);
    // Real time never passes here, so only this check has to be off.
    if (type === 'typing') game.strict = false;
    if (game.start) game.start();

    let slowest = 0;
    let moves = 0;
    for (let step = 0; step < 6000 && !game.isGameOver; step++) {
        for (const b of bots) {
            if (game.isGameOver) break;
            const active = b.state.activePlayerIndex; // as the bot sees it: null means both may act
            if (active === null || active === b.me) {
                const t = performance.now();
                b.act();
                moves++;
                slowest = Math.max(slowest, performance.now() - t);
            }
        }
        // Move the clocks these games would normally run on.
        if (type === 'memory' && game.gameState.flipped.length === 2) {
            clearTimeout(game.flipTimeout);
            game.gameState.flipped = [];
            game.switchTurn();
            game.emitState();
        }
        if (type === 'trivia' && game.phase === 'reveal') { game.clearAdvance(); game.advance(); }
        if (type === 'blackjack' && game.phase === 'roundOver') { game.clearRoundTimeout(); game.nextRound(); }
        if (type === 'speedmath' && game.phase === 'reveal') { game.clearRevealTimeout(); game.nextRound(); }
        if (type === 'anagram') game.tick();
        if (type === 'wordchain') {
            const { blank } = bots[game.activePlayerIndex].memory;
            if (blank === game.gameState.words.length) { game.isGameOver = true; game.winner = 1 - game.activePlayerIndex; }
        }
    }
    const out = { game, over: game.isGameOver, winner: game.winner, rejected: bots.map((b) => b.rejected), slowest, moves };
    gm.destroyRoom('R');
    return out;
}

module.exports = { playOut };
