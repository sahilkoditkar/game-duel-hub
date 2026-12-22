function initBlackjack(root, ctx) {
    const { h, put, art, dots } = Kit;
    const SUITS = {
        '\u2660': ['spades', 'M12 2C8 7 3 9.500 3 14a4.500 4.500 0 0 0 8 2.800L9.500 22h5L13 16.800A4.500 4.500 0 0 0 21 14c0-4.500-5-7-9-12z'], '\u2665': ['hearts', 'M12 21C5 15 2 12 2 8a5 5 0 0 1 10-2A5 5 0 0 1 22 8c0 4-3 7-10 13z'],
        '\u2666': ['diamonds', 'M12 2l8 10-8 10-8-10z'], '\u2663': ['clubs', 'M12 2.500a4.700 4.700 0 0 0-4 7.200 4.700 4.700 0 1 0 3 7.600L9.500 22h5L13 17.300a4.700 4.700 0 1 0 3-7.600 4.700 4.700 0 0 0-4-7.200z']
    };
    const RANKS = { A: 'ace', K: 'king', Q: 'queen', J: 'jack' };
    const hand = (title) => { const cards = h('div', { class: 'cards', role: 'img' }); const total = h('b', { class: 'hand-total' }); const note = h('span', { class: 'hand-note' }); return { cards, total, note, keys: [], el: h('section', { class: 'hand' }, h('h2', {}, title, total, note), cards) }; };
    const dealer = hand('Dealer');
    const hands = [];
    hands[ctx.me] = hand('You');
    hands[ctx.opp] = hand(ctx.name(ctx.opp));
    const hit = h('button', { type: 'button', class: 'button primary big', onclick: () => ctx.send({ action: 'hit' }) }, 'Hit');
    const stand = h('button', { type: 'button', class: 'button big', onclick: () => ctx.send({ action: 'stand' }) }, 'Stand');
    root.append(h('div', { class: 'jack' }, dealer.el, h('div', { class: 'jack-hands' }, hands[ctx.me].el, hands[ctx.opp].el), h('div', { class: 'bar-row' }, stand, hit)));
    ctx.onkey((key) => {
        const button = key === 'H' ? hit : key === 'S' ? stand : null;
        if (!button || button.disabled) return false;
        button.click();
        return true;
    });
    function deal(target, cards, hidden = 0) {
        const keys = [...cards.map((c) => c.rank + c.suit), ...Array(hidden).fill('?')];
        // Only touch cards that changed, so one new card slides in and the rest stay put.
        keys.forEach((key, i) => {
            if (target.keys[i] === key) return;
            const c = cards[i];
            const el = c ? h('span', { class: `playing ${c.suit === '\u2665' || c.suit === '\u2666' ? 'red' : ''}` }, h('b', { text: c.rank }), art(`<path d="${SUITS[c.suit][1]}" fill="currentColor"/>`, 'suit', '0 0 24 24')) : h('span', { class: 'playing hidden-card' });
            put(el, { css: { '--i': i } });
            if (target.cards.children[i]) target.cards.children[i].replaceWith(el); else target.cards.append(el);
        });
        while (target.cards.children.length > keys.length) target.cards.lastChild.remove();
        target.keys = keys;
        put(target.cards, { css: { '--n': keys.length }, 'aria-label': `${cards.map((c) => `${RANKS[c.rank] || c.rank} of ${SUITS[c.suit][0]}`).join(', ')}${hidden ? ', one face down' : ''}` });
    }
    const OUTCOMES = { win: 'beats dealer', push: 'ties dealer', lose: 'loses to dealer', bust: 'bust' };
    return {
        render(state, prev) {
            const live = !state.isGameOver && state.phase === 'playing' && state.activePlayerIndex === ctx.me;
            deal(dealer, state.dealer.visible, state.dealer.hiddenCount);
            put(dealer.total, { text: state.dealer.total === null ? '' : state.dealer.total });
            [0, 1].forEach((p) => {
                deal(hands[p], state.hands[p]);
                put(hands[p].total, { text: state.totals[p] });
                const r = state.phase === 'roundOver' ? state.lastRoundResult : null;
                put(hands[p].note, { text: r ? OUTCOMES[r.outcomes[p]] : state.totals[p] > 21 ? 'bust' : '' });
                put(hands[p].el, { class: `hand${state.activePlayerIndex === p ? ' turn' : ''}${r && r.winner === p ? ' won' : ''}` });
            });
            put(hit, { disabled: !live });
            put(stand, { disabled: !live });
            const n = (st) => st.hands.flat().length + st.dealer.visible.length;
            if (prev && n(prev) !== n(state)) ctx.sound('place');
        },
        status(state) {
            const r = state.lastRoundResult;
            if (state.phase === 'roundOver' && r) return r.winner === 'tie' ? 'Nobody takes the round' : r.winner === ctx.me ? ['You take the round', 'good'] : `${ctx.name(ctx.opp)} takes the round`;
            if (state.activePlayerIndex === ctx.me) return `Round ${state.round}. You have ${state.totals[ctx.me]}. Hit or stand?`;
            return null;
        },
        tally: (state) => ({ values: state.roundWins, label: `of ${state.winsNeeded} rounds won` }),
        summary: (state) => `${Kit.plural(state.roundWins[ctx.me], 'round')} to ${state.roundWins[ctx.opp]}.`
    };
}
