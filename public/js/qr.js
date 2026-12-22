// Minimal QR encoder for invite links: byte mode, error correction M, versions 1 to 9.
// Loaded only on the waiting screen.
(function (root) {
    // [data codewords per block group..., error correction codewords per block], ISO 18004 table 9
    const BLOCKS = [null, [[16], 10], [[28], 16], [[44], 26], [[32, 32], 18], [[43, 43], 24], [[27, 27, 27, 27], 16], [[31, 31, 31, 31], 18], [[38, 38, 39, 39], 22], [[36, 36, 36, 37, 37], 22]];
    const ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46]];

    const EXP = [], LOG = [];
    for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x > 255) x ^= 0x11d; }
    const mul = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);

    function errorWords(data, n) {
        let gen = [1];
        for (let i = 0; i < n; i++) gen = gen.concat(0).map((c, k) => c ^ mul(k ? gen[k - 1] : 0, EXP[i]));
        const rest = data.concat(Array(n).fill(0));
        for (let i = 0; i < data.length; i++) {
            const lead = rest[i];
            if (lead) gen.forEach((g, k) => { rest[i + k] ^= mul(g, lead); });
        }
        return rest.slice(data.length);
    }

    function codewords(text) {
        const bytes = [...new TextEncoder().encode(text)];
        const version = BLOCKS.findIndex((b) => b && b[0].reduce((x, y) => x + y) >= bytes.length + 2);
        if (version < 1) throw new Error('Too long for a QR code');
        const [sizes, ecc] = BLOCKS[version];
        const capacity = sizes.reduce((x, y) => x + y);
        // Mode 0100, 8-bit length, data, terminator: everything is shifted by half a byte.
        const nibbles = [4, bytes.length >> 4, bytes.length & 15, ...bytes.flatMap((b) => [b >> 4, b & 15]), 0];
        const data = [];
        for (let i = 0; i < nibbles.length; i += 2) data.push((nibbles[i] << 4) | (nibbles[i + 1] || 0));
        for (let pad = 0xec; data.length < capacity; pad ^= 0xec ^ 0x11) data.push(pad);
        let at = 0;
        const blocks = sizes.map((n) => data.slice(at, at += n));
        const extra = blocks.map((b) => errorWords(b, ecc));
        const weave = (list) => Array.from({ length: Math.max(...list.map((b) => b.length)) }, (_, i) => list.map((b) => b[i]).filter((v) => v !== undefined)).flat();
        return { version, words: [...weave(blocks), ...weave(extra)] };
    }

    // BCH remainder for the format and version information strips.
    function bch(value, poly, bits) {
        let v = value << bits;
        for (let i = 31 - Math.clz32(v); i >= bits; i = 31 - Math.clz32(v)) v ^= poly << (i - bits);
        return (value << bits) | v;
    }

    function matrix(text) {
        const { version, words } = codewords(text);
        const n = version * 4 + 17;
        const grid = Array.from({ length: n }, () => Array(n).fill(null));
        const set = (r, c, v) => { if (r >= 0 && c >= 0 && r < n && c < n) grid[r][c] = v ? 1 : 0; };
        for (const [r0, c0] of [[0, 0], [0, n - 7], [n - 7, 0]]) {
            for (let r = -1; r < 8; r++) for (let c = -1; c < 8; c++) {
                const ring = Math.max(Math.abs(r - 3), Math.abs(c - 3));
                set(r0 + r, c0 + c, ring !== 2 && ring < 4);
            }
        }
        const marks = ALIGN[version];
        for (const r0 of marks) for (const c0 of marks) {
            if (grid[r0][c0] !== null && !(r0 === 6 && c0 > 8 && c0 < n - 9) && !(c0 === 6 && r0 > 8 && r0 < n - 9)) continue;
            for (let r = -2; r < 3; r++) for (let c = -2; c < 3; c++) set(r0 + r, c0 + c, Math.max(Math.abs(r), Math.abs(c)) !== 1);
        }
        for (let i = 8; i < n - 8; i++) {
            if (grid[6][i] === null) set(6, i, i % 2 === 0);
            if (grid[i][6] === null) set(i, 6, i % 2 === 0);
        }
        // Level M is 00 and we always use mask 0, so the format bits are constant.
        const format = bch(0, 0x537, 10) ^ 0x5412;
        for (let i = 0; i < 15; i++) {
            const bit = (format >> i) & 1;
            set(i < 6 ? i : i < 8 ? i + 1 : n - 15 + i, 8, bit);
            set(8, i < 8 ? n - 1 - i : i === 8 ? 7 : 14 - i, bit);
        }
        set(n - 8, 8, 1);
        if (version > 6) {
            const info = bch(version, 0x1f25, 12);
            for (let i = 0; i < 18; i++) {
                const a = Math.floor(i / 3), b = n - 11 + (i % 3);
                set(a, b, (info >> i) & 1);
                set(b, a, (info >> i) & 1);
            }
        }
        let k = 0;
        for (let right = n - 1, up = true; right > 0; right -= 2, up = !up) {
            if (right === 6) right--;
            for (let i = 0; i < n; i++) {
                const r = up ? n - 1 - i : i;
                for (const c of [right, right - 1]) {
                    if (grid[r][c] !== null) continue;
                    const bit = k < words.length * 8 ? (words[k >> 3] >> (7 - (k & 7))) & 1 : 0;
                    k++;
                    grid[r][c] = bit ^ ((r + c) % 2 === 0 ? 1 : 0);
                }
            }
        }
        return grid;
    }

    function svg(text) {
        const m = matrix(text);
        const n = m.length + 8;
        const d = m.flatMap((row, r) => row.map((v, c) => (v ? `M${c + 4} ${r + 4}h1v1h-1z` : ''))).join('');
        return root.Kit.s('svg', { viewBox: `0 0 ${n} ${n}`, role: 'img', 'aria-label': 'QR code for the invite link', 'shape-rendering': 'crispEdges' }, root.Kit.s('path', { d, fill: '#1D1B26' }));
    }
    const QR = { matrix, svg };
    if (typeof module !== 'undefined' && module.exports) module.exports = QR;
    else root.QR = QR;
})(typeof window !== 'undefined' ? window : this);
