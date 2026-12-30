// Small DOM toolkit shared by the shell and every game client.
(function (root) {
    const SVG = 'http://www.w3.org/2000/svg';

    // Only writes what changed, so re-rendering a 225-cell board on every state is cheap
    // and never restarts a CSS animation or drops keyboard focus.
    function put(el, props) {
        for (const key in props) {
            const value = props[key];
            if (key === 'text') {
                const text = value === null || value === undefined ? '' : String(value);
                if (el.textContent !== text) el.textContent = text;
            } else if (key === 'css') {
                for (const name in value) {
                    const v = String(value[name]);
                    if (el.style.getPropertyValue(name) !== v) el.style.setProperty(name, v);
                }
            } else if (key.startsWith('on') && typeof value === 'function') {
                el.addEventListener(key.slice(2), value);
            } else if (value === false || value === null || value === undefined) {
                if (el.hasAttribute(key)) el.removeAttribute(key);
            } else {
                const v = value === true ? '' : String(value);
                if (el.getAttribute(key) !== v) el.setAttribute(key, v);
            }
        }
        return el;
    }

    function fill(el, kids) {
        for (const kid of kids.flat(Infinity)) {
            if (kid === null || kid === undefined || kid === false) continue;
            el.append(kid.nodeType ? kid : String(kid));
        }
        return el;
    }

    const h = (tag, props, ...kids) => fill(put(document.createElement(tag), props || {}), kids);
    const s = (tag, props, ...kids) => fill(put(document.createElementNS(SVG, tag), props || {}), kids);

    // Trusted, static markup only (our own artwork).
    function art(markup, className, viewBox = '0 0 120 120') {
        const el = s('svg', { viewBox, class: className, 'aria-hidden': 'true', focusable: 'false' });
        el.innerHTML = markup;
        return el;
    }

    // A square on a board. It stays focusable when it cannot be played, so keyboard users
    // keep their place while the opponent thinks.
    function cell(el, { cls, label, on }) {
        return put(el, { class: cls, 'aria-label': label, 'aria-disabled': on ? null : 'true' });
    }

    // Board of real buttons. Tab reaches the board once; arrow keys move inside it.
    function grid({ rows, cols, label, cls = '', onpick }) {
        const cells = Array.from({ length: rows * cols }, (_, i) => h('button', {
            type: 'button', tabindex: i === 0 ? 0 : -1, 'data-i': i
        }));
        const el = h('div', { class: `grid ${cls}`, role: 'group', 'aria-label': label, 'data-nav': 'grid', css: { '--rows': rows, '--cols': cols } }, cells);
        el.addEventListener('click', (e) => {
            const button = e.target.closest('button[data-i]');
            if (!button || button.getAttribute('aria-disabled') === 'true') return;
            const i = Number(button.dataset.i);
            onpick(Math.floor(i / cols), i % cols, i, button);
        });
        return { el, cells, at: (r, c) => cells[r * cols + c] };
    }

    // Arrow keys jump to the nearest button in that direction. Works for any layout.
    const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    function navigate(event) {
        const dir = ARROWS[event.key];
        const from = event.target;
        const area = dir && from.closest && from.closest('[data-nav]');
        if (!area || from.matches('input, textarea')) return;
        const a = from.getBoundingClientRect();
        const ax = a.x + a.width / 2;
        const ay = a.y + a.height / 2;
        let best = null;
        let bestScore = Infinity;
        for (const el of area.querySelectorAll('button:not([disabled]), [tabindex][role="button"]')) {
            if (el === from) continue;
            const b = el.getBoundingClientRect();
            if (!b.width && !b.height) continue;
            const dx = b.x + b.width / 2 - ax;
            const dy = b.y + b.height / 2 - ay;
            const along = dx * dir[0] + dy * dir[1];
            const across = Math.abs(dx * dir[1]) + Math.abs(dy * dir[0]);
            if (along < 2 || across > along * 2.5) continue;
            const score = along + across * 2;
            if (score < bestScore) { bestScore = score; best = el; }
        }
        event.preventDefault();
        if (!best) return;
        if (area.dataset.nav === 'grid') {
            from.setAttribute('tabindex', '-1');
            best.setAttribute('tabindex', '0');
        }
        best.focus();
    }

    // Letters or digits on screen for touch; the same handler serves a physical keyboard.
    function keyboard({ rows, onkey, label = 'Keyboard', cls = '' }) {
        const keys = new Map();
        const names = { Enter: 'Enter', Backspace: 'Delete' };
        const el = h('div', { class: `keys ${cls}`, role: 'group', 'aria-label': label, 'data-nav': 'keys' }, rows.map((row) => (
            h('div', { class: 'keys-row' }, row.map((key) => {
                const button = h('button', {
                    type: 'button', class: names[key] ? 'key wide' : 'key', 'aria-label': names[key] || key,
                    onclick: () => { if (button.getAttribute('aria-disabled') !== 'true') onkey(key); }
                }, key === 'Backspace' ? art('<path d="M9 5h11a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-7-7zM12 9l6 6m0-6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>', 'key-icon', '0 0 24 24') : names[key] || key);
                keys.set(key, button);
                return button;
            }))
        )));
        return { el, keys };
    }
    const QWERTY = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'].map((r) => r.split(''));

    // A die whose pips are dots, not a font glyph.
    const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
    function die(cls = '') {
        const dots = Array.from({ length: 9 }, () => h('i'));
        const el = h('div', { class: `die ${cls}`, role: 'img', 'aria-label': 'Die, not rolled yet' }, dots);
        const show = (v) => dots.forEach((d, i) => put(d, { class: PIPS[v].includes(i) ? 'on' : null }));
        return {
            el,
            set(value, roll) {
                put(el, { 'aria-label': value ? `Die shows ${value}` : 'Die, not rolled yet' });
                show(value || 5);
                el.classList.toggle('idle', !value);
                if (roll) replay(el, 'rolling');
            }
        };
    }

    // A playing card. A joker has no suit; wild marks a card that counts as one.
    const SUITS = {
        '\u2660': ['spades', 'M12 2C8 7 3 9.500 3 14a4.500 4.500 0 0 0 8 2.800L9.500 22h5L13 16.800A4.500 4.500 0 0 0 21 14c0-4.500-5-7-9-12z'], '\u2665': ['hearts', 'M12 21C5 15 2 12 2 8a5 5 0 0 1 10-2A5 5 0 0 1 22 8c0 4-3 7-10 13z'],
        '\u2666': ['diamonds', 'M12 2l8 10-8 10-8-10z'], '\u2663': ['clubs', 'M12 2.500a4.700 4.700 0 0 0-4 7.200 4.700 4.700 0 1 0 3 7.600L9.500 22h5L13 17.300a4.700 4.700 0 1 0 3-7.600 4.700 4.700 0 0 0-4-7.200z']
    };
    const STAR = 'M12 2l3 6.700 7.300.700-5.500 4.900 1.600 7.200L12 17.700l-6.400 3.800 1.600-7.200L1.700 9.400 9 8.700z';
    const FACES = { A: 'ace', K: 'king', Q: 'queen', J: 'jack' };
    const cardName = (c) => (c.suit ? `${FACES[c.rank] || c.rank} of ${SUITS[c.suit][0]}` : 'joker');
    function playing(c, { tag = 'span', wild = false, class: cls = '', ...props } = {}) {
        const red = c.suit === '\u2665' || c.suit === '\u2666';
        return h(tag, { class: `playing${red ? ' red' : ''}${c.suit ? '' : ' joker'}${wild ? ' wild' : ''}${cls ? ` ${cls}` : ''}`, 'aria-label': tag === 'button' ? cardName(c) + (wild && c.suit ? ', counts as a joker' : '') : null, ...props },
            h('b', { text: c.suit ? c.rank : 'J' }), wild && c.suit && art(`<path d="${STAR}" fill="currentColor"/>`, 'wild-star', '0 0 24 24'), art(`<path d="${c.suit ? SUITS[c.suit][1] : STAR}" fill="currentColor"/>`, 'suit', '0 0 24 24'));
    }

    // Restart a one-shot CSS animation class.
    function replay(el, name) {
        el.classList.remove(name);
        void el.offsetWidth;
        el.classList.add(name);
        el.addEventListener('animationend', () => el.classList.remove(name), { once: true });
    }

    const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
    const dots = (won, needed, cls = '') => h('span', { class: `rounds ${cls}` },
        Array.from({ length: needed }, (_, i) => h('i', { class: i < won ? 'on' : null })));

    // Touch screens have no hover, so a tap previews and a second tap commits.
    const touchOnly = () => root.matchMedia('(hover: none)').matches;
    const calm = () => root.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const store = {
        get(key, fallback) {
            try {
                const raw = root.localStorage.getItem(`hub.${key}`);
                return raw === null ? fallback : JSON.parse(raw);
            } catch { return fallback; }
        },
        set(key, value) {
            try { root.localStorage.setItem(`hub.${key}`, JSON.stringify(value)); } catch { /* private mode */ }
        }
    };

    // Sounds are synthesised, so there is nothing to download.
    const NOTES = {
        tap: [[520, 0, 0.05, 'triangle', 0.12]],
        place: [[300, 0, 0.07, 'sine', 0.3], [150, 0.01, 0.09, 'sine', 0.25]],
        turn: [[660, 0, 0.08, 'sine', 0.12], [880, 0.09, 0.12, 'sine', 0.12]],
        good: [[660, 0, 0.09, 'triangle', 0.16], [990, 0.08, 0.14, 'triangle', 0.16]],
        bad: [[190, 0, 0.16, 'sawtooth', 0.07]],
        roll: [0, 0.05, 0.1, 0.16, 0.23].map((t, i) => [210 + (i % 2) * 70, t, 0.035, 'square', 0.05]),
        win: [523, 659, 784, 1047].map((f, i) => [f, i * 0.11, 0.24, 'triangle', 0.18]),
        lose: [392, 330, 262].map((f, i) => [f, i * 0.15, 0.26, 'triangle', 0.13])
    };
    let audio = null;
    function sound(name) {
        if (store.get('mute', false) || !NOTES[name]) return;
        const Ctx = root.AudioContext || root.webkitAudioContext;
        if (!Ctx || (root.navigator.userActivation && !root.navigator.userActivation.hasBeenActive)) return;
        audio = audio || new Ctx();
        if (audio.state === 'suspended') audio.resume();
        for (const [freq, at, length, type, volume] of NOTES[name]) {
            const osc = audio.createOscillator();
            const gain = audio.createGain();
            const t = audio.currentTime + at;
            osc.type = type;
            osc.frequency.value = freq;
            gain.gain.setValueAtTime(volume, t);
            gain.gain.exponentialRampToValueAtTime(0.001, t + length);
            osc.connect(gain).connect(audio.destination);
            osc.start(t);
            osc.stop(t + length + 0.02);
        }
    }
    function buzz(ms) {
        if (!store.get('mute', false) && root.navigator.vibrate) {
            try { root.navigator.vibrate(ms); } catch { /* not allowed here */ }
        }
    }

    root.Kit = { h, s, art, put, cell, grid, navigate, keyboard, QWERTY, die, playing, cardName, replay, plural, dots, touchOnly, calm, store, sound, buzz };
})(window);
