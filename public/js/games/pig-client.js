function initPig(root, ctx) {
    const { h, put, die } = Kit;
    const dice = die();
    const total = h('p', { class: 'pig-total', role: 'status' });
    const roll = h('button', { type: 'button', class: 'button primary big', onclick: () => ctx.send({ action: 'roll' }) }, 'Roll');
    const hold = h('button', { type: 'button', class: 'button big', onclick: () => ctx.send({ action: 'hold' }) });
    const bars = [ctx.me, ctx.opp].map((p) => { const safe = h('i', { class: `safe c${p}` }); const risk = h('i', { class: `risk c${p}` }); const label = h('b'); return { p, safe, risk, label, el: h('div', { class: 'pig-bar' }, h('span', { text: ctx.who(p) }), h('div', { class: 'meter' }, safe, risk), label) }; });
    root.append(h('div', { class: 'pig' }, h('div', { class: 'pig-bars' }, bars.map((b) => b.el)), dice.el, total, h('div', { class: 'bar-row' }, hold, roll)));
    ctx.onkey((key) => {
        const button = key === 'R' || key === ' ' ? roll : key === 'H' ? hold : null;
        if (!button || button.disabled) return false;
        button.click();
        return true;
    });
    return {
        render(state, prev) {
            const live = !state.isGameOver && state.activePlayerIndex === ctx.me;
            const last = state.lastAction;
            const fresh = Boolean(prev && last && (JSON.stringify(prev.history) !== JSON.stringify(state.history)));
            const rolled = last && last.type !== 'hold';
            put(dice.el, { class: `die big c${state.lastRoll ? state.lastRoll.player : ctx.me}${last && last.type === 'bust' ? ' bust' : ''}` });
            dice.set(state.lastRoll ? state.lastRoll.value : 0, fresh && rolled);
            if (fresh) ctx.sound(last.type === 'bust' ? 'bad' : last.type === 'hold' ? 'good' : 'roll');
            put(total, { text: state.turnTotal ? `${state.turnTotal} at risk` : last && last.type === 'bust' ? 'A one. Points lost' : last && last.type === 'hold' ? `${last.value} banked` : 'Roll to start' });
            for (const b of bars) {
                const s = state.scores[b.p];
                const risk = state.activePlayerIndex === b.p ? Math.min(state.turnTotal, state.target - s) : 0;
                put(b.safe, { css: { width: `${Math.min(100, (s / state.target) * 100)}%` } });
                put(b.risk, { css: { width: `${(Math.max(0, risk) / state.target) * 100}%` } });
                put(b.label, { text: `${s} / ${state.target}` });
            }
            put(roll, { disabled: !live });
            put(hold, { disabled: !live || !state.turnTotal, text: state.turnTotal && live ? `Bank ${state.turnTotal}` : 'Bank' });
        },
        status(state) {
            if (state.activePlayerIndex !== ctx.me) return null;
            const need = state.target - state.scores[ctx.me];
            return state.turnTotal >= need ? 'Bank now to win' : state.turnTotal ? 'Roll again or bank?' : 'Your turn';
        },
        tally: (state) => ({ values: state.scores, label: 'points' }),
        summary: (state) => `${Kit.plural(state.scores[ctx.me], 'point')} to ${state.scores[ctx.opp]}.`
    };
}
