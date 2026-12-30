function initRummy(root, ctx) {
    const { h, put, playing, cardName, plural } = Kit;
    const KINDS = { pure: 'Pure run', sequence: 'Run', set: 'Set', loose: 'Loose', jokers: 'Jokers' };
    let state = null;
    let selected = null; // id of the card picked to throw away
    let drawnBefore = null;
    let laidOut = '';
    const live = () => !state.isGameOver && state.activePlayerIndex === ctx.me;
    const drawing = () => live() && state.phase === 'draw';
    const take = (from) => { if (ctx.canAct() && drawing()) ctx.send({ action: 'draw', from }); };

    const pile = (label, props) => { const face = h('span', { class: 'stock-face' }); const note = h('small'); return { face, note, el: h(props ? 'button' : 'div', { class: 'stock', ...props }, face, h('b', { text: label }), note) }; };
    const closed = pile('Pile', { type: 'button', onclick: () => take('closed') });
    const open = pile('Discards', { type: 'button', onclick: () => take('open') });
    const wild = pile('Joker');
    closed.face.append(h('span', { class: 'playing hidden-card' }));
    const log = h('p', { class: 'rummy-log' });
    const melds = h('div', { class: 'melds', role: 'group', 'aria-label': 'Your cards', 'data-nav': 'cards' });
    const discard = h('button', { type: 'button', class: 'button big', onclick: () => ctx.send({ action: 'discard', card: selected }) }, 'Discard');
    const declare = h('button', { type: 'button', class: 'button primary big', onclick: () => ctx.send({ action: 'declare', card: state.finishing }) }, 'Declare and win');
    const results = h('ol', { class: 'rummy-results' });
    root.append(h('div', { class: 'rummy' }, h('div', { class: 'stocks', 'data-nav': 'cards' }, closed.el, open.el, wild.el), log, melds, h('div', { class: 'bar-row' }, discard, declare), results));

    ctx.onkey((key) => {
        const button = key === 'D' ? (state.phase === 'draw' ? closed.el : discard) : key === 'O' ? open.el : null;
        if (!button || button.disabled || button.getAttribute('aria-disabled') === 'true') return false;
        button.click();
        return true;
    });

    const isWild = (card) => card.rank === 'JOKER' || card.rank === state.wild;
    const group = ({ kind, cards }, make) => h('section', { class: `meld ${kind}` }, h('small', { text: KINDS[kind] }), h('div', { class: 'fan' }, cards.map(make)));

    function drawControls() {
        const mine = live() && state.phase === 'discard';
        const stuck = state.drawn && state.drawn.from === 'open' && state.drawn.id === selected;
        for (const el of melds.querySelectorAll('button')) put(el, { 'aria-pressed': String(Number(el.dataset.card) === selected) });
        put(discard, { disabled: !mine || selected === null || stuck });
        declare.hidden = !mine || state.finishing === null;
    }
    function drawHand() {
        const drawn = state.drawn ? state.drawn.id : null;
        const layout = JSON.stringify([state.groups.map((g) => [g.kind, g.cards.map((c) => c.id)]), drawn]);
        if (layout === laidOut) return; // the clock ticks every second; leave the cards alone
        laidOut = layout;
        const focused = melds.contains(document.activeElement) ? document.activeElement.dataset.card : null;
        melds.replaceChildren(...state.groups.map((g) => group(g, (card) => playing(card, {
            tag: 'button', wild: isWild(card), type: 'button', 'data-card': card.id,
            class: card.id === drawn ? `drawn${drawnBefore === drawn ? '' : ' fresh'}` : '',
            onclick: () => { selected = selected === card.id ? null : card.id; ctx.sound('tap'); drawControls(); }
        }))));
        drawnBefore = drawn;
        if (!state.groups.some((g) => g.cards.some((c) => c.id === selected))) selected = null;
        const back = focused && (melds.querySelector(`[data-card="${focused}"]`) || melds.querySelector('button'));
        if (back) back.focus({ preventScroll: true });
    }
    function drawResults() {
        const order = state.results.map((r, p) => ({ ...r, p })).sort((a, b) => (b.p === state.winner) - (a.p === state.winner) || a.points - b.points);
        results.replaceChildren(...order.map(({ p, points, groups }) => h('li', { class: p === state.winner ? 'won' : null },
            h('div', { class: 'rummy-who' }, h('span', { class: `piece p${p}`, 'aria-hidden': 'true' }), h('b', { text: ctx.who(p) }), h('span', { text: p === state.winner ? 'Finished' : plural(points, 'point') })),
            h('div', { class: 'melds' }, groups.map((g) => group(g, (card) => playing(card, { wild: isWild(card) })))))));
    }
    function logText() {
        const a = state.lastAction;
        if (!a) return '';
        if (a.auto) return `${ctx.verb(a.player, 'ran', 'ran')} out of time and threw the ${cardName(a.card)}`;
        if (a.action === 'discard') return `${ctx.verb(a.player, 'threw', 'threw')} the ${cardName(a.card)}`;
        return `${ctx.verb(a.player, 'took', 'took')} ${a.from === 'open' ? `the ${cardName(a.card)}` : 'a card from the pile'}`;
    }

    return {
        render(next, prev) {
            const moved = prev && JSON.stringify(prev.lastAction) !== JSON.stringify(next.lastAction);
            state = next;
            root.classList.toggle('finished', state.isGameOver);
            if (state.isGameOver) { drawResults(); return; }
            const can = drawing();
            put(closed.el, { 'aria-disabled': can ? null : 'true', class: `stock${can ? ' can' : ''}`, 'aria-label': `Take a hidden card, ${state.closedCount} left` });
            put(closed.note, { text: `${state.closedCount} left` });
            const top = state.topCard;
            const canOpen = can && state.canTakeOpen;
            if (open.id !== (top && top.id)) { open.id = top && top.id; open.face.replaceChildren(top ? playing(top, { wild: isWild(top) }) : h('span', { class: 'playing no-card' })); }
            put(open.el, { 'aria-disabled': canOpen ? null : 'true', class: `stock${canOpen ? ' can' : ''}`, 'aria-label': top ? `Take the ${cardName(top)} from the discards` : 'No discards' });
            if (!wild.face.firstChild) {
                wild.face.append(playing(state.wildCard, { wild: true }));
                put(wild.note, { text: `every ${state.wild}` });
            }
            put(log, { text: logText() });
            drawHand();
            drawControls();
            if (moved) ctx.sound('place');
        },
        clock: (st) => st.clock,
        status(st) {
            if (st.isGameOver || st.activePlayerIndex !== ctx.me) return null;
            if (st.phase === 'draw') return 'Your turn. Take a card';
            return st.finishing !== null ? ['Your hand is finished', 'good'] : 'Now pick a card to discard';
        },
        rejected() { selected = null; drawControls(); },
        tally: (st) => (st.results ? { values: st.results.map((r) => r.points), label: 'points' } : null),
        summary(st) {
            if (st.winner === ctx.me) return 'You grouped all 13 cards first.';
            return `Your leftover cards cost ${plural(st.results[ctx.me].points, 'point')}.`;
        }
    };
}
