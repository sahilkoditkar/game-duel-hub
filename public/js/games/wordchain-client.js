function initWordChain(root, ctx) {
    const { h, put, keyboard, QWERTY } = Kit;
    let state = null;
    let draft = '';
    const chain = h('ol', { class: 'chain', 'aria-label': 'Words so far' });
    const entry = h('div', { class: 'entry', role: 'img' });
    const pad = keyboard({ rows: [QWERTY[0], QWERTY[1], ['Enter', ...QWERTY[2], 'Backspace']], onkey: press });
    root.append(h('div', { class: 'wordy' }, h('div', { class: 'chain-box' }, chain), entry, pad.el));
    ctx.onkey(press);
    const prefix = () => (state && state.lastLetter ? state.lastLetter.toUpperCase() : '');
    function press(key) {
        if (!ctx.canAct()) return false;
        if (key === 'Enter') {
            const word = prefix() + draft;
            if (word.length < state.minLength) { ctx.toast(`At least ${state.minLength} letters`); return true; }
            ctx.send({ word });
            return true;
        }
        if (key === 'Backspace') draft = draft.slice(0, -1);
        else if (/^[A-Z]$/.test(key) && (prefix() + draft).length < state.maxLength) draft += key;
        else return false;
        ctx.sound('tap');
        draw();
        return true;
    }
    function draw() {
        const live = !state.isGameOver && state.activePlayerIndex === ctx.me;
        const text = live ? prefix() + draft : '';
        entry.replaceChildren(...(text ? text.split('').map((ch, i) => h('b', { class: i === 0 && prefix() ? 'link' : null, text: ch })) : [h('span', { text: live ? 'Type any word' : '' })]));
        put(entry, { 'aria-label': text ? `Typing ${text}` : 'Nothing typed', class: `entry${live ? ' live' : ''}` });
    }
    return {
        render(next, prev) {
            const added = !prev || prev.words.length !== next.words.length;
            state = next;
            if (added) {
                draft = '';
                chain.replaceChildren(...state.words.slice(-14).map(({ word, player }) => h('li', { class: `c${player}` }, word.slice(0, -1), h('b', { text: word.slice(-1) }))));
                chain.parentElement.scrollTop = chain.parentElement.scrollHeight;
                if (prev) ctx.sound('place');
            }
            draw();
        },
        clock: (st) => ({ left: st.timeLeft, total: 15 }),
        status(st) {
            if (!st.started) return 'Get ready';
            if (st.message) return st.message;
            const letter = st.lastLetter ? `Start with ${st.lastLetter.toUpperCase()}` : 'Any word to begin';
            return st.activePlayerIndex === ctx.me ? `Your turn. ${letter}` : null;
        },
        tally: (st) => ({ values: [0, 1].map((p) => st.words.filter((w) => w.player === p).length), label: 'words' }),
        summary: (st) => `${ctx.verb(1 - st.winner, 'ran', 'ran')} out of time after ${Kit.plural(st.words.length, 'word')}.`
    };
}
