# Game server for online games

The game server (`server/`, built into `dist-server/server.mjs`) runs any number of online games at the same time. It
**computes the game itself** (the same simulation as in the browser, `src/sim/`) and sends each player only what they
may see: explored tiles (in the fog as last seen), own cities in detail, foreign units only when in sight. The world seed
stays on the server. Single player and hotseat still run locally in the browser (also offline).

The same server also serves the browser part (`dist/`) – one port for page and WebSocket (`/ws`).

## Starting

```bash
npm run server                        # builds page + server, watches: http://localhost:8787 (page + /ws), games in ./data
npm run dev                           # development: Vite forwards /ws to the game server (run npm run server alongside)
docker compose up -d --build          # operation: port 8080, games in the volume iv4ever-data
```

`npm run server` (`scripts/server-watch.mjs`) keeps watching: a change rebuilds the page and/or the server; after a server
rebuild or a change to `.env` the server restarts (it saves its games first). After a page rebuild, reload the browser.
Operation without watching: `node dist-server/server.mjs` after `npm run build` (that is what Docker does).

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | 8787 (Docker: 8080) | Port for HTTP and WebSocket |
| `DATA_DIR` | `./data` (Docker: `/data`) | Storage of the games (`games/<code>/`) and crash reports (`crash/`) |
| `STATIC_DIR` | `./dist` | Built browser part |
| `TRUST_PROXY` | off | `1` behind a reverse proxy: sender IP from `X-Forwarded-For` (for the limit on new games) |
| `MAX_GAMES` | 2000 | Games in total (including idle ones) |
| `MAX_LOADED` | 200 | Games held in memory at the same time |
| `MAX_GAMES_PER_IP_HOUR` | 20 | New games per IP and hour |
| `IDLE_UNLOAD_MS` | 600000 | Unload idle games (nobody connected) from memory after this time |
| `BASIC_AUTH_USER`, `BASIC_AUTH_PASSWORD` | – | Login (HTTP basic auth) in front of page, API and WebSocket; both empty = no login. `/healthz` stays open |

The variables can also go into a `.env` file in the working directory (template: `.env.example`, not in git); variables
already set take precedence. `docker compose` passes `.env` to the container, and the Vite dev server (`npm run dev`)
forwards the login to the game server itself, so the browser only asks for it on the game server's own page. The
password travels in plain text without TLS – on the internet only behind the reverse proxy (see below).

`GET /healthz` answers `ok` (Docker health check), `GET /api/info` returns version and protocol.

## Sharing previews

Set `VITE_SITE_URL=https://game.example.org` in `.env` before building. Use the public HTTP(S) origin without a
path, query string, or fragment. `docker compose` passes it as a build argument; a direct Docker build can use
`--build-arg VITE_SITE_URL=https://game.example.org`. Rebuild after changing it (`npm run build` or
`docker compose up -d --build`); this is a build setting, not a server runtime setting.

The game and map editor emit descriptions, Open Graph metadata, large-image card metadata, and a 1200×630 PNG
preview directly in their HTML. Configuring the origin makes preview-image URLs absolute and adds canonical URLs.
Without it, local development uses a relative preview-image path and omits canonical URLs; configure it for reliable
public sharing. Private seat links and lobby fragments are never copied into this metadata.

Browser metadata follows the selected English/German language. Crawlers that do not execute JavaScript receive the
English fallback. Regenerate the favicon sizes and sharing image after changing the branding with
`npm run brand-assets` (requires the Playwright Chromium browser, installed with `npx playwright install chromium`).
Basic-auth-protected deployments require public access before external services can retrieve their previews.

## Course of a game

- **Create:** "Online games" (title screen). Map, civilization and color come from the "New game" dialog, plus the turn
  time. The server assigns an 8-character code and rolls the world seed.
- **Join:** via invite link (`…/#join=CODE`) or code. In the lobby everyone chooses civilization and color; the creator starts.
  The AI takes over free civilizations.
- **Play:** everyone moves simultaneously; once all living humans are done, the server evaluates the turn (AI, economy …).
  "End turn" can be taken back while others are still moving.
- **Playing over days:** whoever leaves loses nothing – the seat stays human, the game waits. "My games" shows where it is
  your turn. Turn times: off, 1–10 minutes (in one sitting) or 1 hour to 3 days. When time runs out, the server ends the turn
  for everyone still moving (move orders and automation continue).
- **AI takeover** only on request: "Resign" (permanent) or the creator hands over the seat of an absent player
  ("AI takes over") – when they return, they play again themselves.
- **Chat** in the game (the last 100 lines are kept).

## Identity

There are no accounts. Whoever joins gets a secret seat key that the browser stores (localStorage
`iv4ever-games`); the server only knows its sha256. For another device or after deleting browser data there is the
personal **seat link** (`…/#seat=CODE:seat:key`, "My games" → "Link") – do not pass it on.

## Storage and operation

- Per game `games/<code>/meta.json` (seats, session, chat, summary) and `state.iv4save.gz` (save game, same format as the
  file export), plus `state.prev.iv4save.gz` (state of the previous turn as a fallback). Writes are atomic.
- Saved immediately after every turn, batched after commands (at the latest after 15 seconds) and on shutdown
  (`SIGTERM`, e.g. `docker stop`). Backup = copy the `DATA_DIR` folder.
- New game versions read old save games (`SAVE_VERSION` migration). Browsers with an old version are asked to reload
  (protocol and version must match). Exception: pages from the Vite dev server (`npm run dev`) report `<version>+dev` and
  only need a matching protocol, because Vite fixes its version at startup and it would stop matching after every commit.
- Unstarted lobbies expire 24 hours after creation, even if players are connected or have changed settings or chatted.
  The online menu and lobby show a live countdown. After the deadline, joining and starting are rejected; periodic
  cleanup (every 30 seconds) notifies connected players and removes the lobby and its stored files. Startup also removes
  expired lobbies, so a restart never extends their lifetime. Started games no longer have this lobby deadline.
- Other cleanup: finished games after 90 days, running games without activity after 180 days (when nobody is connected).
- Unexpected error in the simulation: the game is reset to the last saved state, a report with the save game
  goes to `crash/`.

## Security

- Every message is validated (`server/validate.ts`): commands only in valid form, only for the player's own seat; map sizes
  only from the list; names without HTML special characters. Invalid commands never reach the simulation (fuzz test).
- Limits: 1 MB per message, 20 messages/s per connection (bursts up to 40), chat 5 lines per 10 s, new games per IP.
- Fog: the browser only receives what is explored and visible. Known residual information: sequential unit/city numbers
  (reveal approximate totals), colors of unknown civilizations, when other players move.

## Encryption (https/wss) with a reverse proxy

The server itself only speaks HTTP/`ws://`. On the internet, put a reverse proxy with TLS in front and set `TRUST_PROXY=1`,
e.g. Caddy (obtains certificates automatically, forwards WebSockets by itself):

```caddyfile
game.example.org {
	reverse_proxy localhost:8080
}
```

With nginx: `proxy_pass http://localhost:8080;` plus `proxy_http_version 1.1;`, `proxy_set_header Upgrade $http_upgrade;`,
`proxy_set_header Connection "upgrade";` and `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`
(generous `proxy_read_timeout`, e.g. `1h`).
