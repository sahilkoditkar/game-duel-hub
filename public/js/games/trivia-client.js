function initTrivia(root, ctx) {
    const { h, put, art } = Kit;
    const LETTERS = ['A', 'B', 'C', 'D'];
    const question = h('p', { class: 'question' });
    const picks = h('span', { class: 'sr', role: 'status' });
    const options = LETTERS.map((letter, i) => {
        const text = h('span', { class: 'option-text' });
        const who = h('span', { class: 'option-who', 'aria-hidden': 'true' });
        const note = h('span', { class: 'sr' });
        const el = h('button', { type: 'button', class: 'option', onclick: () => { if (el.getAttribute('aria-disabled') !== 'true') { ctx.send({ answer: i }); ctx.sound('tap'); } } }, h('b', { text: letter }), ' ', text, who, note);
        return { el, text, who, note };
    });
    const progress = h('div', { class: 'steps', 'aria-hidden': 'true' });
    root.append(h('div', { class: 'quiz' }, progress, question, h('div', { class: 'options', 'data-nav': 'options' }, options.map((o) => o.el)), picks));
    ctx.onkey((key) => {
        const i = LETTERS.indexOf(key) >= 0 ? LETTERS.indexOf(key) : ['1', '2', '3', '4'].indexOf(key);
        if (i < 0) return false;
        options[i].el.click();
        return true;
    });
    return {
        render(state, prev) {
            const q = state.question;
            const shown = state.lastResult;
            put(question, { text: q ? q.q : 'The first question appears when you are both ready.' });
            progress.replaceChildren(...Array.from({ length: state.total }, (_, i) => h('i', { class: i < state.questionIndex ? 'done' : i === state.questionIndex ? 'now' : null })));
            options.forEach((o, i) => {
                o.el.hidden = !q;
                if (!q) return;
                const right = shown && shown.correctIndex === i;
                const wrong = shown && !right && shown.answers[ctx.me] === i;
                put(o.text, { text: q.options[i] });
                put(o.el, {
                    class: `option${state.myAnswer === i ? ' mine' : ''}${right ? ' right' : wrong ? ' wrong' : shown ? ' dim' : ''}`,
                    'aria-disabled': state.phase !== 'answering' || state.myAnswer !== null ? 'true' : null
                });
                put(o.note, { text: right ? ', correct answer' : wrong ? ', your answer, wrong' : state.myAnswer === i ? ', your answer' : '' });
                o.who.replaceChildren(...[ctx.me, ctx.opp].filter((p) => (shown ? shown.answers[p] === i : p === ctx.me && state.myAnswer === i)).map((p) => h('i', { class: `piece p${p}` })));
            });
            if (shown && prev && !prev.lastResult) ctx.sound(shown.answers[ctx.me] === shown.correctIndex ? 'good' : 'bad');
        },
        clock: (st) => (st.phase === 'answering' ? { left: st.timeLeft, total: 15 } : null),
        status(st) {
            if (!st.started) return 'Get ready';
            const r = st.lastResult;
            if (r) return r.answers[ctx.me] === r.correctIndex ? ['Correct', 'good'] : r.answers[ctx.me] === null ? 'Too slow' : 'Not this time';
            if (st.myAnswer !== null) return `Locked in. Waiting for ${ctx.name(ctx.opp)}`;
            return `Question ${st.questionIndex + 1} of ${st.total}${st.opponentAnswered ? `. ${ctx.name(ctx.opp)} has answered` : ''}`;
        },
        tally: (st) => ({ values: st.scores, label: 'right answers' }),
        summary: (st) => `${Kit.plural(st.scores[ctx.me], 'right answer')} to ${st.scores[ctx.opp]}.`
    };
}
