function initUltimateTtt(root, ctx) {
    const { h, s, put, cell } = Kit;
    const PLACES = ['top left', 'top', 'top right', 'left', 'centre', 'right', 'bottom left', 'bottom', 'bottom right'];
    const mark = (who) => s('svg', { viewBox: '0 0 40 40', class: `mark c${who}`, 'aria-hidden': 'true' },
        who === 0 ? s('path', { d: 'M9 9l22 22M31 9L9 31', pathLength: 1 }) : s('circle', { cx: 20, cy: 20, r: 12, pathLength: 1 }));
    const boards = PLACES.map((place, b) => {
        const cells = PLACES.map((_, c) => h('button', { type: 'button', tabindex: b + c === 0 ? 0 : -1 }));
        const el = h('div', { class: 'mini', role: 'group', 'aria-label': `${place} board` }, cells);
        cells.forEach((button, c) => button.addEventListener('click', () => {
            if (button.getAttribute('aria-disabled') !== 'true') ctx.send({ board: b, cell: c });
        }));
        return { el, cells, won: null };
    });
    root.append(h('div', { class: 'uttt sq', role: 'group', 'aria-label': 'Ultimate Tic-Tac-Toe board', 'data-nav': 'grid' }, boards.map((b) => b.el)));
    const open = (state, b) => state.boardWinners[b] === null && (state.nextBoard === null || state.nextBoard === b);

    return {
        render(state, prev) {
            const live = !state.isGameOver && state.activePlayerIndex === ctx.me;
            if (prev && JSON.stringify(prev.lastMove) !== JSON.stringify(state.lastMove)) ctx.sound('place');
            boards.forEach((board, b) => {
                const winner = state.boardWinners[b];
                put(board.el, { class: `mini${!state.isGameOver && open(state, b) ? ` open by${state.activePlayerIndex}` : ''}${winner === null ? '' : winner === 'draw' ? ' tied' : ` won c${winner}`}` });
                if (winner !== null && winner !== 'draw' && !board.won) {
                    board.won = mark(winner);
                    board.won.classList.add('big');
                    board.el.append(board.won);
                }
                board.cells.forEach((el, c) => {
                    const who = state.boards[b][c];
                    if (who !== null && !el.firstChild) el.append(mark(who));
                    const last = state.lastMove && state.lastMove.board === b && state.lastMove.cell === c;
                    cell(el, { cls: last ? 'last' : null, on: live && who === null && open(state, b), label: `${PLACES[b]} board, ${PLACES[c]}, ${who === null ? 'empty' : ctx.who(who)}` });
                });
            });
        },
        status(state) {
            if (state.activePlayerIndex !== ctx.me) return null;
            return state.nextBoard === null ? 'Your turn. Play in any open board' : `Your turn. Play in the ${PLACES[state.nextBoard]} board`;
        },
        tally: (state) => ({ values: [0, 1].map((p) => state.boardWinners.filter((w) => w === p).length), label: 'boards won' }),
        summary: (state) => (state.winner === 'draw' ? 'No three boards in a line.' : 'Three small boards in a line.')
    };
}
