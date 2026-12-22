function initReversi(root, ctx) {
    const { h, put, grid, cell } = Kit;
    const N = 8;
    const board = grid({ rows: N, cols: N, label: 'Reversi board', cls: 'reversi sq', onpick: (r, c) => ctx.send({ row: r, col: c }) });
    root.append(board.el);
    const count = (state) => [0, 1].map((p) => state.board.flat().filter((v) => v === p).length);
    return {
        render(state, prev) {
            const live = !state.isGameOver && state.activePlayerIndex === ctx.me;
            const valid = new Set(state.validMoves.map(([r, c]) => r * N + c));
            const { lastMove } = state;
            const moved = prev && JSON.stringify(prev.lastMove) !== JSON.stringify(lastMove);
            if (moved) ctx.sound('place');
            board.cells.forEach((el, i) => {
                const r = Math.floor(i / N), c = i % N;
                const who = state.board[r][c];
                if (who !== null) {
                    // One disc per square with a face for each player, so a capture really turns over.
                    if (!el.firstChild) el.append(h('span', { class: 'disc' }, h('i', { class: 'piece p0' }), h('i', { class: 'piece p1' })));
                    const wait = moved ? Math.max(Math.abs(r - lastMove.row), Math.abs(c - lastMove.col)) * 60 : 0;
                    put(el.firstChild, { class: `disc side${who}`, css: { '--wait': `${wait}ms` } });
                }
                cell(el, {
                    cls: [live && valid.has(i) && 'can', lastMove && lastMove.row === r && lastMove.col === c && 'last'].filter(Boolean).join(' ') || null,
                    on: live && valid.has(i), label: `Row ${r + 1}, column ${c + 1}, ${who === null ? (valid.has(i) ? 'you can play here' : 'empty') : ctx.who(who)}`
                });
            });
        },
        status(state) {
            const last = state.lastMove;
            if (last && last.player === state.activePlayerIndex) {
                return last.player === ctx.me ? `${ctx.name(ctx.opp)} has no move. Go again` : `You have no move. ${ctx.name(ctx.opp)} goes again`;
            }
            return null;
        },
        tally: (state) => ({ values: count(state), label: 'discs' }),
        summary: (state) => { const n = count(state); return `${Kit.plural(n[ctx.me], 'disc')} to ${n[ctx.opp]}.`; }
    };
}
