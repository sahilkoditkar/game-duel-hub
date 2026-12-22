function initConnectFour(root, ctx) {
    const { h, put, grid } = Kit;
    const ROWS = 6, COLS = 7;
    const slots = Array.from({ length: ROWS * COLS }, () => h('div', { class: 'slot' }));
    const columns = grid({ rows: 1, cols: COLS, label: 'Connect Four columns', cls: 'c4-cols', onpick: (_, c) => ctx.send({ col: c }) });
    const aim = h('span', { class: `piece p${ctx.me}`, 'aria-hidden': 'true' });
    const lane = h('div', { class: 'c4-lane' }, aim);
    root.append(h('div', { class: 'c4' }, lane, h('div', { class: 'c4-frame' }, slots, columns.el)));

    // The waiting disc hangs over whichever column you point at.
    const point = (i) => put(lane, { css: { '--at': i } });
    point(3);
    columns.cells.forEach((el, i) => ['pointerenter', 'focus'].forEach((e) => el.addEventListener(e, () => point(i))));

    function winning(b, last) {
        if (!last) return [];
        const at = (r, c) => (b[r] ? b[r][c] : undefined);
        for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
            const run = [[last.row, last.col]];
            for (const sign of [1, -1]) {
                for (let k = 1; at(last.row + dr * k * sign, last.col + dc * k * sign) === b[last.row][last.col]; k++) run.push([last.row + dr * k * sign, last.col + dc * k * sign]);
            }
            if (run.length >= 4) return run.map(([r, c]) => r * COLS + c);
        }
        return [];
    }

    return {
        render(state) {
            const { board, symbols, lastMove } = state;
            const live = !state.isGameOver && state.activePlayerIndex === ctx.me;
            const line = state.isGameOver ? winning(board, lastMove) : [];
            slots.forEach((slot, i) => {
                const r = Math.floor(i / COLS), c = i % COLS;
                const symbol = board[r][c];
                const last = Boolean(lastMove && lastMove.row === r && lastMove.col === c);
                if (symbol && !slot.firstChild) {
                    const fall = last && !Kit.calm();
                    slot.append(h('span', { class: `piece p${symbols.indexOf(symbol)}${fall ? ' fall' : ''}`, css: { '--drop': r + 1.2 } }));
                    if (last) ctx.later(() => ctx.sound('place'), fall ? 230 + r * 28 : 0);
                }
                put(slot, { class: `slot${line.includes(i) ? ' win' : ''}${last ? ' last' : ''}` });
            });
            columns.cells.forEach((el, c) => {
                const free = board.filter((row) => row[c] === null).length;
                Kit.cell(el, { on: live && free > 0, label: `Column ${c + 1}, ${free ? Kit.plural(free, 'free slot') : 'full'}` });
            });
            put(lane, { class: `c4-lane${live ? ' live' : ''}` });
        },
        status: (state) => (state.activePlayerIndex === ctx.me ? 'Your turn. Pick a column' : null),
        summary: (state) => (state.winner === 'draw' ? 'Every slot is full.' : 'Four in a line.')
    };
}
