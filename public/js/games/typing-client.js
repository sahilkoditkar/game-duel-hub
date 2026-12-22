function initTyping(root, ctx) {
    const { h, put } = Kit;
    let state = null;
    const line = h('p', { class: 'sentence' });
    const input = h('textarea', { rows: 2, 'aria-label': 'Type the sentence here', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', placeholder: 'Type here' });
    const tracks = [ctx.me, ctx.opp].map((p) => {
        const car = h('span', { class: `piece p${p}` });
        const wpm = h('b');
        return { p, car, wpm, el: h('div', { class: 'track-row' }, h('div', { class: 'track' }, car), wpm) };
    });
    root.append(h('div', { class: 'typing-race' }, h('div', { class: 'tracks' }, tracks.map((t) => t.el)), line, input));
    let chars = [];
    input.addEventListener('input', () => {
        // Phone keyboards insert curly quotes and double-space full stops.
        const text = input.value.replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/\n/g, ' ');
        if (text !== input.value) input.value = text;
        paint();
        ctx.send({ text: input.value.slice(0, 400) });
    });
    input.addEventListener('paste', (e) => { e.preventDefault(); ctx.toast('No pasting in a typing race'); });
    function paint() {
        const text = input.value;
        let right = 0;
        while (right < text.length && text[right] === state.sentence[right]) right++;
        chars.forEach((el, i) => put(el, { class: i < right ? 'ok' : i < text.length ? 'wrong' : i === text.length ? 'next' : null }));
        put(input, { 'aria-invalid': text.length > right ? 'true' : null });
        const at = chars[Math.min(text.length, chars.length - 1)];
        if (at) line.scrollTop = at.offsetTop - line.offsetTop - line.clientHeight / 3;
    }
    return {
        render(next, prev) {
            state = next;
            if (!chars.length) {
                chars = state.sentence.split('').map((ch) => h('span', { text: ch }));
                line.append(...chars);
                if (state.progress[ctx.me]) input.value = state.sentence.slice(0, state.progress[ctx.me]);
                paint();
            }
            const live = state.started && !state.paused && !state.isGameOver;
            const was = input.readOnly;
            input.readOnly = !live;
            if (live && (was || !prev)) input.focus({ preventScroll: true });
            for (const t of tracks) {
                put(t.car, { css: { '--done': state.progress[t.p] / state.sentence.length } });
                put(t.wpm, { text: `${state.wpm[t.p]} wpm` });
            }
        },
        clock: (st) => ({ left: st.timeLeft, total: st.timeLimit }),
        status(st) {
            if (!st.started) return 'Get ready';
            if (st.hasError[ctx.me]) return 'Fix the mistake to carry on';
            const gap = st.progress[ctx.me] - st.progress[ctx.opp];
            return st.progress[ctx.me] === 0 ? 'Go. Tap the box and type' : gap === 0 ? 'Neck and neck' : gap > 0 ? `${gap} letters ahead` : `${-gap} letters behind`;
        },
        tally: (st) => ({ values: st.progress.map((n) => `${Math.floor((n / st.sentence.length) * 100)}%`), label: 'of the sentence typed' }),
        summary: (st) => `You typed at ${st.wpm[ctx.me]} words a minute, ${ctx.name(ctx.opp)} at ${st.wpm[ctx.opp]}.`,
        destroy: () => input.blur()
    };
}
