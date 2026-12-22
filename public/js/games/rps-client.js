function initRps(root, ctx) {
    const { h, put, art, dots, replay } = Kit;
    const SHAPES = {
        rock: '<path d="M14 66c-2-20 14-38 36-38 24 0 38 16 37 36S72 92 49 92 16 84 14 66z" fill="#6B6780"/><path d="M26 58c4-12 13-18 25-18" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="6" stroke-linecap="round"/>',
        paper: '<path d="M26 12h36l14 14v64H26z" fill="#F6F4FC" stroke="#B9B4CB" stroke-width="3" stroke-linejoin="round"/><path d="M62 12v14h14z" fill="#CFCBDD"/><path d="M36 40h30M36 53h30M36 66h20" stroke="#B9B4CB" stroke-width="5" stroke-linecap="round"/>',
        scissors: '<path d="M38 60L72 12M62 60L28 12" stroke="#8D88A3" stroke-width="9" stroke-linecap="round"/><circle cx="50" cy="43" r="4" fill="#1D1B26"/><circle cx="31" cy="74" r="13" fill="none" stroke="#F04E37" stroke-width="9"/><circle cx="69" cy="74" r="13" fill="none" stroke="#F04E37" stroke-width="9"/>'
    };
    const KEYS = { R: 'rock', P: 'paper', S: 'scissors' };
    const pic = (name) => art(SHAPES[name] || '<path d="M36 38a14 14 0 1 1 20 13c-5 3-6 6-6 11M50 76v.1" fill="none" stroke="currentColor" stroke-width="9" stroke-linecap="round"/>', 'throw', '0 0 100 100');
    const seats = [ctx.me, ctx.opp].map((p) => { const slot = h('div', { class: 'throw-slot' }); const wins = h('div', { class: 'throw-wins' }); return { p, slot, wins, el: h('section', { class: `throw-seat c${p}` }, slot, h('p', { text: ctx.who(p) }), wins) }; });
    const buttons = Object.keys(SHAPES).map((name) => h('button', { type: 'button', class: 'throw-button', onclick: (e) => { if (e.currentTarget.getAttribute('aria-disabled') !== 'true') { ctx.send({ choice: name }); ctx.sound('tap'); } } }, pic(name), name[0].toUpperCase() + name.slice(1)));
    root.append(h('div', { class: 'rps' }, h('div', { class: 'throws' }, seats.map((x) => x.el)), h('div', { class: 'throw-buttons', role: 'group', 'aria-label': 'Make your choice', 'data-nav': 'throws' }, buttons)));
    ctx.onkey((key) => { const i = Object.keys(KEYS).indexOf(key); if (i < 0) return false; buttons[i].click(); return true; });
    let reveal = 0; // the round on show, until the next pick
    return {
        render(state, prev) {
            const last = state.lastRound;
            const newRound = last && prev && (!prev.lastRound || prev.lastRound.round !== last.round || prev.lastRound.choices.join() !== last.choices.join() || (prev.myChoice && !state.myChoice));
            if (newRound || (last && !prev)) reveal = 1;
            if (state.myChoice && !state.isGameOver) reveal = 0;
            for (const x of seats) {
                const shown = reveal && last ? last.choices[x.p] : x.p === ctx.me ? state.myChoice : null;
                const ready = x.p === ctx.opp && state.opponentReady && !reveal;
                const key = `${shown}${ready}${reveal ? last.round : ''}`;
                if (x.slot.dataset.key !== key) {
                    x.slot.dataset.key = key;
                    x.slot.replaceChildren(shown ? pic(shown) : ready ? h('span', { text: 'Ready' }) : pic('unknown'));
                    if (reveal) replay(x.slot, 'slam');
                }
                put(x.slot, { class: `throw-slot${shown ? '' : ' empty'}${reveal && last.winner === x.p ? ' won' : ''}`, role: 'img', 'aria-label': `${ctx.who(x.p)}: ${shown || (ready ? 'ready' : 'not chosen yet')}` });
                x.wins.replaceChildren(dots(state.roundWins[x.p], state.winsNeeded, `c${x.p}`));
            }
            buttons.forEach((el) => put(el, { 'aria-disabled': state.isGameOver || state.myChoice ? 'true' : null }));
            if (newRound) ctx.sound(last.winner === ctx.me ? 'good' : last.winner === 'draw' ? 'place' : 'bad');
        },
        status(state) {
            const last = state.lastRound;
            if (state.myChoice) return `Locked in. Waiting for ${ctx.name(ctx.opp)}`;
            if (reveal && last) return last.winner === 'draw' ? 'Same choice. Go again' : last.winner === ctx.me ? ['You take the round. Go again', 'good'] : `${ctx.name(ctx.opp)} takes the round. Go again`;
            return 'Make your choice';
        },
        summary: (state) => `${Kit.plural(state.roundWins[ctx.me], 'round')} to ${state.roundWins[ctx.opp]}.`
    };
}
