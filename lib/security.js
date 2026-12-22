const net = require('net');

const HOST = /^[a-z0-9.-]+(:\d+)?$|^\[[0-9a-f:]+\](:\d+)?$/i;

const forwardedProto = (req) => String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();

function applySecurityHeaders(req, res) {
    const host = HOST.test(req.headers.host || '') ? req.headers.host : '';
    const https = forwardedProto(req) === 'https' || Boolean(req.socket.encrypted);
    // Older Safari does not treat ws:// as covered by 'self', so name the socket origin too.
    const ws = host ? ` ${https ? 'wss' : 'ws'}://${host}` : '';
    res.setHeader('Content-Security-Policy', [
        "default-src 'none'",
        "script-src 'self'",
        "style-src 'self'",
        "img-src 'self' data:",
        "font-src 'self'",
        "manifest-src 'self'",
        `connect-src 'self'${ws}`,
        "base-uri 'none'",
        "form-action 'none'",
        "frame-ancestors 'none'"
    ].join('; '));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    // Invite links carry the room code in the URL; never leak it to another site.
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    if (https) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
}

// Browsers always send Origin on a WebSocket or cross-site XHR. Refuse other sites; allow
// clients that send none (health checks, native apps, tests).
function isAllowedOrigin(req, allowed = []) {
    const { origin } = req.headers;
    if (!origin) return true;
    if (allowed.includes(origin)) return true;
    try {
        return new URL(origin).host === req.headers.host;
    } catch {
        return false;
    }
}

// Best effort: behind a proxy the first X-Forwarded-For entry is the client, but a client can
// forge it. Per-IP limits are therefore a courtesy; the per-socket limits and global caps are
// what actually bound abuse.
function clientIp(req) {
    const peer = req.socket.remoteAddress || 'unknown';
    const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    return net.isIP(forwarded) ? forwarded : peer;
}

module.exports = { applySecurityHeaders, isAllowedOrigin, clientIp };
