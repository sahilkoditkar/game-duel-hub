function initTicTacToe(root, ctx) {
    const { h, s, grid, cell } = Kit;
    const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
    const NAMES = ['top left', 'top middle', 'top right', 'middle left', 'centre', 'middle right', 'bottom left', 'bottom middle', 'bottom right'];
    const board = grid({ rows: 3, cols: 3, label: 'Tic-Tac-Toe board', cls: 'ttt sq', onpick: (r, c, i) => ctx.send({ index: i }) });
    root.append(board.el);
    const mark = (symbol) => s('svg', { viewBox: '0 0 40 40', class: `mark ${symbol === 'X' ? 'c0' : 'c1'}`, 'aria-hidden': 'true' },
        symbol === 'X' ? s('path', { d: 'M10 10l20 20M30 10L10 30', pathLength: 1 }) : s('circle', { cx: 20, cy: 20, r: 11, pathLength: 1 }));
    return {
        render(state) {
            const { board: cells, symbols } = state.gameState;
            const line = LINES.find(([a, b, c]) => cells[a] && cells[a] === cells[b] && cells[a] === cells[c]) || [];
            const live = !state.isGameOver && state.activePlayerIndex === ctx.me;
            board.cells.forEach((el, i) => {
                const symbol = cells[i];
                if (symbol && !el.firstChild) {
                    el.append(mark(symbol));
                    ctx.sound('place');
                }
                cell(el, {
                    cls: line.includes(i) ? 'win' : line.length ? 'dim' : null, on: live && !symbol,
                    label: `${NAMES[i]}, ${symbol ? ctx.who(symbols.indexOf(symbol)) : 'empty'}`
                });
            });
        },
        status: (state) => (state.activePlayerIndex === ctx.me ? `Your turn. You are ${state.gameState.symbols[ctx.me]}` : null),
        summary: (state) => (state.winner === 'draw' ? 'The board is full with no line of three.' : 'Three in a row.')
    };
}
