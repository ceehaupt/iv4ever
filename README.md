# iv4ever

Turn-based 4X strategy game in the browser – hex tiles, 2.5D view, WebGL.

## Getting started

```bash
nvm use            # Node 26
npm install
npm run dev        # http://localhost:5173
```

## Controls

| Input | Effect |
|---|---|
| Drag, WASD, arrow keys | Move the map |
| Mouse wheel, trackpad pinch, `+` / `−` | Zoom |
| Click | Select a unit, city or tile (clicking again cycles through the stack) |
| Click on a tile while a city is open | Lock / release the tile as worked |
| Right-click or `M` + click | Send the selected unit to the tile or attack an enemy (the preview shows turns or chance of victory) |
| `Space` | Unit skips this turn |
| `F` | Fortify / sleep or wake up |
| `B` | Found a city (settler) |
| `L` | Load land units onto the selected ship |
| Right-click with an aircraft | Enemy target within the operational radius: air strike · own city/carrier: rebase |
| `Tab` | Next unit that needs an order |
| `T` | Technologies (choose a research goal) |
| `K` | Diplomacy, trade and victory progress (previously `D`, which collided with the camera) |
| `P` | Doctrines (policies) |
| `F1` / `?` | Handbook |
| `R` (merchant) | Establish a trade route |
| `Enter` | End turn |
| `Del` | Disband unit |
| `H` | Center on the selected unit |
| `G` / `Shift + R` | Grid / resources on/off |
| `Ctrl/⌘ + S` | Quicksave (load via "Load ▾") |
| `Esc` | Clear selection |
| `C` | Map cursor: arrow keys move across the map, every tile is announced (screen readers); Enter selects or sends the unit there |
| `X` | Debug (dev server only, not online): reveal the map |
| `Shift + P` | Debug (dev server only): place raiders next to the selected unit |
| Click/drag the minimap | Jump |
| Touch: long press | like a right-click (move/attack with a unit) |

All keys can be changed under ⚙ → Key bindings; the help line always shows the current bindings.

Same seed + same settings = same map. The world wraps east-west.
Settings (⚙): sound, animations, contrast, text size, colors for color vision deficiency, tutorial.

## Multiplayer

- **Hotseat**: open "New game …" in the header bar, choose "Mode: Hotseat (2–4)" and "Start game". Between turns a handoff screen hides the map.
- **Online** (2–8 humans): the game server computes the game and sends everyone only what they see (no peeking behind the
  fog). One server runs any number of games; it also serves the page (`npm run build && npm run server` or
  `docker compose up -d --build`). Title screen → "Online games" → "Create game" (map and civilization as under "New game",
  plus the turn time); other players join via the invite link and choose civilization and color in the lobby.
  The turn ends when all humans have pressed "End turn" (can be taken back) or the turn time runs out. Chat at the bottom left.
- **Playing over days:** games stay saved on the server. "Online games" → "My games" shows where it is your turn.
  For another device there is the personal seat link.
- Details on the server, operation, security and TLS: [`docs/SERVER.md`](docs/SERVER.md).

## Save games

Save games live in the browser's IndexedDB (quicksave + autosave every turn). Via "Load ▾" you can
save the current game as a file and load a save file – even on another device.

## Tests

```bash
npm test           # unit tests (simulation, game server, docs up to date)
npm run test:e2e   # Playwright: UI, online play, determinism in Chromium/Firefox/WebKit
```

Once beforehand: `npx playwright install chromium firefox webkit`.

Automated test games for balancing: `npm run autoplay` (parameters and evaluation in `docs/BALANCING.md`). The GitHub Action runs everything on every push.

## Status and planning

See [`docs/ROADMAP.md`](docs/ROADMAP.md), game rules in [`docs/RULES.md`](docs/RULES.md).
