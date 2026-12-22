function initChomp(root, ctx) {
    const { h, put, grid, cell, art } = Kit;
    const R = 4, C = 7;
    const touch = Kit.touchOnly();
    let state = null;
    let aim = null;
    const bar = grid({ rows: R, cols: C, label: 'Chocolate bar', cls: 'chomp', onpick: (r, c) => { if (touch) { preview(r, c); } else { ctx.send({ row: r, col: c }); preview(null); } } });
    bar.cells[0].append(art('<path d="M12 3c-5 0-8 3.300-8 7.500 0 2.700 1.300 4.300 3 5.300V19h10v-3.200c1.700-1 3-2.600 3-5.300C20 6.300 17 3 12 3z" fill="#fff"/><circle cx="9" cy="11" r="1.900" fill="#157A52"/><circle cx="15" cy="11" r="1.900" fill="#157A52"/>', 'skull', '0 0 24 24'));
    const bite = h('button', { type: 'button', class: 'button primary', onclick: () => { if (aim) { ctx.send({ row: aim[0], col: aim[1] }); preview(null); } } });
    root.append(h('div', { class: `chomp-wrap${touch ? ' with-bar' : ''}` }, bar.el, touch && h('div', { class: 'bar-row' }, bite)));
    const size = () => { let n = 0; if (aim) for (let r = aim[0]; r < R; r++) for (let c = aim[1]; c < C; c++) if (state.grid[r][c]) n++; return n; };
    function preview(r, c) {
        aim = r === null || !ctx.canAct() || !state.grid[r][c] ? null : [r, c];
        bar.cells.forEach((el, i) => el.classList.toggle('bite', Boolean(aim) && Math.floor(i / C) >= aim[0] && i % C >= aim[1]));
        put(bite, { text: aim ? `Bite off ${Kit.plural(size(), 'square')}` : 'Tap where to bite', disabled: !aim });
    }
    if (!touch) {
        bar.cells.forEach((el, i) => ['pointerenter', 'focus'].forEach((e) => el.addEventListener(e, () => state && (e !== 'focus' || el.matches(':focus-visible')) && preview(Math.floor(i / C), i % C))));
        bar.el.addEventListener('pointerleave', () => preview(null));
    }
    return {
        render(next, prev) {
            state = next;
            const live = !state.isGameOver && state.activePlayerIndex === ctx.me;
            if (prev && prev.remaining !== state.remaining) ctx.sound('place');
            bar.cells.forEach((el, i) => {
                const r = Math.floor(i / C), c = i % C;
                const there = state.grid[r][c];
                cell(el, { cls: `${there ? '' : 'eaten'}${i ? '' : ' poison'}`.trim() || null, on: live && there, label: `Row ${r + 1}, column ${c + 1}, ${there ? (i ? 'chocolate' : 'poison') : 'eaten'}` });
            });
            preview(null);
        },
        status: (st) => (st.activePlayerIndex === ctx.me ? (st.remaining === 1 ? 'Only the poison is left' : 'Your turn. Take a bite') : null),
        summary: (st) => `${ctx.verb(1 - st.winner, 'ate', 'ate')} the poison.`
    };
}
