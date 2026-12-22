// The shell: lobby, rooms, connection, turn status, clocks and results.
// A game client only draws its board; everything the 26 games share lives here.
(function () {
    const { h, s, put, store, sound, buzz, plural } = Kit;
    const { CATEGORIES, GAMES } = GAME_CATALOG;
    const { icon } = Art;
    const byId = new Map(GAMES.map((g) => [g.id, g]));
    const $ = (id) => document.getElementById(id);
    const REACTIONS = ['Nice one', 'Oops', 'Ha!', 'So close', 'Your move', 'Good game'];
    const LEVELS = [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']];

    const socket = io({ transports: ['websocket', 'polling'], tryAllTransports: true });

    // Everything about the room we are in; null in the lobby.
    let room = null;
    // Set while a request is in flight, so its error lands next to the control that caused it.
    let pending = null;

    // ---- session: lets a refresh or a dropped connection return to the same seat ----
    const session = {
        get() { try { return JSON.parse(sessionStorage.getItem('hub.session')); } catch { return null; } },
        set(v) { try { v ? sessionStorage.setItem('hub.session', JSON.stringify(v)) : sessionStorage.removeItem('hub.session'); } catch { /* blocked */ } }
    };
    const myName = () => store.get('name', '');

    // ---- views ----------------------------------------------------------------
    function show(view, game) {
        for (const id of ['lobby', 'wait', 'table']) $(id).hidden = id !== view;
        document.body.dataset.view = view;
        if (game) document.body.dataset.cat = game.category;
        document.title = game ? `${game.label} | Game Hub` : 'Game Hub';
        window.scrollTo(0, 0);
        const inRoom = Boolean(history.state && history.state.room);
        try {
            if (view !== 'lobby' && !inRoom) history.pushState({ room: true }, '', location.pathname);
            else if (view === 'lobby' && inRoom) history.back();
        } catch { /* history is unavailable in some embeds */ }
    }
    window.addEventListener('popstate', () => {
        if (!room) return;
        if (isLive() && !vsBot()) {
            history.pushState({ room: true }, '', location.pathname);
            confirmLeave();
        } else {
            leave();
        }
    });

    function toast(text, ms = 2600) {
        const box = $('toasts');
        const same = [...box.children].find((el) => el.textContent === text);
        if (same) same.remove();
        const el = h('p', { class: 'toast', text });
        box.append(el);
        while (box.children.length > 2) box.firstChild.remove();
        setTimeout(() => el.remove(), ms);
    }

    function banner(text) {
        put($('net'), { text: text || '', hidden: !text });
    }

    // ---- lobby ------------------------------------------------------------------
    let category = 'all';

    function gameCard(game, onclick) {
        return h('button', { type: 'button', class: 'game', onclick },
            h('span', { class: `game-art tint-${game.category}` }, Art.game(game.id)), h('b', { text: game.label }), h('small', { text: game.tagline }));
    }

    function drawShelves() {
        const query = $('search').value.trim().toLowerCase();
        const match = (g) => (category === 'all' || g.category === category)
            && (!query || `${g.label} ${g.tagline}`.toLowerCase().includes(query));
        const shelves = CATEGORIES.map((c) => [c, GAMES.filter((g) => g.category === c.id && match(g))]).filter(([, list]) => list.length);
        $('shelves').replaceChildren(...shelves.map(([c, list]) => h('section', { class: 'shelf', 'aria-label': c.label },
            h('h2', { text: c.label }), h('div', { class: 'shelf-grid', 'data-nav': 'cards' }, list.map((g) => gameCard(g, () => openGame(g)))))));
        put($('no-results'), { hidden: shelves.length > 0, text: `No game matches “${$('search').value.trim()}”.` });
        for (const chip of $('chips').children) put(chip, { 'aria-pressed': String(chip.dataset.id === category) });
    }

    function drawLobby() {
        $('hero-art').append(...['connectfour', 'wordle', 'snakes', 'battleship', 'checkers'].map((id) => h('span', { class: `tint-${byId.get(id).category}` }, Art.game(id))));
        $('chips').append(...[{ id: 'all', label: 'All games' }, ...CATEGORIES].map((c) => h('button', {
            type: 'button', class: 'chip', 'data-id': c.id, onclick: () => { category = c.id; drawShelves(); }
        }, c.label)));
        $('search').addEventListener('input', drawShelves);
        $('surprise').append(icon('shuffle'), 'Surprise me');
        $('surprise').addEventListener('click', () => openGame(GAMES[Math.floor(Math.random() * GAMES.length)]));
        $('edit-name').addEventListener('click', askName);
        $('join-form').addEventListener('submit', (e) => {
            e.preventDefault();
            joinRoom($('join-code').value, $('join-error'));
        });
        $('join-code').addEventListener('input', () => put($('join-error'), { text: '' }));
        drawName();
        drawShelves();
    }
    function drawName() {
        put($('name-label'), { text: myName() || 'Add name' });
    }

    // ---- dialogs ------------------------------------------------------------------
    function openSheet(small, ...content) {
        const sheet = $('sheet');
        put(sheet, { class: small ? 'sheet sheet-small' : 'sheet' });
        sheet.replaceChildren(h('button', { type: 'button', class: 'icon-button sheet-close', 'aria-label': 'Close', onclick: closeSheet }, icon('close')), ...content);
        if (!sheet.open) sheet.showModal();
        sheet.scrollTop = 0;
        return sheet;
    }
    function closeSheet() {
        if ($('sheet').open) $('sheet').close();
    }
    $('sheet').addEventListener('click', (e) => { if (e.target === $('sheet')) closeSheet(); });

    const nameField = (hint) => h('label', { class: 'field' }, 'Your name',
        h('input', { name: 'name', maxlength: 16, autocomplete: 'nickname', value: myName(), placeholder: 'Player' }), hint && h('small', { text: hint }));
    function saveName(form) {
        const input = form.querySelector('[name=name]');
        if (!input) return;
        store.set('name', input.value.trim().slice(0, 16));
        drawName();
    }

    function askName() {
        openSheet(true, h('form', {
            class: 'sheet-plain', onsubmit: (e) => { e.preventDefault(); saveName(e.target); closeSheet(); }
        }, h('h2', { id: 'sheet-title' }, 'What should we call you?'), nameField('Shown to the person you play. Saved on this device only.'),
        h('div', { class: 'sheet-actions' }, h('button', { class: 'button primary', type: 'submit' }, 'Save'))));
        $('sheet').querySelector('input').select();
    }

    function askJoin(code) {
        const error = h('p', { class: 'field-error', role: 'alert' });
        openSheet(true, h('form', {
            class: 'sheet-plain', onsubmit: (e) => { e.preventDefault(); saveName(e.target); joinRoom(code, error); }
        }, h('h2', { id: 'sheet-title' }, 'You have been invited to play'), h('p', { class: 'sheet-meta' }, `Room ${code}`), nameField(), error,
        h('div', { class: 'sheet-actions' }, h('button', { class: 'button primary', type: 'submit' }, 'Join the game'))));
    }

    const ruleList = (game) => h('ul', { class: 'rules' }, game.rules.map((r) => h('li', { text: r })));
    function recordText(game) {
        const r = store.get('records', {})[game.id];
        if (!r) return null;
        return `You have won ${r.w} and lost ${r.l}${r.d ? `, with ${plural(r.d, 'draw')}` : ''}.`;
    }

    function openGame(game) {
        loadBoard(game).catch(() => { /* asked for again when the game starts */ });
        const level = store.get('level', 'normal');
        const chosen = () => $('sheet').querySelector('[name=level]:checked').value;
        const start = (event, payload) => {
            saveName($('sheet'));
            sound('tap');
            request(event, { gameType: game.id, playerName: myName(), ...payload }, null);
        };
        openSheet(false, h('div', { class: 'sheet-game' },
            h('div', { class: `sheet-art tint-${game.category}` }, Art.game(game.id)),
            h('div', { class: 'sheet-body' },
                h('h2', { id: 'sheet-title', text: game.label }),
                h('p', { class: 'sheet-meta' }, `About ${plural(game.minutes, 'minute')}. ${recordText(game) || ''}`),
                ruleList(game),
                !myName() && nameField('Optional. Saved on this device only.'),
                h('div', { class: 'choices' },
                    h('div', { class: 'choice-bot' },
                        h('div', { class: 'levels', role: 'radiogroup', 'aria-label': 'Computer difficulty' }, LEVELS.map(([id, label]) => (
                            h('label', {}, h('input', { type: 'radio', name: 'level', value: id, checked: id === level }), label)))),
                        h('button', { type: 'button', class: 'button primary', autofocus: true, onclick: () => {
                            store.set('level', chosen());
                            start('create_room', { bot: chosen() });
                        } }, 'Play the computer')),
                    h('div', { class: 'choice-row' },
                        h('button', { type: 'button', class: 'button', onclick: () => start('create_room') }, 'Invite a friend'),
                        h('button', { type: 'button', class: 'button', onclick: () => start('quick_match') }, 'Find an opponent'))))));
    }

    function openRules() {
        const { game } = room;
        openSheet(true, h('div', { class: 'sheet-plain' }, h('h2', { id: 'sheet-title' }, 'How to play'), ruleList(game),
            h('div', { class: 'sheet-actions' }, h('button', { type: 'button', class: 'button primary', onclick: closeSheet }, 'Got it'))));
    }

    function openPicker() {
        openSheet(false, h('div', { class: 'sheet-plain' }, h('h2', { id: 'sheet-title' }, 'Pick another game'),
            h('p', { class: 'sheet-meta' }, vsBot() ? 'You keep the same opponent and score.' : `${names(1 - room.me)} has to agree. You keep the same room and score.`),
            h('div', { class: 'picker', 'data-nav': 'cards' }, GAMES.map((g) => gameCard(g, () => { closeSheet(); socket.emit('propose_game', { gameType: g.id }); })))));
    }

    function confirmLeave() {
        openSheet(true, h('div', { class: 'sheet-plain' }, h('h2', { id: 'sheet-title' }, 'Leave this game?'), h('p', { class: 'sheet-meta' }, `${names(1 - room.me)} will be told you left.`),
            h('div', { class: 'sheet-actions' },
                h('button', { type: 'button', class: 'button', onclick: closeSheet }, 'Keep playing'),
                h('button', { type: 'button', class: 'button primary', onclick: () => { closeSheet(); leave(); } }, 'Leave'))));
    }

    // ---- requests ---------------------------------------------------------------
    function request(event, data, errorEl) {
        if (pending) return;
        pending = { errorEl, timer: setTimeout(() => fail('No answer from the server. Try again.'), 8000) };
        socket.emit(event, data);
    }
    function settle() {
        if (pending) clearTimeout(pending.timer);
        pending = null;
    }
    function fail(message) {
        const el = pending && pending.errorEl;
        settle();
        if (el) put(el, { text: message });
        else toast(message);
    }
    function joinRoom(raw, errorEl) {
        const code = String(raw).toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (code.length !== 6) {
            put(errorEl, { text: 'Room codes have six letters or numbers.' });
            return;
        }
        put(errorEl, { text: '' });
        request('join_room', { roomId: code, playerName: myName() }, errorEl);
    }

    function leave() {
        socket.emit('leave_room');
        goHome();
    }
    function goHome() {
        settle();
        unmount();
        session.set(null);
        room = null;
        closeSheet();
        show('lobby');
        drawShelves();
    }

    // ---- waiting room -------------------------------------------------------------
    const inviteUrl = () => `${location.origin}${location.pathname}?room=${room.id}`;

    function openWait() {
        const { game } = room;
        show('wait', game);
        put($('wait-art'), { class: `wait-art tint-${game.category}` });
        $('wait-art').replaceChildren(Art.game(game.id));
        put($('wait-title'), { text: room.public ? `Finding you a ${game.label} opponent` : `${game.label} is ready` });
        put($('wait-text'), { text: room.public ? 'You will start as soon as someone else picks this game.' : 'Send this code or link to the person you want to play.' });
        put($('wait-status'), { text: room.public ? 'Looking' : 'Waiting for them to join' });
        $('wait-invite').hidden = room.public;
        if (room.public) return;
        put($('wait-code'), { 'aria-label': `Room code ${room.id.split('').join(' ')}` });
        $('wait-code').replaceChildren(...room.id.split('').map((ch) => h('b', { 'aria-hidden': 'true', text: ch })));
        $('share-link').hidden = !navigator.share; // phones: straight to the share sheet
        put($('copy-link'), { text: 'Copy invite link', class: navigator.share ? 'button' : 'button primary' });
        $('wait-qr').replaceChildren();
        const id = room.id;
        load('qr.js').then(() => {
            if (!room || room.id !== id) return;
            $('wait-qr').append(QR.svg(inviteUrl()), h('p', {}, 'Scan with their phone'));
        }).catch(() => { /* the code and link still work */ });
    }
    async function copyInvite() {
        try {
            await navigator.clipboard.writeText(inviteUrl());
            put($('copy-link'), { text: 'Link copied' });
        } catch {
            openSheet(true, h('div', { class: 'sheet-plain' }, h('h2', { id: 'sheet-title' }, 'Copy this link'),
                h('label', { class: 'field' }, 'Invite link', h('input', { readonly: true, value: inviteUrl(), onfocus: (e) => e.target.select() }))));
        }
    }

    // ---- loading game clients on demand -------------------------------------------
    const scriptBase = document.currentScript.src;
    const loaded = new Map();
    function load(path) {
        if (!loaded.has(path)) {
            const base = new URL(scriptBase);
            const url = new URL(path, base);
            url.search = base.search; // same build id as this file
            const promise = new Promise((resolve, reject) => {
                const events = { onload: resolve, onerror: (e) => { loaded.delete(path); e.target.remove(); reject(new Error(path)); } };
                document.head.append(path.endsWith('.css') ? h('link', { rel: 'stylesheet', href: url.href, ...events }) : h('script', { src: url.href, ...events }));
            });
            loaded.set(path, promise);
        }
        return loaded.get(path);
    }
    const loadBoard = (game) => Promise.all([load(`games/${game.id}-client.js`), load('../css/games.css')]);

    // ---- the table ------------------------------------------------------------------
    const names = (i) => (room.names[i] || `Player ${i + 1}`);
    const vsBot = () => Boolean(room && room.bots && room.bots[1 - room.me]);
    const isLive = () => Boolean(room && room.state && !room.state.isGameOver && !room.gone);

    function unmount() {
        if (!room) return;
        (room.timers || []).forEach(clearTimeout);
        room.timers = [];
        room.keys = null;
        if (room.view && room.view.destroy) room.view.destroy();
        room.view = null;
        $('stage').replaceChildren();
    }

    async function mount(data) {
        settle();
        closeSheet();
        unmount();
        room = room || {};
        const game = byId.get(data.gameType);
        const run = {};
        Object.assign(room, {
            id: data.roomId, me: data.playerIndex, names: data.names, bots: data.bots, game, run,
            state: null, latest: data.initialState, over: false, gone: false, away: false, ready: [false, false], offer: null, scores: room.scores || [0, 0]
        });
        show('table', game);
        put($('table-name'), { text: game.label });
        drawPlates();
        drawDock();
        drawClock(null);
        status('');
        $('stage').append(h('p', { class: 'stage-load', text: 'Setting up the board' }));
        try {
            await loadBoard(game);
        } catch {
            if (room && room.run === run) $('stage').replaceChildren(h('button', { type: 'button', class: 'button primary', onclick: () => mount({ ...data, initialState: room.latest }) }, 'The board did not load. Try again'));
            return;
        }
        if (!room || room.run !== run) return; // left, or a new game started meanwhile

        const root = h('div', { class: `g g-${game.id}` });
        $('stage').replaceChildren(root);
        room.view = window[game.clientInit](root, context(run));
        render(room.latest);
        stayAwake();
        socket.emit('player_ready', { roomId: room.id });
        const first = root.querySelector('[tabindex="0"], button:not([disabled])');
        if (first && !Kit.touchOnly() && !root.contains(document.activeElement)) first.focus({ preventScroll: true });
    }

    // What a game client may use. It never sees the socket.
    function context(run) {
        const current = () => room && room.run === run;
        const me = room.me;
        const ctx = {
            me,
            opp: 1 - me,
            bot: vsBot(),
            who: (i) => (i === me ? 'You' : names(i)),
            name: (i) => names(i),
            // "You take" / "Domino takes"
            verb: (i, plain, third = `${plain}s`) => `${i === me ? 'You' : names(i)} ${i === me ? plain : third}`,
            send: (move) => { if (current()) socket.emit('make_move', { roomId: room.id, move }); },
            canAct: () => current() && !room.away && room.state && !room.state.isGameOver
                && (room.state.activePlayerIndex === null || room.state.activePlayerIndex === undefined || room.state.activePlayerIndex === me),
            toast, sound, buzz,
            reject: (text) => rejected(text),
            onkey: (fn) => { room.keys = fn; },
            later: (fn, ms) => { const t = setTimeout(() => { if (current()) fn(); }, ms); room.timers.push(t); return t; }
        };
        return ctx;
    }

    function rejected(text) {
        toast(text);
        sound('bad');
        buzz(60);
        Kit.replay($('stage'), 'shake');
        if (room.view && room.view.rejected) room.view.rejected(text);
    }

    function render(state) {
        if (!room) return;
        room.latest = state;
        if (!room.view) return;
        const prev = room.state;
        room.state = state;
        $('stage').firstChild.classList.toggle('over', state.isGameOver);
        room.view.render(state, prev);
        drawPlates();
        drawStatus();
        drawClock(room.view.clock && !state.isGameOver ? room.view.clock(state) : null);
        const mine = (st) => st && !st.isGameOver && st.activePlayerIndex === room.me;
        if (prev && mine(state) && !mine(prev)) {
            sound('turn');
            buzz(20);
        }
        document.title = mine(state) && document.hidden ? `Your turn in ${room.game.label}` : `${room.game.label} | Game Hub`;
        if (state.isGameOver && !room.over) finish(state, Boolean(prev));
    }

    function status(text, tone = '') {
        put($('status'), { text, class: `status ${tone}` });
    }
    function drawStatus() {
        const { state, me, view } = room;
        if (room.gone || !state) return;
        const opp = names(1 - me);
        if (room.away) return status(`${opp} lost their connection. Holding their seat for ${room.away >= 90 ? plural(Math.round(room.away / 60), 'minute') : plural(room.away, 'second')}.`);
        if (state.isGameOver) return status(`${resultTitle(state)}. ${view.summary ? view.summary(state) : ''}`, 'sr'); // the panel shows it, this announces it
        const custom = view.status && view.status(state);
        if (custom) return status(...[].concat(custom));
        if (state.activePlayerIndex === me) return status('Your turn');
        return status(vsBot() ? `${opp} is thinking` : `${opp}’s turn`);
    }

    function drawPlates() {
        const { me, state, view, scores, bots } = room;
        const tally = state && view && view.tally ? view.tally(state) : null;
        for (const i of [me, 1 - me]) {
            const mine = i === me;
            const el = $(mine ? 'plate-me' : 'plate-opp');
            if (!el.firstChild) {
                el.append(h('span', { class: 'piece', 'aria-hidden': 'true' }), h('span', { class: 'plate-name' }), h('span', { class: 'plate-sub' }), h('span', { class: 'plate-tally' }));
            }
            const active = isLive() && state.activePlayerIndex === i;
            put(el, { class: `plate p${i}${active ? ' active' : ''}${!mine && (room.away || room.gone) ? ' away' : ''}` });
            const [piece, name, sub, count] = el.children;
            put(piece, { class: `piece p${i}` });
            put(name, { text: room.gone && !mine ? 'Empty seat' : mine ? myName() || 'You' : names(i) });
            const kind = mine ? (myName() ? 'You' : '') : bots && bots[i] ? 'Computer' : '';
            const won = scores[i] ? plural(scores[i], 'win') : '';
            // Phones have room for one fact, laptops for both.
            put(sub, { text: won || kind || 'No wins yet', 'data-kind': won && kind ? kind : null });
            put(count, { text: tally ? tally.values[i] : '', 'aria-label': tally ? `${tally.values[i]} ${tally.label}` : null, title: tally ? tally.label : null });
        }
    }

    const RING = 2 * Math.PI * 22;
    function drawClock(clock) {
        const el = $('clock');
        if (!clock) { el.replaceChildren(); return; }
        if (!el.firstChild) {
            el.append(s('svg', { viewBox: '0 0 52 52', role: 'timer', 'aria-label': 'Seconds left' },
                s('circle', { class: 'track', cx: 26, cy: 26, r: 22, fill: 'none', 'stroke-width': 5 }),
                s('circle', { class: 'hand', cx: 26, cy: 26, r: 22, fill: 'none', 'stroke-width': 5, 'stroke-linecap': 'round', 'stroke-dasharray': RING, transform: 'rotate(-90 26 26)' }),
                s('text', { x: 26, y: 32, 'text-anchor': 'middle' })));
        }
        const svg = el.firstChild;
        put(svg.children[1], { 'stroke-dashoffset': (RING * (1 - clock.left / clock.total)).toFixed(1) });
        put(svg.children[2], { text: clock.left });
        put(el, { class: `clock${clock.left <= 5 ? ' low' : ''}` });
    }

    // ---- results --------------------------------------------------------------------
    const outcomeOf = (state) => (state.winner === 'draw' || state.winner === null ? 'd' : state.winner === room.me ? 'w' : 'l');
    const resultTitle = (state) => ({ w: 'You win', l: `${names(1 - room.me)} wins`, d: 'It’s a draw' }[outcomeOf(state)]);
    function finish(state, fresh) {
        room.over = true;
        const outcome = outcomeOf(state);
        if (fresh) {
            const records = store.get('records', {});
            const r = records[room.game.id] || { w: 0, l: 0, d: 0 };
            r[outcome]++;
            store.set('records', { ...records, [room.game.id]: r });
            sound(outcome === 'w' ? 'win' : 'lose');
            if (outcome === 'w') { buzz([40, 60, 80]); confetti(); }
        }
        room.outcome = outcome;
        drawDock();
        const again = $('dock').querySelector('.primary');
        if (again && fresh) again.focus({ preventScroll: true });
    }

    function drawDock() {
        const dock = $('dock');
        if (room.gone) {
            dock.replaceChildren(h('section', { class: 'result fresh', role: 'status' }, h('h2', { text: `${room.gone} left` }),
                h('p', { text: `The room is still open. Anyone with the code ${room.id} can take the seat.` }),
                h('div', { class: 'result-actions' },
                    h('button', { type: 'button', class: 'button primary', onclick: leave }, 'Back to the games'))));
            return;
        }
        if (room.over) {
            const opp = names(1 - room.me);
            const text = room.view && room.view.summary ? room.view.summary(room.state) : '';
            const [mine, theirs] = [room.ready[room.me], room.ready[1 - room.me] && !vsBot()];
            const offer = room.offer && (room.offer.mine
                ? h('div', { class: 'offer' }, `Waiting for ${opp} to agree to ${room.offer.game.label}.`)
                : h('div', { class: 'offer' }, `${opp} wants to play ${room.offer.game.label}.`,
                    h('button', { type: 'button', class: 'button primary', onclick: () => answer(true) }, `Play ${room.offer.game.label}`),
                    h('button', { type: 'button', class: 'button', onclick: () => answer(false) }, 'No thanks')));
            dock.replaceChildren(h('section', { class: `result${room.outcome === 'w' ? ' won' : ''}${dock.querySelector('.result') ? '' : ' fresh'}` },
                h('h2', { text: resultTitle(room.state) }), h('p', { text: theirs && !mine ? `${opp} wants a rematch. ${text}` : text }),
                h('div', { class: 'result-actions' },
                    h('button', { type: 'button', class: 'button primary', disabled: mine, onclick: () => { sound('tap'); socket.emit('play_again', { roomId: room.id }); } }, mine ? `Waiting for ${opp}` : 'Rematch'),
                    h('button', { type: 'button', class: 'button', onclick: openPicker }, 'Another game')), offer));
            return;
        }
        if (vsBot()) { dock.replaceChildren(); return; }
        dock.replaceChildren(h('div', { class: 'reactions', role: 'group', 'aria-label': 'Send a reaction' }, REACTIONS.map((text, id) => (
            h('button', { type: 'button', onclick: (e) => {
                socket.emit('react', { id });
                const group = e.currentTarget.parentElement;
                for (const b of group.children) b.disabled = true;
                setTimeout(() => { for (const b of group.children) b.disabled = false; }, 1500);
            } }, text)))));
    }
    function answer(accept) {
        room.offer = null;
        socket.emit('answer_proposal', { accept });
        drawDock();
    }

    function confetti() {
        if (Kit.calm()) return;
        const canvas = h('canvas', { class: 'confetti', 'aria-hidden': 'true' });
        document.body.append(canvas);
        const w = canvas.width = innerWidth;
        const t = canvas.height = innerHeight;
        const g = canvas.getContext('2d');
        const colours = ['#F04E37', '#2F63F0', '#FFCB2E', '#1F9D6B', '#FF9FB8'];
        const bits = Array.from({ length: 110 }, (_, i) => ({
            x: w / 2 + (Math.random() - 0.5) * w * 0.3, y: t * 0.75, vx: (Math.random() - 0.5) * w * 0.018, vy: -t * (0.012 + Math.random() * 0.018),
            r: 5 + Math.random() * 6, a: Math.random() * 6, c: colours[i % colours.length], disc: i % 3 === 0
        }));
        const began = performance.now();
        (function frame(now) {
            g.clearRect(0, 0, w, t);
            for (const b of bits) {
                b.x += b.vx; b.y += b.vy; b.vy += t * 0.00045; b.vx *= 0.985; b.a += 0.12;
                g.save(); g.translate(b.x, b.y); g.rotate(b.a); g.fillStyle = b.c;
                if (b.disc) { g.beginPath(); g.arc(0, 0, b.r * 0.6, 0, 7); g.fill(); } else g.fillRect(-b.r / 2, -b.r / 3, b.r, b.r / 1.6);
                g.restore();
            }
            if (now - began < 2600) requestAnimationFrame(frame); else canvas.remove();
        })(began);
    }

    // ---- server events ----------------------------------------------------------------
    function seat(d) {
        settle();
        room = { id: d.roomId, me: d.playerIndex, names: d.names, game: byId.get(d.gameType), scores: d.scores || [0, 0], public: d.public, timers: [] };
        session.set({ roomId: d.roomId, token: d.token });
    }
    socket.on('room_created', (d) => {
        seat(d);
        closeSheet();
        // Against the computer the game starts within the same tick, so skip the waiting room.
        const id = d.roomId;
        setTimeout(() => { if (room && room.id === id && !room.run) openWait(); }, 60);
    });
    socket.on('room_joined', (d) => { seat(d); closeSheet(); });
    socket.on('room_rejoined', (d) => {
        const same = room && room.id === d.roomId;
        if (same) Object.assign(room, { me: d.playerIndex, names: d.names, scores: d.scores });
        else seat({ ...d, public: false });
        session.set({ roomId: d.roomId, token: d.token });
        if (d.status === 'waiting') openWait();
    });
    socket.on('player_joined', (d) => { if (room) room.names = d.names; });
    socket.on('game_start', mount);
    socket.on('game_state', render);
    socket.on('score_update', (scores) => {
        if (!room) return;
        room.scores = scores;
        if (room.run) drawPlates();
    });
    socket.on('play_again_status', (d) => {
        if (!room || !room.over) return;
        room.ready = d.ready;
        drawDock();
    });
    socket.on('player_left', (d) => {
        if (!room) return;
        const who = names(1 - room.me);
        Object.assign(room, { me: d.yourIndex, names: d.names, scores: d.scores, gone: who, over: false, away: false, offer: null });
        if (!room.run) return;
        $('stage').inert = true;
        status('');
        drawClock(null);
        drawDock();
        drawPlates();
    });
    socket.on('opponent_disconnected', (d) => {
        if (!room) return;
        room.away = d.graceSeconds || 60;
        if (room.run) { drawStatus(); drawPlates(); }
    });
    socket.on('opponent_reconnected', () => {
        if (!room) return;
        room.away = false;
        if (room.run) { drawStatus(); drawPlates(); toast(`${names(1 - room.me)} is back`); }
    });
    socket.on('proposal_sent', (d) => { if (room) { room.offer = { mine: true, game: byId.get(d.gameType) }; drawDock(); } });
    socket.on('game_proposed', (d) => { if (room) { room.offer = { mine: false, game: byId.get(d.gameType) }; sound('turn'); drawDock(); } });
    socket.on('proposal_declined', () => {
        if (!room) return;
        room.offer = null;
        toast(`${names(1 - room.me)} would rather not`);
        drawDock();
    });
    socket.on('reaction', ({ from, id }) => {
        if (!room || !REACTIONS[id]) return;
        const plate = $(from === room.me ? 'plate-me' : 'plate-opp');
        plate.querySelectorAll('.bubble').forEach((b) => b.remove());
        const bubble = h('span', { class: 'bubble', text: REACTIONS[id] });
        plate.append(bubble);
        if (from !== room.me) sound('tap');
        setTimeout(() => bubble.remove(), 2400);
    });
    socket.on('invalid_move', (msg) => { if (room && room.view) rejected(msg); });
    socket.on('error', fail);
    socket.on('rejoin_failed', () => {
        const was = room;
        goHome();
        if (was) toast('That game has ended');
        else openInvite();
    });
    socket.on('room_closed', (msg) => { goHome(); toast(msg, 5000); });
    socket.on('server_closing', () => banner('The server is restarting. Hang on.'));

    let offline = null;
    socket.on('connect', () => {
        clearTimeout(offline);
        banner('');
        const saved = session.get();
        if (saved) socket.emit('rejoin_room', saved);
        else openInvite();
    });
    const lost = () => {
        clearTimeout(offline);
        offline = setTimeout(() => banner(room ? 'Connection lost. Getting you back to your seat.' : 'Can’t reach the server. Retrying.'), 1200);
    };
    socket.on('disconnect', lost);
    socket.on('connect_error', lost);

    // ---- phones ---------------------------------------------------------------------------
    // Coming back from another app: reconnect now instead of waiting for the retry timer,
    // and keep the screen awake while it is somebody's turn.
    let wake = null;
    async function stayAwake() {
        if (wake || !navigator.wakeLock || document.hidden || !isLive()) return;
        try {
            wake = await navigator.wakeLock.request('screen');
            wake.addEventListener('release', () => { wake = null; });
        } catch { /* low battery or not allowed */ }
    }
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) return;
        if (!socket.connected) socket.connect();
        if (room && room.game) document.title = `${room.game.label} | Game Hub`;
        stayAwake();
    });
    // iOS does not resize the page for its keyboard, so size the table to what is visible.
    if (window.visualViewport) {
        const fit = () => {
            document.documentElement.style.setProperty('--vh', `${Math.round(visualViewport.height)}px`);
            const field = document.activeElement && document.activeElement.matches('input, textarea');
            document.body.classList.toggle('typing', Boolean(field) && Kit.touchOnly() && visualViewport.height < screen.height * 0.72);
            if (room && room.run) window.scrollTo(0, 0);
        };
        visualViewport.addEventListener('resize', fit);
        fit();
    }

    // Invite links ask for a name first instead of dropping people straight into a game.
    let invited = new URLSearchParams(location.search).get('room');
    function openInvite() {
        if (!invited) return;
        const code = invited.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
        invited = null;
        try { history.replaceState(null, '', location.pathname); } catch { /* embeds */ }
        if (code) askJoin(code);
    }

    // ---- settings and input ------------------------------------------------------------
    const isDark = () => {
        const forced = document.documentElement.dataset.theme;
        return forced ? forced === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    };
    function drawToggles() {
        for (const el of document.querySelectorAll('[data-toggle]')) {
            const muted = store.get('mute', false);
            const isMute = el.dataset.toggle === 'mute';
            put(el, { 'aria-label': isMute ? (muted ? 'Turn sound on' : 'Turn sound off') : (isDark() ? 'Use light colours' : 'Use dark colours') });
            el.replaceChildren(icon(isMute ? (muted ? 'mute' : 'sound') : (isDark() ? 'sun' : 'moon')));
        }
    }
    document.addEventListener('click', (e) => {
        const el = e.target.closest('[data-toggle]');
        if (!el) return;
        if (el.dataset.toggle === 'mute') store.set('mute', !store.get('mute', false));
        else {
            const next = isDark() ? 'light' : 'dark';
            document.documentElement.dataset.theme = next;
            store.set('theme', next);
        }
        drawToggles();
        sound('tap');
    });
    document.addEventListener('keydown', (e) => {
        Kit.navigate(e);
        if (!room || !room.keys || $('sheet').open || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
        if (e.target.matches('input, textarea')) return;
        if (e.key === 'Enter' && e.target.matches('button')) return;
        if (room.keys(e.key.length === 1 ? e.key.toUpperCase() : e.key)) e.preventDefault();
    });
    // Tapping an on-screen key must not steal focus from the board or the physical keyboard.
    document.addEventListener('pointerdown', (e) => { if (e.target.closest('.keys')) e.preventDefault(); });

    $('leave').append(icon('back'), 'Leave');
    $('leave').addEventListener('click', () => (isLive() && !vsBot() ? confirmLeave() : leave()));
    $('show-rules').append(icon('help'));
    $('show-rules').addEventListener('click', openRules);
    $('copy-link').addEventListener('click', copyInvite);
    $('share-link').addEventListener('click', () => navigator.share({ title: `Play ${room.game.label} with me`, url: inviteUrl() }).catch(() => {}));
    $('wait-cancel').addEventListener('click', leave);
    $('wait-bot').addEventListener('click', () => {
        const { game } = room;
        request('create_room', { gameType: game.id, playerName: myName(), bot: store.get('level', 'normal') }, null);
    });

    drawLobby();
    drawToggles();
})();
