function initBingo(root, ctx) {
    const { h, put, grid, cell } = Kit;
    let card = null;
    const board = grid({ rows: 5, cols: 5, label: 'Your bingo card', cls: 'bingo sq', onpick: (r, c) => ctx.send({ number: card[r][c] }) });
    const heads = [ctx.me, ctx.opp].map((p) => { const letters = 'BINGO'.split('').map((ch) => h('b', { text: ch })); return { p, letters, el: h('div', { class: `bingo-word c${p}`, role: 'img' }, h('span', { text: ctx.who(p) }), letters) }; });
    root.append(h('div', { class: 'bingo-wrap' }, h('div', { class: 'bingo-heads' }, heads.map((x) => x.el)), board.el));
    const LINES = [...Array(5).keys()].flatMap((i) => [[0, 1, 2, 3, 4].map((k) => i * 5 + k), [0, 1, 2, 3, 4].map((k) => k * 5 + i)]).concat([[0, 6, 12, 18, 24], [4, 8, 12, 16, 20]]);
    return {
        render(state, prev) {
            card = state.boards[ctx.me];
            const called = state.selectedNumbers;
            const flat = card.flat();
            const live = !state.isGameOver && state.activePlayerIndex === ctx.me;
            const done = new Set(LINES.filter((line) => line.every((i) => called.includes(flat[i]))).flat());
            const last = called[called.length - 1];
            board.cells.forEach((el, i) => {
                const n = flat[i];
                const hit = called.includes(n);
                if (!el.firstChild) el.append(h('span', { text: n }));
                cell(el, { cls: [hit && 'hit', done.has(i) && 'line', n === last && 'last'].filter(Boolean).join(' ') || null, on: live && !hit, label: `${n}${hit ? ', called' : ''}` });
            });
            for (const x of heads) {
                x.letters.forEach((el, i) => put(el, { class: i < state.scores[x.p] ? 'on' : null }));
                put(x.el, { 'aria-label': `${ctx.who(x.p)}: ${Kit.plural(Math.min(5, state.scores[x.p]), 'line')} of five` });
            }
            if (prev && prev.selectedNumbers.length !== called.length) ctx.sound(state.scores[ctx.me] > prev.scores[ctx.me] ? 'good' : 'place');
        },
        status(state) {
            const last = state.selectedNumbers[state.selectedNumbers.length - 1];
            if (state.activePlayerIndex !== ctx.me) return null;
            return last ? `${ctx.name(ctx.opp)} called ${last}. Your turn` : 'Your turn. Call a number';
        },
        tally: (state) => ({ values: state.scores.map((n) => Math.min(5, n)), label: 'lines' }),
        summary: (state) => (state.winner === 'draw' ? 'You both reached five lines on the same number.' : `${Kit.plural(state.scores[ctx.me], 'line')} to ${state.scores[ctx.opp]}.`)
    };
}
