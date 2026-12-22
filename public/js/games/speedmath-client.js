function initSpeedMath(root, ctx) {
    const { h, put, keyboard } = Kit;
    let state = null;
    let draft = '';
    const sum = h('p', { class: 'sum', role: 'status' });
    const answer = h('p', { class: 'sum-answer', role: 'img' });
    const pad = keyboard({ label: 'Number pad', cls: 'numpad', rows: [['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9'], ['Backspace', '0', 'Enter']], onkey: press });
    root.append(h('div', { class: 'maths' }, h('div', { class: 'sum-box' }, sum, answer), pad.el));
    ctx.onkey(press);
    const open = () => state && state.phase === 'question' && !state.myLocked && !state.isGameOver;
    function press(key) {
        if (!open()) return false;
        if (key === 'Enter') { if (draft) { ctx.send({ answer: Number(draft) }); draft = ''; } }
        else if (key === 'Backspace') draft = draft.slice(0, -1);
        else if (/^\d$/.test(key) && draft.length < 5) draft += key;
        else return false;
        ctx.sound('tap');
        draw();
        return true;
    }
    function draw() {
        const over = state.phase === 'reveal' || state.isGameOver;
        const last = state.lastRound;
        put(sum, { text: over && last ? last.question : state.question });
        put(answer, {
            text: over && last ? last.answer : state.myLocked ? 'Locked out' : draft || ' ',
            class: `sum-answer${over ? ' shown' : ''}${state.myLocked && !over ? ' locked' : ''}`, 'aria-label': over && last ? `Answer ${last.answer}` : `Your answer: ${draft || 'empty'}`
        });
        for (const el of pad.keys.values()) put(el, { 'aria-disabled': open() ? null : 'true' });
    }
    return {
        render(next, prev) {
            state = next;
            if (!prev || prev.question !== state.question || state.phase !== 'question') draft = '';
            if (prev && state.phase === 'reveal' && prev.phase !== 'reveal') ctx.sound(state.lastRound.winner === ctx.me ? 'good' : 'place');
            draw();
        },
        status(st) {
            const last = st.lastRound;
            if (st.phase === 'reveal' && last) return last.winner === null ? 'Nobody got it. New sum coming' : last.winner === ctx.me ? ['You got it first', 'good'] : `${ctx.name(ctx.opp)} got it first`;
            if (st.myLocked) return `Wrong. ${ctx.name(ctx.opp)} still has a try`;
            return `Round ${st.round}${st.oppLocked ? `. ${ctx.name(ctx.opp)} is locked out` : '. First right answer wins it'}`;
        },
        tally: (st) => ({ values: st.roundWins, label: `of ${st.winsNeeded} rounds won` }),
        summary: (st) => `${Kit.plural(st.roundWins[ctx.me], 'round')} to ${st.roundWins[ctx.opp]}.`
    };
}
