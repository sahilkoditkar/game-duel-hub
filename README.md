# Game Hub

27 browser games for two players, and rummy for up to five. Send a friend a link, get matched with someone, or play the computer. No accounts.

Node.js and Socket.IO on the server, plain JavaScript in the browser, no build step.

## Run it

```bash
npm install
```

```bash
npm start
```

Open http://localhost:3000. While working on it, `npm run dev` restarts the server when a server file changes. Browser files are picked up on reload.

```bash
npm test
```

## Settings

| Variable | Default | What it does |
| --- | --- | --- |
| `PORT` | `3000` | Port to listen on |
| `NODE_ENV` | | `production` caches files in memory and compresses them harder |
| `ALLOWED_ORIGINS` | | Other sites allowed to connect, comma separated. The site itself is always allowed |
| `MAX_CONNECTIONS` | `2000` | Connections accepted at once |
| `LOG_LEVEL` | `info` | `debug`, `info`, `warn` or `error` |

`GET /healthz` answers while the server is up. `render.yaml` holds the Render setup.

## How it fits together

| Path | Job |
| --- | --- |
| `server.js` | HTTP, WebSocket limits, shutdown |
| `game-manager.js` | Rooms, seats, reconnecting, rematches, matchmaking |
| `games/<id>.js` | Rules of one game. The server decides every move |
| `lib/melds.js` | Finds the best layout of a rummy hand |
| `lib/connection.js` | Checks and rate limits everything a browser sends |
| `lib/bots/`, `lib/bot-player.js` | Computer players |
| `lib/assets.js` | Compresses files and gives them permanent cacheable addresses |
| `public/js/app.js` | Lobby, waiting room, table, results |
| `public/js/kit.js`, `art.js` | Shared helpers and drawings |
| `public/js/games/<id>-client.js` | Draws one board. Loaded when that game is chosen |

Rooms live in memory, so a restart ends running games, and the site has to run as a single process.

## Add a game

1. Add an entry to `public/js/catalog.js`. Add `seats: [2, 5]` if more than two can play.
2. Write the rules in `games/<id>.js`. Send each player only what they may see from `getStateForPlayer`.
3. Draw it in `public/js/games/<id>-client.js` with one `init` function that returns `render(state)`.
4. Add a computer player to `lib/bots/`, and tests.

## More than two players

The host picks the table size. The game starts when the last seat is taken, or earlier if the host says so, with computers in the empty seats if they like. When somebody leaves a table of three or more, a computer plays their hand so the others can finish. Someone who only lost their connection gets the seat back when they return.

## Preview without a server

```bash
node tools/build-preview.js dist
```

This writes a static copy that runs the real rules and computer players in the page. The computer takes the place of friends and strangers.
