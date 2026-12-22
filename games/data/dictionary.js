// "Is this a real word?" for the word games. The curated list in wordchain.js still supplies
// secrets and racks; this one only stops us rejecting ordinary words players know.
const packed = require('./dictionary-words');

let words = null;

function load() {
    words = new Set();
    let previous = '';
    for (const [, shared, rest] of packed.matchAll(/([0-9A-Z])([a-z]*)/g)) {
        previous = previous.slice(0, parseInt(shared, 36)) + rest;
        words.add(previous);
    }
    return words;
}

const inDictionary = (word) => (words || load()).has(word);

module.exports = { inDictionary };
