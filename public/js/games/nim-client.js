function initNim(root, ctx) {
    const { h, put } = Kit;
    const START = [1, 3, 5, 7];
    let state = null;
    let pick = null; // { row, count }
    const rows = START.map((n, row) => Array.from({ length: n }, (_, i) => h('button', { type: 'button', onclick: () => {
        if (!ctx.canAct() || i >= state.rows[row]) return;
        const count = state.rows[row] - i;
        pick = pick && pick.row === row && pick.count === count ? null : { row, count };
        ctx.sound('tap');
        draw();
    } }, h('i'))));
    const take = h('button', { type: 'button', class: 'button primary', onclick: () => { if (pick) { ctx.send(pick); pick = null; draw(); } } });
    root.append(h('div', { class: 'nim' }, h('div', { class: 'nim-rows', 'data-nav': 'stones' }, rows.map((r, i) => h('div', { class: 'nim-row', role: 'group', 'aria-label': `Row ${i + 1}` }, r))), h('div', { class: 'bar-row' }, take)));
    function draw() {
        const live = !state.isGameOver && state.activePlayerIndex === ctx.me;
        rows.forEach((stones, row) => stones.forEach((el, i) => {
            const left = state.rows[row];
            const chosen = pick && pick.row === row && i >= left - pick.count && i < left;
            put(el, {
                class: i >= left ? 'gone' : chosen ? `chosen c${ctx.me}` : live ? 'can' : null, disabled: i >= left,
                'aria-disabled': live ? null : 'true', 'aria-pressed': String(Boolean(chosen)), 'aria-label': `Take ${left - i} from row ${row + 1}`
            });
        }));
        put(take, { text: pick ? `Take ${Kit.plural(pick.count, 'stone')}` : 'Pick stones to take', disabled: !live || !pick });
    }
    return {
        render(next, prev) {
            state = next;
            if (prev && String(prev.rows) !== String(state.rows)) ctx.sound('place');
            if (state.activePlayerIndex !== ctx.me || state.isGameOver) pick = null;
            draw();
        },
        status(st) {
            const n = st.rows.reduce((a, b) => a + b, 0);
            return st.activePlayerIndex === ctx.me ? `Your turn. ${Kit.plural(n, 'stone')} left` : null;
        },
        summary: (st) => `${ctx.verb(1 - st.winner, 'took', 'took')} the last stone.`
    };
}
