const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { io: connect } = require('socket.io-client');
const { createApp } = require('../server');
const { TokenBucket, KeyedLimiter } = require('../lib/limits');
const { roomCode, token } = require('../lib/ids');
const { GAMES } = require('../public/js/catalog');

let app;
let port;
const clients = [];
before(async () => {
    app = createApp({ production: true, log: () => {}, manager: { botSpeed: 0.05 } });
    await new Promise((r) => app.server.listen(0, r));
    port = app.server.address().port;
});
after(async () => {
    clients.forEach((c) => c.disconnect());
    await app.close();
});

const get = (url, headers = {}, method = 'GET') => new Promise((resolve, reject) => {
    http.request({ port, path: url, method, headers }, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c)).on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    }).on('error', reject).end();
});
const client = (extraHeaders) => {
    const c = connect(`http://localhost:${port}`, { transports: ['websocket'], reconnection: false, forceNew: true, extraHeaders });
    clients.push(c);
    return c;
};
const next = (c, event) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no ${event}`)), 2000);
    c.once(event, (d) => { clearTimeout(timer); resolve(d); });
});

describe('HTTP', () => {
    it('sends a strict policy and no software banner', async () => {
        const { status, headers } = await get('/');
        assert.equal(status, 200);
        assert.match(headers['content-security-policy'], /script-src 'self'/);
        assert.doesNotMatch(headers['content-security-policy'], /unsafe/);
        assert.equal(headers['x-content-type-options'], 'nosniff');
        assert.equal(headers['x-frame-options'], 'DENY');
        assert.equal(headers['referrer-policy'], 'no-referrer');
        assert.equal(headers['x-powered-by'], undefined);
        assert.equal(headers['strict-transport-security'], undefined);
        assert.ok((await get('/', { 'x-forwarded-proto': 'https' })).headers['strict-transport-security']);
    });

    it('every file the page asks for exists, is compressed and cached for good', async () => {
        const html = (await get('/')).body.toString();
        const urls = [...html.matchAll(/(?:src|href)="(\/(?:css|js|fonts|img)\/[^"]+)"/g)].map((m) => m[1]);
        assert.ok(urls.length >= 8);
        for (const url of urls) {
            const res = await get(url, { 'accept-encoding': 'gzip, br' });
            assert.equal(res.status, 200, url);
            assert.match(res.headers['cache-control'], /immutable/, url);
            if (/\.(css|js)\?/.test(url) && !url.includes('theme')) assert.equal(res.headers['content-encoding'], 'br', url);
        }
    });

    it('the page itself revalidates, and an unchanged page costs no body', async () => {
        const first = await get('/');
        assert.equal(first.headers['cache-control'], 'no-cache');
        const again = await get('/', { 'if-none-match': first.headers.etag });
        assert.deepEqual([again.status, again.body.length], [304, 0]);
    });

    it('serves nothing outside public/ and only GET and HEAD', async () => {
        for (const url of ['/server.js', '/../server.js', '/%2e%2e/server.js', '/package.json', '/.git/config', '/js/games/']) assert.equal((await get(url)).status, 404, url);
        assert.equal((await get('/', {}, 'POST')).status, 405);
        assert.equal((await get('/', {}, 'HEAD')).body.length, 0);
        assert.equal(JSON.parse((await get('/healthz')).body).ok, true);
    });

    it('client code never needs an exception in the policy', () => {
        const root = path.join(__dirname, '..', 'public');
        const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
        assert.doesNotMatch(html, /\sstyle="|<style|\son[a-z]+="|<script>/);
        for (const g of GAMES) {
            const js = fs.readFileSync(path.join(root, 'js', 'games', `${g.id}-client.js`), 'utf8');
            assert.doesNotMatch(js, /innerHTML|style="|eval\(/, g.id);
        }
    });
});

describe('Sockets', () => {
    it('refuses a page on another site', async () => {
        const err = await next(client({ origin: 'https://evil.example' }), 'connect_error');
        assert.ok(err);
        await next(client({ origin: `http://localhost:${port}` }), 'connect');
    });

    it('plays a whole game against the computer over a real socket', async () => {
        const c = client();
        c.emit('create_room', { gameType: 'nim', playerName: 'Asha', bot: 'easy' });
        let state = (await next(c, 'game_start')).initialState;
        const { roomId } = [...app.manager.rooms].map(([id]) => ({ roomId: id })).at(-1);
        for (let turn = 0; turn < 40 && !state.isGameOver; turn++) {
            if (state.activePlayerIndex === 0) c.emit('make_move', { roomId, move: { row: state.rows.findIndex((n) => n > 0), count: 1 } });
            state = await next(c, 'game_state');
        }
        assert.equal(state.isGameOver, true);
        c.disconnect();
    });

    it('survives junk on every event', async () => {
        const c = client();
        await next(c, 'connect');
        for (const event of ['create_room', 'quick_match', 'join_room', 'rejoin_room', 'leave_room', 'player_ready', 'play_again', 'propose_game', 'answer_proposal', 'react', 'make_move', 'nonsense']) {
            for (const junk of [undefined, null, 7, 'x', [], { gameType: '__proto__' }, { roomId: {} }]) c.emit(event, junk);
        }
        const d = client();
        d.emit('create_room', { gameType: 'nim', playerName: 'Still up' });
        assert.ok((await next(d, 'room_created')).roomId);
        d.disconnect();
    });

    it('slows down a flood of moves and then hangs up', async () => {
        const c = client();
        c.emit('create_room', { gameType: 'nim', playerName: 'Flood', bot: 'easy' });
        await next(c, 'game_start');
        const gone = next(c, 'disconnect');
        for (let i = 0; i < 600; i++) c.emit('make_move', { roomId: 'NOPE00', move: {} });
        await gone;
    });

    it('drops a client that sends an oversized message', async () => {
        const c = client();
        await next(c, 'connect');
        const gone = next(c, 'disconnect');
        c.emit('make_move', { roomId: 'x', move: { text: 'a'.repeat(20000) } });
        await gone;
    });
});

describe('Building blocks', () => {
    it('token bucket allows a burst, then refills with time', () => {
        let t = 0;
        const bucket = new TokenBucket(3, 2, () => t);
        assert.deepEqual([1, 2, 3, 4].map(() => bucket.take()), [true, true, true, false]);
        t = 500;
        assert.deepEqual([bucket.take(), bucket.take()], [true, false]);
    });

    it('keyed limiter keeps callers apart', () => {
        const limiter = new KeyedLimiter(1, 0);
        assert.deepEqual([limiter.take('a'), limiter.take('a'), limiter.take('b')], [true, false, true]);
    });

    it('room codes avoid look-alike characters and tokens do not repeat', () => {
        const codes = new Set(Array.from({ length: 2000 }, () => roomCode()));
        assert.ok(codes.size > 1990);
        for (const c of codes) assert.match(c, /^[23456789BCDFGHJKMNPQRSTVWXYZ]{6}$/);
        assert.notEqual(token(), token());
    });
});
