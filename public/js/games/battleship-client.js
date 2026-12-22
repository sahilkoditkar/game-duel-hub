function initBattleship(root, ctx) {
    const { h, put, grid, cell, replay } = Kit;
    const N = 10;
    const COLS = 'ABCDEFGHIJ';
    const sea = grid({ rows: N, cols: N, label: 'Enemy waters', cls: 'sea enemy', onpick: (r, c) => ctx.send({ row: r, col: c }) });
    const home = Array.from({ length: N * N }, () => h('i'));
    const fleet = h('div', { class: 'grid sea home', role: 'img', css: { '--rows': N, '--cols': N } }, home);
    const left = h('span');
    const mine = h('span');
    root.append(h('div', { class: 'ships' },
        h('section', { class: 'waters-main' }, h('h2', {}, 'Enemy waters', left), sea.el),
        h('section', { class: 'waters-home' }, h('h2', {}, 'Your fleet', mine), fleet)));
    // Round the ends of each ship so it reads as a hull, not a run of squares.
    const isShip = (g, r, c) => Boolean(g[r]) && (g[r][c] === 1 || g[r][c] === 3);
    const hull = (g, r, c) => (isShip(g, r, c) ? ` ship${isShip(g, r - 1, c) ? ' n' : ''}${isShip(g, r + 1, c) ? ' s' : ''}${isShip(g, r, c - 1) ? ' w' : ''}${isShip(g, r, c + 1) ? ' e' : ''}` : '');
    const MARK = { 2: ' miss', 3: ' hit' };
    return {
        render(state, prev) {
            const live = !state.isGameOver && state.activePlayerIndex === ctx.me;
            const [us, them] = [state.grids[ctx.me], state.grids[ctx.opp]];
            const shot = state.lastShot;
            const fresh = Boolean(prev && shot && JSON.stringify(prev.lastShot) !== JSON.stringify(shot));
            const lastAt = (by, r, c) => shot && shot.by === by && shot.row === r && shot.col === c;
            sea.cells.forEach((el, i) => {
                const r = Math.floor(i / N), c = i % N, v = them[r][c];
                cell(el, {
                    cls: `${MARK[v] || ''}${state.isGameOver ? hull(them, r, c) : ''}${lastAt(ctx.me, r, c) ? ' last' : ''}`.trim() || null,
                    on: live && v !== 2 && v !== 3, label: `${COLS[c]}${r + 1}, ${v === 3 ? 'hit' : v === 2 ? 'miss' : 'not tried'}`
                });
            });
            home.forEach((el, i) => {
                const r = Math.floor(i / N), c = i % N;
                put(el, { class: `${MARK[us[r][c]] || ''}${hull(us, r, c)}${lastAt(ctx.opp, r, c) ? ' last' : ''}`.trim() || null });
            });
            put(left, { text: `${state.afloat[ctx.opp]} of 17 left` });
            put(mine, { text: `${state.afloat[ctx.me]} of 17 left` });
            put(fleet, { 'aria-label': `Your fleet: ${state.afloat[ctx.me]} of 17 squares afloat` });
            if (fresh) {
                ctx.sound(shot.hit ? 'good' : 'place');
                if (shot.hit && shot.by !== ctx.me) { ctx.buzz(50); replay(fleet, 'shake'); }
            }
        },
        status(state) {
            const shot = state.lastShot;
            const where = shot && `${COLS[shot.col]}${shot.row + 1}`;
            if (state.activePlayerIndex === ctx.me) {
                if (!shot) return 'Your turn. Pick a square to fire at';
                return shot.by === ctx.me ? `Hit at ${where}. Fire again` : `They missed at ${where}. Your turn`;
            }
            return shot && shot.by === ctx.opp ? `You were hit at ${where}. They fire again` : shot ? `Missed at ${where}. Their turn` : null;
        },
        summary: (state) => `${ctx.verb(1 - state.winner, 'have', 'has')} no ships left.`
    };
}
