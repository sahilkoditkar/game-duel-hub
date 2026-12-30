// Game box artwork, drawn as SVG so all the pictures cost about 4 KB on the wire.
(function (root) {
    const R = '#F04E37', B = '#2F63F0', Y = '#FFCB2E', K = '#1D1B26', W = '#FFFFFF', G = '#1F9D6B', O = '#C9883F';
    const c = (x, y, r, f, more = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}" ${more}/>`;
    const b = (x, y, w, h, f, r = 0, more = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${f}" ${more}/>`;
    const p = (d, f, more = '') => `<path d="${d}" fill="${f}" ${more}/>`;
    const l = (d, stroke, w, more = '') => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${more}/>`;
    const g = (t, body) => `<g transform="${t}">${body}</g>`;
    const t = (x, y, size, f, text) => `<text x="${x}" y="${y}" font-family="Lilita One, sans-serif" font-size="${size}" fill="${f}" text-anchor="middle">${text}</text>`;
    const range = (n) => Array.from({ length: n }, (_, i) => i);
    const token = (x, y, r, f) => c(x, y, r, f) + c(x, y, r * 0.62, 'none', 'stroke="#fff" stroke-opacity=".45" stroke-width="2.5"');
    const card = (x, y, turn, f, mark) => g(`translate(${x} ${y}) rotate(${turn})`, b(-19, -27, 38, 54, W, 6) + t(0, 12, 34, f, mark));
    const pips = (x, y, d, spots) => spots.map(([i, j]) => c(x + i * d, y + j * d, d * 0.42, K)).join('');
    const heart = 'M0 14C-20 0-14-14-6-13-2-13 0-9 0-7 0-9 2-13 6-13 14-14 20 0 0 14Z';

    const ART = {
        tictactoe: b(18, 18, 84, 84, W, 12) + l('M46 26v68M74 26v68M26 46h68M26 74h68', '#D9D6E4', 4)
            + l('M27 27l12 12M39 27L27 39M54 54l12 12M66 54L54 66M81 81l12 12M93 81L81 93', R, 7) + [[60, 33], [33, 60], [87, 33]].map(([x, y]) => c(x, y, 7.5, 'none', `stroke="${B}" stroke-width="6.5"`)).join(''),
        connectfour: b(12, 30, 96, 96, '#E79A00', 12) + range(4).flatMap((x) => range(4).map((y) => {
            const f = { '0,3': R, '1,3': B, '1,2': R, '2,3': B, '2,2': B, '2,1': R, '3,3': R, '3,2': B, '3,1': B }[`${x},${y}`];
            return c(27 + x * 22, 45 + y * 22, 8.5, f || '#B87600');
        })).join('') + c(93, 17, 9, R),
        gomoku: b(8, 8, 104, 104, O, 8) + l(range(5).map((i) => `M${20 + i * 20} 8v104M8 ${20 + i * 20}h104`).join(''), '#8A5A22', 1.8)
            + [[20, 80], [40, 60], [60, 40], [80, 20]].map(([x, y]) => c(x, y, 9, R)).join('') + [[60, 60], [40, 40], [80, 60], [60, 80]].map(([x, y]) => c(x, y, 9, B)).join('') + c(100, 0, 9, R),
        ultimatettt: range(9).map((i) => {
            const x = 12 + (i % 3) * 33, y = 12 + Math.floor(i / 3) * 33;
            const big = { 0: 'x', 4: 'x', 2: 'o' }[i];
            return b(x, y, 30, 30, W, 5) + (big === 'x' ? l(`M${x + 8} ${y + 8}l14 14M${x + 22} ${y + 8}l-14 14`, R, 6) : big === 'o' ? c(x + 15, y + 15, 7.5, 'none', `stroke="${B}" stroke-width="5.5"`)
                : range(9).map((k) => c(x + 7 + (k % 3) * 8, y + 7 + Math.floor(k / 3) * 8, 2.4, (i * 5 + k * 3) % 7 === 0 ? R : (i + k) % 4 === 0 ? B : '#DDDAE6')).join(''));
        }).join(''),
        reversi: b(8, 8, 104, 104, G, 10) + l('M34 8v104M60 8v104M86 8v104M8 34h104M8 60h104M8 86h104', '#15734E', 2.5)
            + [[47, 47, B], [73, 73, B], [47, 73, R], [73, 47, R], [21, 47, R], [99, 47, R], [73, 99, B]].map(([x, y, f]) => c(x, y + 1.5, 10, '#0E4F36') + c(x, y, 10, f)).join(''),
        checkers: range(16).map((i) => b(8 + (i % 4) * 26, 8 + Math.floor(i / 4) * 26, 26, 26, (i + Math.floor(i / 4)) % 2 ? '#8C5A3C' : '#F6DFC0')).join('')
            + token(47, 21, 10, B) + token(99, 21, 10, B) + token(73, 47, 10, B) + token(47, 73, 10, R) + token(21, 99, 10, R) + token(73, 99, 10, R) + p('M41 77l-1-9 4 3 3-5 3 5 4-3-1 9z', Y),
        mancala: b(4, 34, 112, 56, '#9B6234', 26) + [[36, 50], [60, 50], [84, 50], [36, 75], [60, 75], [84, 75]].map(([x, y]) => c(x, y, 10, '#6E4120')).join('')
            + b(9, 44, 14, 36, '#6E4120', 7) + b(97, 44, 14, 36, '#6E4120', 7)
            + [[33, 48, R], [39, 52, Y], [35, 54, B], [58, 49, B], [63, 52, R], [84, 50, Y], [33, 73, Y], [39, 77, R], [61, 74, B], [81, 73, R], [87, 74, B], [84, 79, Y], [16, 52, R], [16, 60, B], [104, 68, Y], [104, 60, R]].map(([x, y, f]) => c(x, y, 3.8, f)).join(''),
        dotsandboxes: b(24, 24, 36, 36, R, 0, 'opacity=".85"') + b(60, 60, 36, 36, B, 0, 'opacity=".85"') + l('M24 24h36v36H24zM60 60h36v36H60z', K, 5) + l('M24 60v36h36', K, 5)
            + range(9).map((i) => c(24 + (i % 3) * 36, 24 + Math.floor(i / 3) * 36, 6.5, K)).join(''),
        sim: l('M60 14L100 37 20 83M100 83L60 106 20 37', B, 5, 'stroke-dasharray="9 8"') + p('M100 37L100 83 60 14z', R, 'opacity=".3"') + l('M100 37V83L60 14zM20 37v46', R, 5.5)
            + [[60, 14], [100, 37], [100, 83], [60, 106], [20, 83], [20, 37]].map(([x, y]) => c(x, y, 8.5, K)).join(''),
        nim: [1, 3, 5, 7].map((n, r) => range(n).map((i) => {
            const x = 60 + (i - (n - 1) / 2) * 15.5, y = 24 + r * 25;
            return `<ellipse cx="${x}" cy="${y}" rx="6.8" ry="10" fill="${r === 2 && i > 2 ? R : '#4B4760'}"/>`;
        }).join('')).join(''),
        chomp: range(12).filter((i) => i !== 11 && i !== 10 && i !== 7).map((i) => {
            const x = 10 + (i % 4) * 26, y = 22 + Math.floor(i / 4) * 26;
            return b(x, y, 24, 24, i ? '#7A4526' : G, 4) + b(x + 5, y + 5, 14, 14, i ? '#935A36' : '#35B983', 3);
        }).join('') + l('M17 29l10 10M27 29L17 39', W, 4),
        mastermind: b(14, 12, 92, 96, W, 12) + range(3).map((r) => range(4).map((i) => b(21 + i * 20.5, 20 + r * 28, 17, 24, [['#E3E0EC', Y, '#E3E0EC', G], [G, '#E3E0EC', Y, G], [G, G, G, G]][r][i], 5)
            + t(29.5 + i * 20.5, 39 + r * 28, 18, r === 2 || (r + i) % 4 === 3 ? W : K, [[3, 8, 1, 6], [2, 5, 8, 6], [2, 0, 8, 6]][r][i])).join('')).join(''),
        battleship: p('M0 78q15-9 30 0t30 0 30 0 30 0v42H0z', B) + p('M14 62h92l-12 24H28z', '#3B384D') + b(38, 46, 36, 16, '#5A5673', 3) + b(50, 32, 9, 14, R, 2) + b(78, 54, 22, 5, '#5A5673', 2.5)
            + p('M0 90q15-9 30 0t30 0 30 0 30 0v30H0z', '#1E48BF') + [[48, 54], [58, 54], [67, 54]].map(([x, y]) => c(x, y, 3, Y)).join(''),
        memory: g('translate(34 60) rotate(-9)', b(-20, -30, 40, 60, B, 7) + b(-14, -24, 28, 48, 'none', 4, 'stroke="#fff" stroke-opacity=".55" stroke-width="3"')) + g('translate(82 46) rotate(8)', b(-20, -30, 40, 60, W, 7) + p(heart, R, 'transform="scale(1.05)"')) + g('translate(74 84) rotate(3)', b(-20, -30, 40, 60, W, 7) + p(heart, R, 'transform="scale(1.05)"')),
        hangman: [[34, 34, R], [58, 24, Y], [82, 36, R]].map(([x, y, f]) => l(`M${x} ${y + 15}Q58 62 58 82`, K, 1.8) + `<ellipse cx="${x}" cy="${y}" rx="13" ry="16" fill="${f}"/>` + `<ellipse cx="${x - 4}" cy="${y - 6}" rx="3" ry="5" fill="#fff" opacity=".6"/>`).join('') + p('M46 82h24l-4 18H50z', O) + l('M20 108h14M42 108h14M64 108h14M86 108h14', K, 5),
        wordchain: [['D', 12, 14], ['O', 36, 14], ['G', 60, 14], ['G', 60, 48], ['U', 60, 72], ['M', 60, 96]].map(([ch, x, y], i) => (i === 3 ? '' : b(x, y, 22, 22, i === 2 ? Y : W, 5) + t(x + 11, y + 17.5, 18, K, ch))).join('') + l('M71 40v5M71 62v6', K, 4) + b(60, 48, 22, 22, Y, 5) + t(71, 65.5, 18, K, 'G') + b(84, 96, 22, 22, W, 5) + t(95, 113.5, 18, K, 'E'),
        wordle: [['C', G, W], ['R', W, K], ['O', Y, K], ['W', W, K], ['C', G, W], ['L', G, W], ['U', G, W], ['E', G, W]].map(([ch, f, ink], i) => b(9 + (i % 4) * 26, 34 + Math.floor(i / 4) * 27, 24, 24, f, 5) + t(21 + (i % 4) * 26, 53 + Math.floor(i / 4) * 27, 20, ink, ch)).join(''),
        anagram: [['W', 26, 34, -12], ['O', 60, 26, 7], ['R', 93, 38, -5], ['D', 36, 76, 9], ['S', 78, 82, -10]].map(([ch, x, y, a]) => g(`translate(${x} ${y}) rotate(${a})`, b(-15, -13, 30, 30, '#D9A95B', 6) + b(-15, -15, 30, 30, '#FFE7BF', 6) + t(0, 8.5, 25, K, ch))).join(''),
        typing: b(6, 40, 108, 56, K, 10) + [10, 9, 8].map((n, r) => range(n).map((i) => b(12 + r * 4 + i * 9.8, 47 + r * 12, 7.6, 9, r === 1 && i === 3 ? R : r === 0 && i === 7 ? B : '#EDEBF5', 2.4)).join('')).join('') + b(38, 84, 44, 7, '#EDEBF5', 3) + l('M22 24h40', K, 6) + l('M74 15v18', R, 5),
        trivia: b(10, 16, 74, 60, W, 14) + p('M26 74l-4 20 22-19z', W) + t(47, 66, 54, B, '?') + b(66, 62, 46, 38, R, 12) + p('M96 98l6 14-20-13z', R) + l('M78 80l7 8 14-15', W, 6),
        snakes: range(16).map((i) => b(8 + (i % 4) * 26, 8 + Math.floor(i / 4) * 26, 26, 26, (i + Math.floor(i / 4)) % 2 ? '#FFE3D6' : W)).join('') + l('M24 98L42 28M38 102L56 32', O, 4.5) + l('M29 82l13 3M33 66l13 3M37 50l13 3M41 34l13 3', O, 4) + l('M88 22c-18 14 14 24-4 38s16 18 2 38', G, 9) + c(88, 21, 7.5, G) + c(86, 19, 1.6, W) + c(91, 19, 1.6, W),
        pig: g('translate(42 66) rotate(-12)', b(-27, -27, 54, 54, W, 12) + pips(0, 0, 14, [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]])) + g('translate(86 42) rotate(14)', b(-20, -20, 40, 40, R, 9) + c(0, 0, 6, W)),
        blackjack: card(46, 62, -10, K, 'A') + card(76, 60, 9, R, 'K') + g('translate(94 95)', c(0, 0, 14, B) + c(0, 0, 8, 'none', 'stroke="#fff" stroke-width="2.5" stroke-dasharray="4 3"')),
        rummy: card(32, 66, -16, R, '5') + card(60, 58, 0, R, '6') + card(88, 66, 16, R, '7') + g('translate(60 98)', c(0, 0, 13, B) + p('M0-8l2.400 5 5.600.600-4.200 3.700 1.200 5.500L0 4 -5 6.800l1.200-5.500L-8-2.400l5.600-.600z', W)),
        bingo: b(14, 14, 92, 92, W, 10) + range(16).map((i) => {
            const x = 28 + (i % 4) * 21.3, y = 28 + Math.floor(i / 4) * 21.3;
            return i % 5 === 0 ? c(x, y, 9.5, R) : [1, 7, 14].includes(i) ? c(x, y, 9.5, '#F9C5BC') : t(x, y + 5, 14, K, [0, 7, 22, 3, 18, 0, 9, 14, 25, 11, 0, 6, 2, 19, 5, 0][i] || 4);
        }).join(''),
        rps: p('M14 62c0-16 10-24 24-24s22 10 22 24-10 22-24 22-22-8-22-22z', '#6B6780') + p('M22 56c4-8 10-11 18-11', 'none', 'stroke="#fff" stroke-opacity=".5" stroke-width="4" stroke-linecap="round"') + g('translate(84 36) rotate(12)', b(-18, -24, 36, 46, W, 4) + l('M-9-13h18M-9-4h18M-9 5h11', '#C7C3D6', 3.5)) + l('M66 84l38 18M66 102l38-18', K, 5) + c(60, 81, 6.5, 'none', `stroke="${R}" stroke-width="5"`) + c(60, 105, 6.5, 'none', `stroke="${R}" stroke-width="5"`),
        speedmath: t(34, 58, 50, W, '7') + t(88, 58, 50, W, '8') + l('M54 35l16 16M70 35L54 51', K, 7) + b(16, 72, 88, 34, W, 10) + l('M28 84h12M28 93h12', K, 5) + t(74, 98, 26, R, '56')
    };

    const ICONS = {
        back: 'M15 5l-7 7 7 7', close: 'M6 6l12 12M18 6L6 18', help: 'M9 9a3 3 0 1 1 4.5 2.6c-1 .6-1.5 1.1-1.5 2.4M12 17.5v.01',
        sound: 'M4 10v4h4l5 4V6L8 10zM16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11', mute: 'M4 10v4h4l5 4V6L8 10zM17 10l4 4M21 10l-4 4',
        sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4', moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z',
        search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5L20 20', copy: 'M9 9h10v10H9zM15 9V5H5v10h4', share: 'M12 15V4M8 7.5L12 3.5l4 4M6 12v7h12v-7', check: 'M5 12.5l4.5 4.5L19 7.5', shuffle: 'M4 7h3c5 0 5 10 10 10h3M4 17h3c1.6 0 2.7-1 3.5-2.3M20 7h-3c-1.600 0-2.700 1-3.500 2.300M17.500 4.500L20 7l-2.500 2.500M17.500 14.500L20 17l-2.500 2.500'
    };
    root.Art = {
        game: (id) => root.Kit.art(ART[id] || '', 'art'),
        icon: (name) => root.Kit.art(`<path d="${ICONS[name]}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`, 'icon', '0 0 24 24')
    };
})(window);
