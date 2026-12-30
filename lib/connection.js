// Wires one socket to the GameManager. Every client event goes through here, so this is
// the single place where payloads are shape-checked and rate limited.
const { TokenBucket } = require('./limits');

const LIMITS = {
    // A fast typist in Typing Race sends one move per keystroke; this leaves headroom.
    move: { burst: 40, perSecond: 25 },
    // Creating, joining and matchmaking.
    room: { burst: 10, perSecond: 0.5 },
    chatter: { burst: 5, perSecond: 1 }
};
// A client that keeps hammering after being limited is not a person.
const MAX_STRIKES = 200;

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function attach(socket, manager, { log = () => {}, allowRoomAction = () => true } = {}) {
    const buckets = {};
    for (const [name, l] of Object.entries(LIMITS)) buckets[name] = new TokenBucket(l.burst, l.perSecond);
    let strikes = 0;

    const on = (event, bucket, handler) => {
        socket.on(event, (payload) => {
            const allowed = buckets[bucket].take() && (bucket !== 'room' || allowRoomAction());
            if (!allowed) {
                strikes++;
                if (strikes === MAX_STRIKES && typeof socket.disconnect === 'function') {
                    log('warn', 'disconnecting a flooding client', { id: socket.id });
                    socket.disconnect(true);
                } else if (strikes % 20 === 1) {
                    socket.emit('error', 'Slow down a little');
                }
                return;
            }
            try {
                handler(isObject(payload) ? payload : {});
            } catch (err) {
                // A throwing handler must never take the process (and every room) down.
                log('error', `handler '${event}' failed`, { id: socket.id, err: String(err && err.stack || err) });
                socket.emit('error', 'Something went wrong, please try again');
            }
        });
    };

    on('create_room', 'room', (d) => manager.createRoom(socket, d.gameType, d.playerName, { bot: d.bot, seats: d.seats }));
    on('quick_match', 'room', (d) => manager.quickMatch(socket, d.gameType, d.playerName, { seats: d.seats }));
    on('join_room', 'room', (d) => manager.joinRoom(socket, d.roomId, d.playerName));
    on('rejoin_room', 'room', (d) => manager.rejoinRoom(socket, d.roomId, d.token));
    on('start_game', 'room', (d) => manager.startEarly(socket, { bot: d.bot }));
    on('leave_room', 'move', () => manager.leaveRoom(socket));

    on('player_ready', 'chatter', (d) => manager.handleReady(socket, d));
    on('play_again', 'chatter', (d) => manager.handleRestart(socket, d));
    on('propose_game', 'chatter', (d) => manager.proposeGame(socket, d.gameType));
    on('answer_proposal', 'chatter', (d) => manager.answerProposal(socket, d.accept === true));
    on('react', 'chatter', (d) => manager.react(socket, d.id));

    on('make_move', 'move', (d) => manager.handleMove(socket, d));

    socket.on('disconnect', () => {
        try {
            manager.handleDisconnect(socket);
        } catch (err) {
            log('error', 'disconnect handler failed', { id: socket.id, err: String(err) });
        }
    });
}

module.exports = { attach, LIMITS, MAX_STRIKES };
