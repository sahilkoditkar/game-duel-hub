function initMancala(root, ctx) {
    const { h, put, replay } = Kit;
    const { me, opp } = ctx;
    // Fixed spots so stones look dropped in rather than laid out; same pit, same pile.
    const spot = (i) => { const a = i * 2.4; const r = i === 0 ? 0 : 9 + 6.4 * Math.sqrt(i); return [50 + r * Math.cos(a), 50 + r * Math.sin(a)]; };
    const HUES = ['a', 'b', 'c', 'd'];
    const pits = [];
    const make = (i, cls, tag = 'button') => {
        const pile = h('span', { class: 'pile', 'aria-hidden': 'true' });
        const count = h('b', { class: 'count', 'aria-hidden': 'true' });
        const el = h(tag, { type: tag === 'button' ? 'button' : null, class: cls, role: tag === 'button' ? null : 'img' }, pile, count);
        pits[i] = { el, pile, count, base: cls, n: -1 };
        return el;
    };
    const mine = [0, 1, 2, 3, 4, 5].map((p) => {
        const el = make(me * 7 + p, 'pit mine');
        el.addEventListener('click', () => { if (el.getAttribute('aria-disabled') !== 'true') ctx.send({ pit: p }); });
        return el;
    });
    const theirs = [5, 4, 3, 2, 1, 0].map((p) => make(opp * 7 + p, 'pit theirs', 'div'));
    root.append(h('div', { class: 'mancala', role: 'group', 'aria-label': 'Mancala board', 'data-nav': 'pits' },
        make(opp * 7 + 6, `store s-opp c${opp}`, 'div'), h('div', { class: 'pits' }, theirs, mine), make(me * 7 + 6, `store s-me c${me}`, 'div')));

    return {
        render(state, prev) {
            const live = !state.isGameOver && state.activePlayerIndex === me;
            const last = state.lastMove;
            const moved = Boolean(prev && last && JSON.stringify(prev.lastMove) !== JSON.stringify(last));
            pits.forEach((pit, i) => {
                const n = state.pits[i];
                const store = i % 7 === 6;
                const own = Math.floor(i / 7) === me;
                if (n !== pit.n) {
                    // Stones land one pit after another, in sowing order.
                    const step = moved ? (i - last.index + 14) % 14 : 0;
                    if (moved && n > pit.n) {
                        put(pit.el, { css: { '--wait': `${Math.min(step, 13) * 60}ms` } });
                        replay(pit.el, 'sown');
                    }
                    pit.pile.replaceChildren(...Array.from({ length: Math.min(n, store ? 30 : 18) }, (_, k) => {
                        const [x, y] = store ? [26 + (k % 3) * 24, 91 - Math.floor(k / 3) * 9] : spot(k);
                        return h('i', { class: `stone ${HUES[(k * 5 + i) % 4]}`, css: { '--x': x, '--y': y } });
                    }));
                    put(pit.count, { text: n });
                    pit.n = n;
                }
                const label = `${own ? 'Your' : `${ctx.name(opp)}’s`} ${store ? 'store' : `pit ${(i % 7) + 1}`}, ${Kit.plural(n, 'stone')}`;
                put(pit.el, { 'aria-label': label, 'aria-disabled': store || !own ? null : (live && n > 0 ? null : 'true') });
                pit.el.classList.toggle('can', !store && own && live && n > 0);
                pit.el.classList.toggle('from', Boolean(last && last.index === i));
            });
            if (moved) ctx.sound(last.captured ? 'good' : 'place');
        },
        status(state) {
            const last = state.lastMove;
            const mineNow = state.activePlayerIndex === me;
            if (last && last.extraTurn) return last.player === me ? 'Ended in your store. Go again' : `${ctx.name(opp)} goes again`;
            if (last && last.captured) return `${ctx.verb(last.player, 'captured', 'captured')} ${last.captured}. ${mineNow ? 'Your turn' : ''}`;
            return null;
        },
        tally: (state) => ({ values: state.stores, label: 'stones in store' }),
        summary: (state) => `${Kit.plural(state.stores[me], 'stone')} to ${state.stores[opp]}.`
    };
}
