function initMemory(root, ctx) {
    const { h, grid, cell, art } = Kit;
    // The server deals text symbols; draw them ourselves so no device swaps in emoji.
    const FACES = {
        '\u2660': ['spade', '#1D1B26', 'M12 2C8 7 3 9.500 3 14a4.500 4.500 0 0 0 8 2.800L9.500 22h5L13 16.800A4.500 4.500 0 0 0 21 14c0-4.500-5-7-9-12z'],
        '\u2665': ['heart', '#E23D28', 'M12 21C5 15 2 12 2 8a5 5 0 0 1 10-2A5 5 0 0 1 22 8c0 4-3 7-10 13z'],
        '\u2666': ['diamond', '#2F63F0', 'M12 2l8 10-8 10-8-10z'],
        '\u2663': ['clover', '#1F9D6B', 'M12 2.500a4.700 4.700 0 0 0-4 7.200 4.700 4.700 0 1 0 3 7.600L9.500 22h5L13 17.300a4.700 4.700 0 1 0 3-7.600 4.700 4.700 0 0 0-4-7.200z'],
        '\u2605': ['star', '#E79A00', 'M12 1.500l3.200 6.900 7.400.9-5.500 5.100 1.500 7.400L12 18.100l-6.600 3.700 1.500-7.400L1.400 9.300l7.400-.9z'],
        '\u263A': ['face', '#C2489B', 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM8.500 8a1.500 1.500 0 1 1 0 3 1.500 1.500 0 0 1 0-3zm7 0a1.500 1.500 0 1 1 0 3 1.500 1.500 0 0 1 0-3zM6.500 13.500h11a5.600 5.600 0 0 1-11 0z'],
        '\u266B': ['notes', '#7A4DD8', 'M8 4l12-2.500V16a3.500 3 0 1 1-2.500-2.900V7L10.500 8.500V18.500A3.500 3 0 1 1 8 15.600z'],
        '\u2744': ['snowflake', '#1B93C4', 'M10.700 2h2.600v4l2.800-1.600 1.300 2.200-4.100 2.400v.7l.6.300 4.100-2.400V4.400h2.600v3.200l3-.4.3 2.600-4 .6-2.800 1.600 2.800 1.600 4 .6-.3 2.600-3-.4v3.200h-2.600v-3.200l-4.100-2.400-.6.300v.7l4.100 2.400-1.300 2.200-2.800-1.600v4h-2.600v-4l-2.800 1.600-1.300-2.200 4.100-2.400v-.7l-.6-.3L6 16.400v3.200H3.400v-3.200l-3 .4-.3-2.600 4-.6L6.900 12 4.100 10.400l-4-.6.3-2.600 3 .4V4.400H6v3.200L10.100 10l.6-.3V9L6.600 6.600l1.300-2.200L10.700 6z']
    };
    const board = grid({ rows: 4, cols: 4, label: 'Cards', cls: 'memory sq', onpick: (r, c, i) => ctx.send({ index: i }) });
    board.cells.forEach((el) => el.append(h('span', { class: 'card' }, h('span', { class: 'back' }), h('span', { class: 'face' }))));
    root.append(board.el);
    const owner = Array(16).fill(null);
    return {
        render(state, prev) {
            const live = !state.isGameOver && state.activePlayerIndex === ctx.me && state.flipped.length < 2;
            if (prev && state.flipped.length > prev.flipped.length) ctx.sound('tap');
            if (prev && state.scores.join() !== prev.scores.join()) ctx.sound('good');
            board.cells.forEach((el, i) => {
                const face = FACES[state.cards[i]];
                const up = Boolean(face);
                if (state.revealed[i] && owner[i] === null && prev && !prev.revealed[i]) owner[i] = prev.activePlayerIndex;
                if (up) {
                    const holder = el.querySelector('.face');
                    if (holder.dataset.name !== face[0]) {
                        holder.dataset.name = face[0];
                        holder.replaceChildren(art(`<path d="${face[2]}" fill="${face[1]}"/>`, 'symbol', '0 0 24 24'));
                    }
                }
                cell(el, {
                    cls: [up && 'up', state.revealed[i] && 'matched', owner[i] !== null && `c${owner[i]}`].filter(Boolean).join(' ') || null,
                    on: live && !up, label: `Card ${i + 1}, ${up ? face[0] : 'face down'}${state.revealed[i] ? ', matched' : ''}`
                });
            });
        },
        status(state) {
            if (state.flipped.length === 2) return 'No match';
            if (state.activePlayerIndex !== ctx.me) return null;
            return state.flipped.length ? 'Now find its pair' : 'Your turn. Turn over a card';
        },
        tally: (state) => ({ values: state.scores, label: 'pairs' }),
        summary: (state) => `${Kit.plural(state.scores[ctx.me], 'pair')} to ${state.scores[ctx.opp]}.`
    };
}
