function initWordle(root, ctx) {
    const { h, put, keyboard, QWERTY, replay } = Kit;
    const LEN = 5, MAX = 6;
    const WORDS = ['not in the word', 'in the word', 'right place'];
    let state = null;
    let draft = '';
    const row = () => { const cells = Array.from({ length: LEN }, () => h('b')); return { el: h('div', { class: 'w-row' }, cells), cells }; };
    const mine = Array.from({ length: MAX }, row);
    const theirs = Array.from({ length: MAX }, row);
    const pad = keyboard({ rows: [QWERTY[0], QWERTY[1], ['Enter', ...QWERTY[2], 'Backspace']], onkey: press });
    const rival = h('div', { class: 'w-board rival', role: 'img' }, theirs.map((r) => r.el));
    root.append(h('div', { class: 'wordle' },
        h('div', { class: 'w-boards' }, h('div', { class: 'w-board', role: 'group', 'aria-label': 'Your guesses' }, mine.map((r) => r.el)), h('div', { class: 'w-side' }, h('span', { text: ctx.name(ctx.opp) }), rival)), pad.el));
    ctx.onkey(press);
    const done = () => state.solved[ctx.me] || state.out[ctx.me];
    function press(key) {
        if (!ctx.canAct() || done()) return false;
        if (key === 'Enter') {
            if (draft.length < LEN) { ctx.toast('Five letters, please'); replay(mine[state.myGuesses.length].el, 'shake'); }
            else ctx.send({ word: draft });
            return true;
        }
        if (key === 'Backspace') draft = draft.slice(0, -1);
        else if (/^[A-Z]$/.test(key) && draft.length < LEN) draft += key;
        else return false;
        ctx.sound('tap');
        drawDraft();
        return true;
    }
    function drawDraft() {
        const r = mine[state.myGuesses.length];
        if (r) r.cells.forEach((el, i) => put(el, { text: draft[i] || '', class: draft[i] ? 'typed' : null }));
    }
    return {
        render(next, prev) {
            const added = !prev || prev.myGuesses.length !== next.myGuesses.length;
            state = next;
            if (added) {
                draft = '';
                const best = {};
                state.myGuesses.forEach(({ word, feedback }, g) => {
                    const fresh = prev && g === state.myGuesses.length - 1;
                    put(mine[g].el, { role: 'img', 'aria-label': word.split('').map((ch, i) => `${ch} ${WORDS[feedback[i]]}`).join(', ') });
                    mine[g].cells.forEach((el, i) => {
                        put(el, { text: word[i].toUpperCase(), class: `f${feedback[i]}${fresh ? ' turn' : ''}`, css: { '--i': i } });
                        const ch = word[i].toUpperCase();
                        best[ch] = Math.max(best[ch] === undefined ? -1 : best[ch], feedback[i]);
                    });
                });
                for (const [letter, value] of Object.entries(best)) put(pad.keys.get(letter), { class: `key f${value}`, 'aria-label': `${letter}, ${WORDS[value]}` });
                if (prev) ctx.sound('place');
            }
            drawDraft();
            state.opponentFeedback.forEach((fb, g) => theirs[g].cells.forEach((el, i) => put(el, { class: `f${fb[i]}` })));
            put(rival, { 'aria-label': `${ctx.name(ctx.opp)} has used ${state.oppGuessCount} of ${MAX} guesses` });
        },
        status(st) {
            if (st.out[ctx.me]) return `Out of guesses. ${ctx.name(ctx.opp)} is still going`;
            if (st.out[ctx.opp]) return `${ctx.name(ctx.opp)} is out of guesses. Take your time`;
            return st.myGuesses.length ? `Guess ${st.myGuesses.length + 1} of ${MAX}` : 'You are both guessing the same word';
        },
        tally: (st) => ({ values: ctx.me === 0 ? [st.myGuessCount, st.oppGuessCount] : [st.oppGuessCount, st.myGuessCount], label: 'guesses used' }),
        summary: (st) => `The word was ${st.secret.toUpperCase()}.`
    };
}
