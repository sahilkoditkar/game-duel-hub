function initMastermind(root, ctx) {
    const { h, put, keyboard } = Kit;
    const WORDS = ['not in the code', 'in the code, wrong place', 'right place'];
    let state = null;
    let draft = [];
    const slots = h('div', { class: 'code-row draft', role: 'img' });
    const rows = h('div', { class: 'mm-rows' });
    const send = h('button', { type: 'button', class: 'button primary', onclick: submit });
    const random = h('button', { type: 'button', class: 'button', onclick: () => { draft = Array.from({ length: 4 }, () => Math.floor(Math.random() * 10)); draw(); } }, 'Random code');
    const pad = keyboard({ label: 'Digits', cls: 'digits', rows: [['1', '2', '3', '4', '5', 'Backspace'], ['6', '7', '8', '9', '0', 'Enter']], onkey: press });
    const secret = h('div', { class: 'mm-secret' });
    const entry = h('div', { class: 'mm-entry' }, slots, pad.el, h('div', { class: 'bar-row' }, random, send));
    root.append(h('div', { class: 'mm' }, secret, rows, entry));
    ctx.onkey(press);
    function press(key) {
        if (!ctx.canAct()) return false;
        if (key === 'Enter') submit();
        else if (key === 'Backspace') draft.pop();
        else if (/^\d$/.test(key) && draft.length < 4) draft.push(Number(key));
        else return false;
        ctx.sound('tap');
        draw();
        return true;
    }
    function submit() {
        if (draft.length !== 4) return ctx.toast('Fill all four digits');
        ctx.send({ code: draft });
        draft = [];
        draw();
    }
    const digit = (d, mark) => h('b', { class: mark === undefined ? (d === undefined ? 'blank' : null) : `f${mark}` }, d === undefined ? '' : d);
    function draw() {
        const live = !state.isGameOver && state.activePlayerIndex === ctx.me;
        const setting = state.phase === 'SETUP';
        slots.replaceChildren(...[0, 1, 2, 3].map((i) => digit(draft[i])));
        put(slots, { 'aria-label': draft.length ? `Your digits: ${draft.join(' ')}` : 'No digits yet' });
        entry.hidden = !live;
        random.hidden = !setting;
        put(send, { text: setting ? 'Lock in the code' : 'Guess', disabled: draft.length !== 4 });
        const known = state.secretCode.length === 4;
        secret.replaceChildren(...(known ? [h('span', {}, state.isGameOver ? 'The code was' : 'Your secret code'), h('div', { class: 'code-row small' }, state.secretCode.map((d) => digit(d)))] : []));
        secret.hidden = !known;
        rows.replaceChildren(...(setting ? [] : Array.from({ length: state.maxAttempts }, (_, i) => {
            const g = state.guesses[i];
            if (!g) return h('div', { class: 'code-row', 'aria-hidden': 'true' }, [0, 1, 2, 3].map(() => digit()));
            return h('div', { class: `code-row${i === state.guesses.length - 1 ? ' fresh' : ''}`, role: 'img', 'aria-label': `Guess ${i + 1}: ${g.code.map((d, k) => `${d} ${WORDS[g.feedback[k]]}`).join('; ')}` }, g.code.map((d, k) => digit(d, g.feedback[k])));
        })));
        rows.append(...(state.guesses.length ? [h('p', { class: 'mm-key' }, h('b', { class: 'f2' }), 'right place', h('b', { class: 'f1' }), 'wrong place', h('b', { class: 'f0' }), 'not in it')] : []));
    }
    return {
        render(next, prev) {
            state = next;
            if (prev && prev.guesses.length !== state.guesses.length) ctx.sound('place');
            draw();
        },
        status(st) {
            const maker = st.makerIndex === ctx.me;
            if (st.phase === 'SETUP') return maker ? 'Set a secret code. Digits can repeat' : `${ctx.name(ctx.opp)} is choosing a secret code`;
            const left = st.maxAttempts - st.guesses.length;
            return maker ? `${ctx.name(ctx.opp)} has ${Kit.plural(left, 'guess', 'guesses')} left` : `Crack the code. ${Kit.plural(left, 'guess', 'guesses')} left`;
        },
        summary: (st) => (st.winner === st.makerIndex ? 'The code held. Roles swap in a rematch.' : `Cracked in ${Kit.plural(st.guesses.length, 'guess', 'guesses')}. Roles swap in a rematch.`)
    };
}
