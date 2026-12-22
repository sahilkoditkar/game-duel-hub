function initGomoku(root, ctx) {
    const { h, put, grid, cell } = Kit;
    const N = 15;
    const LETTERS = 'ABCDEFGHJKLMNOP';
    const touch = Kit.touchOnly();
    let state = null;
    let aimed = -1;

    const board = grid({ rows: N, cols: N, label: 'Gomoku board', cls: `gomoku sq${touch ? ' with-bar' : ''}`, onpick: (r, c, i) => (touch ? aim(i) : ctx.send({ row: r, col: c })) });
    const place = h('button', { type: 'button', class: 'button primary', onclick: () => {
        if (aimed < 0) return;
        ctx.send({ row: Math.floor(aimed / N), col: aimed % N });
        aim(-1);
    } }, 'Place stone');
    root.append(h('div', {}, board.el, touch && h('div', { class: 'bar-row' }, place)));

    // Squares are smaller than a fingertip on a phone: slide to aim, then confirm.
    function aim(i) {
        if (aimed >= 0) board.cells[aimed].classList.remove('aim');
        aimed = i >= 0 && ctx.canAct() && state.board[Math.floor(i / N)][i % N] === null ? i : -1;
        put(board.el, { css: { '--ax': aimed % N, '--ay': Math.floor(aimed / N) } });
        board.el.classList.toggle('aiming', aimed >= 0);
        if (aimed >= 0) board.cells[aimed].classList.add('aim');
        put(place, { disabled: aimed < 0 });
    }
    if (touch) {
        aim(-1);
        const track = (e) => {
            if (e.pointerType === 'mouse') return;
            const box = board.el.getBoundingClientRect();
            const c = Math.floor(((e.clientX - box.x) / box.width) * N);
            const r = Math.floor(((e.clientY - box.y) / box.height) * N);
            if (r >= 0 && r < N && c >= 0 && c < N) aim(r * N + c);
        };
        board.el.addEventListener('pointerdown', track);
        board.el.addEventListener('pointermove', track);
    }

    function winning(b, last) {
        const mine = b[last.row][last.col];
        for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
            const run = [last.row * N + last.col];
            for (const sign of [1, -1]) {
                for (let k = 1; ; k++) {
                    const r = last.row + dr * k * sign, c = last.col + dc * k * sign;
                    if (!b[r] || b[r][c] !== mine) break;
                    run.push(r * N + c);
                }
            }
            if (run.length >= 5) return run;
        }
        return [];
    }

    return {
        render(next, prev) {
            state = next;
            const live = !state.isGameOver && state.activePlayerIndex === ctx.me;
            const { lastMove } = state;
            const line = state.isGameOver && lastMove ? winning(state.board, lastMove) : [];
            if (prev && prev.moveCount !== state.moveCount) ctx.sound('place');
            if (touch && !live) aim(-1);
            board.cells.forEach((el, i) => {
                const r = Math.floor(i / N), c = i % N;
                const who = state.board[r][c];
                if (who !== null && !el.firstChild) el.append(h('span', { class: `piece p${who}` }));
                const last = lastMove && lastMove.row === r && lastMove.col === c;
                cell(el, {
                    cls: [last && 'last', line.includes(i) && 'win', i === aimed && 'aim'].filter(Boolean).join(' ') || null,
                    on: live && who === null, label: `${LETTERS[c]}${r + 1}, ${who === null ? 'empty' : ctx.who(who)}`
                });
            });
        },
        status: (st) => (st.activePlayerIndex === ctx.me ? (touch ? 'Your turn. Slide to aim, then place' : 'Your turn') : null),
        summary: (st) => (st.winner === 'draw' ? 'The board is full.' : `Five in a row after ${st.moveCount} stones.`)
    };
}
