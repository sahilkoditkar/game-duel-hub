const http = require('http');
const path = require('path');
const { Server } = require('socket.io');

const GameManager = require('./game-manager');
const { attach } = require('./lib/connection');
const { createAssetHandler } = require('./lib/assets');
const { applySecurityHeaders, isAllowedOrigin, clientIp } = require('./lib/security');
const { KeyedLimiter } = require('./lib/limits');

const LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };

function createLogger(level = process.env.LOG_LEVEL || 'info') {
    const max = LEVELS[level] !== undefined ? LEVELS[level] : LEVELS.info;
    return (lvl, msg, fields = {}) => {
        if (LEVELS[lvl] > max) return;
        const out = lvl === 'error' || lvl === 'warn' ? console.error : console.log;
        out(JSON.stringify({ t: new Date().toISOString(), lvl, msg, ...fields }));
    };
}

function createApp(options = {}) {
    const {
        log = createLogger(),
        production = process.env.NODE_ENV === 'production',
        allowedOrigins = (process.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),
        maxConnections = Number(process.env.MAX_CONNECTIONS) || 2000,
        manager: managerOptions = {}
    } = options;

    const serveAsset = createAssetHandler(
        path.join(__dirname, 'public'),
        { '/js/vendor/socket.io.js': path.join(path.dirname(require.resolve('socket.io/package.json')), 'client-dist', 'socket.io.min.js') },
        { reload: !production }
    );

    let manager;
    const server = http.createServer((req, res) => {
        applySecurityHeaders(req, res);
        const pathname = req.url.split('?')[0];

        if (req.method !== 'GET' && req.method !== 'HEAD') {
            res.writeHead(405, { Allow: 'GET, HEAD' }).end();
            return;
        }
        if (pathname === '/healthz') {
            res.setHeader('Content-Type', 'application/json');
            res.setHeader('Cache-Control', 'no-store');
            res.end(JSON.stringify({ ok: true, rooms: manager.rooms.size, uptime: Math.round(process.uptime()) }));
            return;
        }
        if (serveAsset(req, res, pathname)) return;
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
    });
    // Slow-loris protection.
    server.headersTimeout = 10000;
    server.requestTimeout = 15000;

    const io = new Server(server, {
        serveClient: false,
        maxHttpBufferSize: 8 * 1024, // the largest legitimate message is a 400-character sentence
        pingInterval: 20000,
        pingTimeout: 15000,
        allowRequest: (req, done) => {
            if (!isAllowedOrigin(req, allowedOrigins)) return done('origin not allowed', false);
            if (io.engine.clientsCount >= maxConnections) return done('server is full', false);
            return done(null, true);
        }
    });

    manager = new GameManager(io, { log, ...managerOptions });
    manager.startSweeper();

    // Across all sockets from one address. Generous, because mobile carriers and schools put
    // hundreds of people behind one address; guessing a room code would still take years.
    const roomActionsByIp = new KeyedLimiter(150, 3);

    io.on('connection', (socket) => {
        const ip = clientIp(socket.request);
        attach(socket, manager, { log, allowRoomAction: () => roomActionsByIp.take(ip) });
    });

    const close = () => new Promise((resolve) => {
        manager.stop();
        io.emit('server_closing');
        for (const roomId of [...manager.rooms.keys()]) manager.destroyRoom(roomId);
        io.close(() => resolve());
    });

    return { server, io, manager, close, log };
}

module.exports = { createApp, createLogger };

if (require.main === module) {
    const app = createApp();
    const { log } = app;

    // Last line of defence: log instead of dropping every room on a stray timer error.
    process.on('uncaughtException', (err) => log('error', 'uncaught exception', { err: String(err && err.stack || err) }));
    process.on('unhandledRejection', (err) => log('error', 'unhandled rejection', { err: String(err && err.stack || err) }));

    // Deploys send SIGTERM: tell players, then drain.
    for (const signal of ['SIGTERM', 'SIGINT']) {
        process.once(signal, () => {
            log('info', 'shutting down', { signal });
            setTimeout(() => process.exit(0), 5000).unref();
            app.close().then(() => process.exit(0));
        });
    }

    const port = process.env.PORT || 3000;
    app.server.listen(port, () => log('info', 'listening', { port: Number(port) }));
}
