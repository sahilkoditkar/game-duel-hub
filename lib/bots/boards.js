// Strategies for the open-information board games.
const { choose } = require('./search');

const LINES3 = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
const line3 = (cells) => {
    for (const [a, b, c] of LINES3) {
        if ((cells[a] === 0 || cells[a] === 1) && cells[a] === cells[b] && cells[a] === cells[c]) return cells[a];
    }
    return cells.every((v) => v !== null) ? 'draw' : null;
};
const inside = (n, r, c) => r >= 0 && c >= 0 && r < n && c < n;

// ---- Tic-Tac-Toe ----
const tttRules = {
    turn: (p) => p.turn,
    moves: (p) => p.cells.flatMap((v, i) => (v === null ? [i] : [])),
    play: (p, i) => { const cells = p.cells.slice(); cells[i] = p.turn; return { cells, turn: 1 - p.turn }; },
    winner: (p) => line3(p.cells),
    score: () => 0
};
const tictactoe = {
    move(s, bot) {
        const cells = s.gameState.board.map((v) => (v === null ? null : s.gameState.symbols.indexOf(v)));
        // Perfect play makes for a dull "normal", so it slips now and then.
        return { index: choose(tttRules, { cells, turn: bot.me }, bot, { nodes: [40, 20000, 200000], blunder: [0.45, 0.18, 0] }) };
    }
};

// ---- Connect Four ----
const C4 = [];
for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 7; c++) {
        for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
            const r3 = r + 3 * dr;
            const c3 = c + 3 * dc;
            if (r3 < 6 && c3 < 7 && c3 >= 0) C4.push([0, 1, 2, 3].map((k) => (r + k * dr) * 7 + c + k * dc));
        }
    }
}
const c4Rules = {
    turn: (p) => p.turn,
    moves: (p) => [3, 2, 4, 1, 5, 0, 6].filter((c) => p.cells[c] === null),
    play: (p, c) => {
        const cells = p.cells.slice();
        let r = 5;
        while (cells[r * 7 + c] !== null) r--;
        cells[r * 7 + c] = p.turn;
        return { cells, turn: 1 - p.turn, last: r * 7 + c };
    },
    winner: (p) => {
        if (p.last !== undefined) {
            const who = p.cells[p.last];
            for (const w of C4) if (w.includes(p.last) && w.every((i) => p.cells[i] === who)) return who;
        }
        return p.cells.slice(0, 7).every((v) => v !== null) ? 'draw' : null;
    },
    score: (p, me) => {
        let total = 0;
        for (const w of C4) {
            let mine = 0;
            let theirs = 0;
            for (const i of w) { if (p.cells[i] === me) mine++; else if (p.cells[i] !== null) theirs++; }
            if (mine && !theirs) total += [0, 1, 6, 30][mine];
            else if (theirs && !mine) total -= [0, 1, 6, 32][theirs];
        }
        return total;
    }
};
const connectfour = {
    move(s, bot) {
        const cells = s.board.flat().map((v) => (v === null ? null : s.symbols.indexOf(v)));
        return { col: choose(c4Rules, { cells, turn: bot.me }, bot) };
    }
};

// ---- Gomoku: pattern scoring, attack and defence ----
const GOMOKU_VALUE = [[0, 0, 0], [0, 1, 6], [0, 12, 60], [0, 90, 700], [0, 1200, 20000], [100000, 100000, 100000]];
function gomokuPoint(board, r, c, who) {
    let total = 0;
    for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
        let run = 1;
        let open = 0;
        for (const s of [1, -1]) {
            let k = 1;
            while (inside(15, r + s * k * dr, c + s * k * dc) && board[r + s * k * dr][c + s * k * dc] === who) { run++; k++; }
            const er = r + s * k * dr;
            const ec = c + s * k * dc;
            if (inside(15, er, ec) && board[er][ec] === null) open++;
        }
        total += GOMOKU_VALUE[Math.min(run, 5)][open];
    }
    return total;
}
function winsGomoku(board, r, c, who) {
    return GOMOKU_LINES.some(([dr, dc]) => {
        let run = 1;
        for (const s of [1, -1]) for (let k = 1; inside(15, r + s * k * dr, c + s * k * dc) && board[r + s * k * dr][c + s * k * dc] === who; k++) run++;
        return run >= 5;
    });
}
const GOMOKU_LINES = [[0, 1], [1, 0], [1, 1], [1, -1]];

// Empty points that would give `who` five in a row, on the lines through (r, c).
function gomokuFives(board, r, c, who) {
    const found = new Set();
    for (const [dr, dc] of GOMOKU_LINES) {
        for (let from = -4; from <= 0; from++) {
            let gap = -1;
            let mine = 0;
            for (let k = from; k < from + 5; k++) {
                const [y, x] = [r + k * dr, c + k * dc];
                if (!inside(15, y, x)) break;
                if (board[y][x] === who) mine++;
                else if (board[y][x] === null) gap = y * 15 + x;
            }
            if (mine === 4 && gap >= 0) found.add(gap);
        }
    }
    return [...found];
}

// Can `who` win by making fours the other side has to answer? Returns the first move, or null.
function gomokuForced(board, who, points, depth, budget) {
    if (!depth) return null;
    for (const at of points) {
        const [r, c] = [Math.floor(at / 15), at % 15];
        if (board[r][c] !== null || budget.left-- <= 0) continue;
        board[r][c] = who;
        const fives = gomokuFives(board, r, c, who);
        let wins = fives.length > 1;
        if (fives.length === 1) {
            const [y, x] = [Math.floor(fives[0] / 15), fives[0] % 15];
            board[y][x] = 1 - who;
            // The forced answer must not make a four of its own.
            wins = !gomokuFives(board, y, x, 1 - who).length && gomokuForced(board, who, points, depth - 1, budget) !== null;
            board[y][x] = null;
        }
        board[r][c] = null;
        if (wins) return at;
    }
    return null;
}

const gomoku = {
    move(s, bot) {
        const board = s.board.map((line) => line.slice());
        const foe = 1 - bot.me;
        if (!s.moveCount) return { row: 7, col: 7 };
        const options = [];
        for (let r = 0; r < 15; r++) {
            for (let c = 0; c < 15; c++) {
                if (board[r][c] !== null) continue;
                let near = false;
                for (let dr = -2; dr <= 2 && !near; dr++) {
                    for (let dc = -2; dc <= 2 && !near; dc++) near = inside(15, r + dr, c + dc) && board[r + dr][c + dc] !== null;
                }
                if (!near) continue;
                const attack = gomokuPoint(board, r, c, bot.me);
                const defend = gomokuPoint(board, r, c, foe);
                const noise = 1 + (bot.random() - 0.5) * bot.byLevel(1.6, 0.5, 0.02);
                options.push({ row: r, col: c, v: (attack * 1.1 + defend * bot.byLevel(0.35, 0.9, 1)) * noise });
            }
        }
        if (!options.length) options.push(...board.flatMap((line, row) => line.flatMap((v, col) => (v === null ? [{ row, col, v: 0 }] : []))));
        options.sort((a, b) => b.v - a.v);
        const answer = ({ row, col }) => ({ row, col });
        // Easy overlooks things now and then.
        if (bot.chance(bot.byLevel(0.2, 0, 0))) return answer(bot.pick(options.slice(0, 12)));
        if (bot.level === 'easy') return answer(options[0]);

        // Finish a five, or stop one, broken lines included.
        for (const who of [bot.me, foe]) {
            for (const o of options) {
                board[o.row][o.col] = who;
                const five = winsGomoku(board, o.row, o.col, who);
                board[o.row][o.col] = null;
                if (five) return answer(o);
            }
        }
        if (bot.level !== 'hard') return answer(options[0]);

        const points = options.map((o) => o.row * 15 + o.col);
        const forced = (who) => gomokuForced(board, who, points, 5, { left: 6000 });
        const win = forced(bot.me);
        if (win !== null) return { row: Math.floor(win / 15), col: win % 15 };
        if (forced(foe) !== null) {
            for (const o of options.slice(0, 10)) {
                board[o.row][o.col] = bot.me;
                const safe = forced(foe) === null;
                board[o.row][o.col] = null;
                if (safe) return answer(o);
            }
        }
        return answer(options[0]);
    }
};

// ---- Ultimate Tic-Tac-Toe ----
const partial = (cells, me) => {
    let v = 0;
    for (const l of LINES3) {
        let mine = 0;
        let theirs = 0;
        for (const i of l) { if (cells[i] === me) mine++; else if (cells[i] !== null) theirs++; }
        if (mine && !theirs) v += mine * mine;
        else if (theirs && !mine) v -= theirs * theirs;
    }
    return v;
};
const utttRules = {
    turn: (p) => p.turn,
    moves: (p) => {
        const out = [];
        for (let b = 0; b < 9; b++) {
            if (p.won[b] !== null || (p.next !== null && p.next !== b)) continue;
            for (let c = 0; c < 9; c++) if (p.boards[b][c] === null) out.push([b, c]);
        }
        return out;
    },
    play: (p, [b, c]) => {
        const boards = p.boards.slice();
        boards[b] = boards[b].slice();
        boards[b][c] = p.turn;
        const won = p.won.slice();
        won[b] = line3(boards[b]);
        return { boards, won, next: won[c] === null ? c : null, turn: 1 - p.turn };
    },
    winner: (p) => line3(p.won),
    score: (p, me) => partial(p.won, me) * 12 + p.boards.reduce((sum, b, i) => sum + (p.won[i] === null ? partial(b, me) : 0), 0)
};
const ultimatettt = {
    move(s, bot) {
        const p = { boards: s.boards, won: s.boardWinners, next: s.nextBoard, turn: bot.me };
        const [board, cell] = choose(utttRules, p, bot, { nodes: [60, 900, 6000] });
        return { board, cell };
    }
};

// ---- Reversi ----
const DIRS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
const RV = [100, -20, 10, 5, -20, -50, -2, -2, 10, -2, 1, 1, 5, -2, 1, 1];
const rvWeight = (r, c) => RV[Math.min(r, 7 - r) * 4 + Math.min(c, 7 - c)];
function rvFlips(cells, r, c, who) {
    if (cells[r * 8 + c] !== null) return [];
    const all = [];
    for (const [dr, dc] of DIRS) {
        const run = [];
        let y = r + dr;
        let x = c + dc;
        while (inside(8, y, x) && cells[y * 8 + x] === 1 - who) { run.push(y * 8 + x); y += dr; x += dc; }
        if (run.length && inside(8, y, x) && cells[y * 8 + x] === who) all.push(...run);
    }
    return all;
}
const rvMoves = (cells, who) => {
    const out = [];
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (rvFlips(cells, r, c, who).length) out.push([r, c]);
    return out;
};
const rvRules = {
    turn: (p) => p.turn,
    moves: (p) => rvMoves(p.cells, p.turn).sort((a, b) => rvWeight(...b) - rvWeight(...a)),
    play: (p, [r, c]) => {
        const cells = p.cells.slice();
        for (const i of rvFlips(p.cells, r, c, p.turn)) cells[i] = p.turn;
        cells[r * 8 + c] = p.turn;
        const theirs = rvMoves(cells, 1 - p.turn).length > 0;
        if (theirs) return { cells, turn: 1 - p.turn, over: false };
        return { cells, turn: p.turn, over: !rvMoves(cells, p.turn).length };
    },
    winner: (p) => {
        if (!p.over) return null;
        const a = p.cells.filter((v) => v === 0).length;
        const b = p.cells.filter((v) => v === 1).length;
        return a === b ? 'draw' : (a > b ? 0 : 1);
    },
    score: (p, me) => {
        let v = 0;
        p.cells.forEach((who, i) => { if (who !== null) v += (who === me ? 1 : -1) * rvWeight(i >> 3, i & 7); });
        return v + 6 * (rvMoves(p.cells, me).length - rvMoves(p.cells, 1 - me).length);
    }
};
const reversi = {
    move(s, bot) {
        const [row, col] = choose(rvRules, { cells: s.board.flat(), turn: bot.me, over: false }, bot, { nodes: [40, 250, 1500], depth: [1, 2, 8] });
        return { row, col };
    }
};

// ---- Checkers ----
function ckMoves(p) {
    const from = p.must !== null ? [p.must] : p.cells.flatMap((v, i) => (v && v.player === p.turn ? [i] : []));
    const jumps = [];
    const steps = [];
    for (const i of from) {
        const piece = p.cells[i];
        const r = i >> 3;
        const c = i & 7;
        const rows = piece.king ? [1, -1] : [p.turn === 0 ? 1 : -1];
        for (const dr of rows) {
            for (const dc of [-1, 1]) {
                const near = inside(8, r + dr, c + dc) ? p.cells[(r + dr) * 8 + c + dc] : undefined;
                if (near === null) steps.push([i, (r + dr) * 8 + c + dc]);
                else if (near && near.player !== p.turn && inside(8, r + 2 * dr, c + 2 * dc) && p.cells[(r + 2 * dr) * 8 + c + 2 * dc] === null) {
                    jumps.push([i, (r + 2 * dr) * 8 + c + 2 * dc]);
                }
            }
        }
    }
    return jumps.length ? jumps : (p.must !== null ? [] : steps);
}
const isJump = ([a, b]) => Math.abs((a >> 3) - (b >> 3)) === 2;
const ckRules = {
    turn: (p) => p.turn,
    moves: ckMoves,
    play: (p, [a, b]) => {
        const cells = p.cells.slice();
        const r = b >> 3;
        cells[b] = { player: p.turn, king: cells[a].king || r === (p.turn === 0 ? 7 : 0) };
        cells[a] = null;
        if (isJump([a, b])) {
            cells[(((a >> 3) + r) / 2) * 8 + ((a & 7) + (b & 7)) / 2] = null;
            const again = { cells, turn: p.turn, must: b };
            if (ckMoves(again).length) return again;
        }
        return { cells, turn: 1 - p.turn, must: null };
    },
    winner: (p) => (ckMoves(p).length ? null : 1 - p.turn),
    score: (p, me) => {
        let v = 0;
        p.cells.forEach((x, i) => {
            if (!x) return;
            const r = i >> 3;
            const advance = x.player === 0 ? r : 7 - r;
            const centre = 3 - Math.abs(3.5 - (i & 7));
            v += (x.player === me ? 1 : -1) * (x.king ? 175 : 100 + advance * 2 + centre);
        });
        return v;
    }
};
const checkers = {
    delay: (s, bot) => (s.mustContinue ? 450 : 650 + bot.random() * 650),
    move(s, bot) {
        const must = s.mustContinue ? s.mustContinue.row * 8 + s.mustContinue.col : null;
        const [a, b] = choose(ckRules, { cells: s.board.flat(), turn: bot.me, must }, bot, { nodes: [40, 600, 5000], blunder: [0.25, 0.05, 0] });
        return { fromRow: a >> 3, fromCol: a & 7, toRow: b >> 3, toCol: b & 7 };
    }
};

// ---- Mancala ----
const mcRules = {
    turn: (p) => p.turn,
    // Late pits first: extra turns come from there, which helps pruning.
    moves: (p) => [5, 4, 3, 2, 1, 0].filter((i) => p.pits[p.turn * 7 + i] > 0),
    play: (p, pit) => {
        const pits = p.pits.slice();
        const own = p.turn * 7 + 6;
        const opp = (1 - p.turn) * 7 + 6;
        let i = p.turn * 7 + pit;
        let stones = pits[i];
        pits[i] = 0;
        while (stones) { i = (i + 1) % 14; if (i !== opp) { pits[i]++; stones--; } }
        const mine = i >= p.turn * 7 && i < own;
        if (mine && pits[i] === 1 && pits[12 - i] > 0) { pits[own] += pits[12 - i] + 1; pits[12 - i] = 0; pits[i] = 0; }
        const empty = (who) => pits.slice(who * 7, who * 7 + 6).every((n) => n === 0);
        const over = empty(0) || empty(1);
        if (over) {
            for (const who of [0, 1]) for (let k = 0; k < 6; k++) { pits[who * 7 + 6] += pits[who * 7 + k]; pits[who * 7 + k] = 0; }
        }
        return { pits, turn: i === own ? p.turn : 1 - p.turn, over };
    },
    winner: (p) => (!p.over ? null : (p.pits[6] === p.pits[13] ? 'draw' : (p.pits[6] > p.pits[13] ? 0 : 1))),
    score: (p, me) => p.pits[me * 7 + 6] - p.pits[(1 - me) * 7 + 6]
};
const mancala = {
    delay: (s, bot) => 800 + bot.random() * 700,
    move: (s, bot) => ({ pit: choose(mcRules, { pits: s.pits, turn: bot.me, over: false }, bot, { nodes: [30, 800, 9000] }) })
};

// ---- Dots and Boxes ----
const dbWalls = (r, c) => [r * 3 + c, (r + 1) * 3 + c, 12 + r * 4 + c, 12 + r * 4 + c + 1];
const DB_BOXES = [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => dbWalls(r, c)));
const dbRules = {
    turn: (p) => p.turn,
    moves: (p) => {
        const free = p.lines.flatMap((v, i) => (v ? [] : [i]));
        // Box-closing lines first, then safe ones, then lines that give a box away.
        const risk = (i) => Math.max(...DB_BOXES.filter((b) => b.includes(i)).map((b) => {
            const drawn = b.filter((w) => p.lines[w]).length;
            return drawn === 3 ? -1 : (drawn === 2 ? 1 : 0);
        }).map((x) => (x === -1 ? 9 : x)));
        const order = (x) => (x === 9 ? -1 : x);
        return free.map((i) => [i, order(risk(i))]).sort((a, b) => a[1] - b[1]).map(([i]) => i);
    },
    play: (p, i) => {
        const lines = p.lines.slice();
        lines[i] = 1;
        const closed = DB_BOXES.filter((b) => b.includes(i) && b.every((w) => lines[w])).length;
        const score = p.score.slice();
        score[p.turn] += closed;
        return { lines, score, turn: closed ? p.turn : 1 - p.turn };
    },
    winner: (p) => (p.score[0] + p.score[1] < 9 ? null : (p.score[0] > p.score[1] ? 0 : 1)),
    score: (p, me) => {
        const ready = DB_BOXES.filter((b) => b.filter((w) => p.lines[w]).length === 3).length;
        return 10 * (p.score[me] - p.score[1 - me]) + (p.turn === me ? 6 : -6) * ready;
    }
};
const dotsandboxes = {
    move(s, bot) {
        const lines = [...s.hLines.flat(), ...s.vLines.flat()].map((v) => (v === null ? 0 : 1));
        const i = choose(dbRules, { lines, score: s.scores, turn: bot.me }, bot, { nodes: [80, 1200, 7000], depth: [1, 3, 24] });
        return i < 12 ? { type: 'h', row: Math.floor(i / 3), col: i % 3 } : { type: 'v', row: Math.floor((i - 12) / 4), col: (i - 12) % 4 };
    }
};

// ---- Sim ----
const SIM_EDGES = [0, 1, 2, 3, 4, 5].flatMap((a) => [0, 1, 2, 3, 4, 5].filter((b) => b > a).map((b) => [a, b]));
const simId = (a, b) => SIM_EDGES.findIndex(([x, y]) => x === Math.min(a, b) && y === Math.max(a, b));
const SIM_TRIANGLES = [];
for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) for (let c = b + 1; c < 6; c++) SIM_TRIANGLES.push([simId(a, b), simId(b, c), simId(a, c)]);
const simLoses = (edges, i, who) => SIM_TRIANGLES.some((t) => t.includes(i) && t.every((e) => e === i || edges[e] === who));
const simRules = {
    turn: (p) => p.turn,
    moves: (p) => p.edges.flatMap((v, i) => (v === null ? [i] : [])),
    play: (p, i) => {
        const edges = p.edges.slice();
        edges[i] = p.turn;
        return { edges, turn: 1 - p.turn, lost: simLoses(p.edges, i, p.turn) ? p.turn : null };
    },
    winner: (p) => (p.lost !== null ? 1 - p.lost : null),
    score: (p, me) => {
        const safe = (who) => p.edges.filter((v, i) => v === null && !simLoses(p.edges, i, who)).length;
        return safe(me) - safe(1 - me);
    }
};
const sim = {
    move(s, bot) {
        const edges = SIM_EDGES.map(([a, b]) => s.matrix[a][b]);
        const [a, b] = SIM_EDGES[choose(simRules, { edges, turn: bot.me, lost: null }, bot, { nodes: [40, 700, 6000] })];
        return { a, b };
    }
};

// ---- Nim (last stone loses): solved ----
const nim = {
    move(s, bot) {
        const moves = s.rows.flatMap((n, row) => Array.from({ length: n }, (_, i) => ({ row, count: i + 1 })));
        const good = moves.filter(({ row, count }) => {
            const after = s.rows.map((n, i) => (i === row ? n - count : n));
            const big = after.filter((n) => n > 1).length;
            // Classic misere rule: keep the nim-sum at zero until only single stones are left,
            // then leave an odd number of them.
            if (big === 0) return after.filter((n) => n === 1).length % 2 === 1;
            return after.reduce((x, n) => x ^ n, 0) === 0;
        });
        const harmless = moves.filter((m) => s.rows.reduce((a, n) => a + n, 0) > m.count);
        return bot.pick(good.length && bot.chance(bot.byLevel(0.25, 0.7, 1)) ? good : (harmless.length ? harmless : moves));
    }
};

// ---- Chomp: solved by memoised search over row lengths ----
const chompLost = new Map([['1,0,0,0', true]]);
const chompBite = (rows, r, c) => rows.map((n, i) => (i >= r ? Math.min(n, c) : n));
function chompIsLost(rows) {
    const key = rows.join();
    if (!chompLost.has(key)) {
        let lost = true;
        for (let r = 0; r < 4 && lost; r++) {
            for (let c = 0; c < rows[r] && lost; c++) if ((r || c) && chompIsLost(chompBite(rows, r, c))) lost = false;
        }
        chompLost.set(key, lost);
    }
    return chompLost.get(key);
}
const chomp = {
    move(s, bot) {
        const rows = s.grid.map((r) => r.filter(Boolean).length);
        const all = rows.flatMap((n, row) => Array.from({ length: n }, (_, col) => ({ row, col })));
        const safe = all.filter((m) => m.row || m.col);
        const good = safe.filter((m) => chompIsLost(chompBite(rows, m.row, m.col)));
        if (good.length && bot.chance(bot.byLevel(0.2, 0.65, 1))) return bot.pick(good);
        // With no winning bite, small nibbles leave the most room for a mistake.
        const small = safe.filter((m) => rows.reduce((a, n, i) => a + (i >= m.row ? Math.max(0, n - m.col) : 0), 0) <= 4);
        return bot.pick(small.length ? small : (safe.length ? safe : all));
    }
};

module.exports = { tictactoe, connectfour, gomoku, ultimatettt, reversi, checkers, mancala, dotsandboxes, sim, nim, chomp };
