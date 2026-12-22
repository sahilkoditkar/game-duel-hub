function initAnagram(root, ctx) {
    const { h, put, replay } = Kit;
    let state = null;
    let order = [0, 1, 2, 3, 4, 5, 6, 7, 8];
    let used = []; // tile indexes in the word being built
    const word = h('div', { class: 'entry live', role: 'img' });
    const rack = h('div', { class: 'rack', role: 'group', 'aria-label': 'Letters', 'data-nav': 'rack' });
    const tiles = order.map((i) => h('button', { type: 'button', class: 'tile', onclick: () => { toggle(i); } }));
    rack.append(...tiles);
    const found = h('ul', { class: 'found', 'aria-label': 'Your words' });
    const button = (label, cls, fn) => h('button', { type: 'button', class: `button ${cls}`, onclick: fn }, label);
    root.append(h('div', { class: 'ana' }, h('div', { class: 'found-box' }, found), word, rack,
        h('div', { class: 'bar-row' }, button('Shuffle', '', shuffle), button('Clear', '', () => { used = []; draw(); }), button('Enter word', 'primary', submit))));
    ctx.onkey((key) => {
        if (key === 'Enter') submit();
        else if (key === 'Backspace') { used.pop(); draw(); }
        else if (key === ' ') shuffle();
        else {
            const i = order.find((t) => !used.includes(t) && state.letters[t].toUpperCase() === key);
            if (i === undefined) return false;
            toggle(i);
        }
        return true;
    });
    function toggle(i) {
        if (!ctx.canAct() || !state.started) return;
        used = used.includes(i) ? used.filter((t) => t !== i) : [...used, i];
        ctx.sound('tap');
        draw();
    }
    function shuffle() {
        order = order.map((v) => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map(([, v]) => v);
        draw();
    }
    const text = () => used.map((i) => state.letters[i]).join('');
    function submit() {
        if (used.length < 3) return ctx.toast('At least three letters');
        ctx.send({ word: text() });
        used = [];
        draw();
    }
    function draw() {
        put(word, { 'aria-label': used.length ? `Building ${text()}` : 'No letters picked' });
        word.replaceChildren(...(used.length ? used.map((i) => h('b', { text: state.letters[i].toUpperCase() })) : [h('span', { text: 'Tap letters or type' })]));
        tiles.forEach((el, i) => put(el, { text: state.letters[i].toUpperCase(), class: `tile${used.includes(i) ? ' used' : ''}`, 'aria-pressed': String(used.includes(i)), css: { order: order.indexOf(i) } }));
    }
    const list = (words) => words.slice().reverse().map((w) => h('li', {}, w.word, h('b', { text: w.points })));
    return {
        render(next, prev) {
            state = next;
            if (!prev || prev.myWords.length !== state.myWords.length || state.isGameOver) {
                found.replaceChildren(...(state.isGameOver && state.allWords
                    ? [ctx.me, ctx.opp].flatMap((p) => [h('li', { class: `head c${p}` }, ctx.who(p)), ...list(state.allWords[p])]) : list(state.myWords)));
                if (prev && state.myWords.length > prev.myWords.length) { ctx.sound('good'); replay(found, 'pop'); }
            }
            draw();
        },
        clock: (st) => ({ left: st.timeLeft, total: st.roundTime }),
        status: (st) => (!st.started ? 'Get ready' : `${Kit.plural(st.myWords.length, 'word')} found. ${ctx.name(ctx.opp)} has ${st.oppWordCount}`),
        tally: (st) => ({ values: ctx.me === 0 ? [st.myScore, st.oppScore] : [st.oppScore, st.myScore], label: 'points' }),
        summary(st) {
            const best = st.allWords ? st.allWords[ctx.me].slice().sort((a, b) => b.points - a.points)[0] : null;
            return `${Kit.plural(st.myScore, 'point')} to ${st.oppScore}.${best ? ` Your longest word was ${best.word}.` : ''}`;
        }
    };
}
