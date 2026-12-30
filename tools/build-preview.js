// Builds a version of the site that needs no server: the same client, plus the same rooms, rules
// and computer players running in the page. Friends and strangers are played by the computer.
//   node tools/build-preview.js <output folder>
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const out = path.resolve(process.argv[2] || path.join(ROOT, 'dist'));

// ---- the engine: every module the room manager can reach, in one script -------------------
const modules = new Map();
function add(file) {
    const id = path.relative(ROOT, file).replace(/\\/g, '/');
    if (modules.has(id)) return id;
    modules.set(id, null); // reserve first, in case of a cycle
    const source = fs.readFileSync(file, 'utf8').replace(/require\('(\.[^']+)'\)/g, (_, request) => `require('${add(require.resolve(path.resolve(path.dirname(file), request)))}')`);
    modules.set(id, source);
    return id;
}
const manager = add(path.join(ROOT, 'game-manager.js'));
const connection = add(path.join(ROOT, 'lib', 'connection.js'));
const { GAME_REGISTRY } = require('../game-manager');
const { BUNDLES } = require('../lib/assets');
for (const entry of Object.values(GAME_REGISTRY)) add(require.resolve(path.join(ROOT, entry.module)));

const engine = `// Built by tools/build-preview.js from the server sources. Do not edit.
(function () {
const defs = {
${[...modules].map(([id, source]) => `${JSON.stringify(id)}: function (module, exports, require) {\n${source}\n}`).join(',\n')}
};
const cache = {};
function require(id) {
    // Game modules are looked up at run time by the registry's own relative path.
    const key = defs[id] ? id : id.replace(/^\\.\\//, '') + (/\\.js$/.test(id) ? '' : '.js');
    if (!cache[key]) { cache[key] = { exports: {} }; defs[key](cache[key], cache[key].exports, require); }
    return cache[key].exports;
}
window.GAME_ENGINE = { GameManager: require(${JSON.stringify(manager)}), attach: require(${JSON.stringify(connection)}).attach, BotPlayer: require('lib/bot-player.js').BotPlayer || require('lib/bot-player.js') };
})();
`;

// ---- stands in for socket.io: same calls, no network ----------------------------------------
const loopback = `
(function () {
    const { GameManager, attach, BotPlayer } = window.GAME_ENGINE;
    const rooms = new Map();
    const manager = new GameManager({ to: (id) => ({ emit: (e, d) => { for (const s of rooms.get(id) || []) s.emit(e, d); } }) });
    // Everything crosses as a copy, exactly as it would over a wire.
    const copy = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
    const hub = () => { const map = {}; return { on: (e, f) => { (map[e] = map[e] || []).push(f); }, fire: (e, d) => (map[e] || []).forEach((f) => f(d)) }; };
    // Inside a frame the back button belongs to the page around it.
    if (window.parent !== window) history.pushState = () => {};
    window.io = function () {
        const client = hub(), server = hub();
        const seat = {
            id: 'you', on: server.on, disconnect() {},
            emit: (e, d) => { const data = copy(d); setTimeout(() => client.fire(e, data), 25); },
            join: (id) => { if (!rooms.has(id)) rooms.set(id, new Set()); rooms.get(id).add(seat); },
            leave: (id) => { if (rooms.has(id)) rooms.get(id).delete(seat); }
        };
        attach(seat, manager);
        // Guests take the empty seats one by one until the game starts.
        const join = ([name, ...rest], wait) => {
            const id = manager.findRoomIdForSocket(seat);
            setTimeout(() => {
                const room = manager.rooms.get(id);
                if (!room || room.game) return;
                const guest = new BotPlayer(manager, id, 'normal', { name });
                manager.joinRoom(guest, id, name);
                if (rest.length) join(rest, 1500);
            }, wait);
        };
        setTimeout(() => client.fire('connect'), 0);
        return {
            connected: true, connect() {}, on: client.on,
            emit(e, d) {
                const data = copy(d);
                setTimeout(() => {
                    server.fire(e, data);
                    if (e === 'create_room' && data && !data.bot) join(['Demo friend', 'Asha', 'Ben', 'Cleo'], 5000);
                    if (e === 'quick_match') join(['Demo rival', 'Asha', 'Ben', 'Cleo'], 3000);
                }, 25);
            }
        };
    };
})();
`;

fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(path.join(ROOT, 'public'), out, { recursive: true });
fs.writeFileSync(path.join(out, 'js', 'engine.js'), engine + loopback);
fs.rmSync(path.join(out, 'manifest.webmanifest'));
for (const [url, parts] of Object.entries(BUNDLES)) {
    fs.writeFileSync(path.join(out, url), parts.map((part) => fs.readFileSync(path.join(out, part), 'utf8')).join('\n'));
    parts.forEach((part) => fs.rmSync(path.join(out, part)));
}

// Works from any folder: turn site-absolute URLs into relative ones.
const rewrite = (file, edit) => fs.writeFileSync(path.join(out, file), edit(fs.readFileSync(path.join(out, file), 'utf8')));
rewrite('index.html', (html) => html
    .replace(/<link rel="(?:manifest|preload)"[^>]*>\n/g, '')
    .replace('/js/vendor/socket.io.js', '/js/engine.js')
    .replace(/((?:src|href)=")\/(css|js|fonts|img)\//g, '$1$2/')
    .replace('class="logo" href="/"', 'class="logo" href="index.html"')
    .replace('</head>', '<link rel="stylesheet" href="css/preview.css">\n</head>')
    .replace('<div id="wait-invite">', '<p class="preview-note">This is a preview without a server, so the computer will take the empty seats in a few seconds.</p>\n    <div id="wait-invite">'));
// Embedded pages may not be allowed to fetch font files, so carry them in the stylesheet.
rewrite('css/app.css', (css) => css.replace(/url\(\/(fonts\/[^)]+)\)/g, (_, file) => `url(data:font/woff2;base64,${fs.readFileSync(path.join(out, file), 'base64')})`));
fs.rmSync(path.join(out, 'fonts'), { recursive: true });
fs.writeFileSync(path.join(out, 'css', 'preview.css'), '#wait-invite .wait-actions, #wait-qr { display: none; }\n.wait-card > .preview-note { margin-top: 14px; padding: 10px 14px; border-radius: 12px; background: var(--sunk); font-size: 15px; }\n');

const size = fs.statSync(path.join(out, 'js', 'engine.js')).size;
console.log(`Preview written to ${out} (${modules.size} modules, engine ${Math.round(size / 1024)} KB)`);
