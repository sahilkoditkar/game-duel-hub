// Strategies for hidden-information, word, dice and reaction games.
const { calculateFeedback, FIVE_LETTER_WORDS } = require('../../games/wordle');
const { WORDS_BY_FIRST } = require('../../games/wordchain');
const { formableWords } = require('../../games/anagram');
const { QUESTION_BANK } = require('../../games/trivia');
const { handTotal } = require('../../games/blackjack');

const between = (bot, lo, hi) => lo + bot.random() * (hi - lo);

// ---- Mastermind ----
const mastermind = {
    delay: (s, bot) => between(bot, 1200, 2600),
    move(s, bot) {
        const digits = () => Array.from({ length: 4 }, () => Math.floor(bot.random() * 10));
        if (s.phase === 'SETUP') return { code: digits() };
        const known = s.guesses.slice(bot.byLevel(-1, -3, 0));
        const fits = [];
        for (let n = 0; n < 10000; n++) {
            const code = [Math.floor(n / 1000), Math.floor(n / 100) % 10, Math.floor(n / 10) % 10, n % 10];
            if (known.every((g) => calculateFeedback(code, g.code).join() === g.feedback.join())) fits.push(code);
        }
        // Open with four different digits: it learns the most.
        const spread = fits.filter((c) => new Set(c).size === 4);
        return { code: bot.pick(s.guesses.length < 2 && spread.length ? spread : fits) };
    }
};

// ---- Battleship: probability map over where ships could still lie ----
const battleship = {
    delay: (s, bot) => between(bot, 600, 1300),
    move(s, bot) {
        const grid = s.grids[1 - bot.me];
        const open = grid.flatMap((line, row) => line.flatMap((v, col) => (v === 0 ? [{ row, col }] : [])));
        const heat = new Map(open.map(({ row, col }) => [row * 10 + col, 0]));
        for (const size of [5, 4, 3, 3, 2]) {
            for (let r = 0; r < 10; r++) {
                for (let c = 0; c < 10; c++) {
                    for (const [dr, dc] of [[0, 1], [1, 0]]) {
                        if (r + dr * (size - 1) > 9 || c + dc * (size - 1) > 9) continue;
                        const cells = Array.from({ length: size }, (_, k) => [r + dr * k, c + dc * k]);
                        if (cells.some(([y, x]) => grid[y][x] === 2)) continue;
                        const hits = cells.filter(([y, x]) => grid[y][x] === 3).length;
                        if (hits === size) continue;
                        for (const [y, x] of cells) if (grid[y][x] === 0) heat.set(y * 10 + x, heat.get(y * 10 + x) + (hits ? 40 ** hits : 1));
                    }
                }
            }
        }
        if (bot.chance(bot.byLevel(0.5, 0.12, 0))) return bot.pick(open);
        const best = Math.max(...heat.values());
        const at = bot.pick([...heat].filter(([, v]) => v === best))[0];
        return { row: Math.floor(at / 10), col: at % 10 };
    }
};

// ---- Memory: remembers what it has seen, imperfectly ----
const memory = {
    watch(s, bot) {
        const seen = bot.memory;
        s.cards.forEach((card, i) => {
            if (s.revealed[i]) delete seen[i];
            else if (card && !(i in seen) && bot.chance(bot.byLevel(0.25, 0.6, 0.95))) seen[i] = card;
        });
    },
    delay: (s, bot) => (s.flipped.length ? between(bot, 600, 900) : between(bot, 700, 1200)),
    move(s, bot) {
        if (s.flipped.length >= 2) return null;
        const seen = bot.memory;
        const hidden = s.cards.flatMap((_, i) => (s.revealed[i] || s.flipped.includes(i) ? [] : [i]));
        if (s.flipped.length === 1) {
            const match = hidden.find((i) => seen[i] === s.cards[s.flipped[0]]);
            const unknown = hidden.filter((i) => !(i in seen));
            return { index: match !== undefined ? match : bot.pick(unknown.length ? unknown : hidden) };
        }
        const pair = hidden.find((i) => seen[i] && hidden.some((j) => j !== i && seen[j] === seen[i]));
        const unknown = hidden.filter((i) => !(i in seen));
        return { index: pair !== undefined ? pair : bot.pick(unknown.length ? unknown : hidden) };
    }
};

// ---- Hangman ----
const BY_FREQUENCY = 'EATIOSNRLCHUPDMGBYKWVFJXQZ';
const hangman = {
    delay: (s, bot) => between(bot, 900, 1900),
    move(s, bot) {
        const left = [...BY_FREQUENCY].filter((l) => !s.guessedLetters.includes(l));
        return { letter: bot.pick(left.slice(0, bot.byLevel(14, 6, 2))) };
    }
};

// ---- Word Chain ----
const wordchain = {
    key: (s) => s.words.length,
    delay: (s, bot) => between(bot, ...bot.byLevel([3500, 8000], [2200, 6000], [1400, 3800])),
    move(s, bot) {
        // Sometimes the mind goes blank; the clock does the rest.
        if (s.words.length > 3 && !bot.memory[s.words.length]) {
            bot.memory[s.words.length] = true;
            if (bot.chance(bot.byLevel(0.16, 0.07, 0.02))) bot.memory.blank = s.words.length;
        }
        if (bot.memory.blank === s.words.length) return null;
        const used = new Set(s.words.map((w) => w.word));
        const letter = s.lastLetter || bot.pick([...'abcdefghilmnoprstw']);
        const words = (WORDS_BY_FIRST.get(letter) || []).filter((w) => !used.has(w));
        return words.length ? { word: bot.pick(words) } : null;
    }
};

// ---- Wordle Race ----
const wordle = {
    key: (s) => s.myGuessCount,
    delay: (s, bot) => between(bot, ...bot.byLevel([14000, 26000], [9000, 18000], [6000, 12000])),
    move(s, bot) {
        if (s.out[bot.me] || s.solved[bot.me]) return null;
        // Easy players only use their latest clue.
        const clues = bot.level === 'easy' ? s.myGuesses.slice(-1) : s.myGuesses;
        const fits = FIVE_LETTER_WORDS.filter((w) => clues.every((g) => calculateFeedback(w, g.word).join() === g.feedback.join()));
        const fresh = fits.filter((w) => !s.myGuesses.some((g) => g.word === w));
        return { word: bot.pick(fresh.length ? fresh : FIVE_LETTER_WORDS) };
    }
};

// ---- Anagram Duel ----
const anagram = {
    key: (s) => (s.started ? s.myWords.length : -1),
    delay: (s, bot) => between(bot, ...bot.byLevel([5500, 10000], [3500, 7000], [2000, 4200])),
    move(s, bot) {
        if (!bot.memory.words) bot.memory.words = formableWords(s.letters);
        const mine = new Set(s.myWords.map((w) => w.word));
        const left = bot.memory.words.filter((w) => !mine.has(w) && w.length <= bot.byLevel(4, 5, 9));
        if (!left.length) return null;
        const options = Array.from({ length: bot.byLevel(1, 2, 4) }, () => bot.pick(left));
        return { word: options.sort((a, b) => b.length - a.length)[0] };
    }
};

// ---- Typing Race ----
const typing = {
    delay: (s, bot) => {
        const wpm = bot.byLevel(24, 42, 68);
        bot.memory.step = 2 + Math.floor(bot.random() * 4);
        return (bot.memory.step / ((wpm * 5) / 60)) * 1000 * between(bot, 0.8, 1.25);
    },
    move: (s, bot) => ({ text: s.sentence.slice(0, s.progress[bot.me] + (bot.memory.step || 3)) })
};

// ---- Trivia ----
const trivia = {
    key: (s) => `${s.questionIndex}${s.phase}${s.started}`,
    delay: (s, bot) => between(bot, ...bot.byLevel([4000, 10000], [3000, 7500], [2000, 5000])),
    move(s, bot) {
        if (s.phase !== 'answering' || !s.question || s.myAnswer !== null) return null;
        const entry = QUESTION_BANK.find((q) => q.q === s.question.q);
        const right = entry ? s.question.options.indexOf(entry.options[entry.answer]) : -1;
        if (right >= 0 && bot.chance(bot.byLevel(0.45, 0.68, 0.88))) return { answer: right };
        return { answer: bot.pick([0, 1, 2, 3].filter((i) => i !== right)) };
    }
};

// ---- Dice and cards ----
const snakes = {
    delay: (s, bot) => between(bot, 1000, 1500),
    move: () => ({ action: 'roll' })
};
const pig = {
    delay: (s, bot) => between(bot, 850, 1400),
    move(s, bot) {
        const need = s.target - s.scores[bot.me];
        const rival = s.scores[1 - bot.me];
        // 20 is the textbook hold; press on when the rival is about to win.
        const goal = bot.level === 'easy' ? between(bot, 6, 30) : (bot.level === 'hard' && rival >= s.target - 12 ? need : 20);
        return { action: s.turnTotal > 0 && s.turnTotal >= Math.min(goal, need) ? 'hold' : 'roll' };
    }
};
const blackjack = {
    delay: (s, bot) => between(bot, 900, 1500),
    move(s, bot) {
        if (s.phase !== 'playing') return null;
        const hand = s.hands[bot.me];
        const total = handTotal(hand);
        const hardTotal = hand.reduce((a, c) => a + (c.rank === 'A' ? 1 : Math.min(10, parseInt(c.rank, 10) || 10)), 0);
        const soft = total !== hardTotal;
        const upCard = handTotal(s.dealer.visible);
        let stand;
        // Beginners stop too early or push their luck.
        if (bot.level === 'easy') stand = total >= (bot.chance(0.4) ? 12 : 19);
        else if (bot.level === 'normal') stand = total >= 17;
        else stand = soft ? total >= 18 : (total >= 17 || (total >= 13 && upCard <= 6) || (total === 12 && upCard >= 4 && upCard <= 6));
        return { action: stand ? 'stand' : 'hit' };
    }
};
const bingo = {
    move(s, bot) {
        const card = s.boards[bot.me];
        const called = new Set(s.selectedNumbers);
        const lines = [
            ...card,
            ...[0, 1, 2, 3, 4].map((c) => card.map((r) => r[c])),
            [0, 1, 2, 3, 4].map((i) => card[i][i]),
            [0, 1, 2, 3, 4].map((i) => card[i][4 - i])
        ];
        const worth = (n) => lines.reduce((sum, l) => sum + (l.includes(n) ? 6 ** l.filter((x) => called.has(x)).length : 0), 0);
        const free = card.flat().filter((n) => !called.has(n));
        if (bot.chance(bot.byLevel(0.6, 0.15, 0))) return { number: bot.pick(free) };
        return { number: free.sort((a, b) => worth(b) - worth(a))[0] };
    }
};

// ---- Quick duels ----
const BEATEN_BY = { rock: 'paper', paper: 'scissors', scissors: 'rock' };
const rps = {
    key: (s) => s.round,
    delay: (s, bot) => between(bot, 900, 2200),
    move(s, bot) {
        if (s.myChoice) return null;
        const last = s.lastRound && s.lastRound.choices[1 - bot.me];
        // People tend not to repeat themselves; harder bots lean on that.
        if (last && bot.chance(bot.byLevel(0, 0.25, 0.5))) {
            const likely = Object.keys(BEATEN_BY).filter((c) => c !== last);
            return { choice: BEATEN_BY[bot.pick(likely)] };
        }
        return { choice: bot.pick(Object.keys(BEATEN_BY)) };
    }
};
const speedmath = {
    key: (s) => `${s.round}${s.question}${s.phase}`,
    delay: (s, bot) => between(bot, ...bot.byLevel([8000, 14000], [5000, 9000], [2800, 5000])),
    move(s, bot) {
        if (s.phase !== 'question' || s.myLocked) return null;
        const [a, op1, b, op2, c] = s.question.split(' ');
        let answer = op1 === '+' ? +a + +b : (op1 === '-' ? a - b : a * b);
        if (op2) answer += +c;
        return { answer: bot.chance(bot.byLevel(0.2, 0.1, 0.03)) ? answer + bot.pick([-10, -1, 1, 10]) : answer };
    }
};

module.exports = {
    mastermind, battleship, memory, hangman, wordchain, wordle, anagram, typing, trivia,
    snakes, pig, blackjack, bingo, rps, speedmath
};
