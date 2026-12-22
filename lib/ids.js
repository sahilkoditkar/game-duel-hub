// Room codes and seat tokens, from the platform CSPRNG. Node 18 has it, but not as a global.
const crypto = globalThis.crypto || require('crypto').webcrypto;

// No vowels (so no accidental words) and no look-alikes (0/O, 1/I/L).
const ALPHABET = '23456789BCDFGHJKMNPQRSTVWXYZ';
const CODE_LENGTH = 6;

function roomCode() {
    let code = '';
    while (code.length < CODE_LENGTH) {
        for (const byte of crypto.getRandomValues(new Uint8Array(16))) {
            // Reject the tail of the byte range so every symbol is equally likely.
            if (byte < 252 && code.length < CODE_LENGTH) code += ALPHABET[byte % ALPHABET.length];
        }
    }
    return code;
}

const token = () => crypto.randomUUID();

module.exports = { roomCode, token, ALPHABET, CODE_LENGTH };
