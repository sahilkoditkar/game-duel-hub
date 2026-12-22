function initDotsAndBoxes(root, ctx) {
    const { h, put, cell } = Kit;
    const N = 3;
    const lines = [];
    const boxes = [];
    const parts = [];
    // A 7 by 7 lattice: dots, then lines, then the boxes they close.
    for (let y = 0; y <= N * 2; y++) {
        for (let x = 0; x <= N * 2; x++) {
            const row = Math.floor(y / 2), col = Math.floor(x / 2);
            if (y % 2 === 0 && x % 2 === 0) parts.push(h('i', { class: 'dot' }));
            else if (y % 2 && x % 2) {
                const el = h('div', { class: 'box' });
                boxes.push({ el, row, col });
                parts.push(el);
            } else {
                const type = y % 2 === 0 ? 'h' : 'v';
                const el = h('button', { type: 'button', class: type, tabindex: lines.length ? -1 : 0 }, h('i'));
                el.addEventListener('click', () => { if (el.getAttribute('aria-disabled') !== 'true') ctx.send({ type, row, col }); });
                lines.push({ el, type, row, col });
                parts.push(el);
            }
        }
    }
    root.append(h('div', { class: 'dab sq', role: 'group', 'aria-label': 'Dots and Boxes board', 'data-nav': 'grid' }, parts));
    const owner = (state, l) => state[l.type === 'h' ? 'hLines' : 'vLines'][l.row][l.col];
    return {
        render(state, prev) {
            const live = !state.isGameOver && state.activePlayerIndex === ctx.me;
            for (const l of lines) {
                const who = owner(state, l);
                const fresh = prev && who !== null && owner(prev, l) === null;
                if (fresh) ctx.sound('place');
                cell(l.el, {
                    cls: `${l.type}${who === null ? '' : ` taken c${who}`}${fresh ? ' last' : ''}`, on: live && who === null,
                    label: `${l.type === 'h' ? 'Horizontal' : 'Vertical'} line, row ${l.row + 1}, column ${l.col + 1}, ${who === null ? 'free' : ctx.who(who)}`
                });
            }
            for (const b of boxes) {
                const who = state.boxes[b.row][b.col];
                if (who !== null && !b.el.firstChild) {
                    b.el.append(h('span', { class: `piece p${who}` }));
                    if (prev) ctx.sound('good');
                }
                put(b.el, { class: who === null ? 'box' : `box c${who}` });
            }
        },
        status(state) {
            const n = state.scores[0] + state.scores[1];
            return state.activePlayerIndex === ctx.me ? (n ? `Your turn. ${Kit.plural(9 - n, 'box', 'boxes')} left` : 'Your turn. Draw a line') : null;
        },
        tally: (state) => ({ values: state.scores, label: 'boxes' }),
        summary: (state) => `${Kit.plural(state.scores[ctx.me], 'box', 'boxes')} to ${state.scores[ctx.opp]}.`
    };
}
