# Relay server for online games

The relay server (`server/relay.mjs`) computes nothing. It puts the actions of all players into a fixed order and
distributes them; every browser computes the game itself (deterministic lockstep).

## Starting

```bash
npm run server                       # ws://localhost:8787
PORT=9000 GRACE_MS=60000 npm run server
```

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | 8787 | Port of the WebSocket server |
| `GRACE_MS` | 30000 | Grace period after a disconnect before the AI takes over the seat |
| `MAX_PLAYERS` | 8 | Humans per room (additionally limited by the map's start positions) |

## Features

- **Rooms** with a 5-character code; the first player is the host and starts the game.
- **Version check:** only browsers with the same game version (package version + git revision, shown in the dialog) may join.
- **Rejoining:** every seat has a secret token (stored in the browser). After a disconnect or reload,
  "Online …" → "Rejoin". The server sends the start data and all previous actions, and the browser replays them.
  Within the grace period nobody notices anything; after that the AI has taken over and returns the seat on rejoining.
- **Saving and resuming:** the host saves with Ctrl/⌘ + S. To resume, open a new room, choose
  "Resume save game" in the dialog and start. Seats are assigned in the order of joining; the AI plays for missing humans.
- **Repair:** if the checksums differ at the end of a turn, the host automatically distributes their save game; everyone loads it
  and re-applies the actions after it.
- **Time limit per turn** (chosen by the host): when time is up, the server ends the turn for everyone who isn't done yet.
- **Chat** in the game (bottom left).

## Security

- Messages are validated: clients can only send their own game actions (`command`, `endTurn`); `leave`/`rejoin`
  are generated only by the server. Only the host may trigger repairs.
- Limits: 32 MB per message (save games), 60 messages per second and connection, 500 rooms.
- Names are stripped of HTML special characters; chat texts are only displayed as text in the browser.
- **Limit of the lockstep approach:** every browser knows the complete game state. Anyone who wants to can use developer tools
  to look behind the fog. For games among friends that is accepted; a server that computes everything would be a rewrite.

## Encryption (wss://) with a reverse proxy

The relay itself only speaks unencrypted `ws://`. For running it on the internet, put a reverse proxy with TLS in front,
e.g. Caddy (obtains certificates automatically):

```caddyfile
game.example.org {
	reverse_proxy localhost:8787
}
```

Then enter `wss://game.example.org` as the server in the game. With nginx, correspondingly `proxy_pass http://localhost:8787;`
plus `proxy_http_version 1.1;`, `proxy_set_header Upgrade $http_upgrade;` and `proxy_set_header Connection "upgrade";`.
