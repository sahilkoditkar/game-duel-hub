const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { playOut } = require('./support/play-out');

describe('Computer player difficulty', () => {
    // Games with more luck in them need more rounds, or a fair result can look like a failure.
    const rounds = { connectfour: 10, reversi: 10, checkers: 10, mancala: 10, gomoku: 40, nim: 40, chomp: 10, battleship: 80, memory: 60 };
    for (const [id, n] of Object.entries(rounds)) {
        it(`${id}: hard beats easy most of the time`, () => {
            let hard = 0;
            for (let seed = 1; seed <= n; seed++) if (playOut(id, ['hard', 'easy'], seed).winner === 0) hard++;
            assert.ok(hard >= n * 0.6, `hard won only ${hard}/${n}`);
        });
    }

    it('hard Tic-Tac-Toe never loses', () => {
        for (let seed = 1; seed <= 15; seed++) assert.notEqual(playOut('tictactoe', ['hard', 'easy'], seed).winner, 1);
    });
});
