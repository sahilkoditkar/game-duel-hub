// A computer player that sits in a room like any other socket. It is fed exactly the state a
// human in its seat would receive (getStateForPlayer), so it cannot see hidden information.
const STRATEGIES = require('./bots');
const { token } = require('./ids');

const LEVELS = ['easy', 'normal', 'hard'];
const NAMES = { easy: 'Pip', normal: 'Domino', hard: 'Kasper' };
// More than one computer at a table: nobody should share a name.
const EXTRA_NAMES = { easy: ['Bean', 'Twig', 'Mop', 'Fig'], normal: ['Marble', 'Poppy', 'Biscuit', 'Juno'], hard: ['Vesper', 'Onyx', 'Rook', 'Zelda'] };
const nameFor = (level, taken = []) => [NAMES[level], ...EXTRA_NAMES[level]].find((n) => !taken.includes(n)) || NAMES[level];

class BotPlayer {
    // name/random/speed are overridable for tests and for the offline preview build.
    constructor(manager, roomId, level, { name, speed = 1, random = Math.random } = {}) {
        this.id = `bot:${token()}`;
        this.isBot = true;
        this.level = level;
        this.name = name || NAMES[level];
        this.manager = manager;
        this.roomId = roomId;
        this.speed = speed;
        this.random = random;
        this.timer = null;
        this.stopped = false;
        this.rejected = 0;
    }

    join() {}
    leave() { this.stop(); }

    stop() {
        this.stopped = true;
        clearTimeout(this.timer);
        this.timer = null;
    }

    emit(event, data) {
        if (this.stopped) return;
        if (event === 'game_start') {
            clearTimeout(this.timer);
            this.timer = null;
            this.me = data.playerIndex;
            this.strategy = STRATEGIES[data.gameType];
            this.memory = {};
            this.key = null;
            this.observe(data.initialState);
        } else if (event === 'game_state') {
            this.observe(data);
        } else if (event === 'invalid_move') {
            this.rejected++;
        }
    }

    observe(raw) {
        // Copy: some games hand out live references, and a bot must never touch the real board.
        this.state = JSON.parse(JSON.stringify(raw));
        const { strategy, state } = this;
        if (!strategy) return;
        if (strategy.watch) strategy.watch(state, this);

        const active = state.activePlayerIndex;
        const waiting = state.isGameOver || (active !== null && active !== undefined && active !== this.me);
        const key = strategy.key ? strategy.key(state) : null;
        if (waiting || key !== this.key) {
            clearTimeout(this.timer);
            this.timer = null;
            this.key = key;
        }
        if (waiting || this.timer) return;
        this.schedule(strategy.delay ? strategy.delay(state, this) : 550 + this.random() * 650);
    }

    schedule(ms) {
        this.timer = setTimeout(() => {
            this.timer = null;
            this.act();
        }, ms * this.speed);
    }

    act() {
        const room = this.manager.rooms.get(this.roomId);
        if (this.stopped || !room || !room.game || !this.state || this.state.isGameOver) return;
        // Wait politely while the human reconnects, or for a timed game's clock to start.
        if (this.manager.isHeld(room) || this.state.paused || this.state.started === false) {
            this.schedule(1000);
            return;
        }
        const move = this.strategy.move(this.state, this);
        if (move) this.manager.handleMove(this, { roomId: this.roomId, move });
    }

    chance(p) { return this.random() < p; }
    pick(list) { return list[Math.floor(this.random() * list.length)]; }
    // byLevel(easyValue, normalValue, hardValue)
    byLevel(...values) { return values[LEVELS.indexOf(this.level)]; }
}

module.exports = { BotPlayer, LEVELS, NAMES, nameFor };
