const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { playOut } = require('./support/play-out');

describe('Computer player difficulty', () => {
    for (const id of ['connectfour', 'reversi', 'checkers', 'mancala', 'gomoku', 'nim', 'chomp', 'battleship', 'memory']) {
        it(`${id}: hard beats easy most of the time`, () => {
            let hard = 0;
            for (let seed = 1; seed <= 10; seed++) if (playOut(id, ['hard', 'easy'], seed).winner === 0) hard++;
            assert.ok(hard >= 7, `hard won only ${hard}/10`);
        });
    }

    it('hard Tic-Tac-Toe never loses', () => {
        for (let seed = 1; seed <= 15; seed++) assert.notEqual(playOut('tictactoe', ['hard', 'easy'], seed).winner, 1);
    });
});
