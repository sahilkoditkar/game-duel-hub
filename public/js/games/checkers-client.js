function initCheckers(root, ctx) {
    const { h, put, grid, cell, art } = Kit;
    const N = 8;
    // Player 0 starts at the top on the server, so turn the board to keep your men nearest you.
    const flip = ctx.me === 0;
    const real = (v) => (flip ? N - 1 - v : v);
    let state = null;
    let picked = null; // real square index

    const board = grid({ rows: N, cols: N, label: 'Checkers board', cls: 'checkers sq', onpick: (r, c) => tap(real(r) * N + real(c)) });
    root.append(board.el);
    const el = (i) => board.at(real(Math.floor(i / N)), real(i % N));
    const from = (i) => state.validMoves.filter((m) => m.fromRow * N + m.fromCol === i);

    function tap(i) {
        const move = picked === null ? null : from(picked).find((m) => m.toRow * N + m.toCol === i);
        if (move) {
            ctx.send(move);
            picked = null;
        } else {
            picked = from(i).length && picked !== i ? i : null;
            if (picked !== null) ctx.sound('tap');
        }
        draw();
    }

    function draw() {
        const live = !state.isGameOver && state.activePlayerIndex === ctx.me;
        const targets = new Set(live && picked !== null ? from(picked).map((m) => m.toRow * N + m.toCol) : []);
        const last = state.lastMove;
        for (let i = 0; i < N * N; i++) {
            const r = Math.floor(i / N), c = i % N;
            const piece = state.board[r][c];
            const movable = live && from(i).length > 0;
            const dark = (r + c) % 2 === 1;
            const what = piece ? `${ctx.who(piece.player)}${piece.king ? ' king' : ''}` : targets.has(i) ? 'move here' : 'empty';
            cell(el(i), {
                cls: [dark ? 'dark' : 'light', movable && 'can', i === picked && 'picked', targets.has(i) && 'target',
                    last && (i === last.fromRow * N + last.fromCol || i === last.toRow * N + last.toCol) && 'last'].filter(Boolean).join(' '),
                on: movable || targets.has(i), label: `Row ${real(r) + 1}, column ${real(c) + 1}, ${what}`
            });
        }
    }

    return {
        render(next, prev) {
            state = next;
            const last = state.lastMove;
            const moved = prev && JSON.stringify(prev.lastMove) !== JSON.stringify(last);
            if (moved) ctx.sound('place');
            for (let i = 0; i < N * N; i++) {
                const piece = state.board[Math.floor(i / N)][i % N];
                const square = el(i);
                const key = piece ? `${piece.player}${piece.king}` : '';
                if ((square.dataset.key || '') === key) continue;
                square.dataset.key = key;
                square.replaceChildren();
                if (!piece) continue;
                const man = h('span', { class: `piece p${piece.player}` }, piece.king && art('<path d="M4 18L2 6l6 5 4-8 4 8 6-5-2 12z" fill="#FFCB2E"/>', 'crown', '0 0 24 24'));
                square.append(man);
                if (moved && last.toRow * N + last.toCol === i) {
                    const sign = flip ? -1 : 1;
                    put(man, { class: `piece p${piece.player} slide`, css: { '--dx': (last.fromCol - last.toCol) * sign, '--dy': (last.fromRow - last.toRow) * sign } });
                }
            }
            const live = !state.isGameOver && state.activePlayerIndex === ctx.me;
            const chain = state.mustContinue;
            picked = live && chain ? chain.row * N + chain.col : null;
            draw();
        },
        status(st) {
            if (st.activePlayerIndex !== ctx.me) return null;
            if (st.mustContinue) return 'Keep jumping with the same piece';
            const jump = st.validMoves.some((m) => Math.abs(m.fromRow - m.toRow) === 2);
            if (jump) return 'Your turn. You have to capture';
            if (st.movesToDraw <= 20) return `Your turn. Draw in ${st.movesToDraw} moves without a capture`;
            return null;
        },
        tally: (st) => ({ values: [0, 1].map((p) => st.board.flat().filter((x) => x && x.player === p).length), label: 'pieces left' }),
        summary(st) {
            if (st.winner === 'draw') return '40 moves each without a capture or an advance.';
            const left = st.board.flat().filter((x) => x && x.player === 1 - st.winner).length;
            return left ? `${ctx.verb(1 - st.winner, 'have', 'has')} no move left.` : 'Every piece captured.';
        }
    };
}
