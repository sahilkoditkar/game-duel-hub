function initSnakes(root, ctx) {
    const { h, s, put, die } = Kit;
    let state = null;
    let moving = 0;
    // Square n to board position in percent: rows run back and forth from the bottom left.
    const at = (n) => {
        if (n <= 0) return [5, 95];
        const row = Math.floor((n - 1) / 10), k = (n - 1) % 10;
        return [(row % 2 ? 9 - k : k) * 10 + 5, 95 - row * 10];
    };
    const drawing = s('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true' });
    const pawns = [0, 1].map((p) => h('span', { class: `piece pawn p${p}` }));
    const dice = die(`c${ctx.me}`);
    const roll = h('button', { type: 'button', class: 'button primary big', onclick: () => ctx.send({ action: 'roll' }) }, 'Roll');
    root.append(h('div', { class: 'snakes' }, h('div', { class: 'snakes-board', role: 'img', 'aria-label': 'Snakes and Ladders board' }, drawing, pawns), h('div', { class: 'roll-row' }, dice.el, roll)));
    ctx.onkey((key) => { if ((key === ' ' || key === 'R') && !roll.disabled) { roll.click(); return true; } return false; });

    function paint() {
        for (let n = 1; n <= 100; n++) {
            const [x, y] = at(n);
            const odd = Math.round((x + y) / 10) % 2;
            drawing.append(s('rect', { x: x - 5, y: y - 5, width: 10, height: 10, class: n === 100 ? 'goal' : odd ? 'odd' : 'even' }), s('text', { x: x - 4.2, y: y - 2, class: 'num' }, n));
        }
        for (const [a, b] of Object.entries(state.ladders)) {
            const [x1, y1] = at(Number(a)), [x2, y2] = at(b);
            const len = Math.hypot(x2 - x1, y2 - y1);
            const nx = ((y2 - y1) / len) * 1.7, ny = (-(x2 - x1) / len) * 1.7;
            const rungs = Array.from({ length: Math.floor(len / 4) }, (_, i) => { const t = (i + 1) / (Math.floor(len / 4) + 1); const x = x1 + (x2 - x1) * t, y = y1 + (y2 - y1) * t; return `M${x - nx} ${y - ny}L${x + nx} ${y + ny}`; }).join('');
            drawing.append(s('path', { d: `M${x1 - nx} ${y1 - ny}L${x2 - nx} ${y2 - ny}M${x1 + nx} ${y1 + ny}L${x2 + nx} ${y2 + ny}${rungs}`, class: 'ladder' }));
        }
        Object.entries(state.snakes).forEach(([a, b], i) => {
            const [x1, y1] = at(Number(a)), [x2, y2] = at(b);
            const bend = i % 2 ? 7 : -7;
            const len = Math.hypot(x2 - x1, y2 - y1), px = ((y2 - y1) / len) * bend, py = (-(x2 - x1) / len) * bend;
            const mid = [(x1 + x2) / 2, (y1 + y2) / 2];
            const d = `M${x1} ${y1}Q${x1 + (x2 - x1) * 0.25 + px} ${y1 + (y2 - y1) * 0.25 + py} ${mid[0]} ${mid[1]}T${x2} ${y2}`;
            drawing.append(s('path', { d, class: `snake s${i % 3}` }), s('path', { d, class: 'snake-spots' }), s('circle', { cx: x1, cy: y1, r: 2.6, class: `snake-head s${i % 3}` }), s('circle', { cx: x1 - 0.9, cy: y1 - 0.7, r: 0.55, class: 'eye' }), s('circle', { cx: x1 + 0.9, cy: y1 - 0.7, r: 0.55, class: 'eye' }));
        });
    }
    function put2(p, n) {
        const [x, y] = at(n);
        const shared = pawns.length && state.positions[0] === state.positions[1];
        pawns[p].classList.toggle('home', n === 0);
        put(pawns[p], { css: { left: `${x + (shared ? (p ? 1.6 : -1.6) : 0)}%`, top: `${y}%` } });
    }
    function buttons() {
        const live = !state.isGameOver && state.activePlayerIndex === ctx.me && !moving;
        put(roll, { disabled: !live });
    }
    return {
        render(next, prev) {
            const first = !state;
            state = next;
            if (first) paint();
            const last = state.lastRoll;
            const fresh = prev && last && (!prev.lastRoll || prev.lastRoll.n !== last.n);
            put(dice.el, { class: `die c${last ? last.player : ctx.me}` }); // colour of whoever rolled
            dice.set(last ? last.value : 0, fresh);
            if (!fresh) { [0, 1].forEach((p) => put2(p, state.positions[p])); buttons(); return; }
            ctx.sound('roll');
            put2(1 - last.player, state.positions[1 - last.player]);
            // Walk square by square, then ride the ladder or snake.
            const landing = last.via ? last.from + last.value : last.to;
            const steps = Array.from({ length: Math.max(0, landing - last.from) }, (_, i) => last.from + i + 1);
            if (last.via) steps.push(last.to);
            const run = ++moving;
            const pace = Kit.calm() ? 0 : 130;
            steps.forEach((n, i) => ctx.later(() => {
                if (moving !== run) return;
                put2(last.player, n);
                ctx.sound(last.via && i === steps.length - 1 ? (last.via === 'ladder' ? 'good' : 'bad') : 'tap');
            }, 420 + i * pace + (last.via && i === steps.length - 1 ? 150 : 0)));
            ctx.later(() => { if (moving === run) { moving = 0; put2(last.player, last.to); buttons(); } }, 500 + steps.length * pace);
            buttons();
        },
        status(st) {
            const last = st.lastRoll;
            const turn = st.activePlayerIndex === ctx.me ? 'Your turn to roll' : null;
            if (!last) return turn;
            const what = last.via === 'ladder' ? `Up a ladder to ${last.to}` : last.via === 'snake' ? `Down a snake to ${last.to}` : last.to === last.from ? `Needs exactly ${100 - last.from}` : `On ${last.to}`;
            return `${last.player === ctx.me ? 'You' : ctx.name(ctx.opp)} rolled ${last.value}. ${what}${last.bonus ? ', roll again' : ''}`;
        },
        tally: (st) => ({ values: st.positions, label: 'square reached' }),
        summary: (st) => `${ctx.name(ctx.opp)} got to ${st.positions[ctx.opp]}, you got to ${st.positions[ctx.me]}.`
    };
}
