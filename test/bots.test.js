const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { playOut } = require('./support/play-out');
const { LEVELS } = require('../lib/bot-player');
const STRATEGIES = require('../lib/bots');
const { GAMES } = require('../public/js/catalog.js');

describe('Computer players', () => {
    it('has a strategy for every game in the catalog', () => {
        assert.deepEqual(Object.keys(STRATEGIES).sort(), GAMES.map((g) => g.id).sort());
    });

    for (const { id } of GAMES) {
        it(`${id}: every level finishes a match using only legal moves`, () => {
            for (const level of LEVELS) {
                for (let seed = 1; seed <= 3; seed++) {
                    const r = playOut(id, [level, level], seed);
                    assert.equal(r.over, true, `${level} seed ${seed} never finished`);
                    // Speed Math reports a wrong answer as a rejected move; that is a real way to play.
                    if (id !== 'speedmath') assert.deepEqual(r.rejected, [0, 0], `${level} seed ${seed} made an illegal move`);
                }
            }
        });
    }
});
