function initHangman(root, ctx) {
    const { h, s, put, keyboard, QWERTY } = Kit;
    const word = h('div', { class: 'blanks', role: 'img' });
    const category = h('p', { class: 'hint' });
    const pad = keyboard({ rows: QWERTY, onkey: guess, label: 'Guess a letter' });
    // Each player hangs from six balloons in their own colour. A wrong letter pops one.
    const X = [22, 38, 54, 70, 30, 62];
    const Y = [22, 14, 14, 22, 36, 36];
    const bunch = (p) => {
        const balloons = X.map((x, i) => s('g', { class: 'balloon' }, s('path', { d: `M${x} ${Y[i] + 9}Q46 60 46 74`, class: 'string' }), s('ellipse', { cx: x, cy: Y[i], rx: 8.5, ry: 10 })));
        const el = s('svg', { viewBox: '8 0 76 92', class: `bunch b${p}`, role: 'img' }, balloons, s('path', { d: 'M37 74h18l-3 14H40z', class: 'basket' }));
        return { el, balloons };
    };
    const bunches = [bunch(0), bunch(1)];
    root.append(h('div', { class: 'hang' }, h('div', { class: 'bunches' }, bunches[ctx.me].el, h('div', { class: 'hang-word' }, category, word), bunches[ctx.opp].el), pad.el));
    ctx.onkey(guess);
    function guess(key) {
        const button = pad.keys.get(key);
        if (!button || !ctx.canAct() || button.getAttribute('aria-disabled') === 'true') return false;
        ctx.send({ letter: key });
        return true;
    }
    return {
        render(state, prev) {
            const live = !state.isGameOver && state.activePlayerIndex === ctx.me;
            const shown = state.revealedWord || state.maskedWord;
            word.replaceChildren(...shown.split('').map((ch, i) => h('b', { class: state.maskedWord[i] === '_' ? (ch === '_' ? 'blank' : 'missed') : null, text: ch === '_' ? '' : ch })));
            put(word, { 'aria-label': shown.split('').map((c) => (c === '_' ? 'blank' : c)).join(' '), css: { '--n': shown.length } });
            put(category, { text: state.category });
            for (const [letter, el] of pad.keys) {
                const used = state.guessedLetters.includes(letter);
                put(el, { class: `key${used ? (state.maskedWord.includes(letter) ? ' f2' : ' f0') : ''}`, 'aria-disabled': used || !live ? 'true' : null });
            }
            bunches.forEach((b, p) => {
                b.balloons.forEach((el, i) => put(el, { class: i >= state.lives[p] ? 'balloon popped' : 'balloon' }));
                put(b.el, { 'aria-label': `${ctx.who(p)}: ${Kit.plural(state.lives[p], 'balloon')} left` });
            });
            if (prev && prev.guessedLetters.length < state.guessedLetters.length) ctx.sound(prev.maskedWord === state.maskedWord ? 'bad' : 'good');
        },
        status(state) {
            const last = state.guessedLetters[state.guessedLetters.length - 1];
            if (state.activePlayerIndex !== ctx.me) return null;
            return last && !state.maskedWord.includes(last) ? `No ${last}. Your turn` : last ? 'Your turn. Keep guessing' : 'Your turn. Guess a letter';
        },
        tally: (state) => ({ values: state.scores, label: 'letters found' }),
        summary: (state) => `The word was ${state.revealedWord}. ${Kit.plural(state.scores[ctx.me], 'letter')} to ${state.scores[ctx.opp]}.`
    };
}
