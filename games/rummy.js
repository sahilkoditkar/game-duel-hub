const BaseGame = require('./base-game');
const { RANKS, SUITS, isJoker, cardPoints, completeHand, arrange } = require('../lib/melds');

const HAND_SIZE = 13;
const DECKS = 2;
const TURN_SECONDS = 60;
// Someone who let the clock run out gets less of everybody's time until they move again.
const IDLE_TURN_SECONDS = 15;

function freshDeck(rng) {
    const deck = [];
    for (let d = 0; d < DECKS; d++) {
        for (const suit of SUITS) for (const rank of RANKS) deck.push({ id: deck.length, rank, suit });
        deck.push({ id: deck.length, rank: 'JOKER', suit: null });
    }
    return shuffle(deck, rng);
}

function shuffle(cards, rng) {
    for (let i = cards.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [cards[i], cards[j]] = [cards[j], cards[i]];
    }
    return cards;
}

// Indian rummy: 13 cards, two decks, two to five players.
class Rummy extends BaseGame {
    // options (tests only): { deck: [cards, top first], rng: () => [0,1) }
    constructor(id, players, startingPlayerIndex, options) {
        super(id, players, startingPlayerIndex);
        const opts = options && typeof options === 'object' ? options : {};
        this.rng = typeof opts.rng === 'function' ? opts.rng : Math.random;
        this.closed = opts.deck ? opts.deck.slice() : freshDeck(this.rng);
        this.hands = players.map(() => []);
        for (let i = 0; i < HAND_SIZE; i++) for (const hand of this.hands) hand.push(this.closed.shift());
        this.wildCard = this.closed.shift();
        // A printed joker turned up makes aces wild.
        this.wild = this.wildCard.rank === 'JOKER' ? 'A' : this.wildCard.rank;
        // Never open with a joker: nobody would be allowed to take it.
        this.open = [this.closed.splice(this.closed.findIndex((c) => !isJoker(c, this.wild)), 1)[0]];

        this.phase = 'draw'; // 'draw' | 'discard'
        this.drawn = null; // { id, from } for the player whose turn it is
        this.lastAction = null;
        this.results = null;
        this.layouts = players.map(() => null); // worked out once per change of hand

        this.timer = null;
        this.started = false;
        this.paused = false;
        this.idle = players.map(() => false);
        this.timeLeft = TURN_SECONDS;
    }

    // ---- clock -----------------------------------------------------------------
    // Only runs while two or more people are at the table: a computer never needs hurrying.
    get clockOn() {
        return this.started && !this.isGameOver && this.players.filter((p) => !p.isBot).length > 1;
    }

    start() {
        if (this.started || this.isGameOver) return;
        this.started = true;
        this.timer = setInterval(() => this.tick(), 1000);
        this.emitState();
    }

    pause() { this.paused = true; }
    resume() { this.paused = false; }

    cleanup() {
        clearInterval(this.timer);
        this.timer = null;
    }

    tick() {
        if (this.paused || !this.clockOn) return;
        this.timeLeft--;
        if (this.timeLeft <= 0) this.playForAbsent();
        this.emitState();
    }

    // Time is up: draw if needed and throw away something harmless.
    playForAbsent() {
        const p = this.activePlayerIndex;
        this.idle[p] = true;
        if (this.phase === 'draw') this.takeClosed(p);
        const { groups } = this.layout(p);
        const drawn = this.hands[p].find((c) => c.id === this.drawn.id);
        const free = groups.filter((g) => g.kind === 'loose').flatMap((g) => g.cards).filter((c) => this.mayDiscard(c));
        const card = this.drawn.from === 'closed' && !isJoker(drawn, this.wild) ? drawn
            : free.sort((a, b) => cardPoints(b, this.wild) - cardPoints(a, this.wild))[0] || this.hands[p].find((c) => this.mayDiscard(c));
        this.throwAway(p, card, true);
    }

    // ---- moves -----------------------------------------------------------------
    switchTurn() {
        this.activePlayerIndex = (this.activePlayerIndex + 1) % this.players.length;
        this.phase = 'draw';
        this.drawn = null;
        this.timeLeft = this.idle[this.activePlayerIndex] ? IDLE_TURN_SECONDS : TURN_SECONDS;
    }

    // Null for the moment between taking the only open card and discarding.
    get topCard() { return this.open[this.open.length - 1] || null; }

    takeClosed(p) {
        if (!this.closed.length) {
            // Out of cards: everything under the top discard goes round again.
            const top = this.open.pop();
            this.closed = shuffle(this.open, this.rng);
            this.open = [top];
        }
        const card = this.closed.shift();
        this.receive(p, card, 'closed');
        this.lastAction = { player: p, action: 'draw', from: 'closed', card: null };
    }

    receive(p, card, from) {
        this.hands[p].push(card);
        this.layouts[p] = null;
        this.drawn = { id: card.id, from };
        this.phase = 'discard';
    }

    mayDiscard(card) {
        return !(this.drawn.from === 'open' && card.id === this.drawn.id);
    }

    throwAway(p, card, auto = false) {
        this.hands[p] = this.hands[p].filter((c) => c !== card);
        this.layouts[p] = null;
        this.open.push(card);
        this.lastAction = { player: p, action: 'discard', from: null, card, auto };
        this.switchTurn();
    }

    makeMove(playerIndex, move) {
        if (this.isGameOver) return { valid: false, message: 'Game is over' };
        if (!this.isTurn(playerIndex)) return { valid: false, message: 'Not your turn' };
        const { action, from, card: id } = move || {};

        if (action === 'draw') {
            if (this.phase !== 'draw') return { valid: false, message: 'You already took a card. Discard one' };
            if (from === 'closed') {
                this.takeClosed(playerIndex);
            } else if (from === 'open') {
                if (isJoker(this.topCard, this.wild)) return { valid: false, message: 'A discarded joker cannot be picked up' };
                const card = this.open.pop();
                this.receive(playerIndex, card, 'open');
                this.lastAction = { player: playerIndex, action: 'draw', from: 'open', card };
            } else {
                return { valid: false, message: 'Take a card from one of the two piles' };
            }
        } else if (action === 'discard' || action === 'declare') {
            if (this.phase !== 'discard') return { valid: false, message: 'Take a card first' };
            const card = this.hands[playerIndex].find((c) => c.id === id);
            if (!card) return { valid: false, message: 'Pick a card from your hand' };
            if (!this.mayDiscard(card)) return { valid: false, message: 'You just took that card. Discard another one' };
            if (action === 'declare') {
                const groups = completeHand(this.hands[playerIndex].filter((c) => c !== card), this.wild);
                if (!groups) return { valid: false, message: 'That hand is not finished yet' };
                this.finish(playerIndex, card, groups);
            } else {
                this.throwAway(playerIndex, card);
            }
        } else {
            return { valid: false, message: 'Take a card or discard one' };
        }
        this.idle[playerIndex] = false;
        this.emitState();
        return { valid: true };
    }

    finish(winner, card, groups) {
        this.hands[winner] = this.hands[winner].filter((c) => c !== card);
        this.open.push(card);
        this.lastAction = { player: winner, action: 'declare', from: null, card };
        this.isGameOver = true;
        this.winner = winner;
        this.drawn = null;
        this.cleanup();
        this.results = this.hands.map((hand, p) => (p === winner ? { points: 0, groups } : arrange(hand, this.wild)));
    }

    // ---- state -----------------------------------------------------------------
    // The layout of a hand, plus the card to throw if the rest is a finished hand.
    layout(p) {
        if (!this.layouts[p]) {
            const hand = this.hands[p];
            const finishing = hand.length > HAND_SIZE
                ? hand.find((c) => this.mayDiscard(c) && completeHand(hand.filter((x) => x !== c), this.wild))
                : null;
            this.layouts[p] = finishing
                ? { groups: [...completeHand(hand.filter((c) => c !== finishing), this.wild), { kind: 'loose', cards: [finishing] }], finishing: finishing.id }
                : { groups: arrange(hand, this.wild).groups, finishing: null };
        }
        return this.layouts[p];
    }

    getState() {
        return this.getStateForPlayer(0);
    }

    getStateForPlayer(p) {
        const mine = this.isGameOver ? { groups: this.results[p].groups, finishing: null } : this.layout(p);
        const myTurn = !this.isGameOver && this.activePlayerIndex === p;
        return {
            players: this.players.length,
            phase: this.phase,
            wildCard: this.wildCard,
            wild: this.wild,
            topCard: this.topCard,
            canTakeOpen: Boolean(this.topCard) && !isJoker(this.topCard, this.wild),
            closedCount: this.closed.length,
            groups: mine.groups,
            // Only the player who drew may know which card it was.
            drawn: myTurn ? this.drawn : null,
            finishing: myTurn ? mine.finishing : null,
            lastAction: this.lastAction,
            results: this.results,
            clock: this.clockOn ? { left: this.timeLeft, total: this.idle[this.activePlayerIndex] ? IDLE_TURN_SECONDS : TURN_SECONDS } : null,
            activePlayerIndex: this.isGameOver ? null : this.activePlayerIndex,
            isGameOver: this.isGameOver,
            winner: this.winner
        };
    }
}

module.exports = Rummy;
module.exports.freshDeck = freshDeck;
module.exports.TURN_SECONDS = TURN_SECONDS;
module.exports.IDLE_TURN_SECONDS = IDLE_TURN_SECONDS;
