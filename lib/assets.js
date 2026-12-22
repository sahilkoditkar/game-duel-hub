// Serves public/ from memory: fingerprinted URLs, precompressed bodies, immutable caching.
// The whole site is under 1 MB, so holding it in RAM is cheaper than touching disk per request.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { createHash } = require('crypto');

const TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.woff2': 'font/woff2',
    '.webmanifest': 'application/manifest+json',
    '.txt': 'text/plain; charset=utf-8'
};
const COMPRESSIBLE = new Set(['.html', '.css', '.js', '.svg', '.webmanifest', '.txt']);

const hashOf = (buf) => createHash('sha256').update(buf).digest('base64url').slice(0, 10);

function walk(dir, prefix = '') {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (
        e.isDirectory() ? walk(path.join(dir, e.name), `${prefix}/${e.name}`) : [`${prefix}/${e.name}`]
    ));
}

// The shell is written as separate files and served as one, which saves three round trips on a
// phone without a build step. It has to run in this order.
const BUNDLES = { '/js/site.js': ['/js/catalog.js', '/js/kit.js', '/js/art.js', '/js/app.js'] };

function buildAssets(publicDir, extra = {}, quality = 11) {
    const sources = new Map();
    for (const url of walk(publicDir)) sources.set(url, fs.readFileSync(path.join(publicDir, url)));
    for (const [url, file] of Object.entries(extra)) sources.set(url, fs.readFileSync(file));

    for (const [url, parts] of Object.entries(BUNDLES)) {
        sources.set(url, Buffer.concat(parts.flatMap((part) => [sources.get(part), Buffer.from('\n')])));
        parts.forEach((part) => sources.delete(part));
    }

    // One build id for the whole site keeps lazily loaded game scripts in step with the shell.
    const build = hashOf(Buffer.concat([...sources].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, b]) => b)));

    const assets = new Map();
    for (const [url, raw] of sources) {
        const ext = path.extname(url);
        let body = raw;
        if (ext === '.html') {
            body = Buffer.from(raw.toString('utf8')
                .replace(/\{\{build\}\}/g, build)
                .replace(/((?:src|href)=")(\/(?:css|js|fonts|img)\/[^"?]+)"/g, `$1$2?v=${build}"`));
        } else if (ext === '.css') {
            body = Buffer.from(raw.toString('utf8').replace(/url\((\/fonts\/[^)?]+)\)/g, `url($1?v=${build})`));
        }
        const asset = { body, type: TYPES[ext] || 'application/octet-stream', etag: `"${hashOf(body)}"`, html: ext === '.html' };
        if (COMPRESSIBLE.has(ext) && body.length > 512) {
            asset.br = zlib.brotliCompressSync(body, {
                params: { [zlib.constants.BROTLI_PARAM_QUALITY]: quality, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: body.length }
            });
            asset.gzip = zlib.gzipSync(body, { level: 9 });
        }
        assets.set(url, asset);
    }
    return { build, assets };
}

function pickEncoding(header, asset) {
    const accepted = String(header || '').split(',')
        .map((part) => part.trim().split(';'))
        .filter(([, q]) => !/q=0(\.0*)?$/.test(q || ''))
        .map(([name]) => name);
    if (asset.br && accepted.includes('br')) return 'br';
    if (asset.gzip && accepted.includes('gzip')) return 'gzip';
    return null;
}

function createAssetHandler(publicDir, extra, { reload = false } = {}) {
    const quality = reload ? 4 : 11; // rebuilding on every refresh has to be quick
    let site = buildAssets(publicDir, extra, quality);

    return function handle(req, res, pathname) {
        const url = pathname === '/' ? '/index.html' : pathname;
        if (reload && url === '/index.html') site = buildAssets(publicDir, extra, quality);
        const asset = site.assets.get(url);
        if (!asset) return false;

        const versioned = req.url.includes(`?v=${site.build}`);
        res.setHeader('Content-Type', asset.type);
        res.setHeader('ETag', asset.etag);
        // Fingerprinted URLs never change; everything else revalidates (a 304 costs no body).
        res.setHeader('Cache-Control', versioned && !reload ? 'public, max-age=31536000, immutable' : 'no-cache');
        if (asset.br) res.setHeader('Vary', 'Accept-Encoding');

        if (req.headers['if-none-match'] === asset.etag) {
            res.statusCode = 304;
            res.end();
            return true;
        }
        const encoding = pickEncoding(req.headers['accept-encoding'], asset);
        const body = encoding ? asset[encoding] : asset.body;
        if (encoding) res.setHeader('Content-Encoding', encoding);
        res.setHeader('Content-Length', body.length);
        res.end(req.method === 'HEAD' ? undefined : body);
        return true;
    };
}

module.exports = { BUNDLES, buildAssets, createAssetHandler };
