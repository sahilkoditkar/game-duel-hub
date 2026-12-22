function initSim(root, ctx) {
    const { h, s, put } = Kit;
    const P = Array.from({ length: 6 }, (_, i) => { const a = (i * 60 - 90) * Math.PI / 180; return [100 + 80 * Math.cos(a), 100 + 80 * Math.sin(a)]; });
    let state = null;
    let picked = null;
    const lines = [];
    for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) {
        const at = { x1: P[a][0], y1: P[a][1], x2: P[b][0], y2: P[b][1] };
        const seen = s('line', { ...at, class: 'edge' });
        const hit = s('line', { ...at, class: 'hit' });
        hit.addEventListener('click', () => play(a, b));
        lines.push({ a, b, seen, hit });
    }
    const triangle = s('polygon', { class: 'triangle', points: '' });
    const drawing = s('svg', { viewBox: '0 0 200 200', 'aria-hidden': 'true' }, triangle, lines.map((l) => l.seen), lines.map((l) => l.hit));
    const dots = P.map(([x, y], i) => h('button', { type: 'button', class: 'sim-dot', css: { left: `${x / 2}%`, top: `${y / 2}%` }, onclick: () => tap(i) }));
    root.append(h('div', { class: 'sim sq', role: 'group', 'aria-label': 'Six dots. Pick two to draw a line.', 'data-nav': 'dots' }, drawing, dots));

    const free = (a, b) => a !== b && state.matrix[a][b] === null;
    function play(a, b) {
        if (!ctx.canAct() || !free(a, b)) return;
        picked = null;
        ctx.send({ a, b });
    }
    function tap(i) {
        if (!ctx.canAct()) return;
        if (picked !== null && free(picked, i)) return play(picked, i);
        picked = picked === i ? null : i;
        ctx.sound('tap');
        draw();
    }
    function draw() {
        const live = !state.isGameOver && state.activePlayerIndex === ctx.me;
        for (const l of lines) {
            const who = state.matrix[l.a][l.b];
            const last = state.lastMove && state.lastMove.a === l.a && state.lastMove.b === l.b;
            const mine = state.matrix[l.a].some((w, c) => w === ctx.me && state.matrix[l.b][c] === ctx.me);
            const offer = live && who === null && picked !== null && (picked === l.a || picked === l.b);
            put(l.seen, { class: `edge${who === null ? '' : ` c${who}`}${last ? ' last' : ''}${offer ? (mine ? ' offer risky' : ' offer') : ''}` });
            put(l.hit, { class: `hit${live && who === null ? ' can' : ''}` });
        }
        dots.forEach((el, i) => put(el, {
            class: `sim-dot${picked === i ? ' picked' : ''}${live && picked !== null && picked !== i && free(picked, i) ? ' can' : ''}`,
            'aria-pressed': String(picked === i),
            'aria-label': `Dot ${i + 1}. ${state.matrix[i].map((w, j) => (w === null ? null : `${ctx.who(w)} to dot ${j + 1}`)).filter(Boolean).join(', ') || 'No lines yet'}`,
            'aria-disabled': live ? null : 'true'
        }));
    }
    return {
        render(next, prev) {
            state = next;
            if (!state.isGameOver && state.activePlayerIndex !== ctx.me) picked = null;
            if (prev && prev.edgesLeft !== state.edgesLeft) ctx.sound('place');
            if (state.losingTriangle) put(triangle, { points: state.losingTriangle.map((i) => P[i].join(',')).join(' ') });
            draw();
        },
        status: (st) => (st.activePlayerIndex === ctx.me ? (picked === null ? 'Your turn. Pick two dots to join' : 'Now pick the second dot') : null),
        summary: (st) => (st.winner === 'draw' ? 'No triangles.' : `${ctx.verb(1 - st.winner, 'closed', 'closed')} a triangle.`)
    };
}
