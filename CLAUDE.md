# iv4ever

Turn-based 4X strategy game in the browser (hex tiles, 2.5D) against the AI, in hotseat or online via the game server.
Plan and milestones: `docs/ROADMAP.md`, open issues: `docs/OPEN-ISSUES.md`, concrete next steps: `docs/AUFGABEN.md` (checkboxes, synced with the Second Brain – keep this file name and its task texts in German), game rules: `docs/RULES.md` (keep up to date when rules change).
`docs/RULES-DATA.md` is generated from the rule tables (`npm run docs`); a test fails if it is out of date.
Language: code identifiers, comments and docs in English. The game itself is multilingual (English + German, see below).

## Texts & translations (binding)

The game speaks English and German; **both languages must always stay in sync**. Guide: [`docs/I18N.md`](docs/I18N.md).

- Never write player-visible text as a literal. UI: `t('key', params)` from `src/i18n`; static markup: `data-i18n*`
  attributes; simulation/host/server: `msg('key', params)` (language-neutral, the browser renders it with `say()`);
  rule names/descriptions: the helpers in `src/i18n/rules.ts` (`unitName`, `techName` …), never `UNIT_TYPES[i].name`;
  player names: `displayName()`.
- **Every new or changed English text gets its German translation in the same change**: English in
  `src/i18n/en/<area>.ts` (or the rule tables in `src/sim/rules/`), German in `src/i18n/de/<area>.ts` (or
  `src/i18n/de/rules.ts`). A missing German key is a compile error.
- After changing English texts run `npm run i18n` (records the English state the German matches), then `npm test`.
  `src/i18n/i18n.test.ts` fails when English changed without `npm run i18n`, when keys differ, or when a rule entry has
  no German text – never "fix" it by updating the snapshot without translating.
- German style: informal "du", established terms (Leitbild, Umbruch, Stimmung, Versorgung, LP, "+50 %"). Check long
  German labels in the layout (390 px, larger text).

## UI design system

Before adding or changing UI, read [`docs/DESIGN-SYSTEM.md`](docs/DESIGN-SYSTEM.md). Reuse its shared tokens,
window chrome, HUD patterns, and confirmation modals; follow its integration and accessibility checks.

## Legal (binding)

Genre mechanics are allowed, a clone of an existing game is not. Therefore do **not** copy:
game names, leaders/personalities, the tech tree structure and numbers in detail, quotes,
encyclopedia texts, graphics, UI layout/look, music, sounds, scenarios. Exception with a license: short leader texts (English
Wikipedia, CC BY-SA) and images (Commons, only public domain/CC0/CC BY/CC BY-SA) via `npm run leaders`
(`scripts/fetch-leaders.mjs`, fetches only what is missing), plus one period image per technology via `npm run techs`
(`scripts/fetch-techs.mjs`, files picked by hand; technology texts are our own, `description` in `rules/techs.ts`).
Both scripts refuse files whose author asks for more than attribution (notification, e-mail …).
Attribution in the game below the text and in `docs/SOURCES.md`. Historical terms
(Bronze Working, Spearman, Pyramids …) are free to use. We design balancing and content ourselves.

## Architecture

- `src/sim/` – game logic, pure and deterministic, no DOM/Pixi, no `Math.random()` (only `Rng`). Runs in the worker and on the game server (Node).
  Also platform-identical (crash reports/test games reproducible): no `Math.pow/exp/log/hypot/sin/cos` in the simulation – use `sim/detmath.ts` or `Math.sqrt`.
- `src/sim/ai.ts` – AI; `diplomacy.ts`, `victory.ts`, `events.ts`, `naval.ts`; `rules/doctrines.ts`, `rules/leaders.ts`.
- `src/host/` – shared by worker and server: `view.ts` (view per player: fog, memory, event filter), `session.ts` (turn flow with several humans).
- `server/` – game server (Node, `npm run server`, Docker): computes online games itself, many games, storage in `DATA_DIR`;
  `room.ts` (one game), `registry.ts` (all games), `store.ts` (storage), `validate.ts` (validate every input!). Docs: `docs/SERVER.md`.
- `src/net/` – browser side: `backend.ts` (local/server host), `identity.ts` (seat keys), `viewDelta.ts`, `wire.ts`.
- `src/sim/rules/` – game data (terrain, resources, units, buildings, technologies, doctrines …) as tables; `catalog.ts` turns them into the tables for the handbook and `RULES-DATA.md`.
- `src/sim/gen/` – world generation: plate tectonics (`tectonics.ts`, mountain ranges), rivers (downhill only), resources, start positions; entry point `src/sim/mapgen.ts`.
- The world wraps east-west: neighbors/distances always via `src/sim/hex.ts` (`tileAt`, `neighborOf`, `tileDistance`), never compute `c ± 1` yourself.
- Rivers lie on edges; query only via `hasRiver`/`touchesRiver` (`src/sim/map.ts`).
- `src/sim/city.ts` – cities: founding, tile ownership, worked tiles, growth, production, mood/supply.
- `src/sim/work.ts` – worker jobs (checking/applying, also used by the UI); `rules/techs.ts`, `rules/improvements.ts`, `rules/buildings.ts` (only append indices at the end – they are stored in save games).
- `src/sim/cityStates.ts` – optional city-states (numbers in `rules/cityStates.ts`): extra players after the raiders with `Player.cityState`, no persona, own turn logic (`cityStatesTurn`). Civilization-only logic (victory, ranking, events, AI targets) filters with `isMajor()` from `sim/players.ts`.
- `src/sim/combat.ts` – combat formula (pure, also used for the prediction in the UI); `war.ts` – attack, conquest, healing; `barbarians.ts` – raiders.
- `src/sim/game.ts` – game state, commands, turn change, economy, research; `path.ts` (A*), `vision.ts` (line of sight), `memory.ts` (last seen state in the fog), `save.ts` (versioned save format – increase `SAVE_VERSION` on changes; the server loads old saves).
- `src/worker/` – worker entry point, holds the game state; `storage.ts` = IndexedDB.
- The main thread only gets `GameView` (the human's view, fog!) – never the full state, only explored map tiles, no world seed.
- `src/protocol.ts` – the only interface worker/server ↔ main thread (FromWorker, ClientMsg/ServerMsg).
- Create event texts per recipient ("You" only for the human addressed).
- `src/render/` – PixiJS renderer. Projection/constants in `projection.ts`; drawing order row by row back → front.
  Two map views (⚙ → Display): simple (`mapView.ts`, Graphics, flat plane) and detailed (`satellite.ts`, own
  WebGL shader, procedural, no texture files) on a continuous heightfield (`heightfield.ts`). Never compute heights yourself:
  `liftOf`, `groundHeight`, `tileOutline`, `groundLine`, `pickTile` from `projection.ts` apply to both views.
  The detailed view has quality levels (`quality.ts`, ⚙ → Display → Quality): low/medium/high switch shader details
  (uniform `uQuality`) and the render resolution; "auto" steps down while scrolling renders below ≈ 30 fps.
  Expensive new shader effects belong behind `uQuality` so older computers keep running.
  In the detailed view cities grow with their size and change their look with the owner's era (`rules/eras.ts`).
  Units (⚙ → Display): Classic figures (default, stored as `lowpoly`), Detailed figures (`detailed`), or badges.
  Classic models are frozen in `blockyUnitFigures.ts`, baked into six facings (`figureBake.ts`, `figureAtlas.ts`).
  Detailed models in `unitFigures.ts` use original smooth anatomy/materials (`figures3d.ts`) and faction/period
  outfits (`unitFigureStyle.ts`). `figureRig.ts` compiles the authored poses in `figureMotion.ts` into shared
  geometry and bone clips; `liveUnitFigures.ts` renders GPU-skinned meshes in Pixi's existing WebGL context,
  with continuous walking, turning, attacks and selected-unit idle motion. Player-color clothing accents are
  shader uniforms. DOM portraits use the selected appearance and color. See `docs/UNIT-FIGURES.md`.
  Detailed anatomy and grips: `figureAnatomy.ts`; 3D arm IK/work strokes: `figureKinematics.ts`; shared,
  quality-controlled material response: `figureMaterials.ts`. Cloth/skin blend at elbow/knee seams, while tools
  stay rigid. Selected workers animate active jobs cosmetically; this never blocks turns.
  `animalFigures.ts` authors smooth, articulated mounts; `figureEquipment.ts` adds weapon fittings and scales
  weapons around their grip. Selection rings follow tokens on the ground, with a thin light silhouette.
- `src/ui/` – DOM UI (HUD, minimap).
  Symbols or numbers on a player color (unit badges, city size): pick the ink with `inkOn`/`inkColor` (`render/palette.ts`,
  WCAG contrast); a test requires ≥ 4.5:1 for every player color, so check new colors against it.
- `editor.html` + `src/editor/` – map editor (separate page, uses the renderer); scenario format in `src/sim/scenario.ts`.
- `.storybook/` + `src/stories/` – Storybook (`@storybook/html-vite`) for trying out UI building blocks. DOM panels: markup
  via `fromIndex('citypanel', …)` from `index.html`, then `stage()` (panels fetch their element by ID in the constructor).
  Pixi: `pixiStage()` embeds the real `GameRenderer` with a generated map. Sample data in `src/stories/fixtures.ts`.

## Crash log

- On the dev server (`npm run dev`) the game records hangs and errors: `src/diag/` (trail in the main thread),
  `src/worker/watchdog.ts` (watchdog in the worker), `vite.config.ts` → `diagPlugin` writes to `logs/CRASH.md`
  (not in git), with the save game per report next to it as `logs/crash-*.iv4save`.
- On "check the crash log": read `logs/CRASH.md` (newest entries at the bottom). The step marked
  "◀ begun, not finished" is usually the cause; load the save game, reproduce, fix, add a test.
- Bracket new expensive work in the main thread with `track('Name', () => …)` from `src/diag/diag.ts`.

## Performance rules

- Render only when `dirty`. No per-frame allocations in hot paths.
- Build static geometry once (`GraphicsContext`), share it as instances when wrapping; culling per map row and instance. Dynamic things (units, markers) go in their own layers.
- Map/state as typed arrays; transfer via Transferable.

## Commands

Node via nvm (`.nvmrc` = 26):

```bash
npm run dev        # dev server
npm run build      # typecheck + production build
npm test           # Vitest (simulation, game server)
npm run server     # build page + game server, start it and rebuild/restart on changes (port 8787, page from dist/ + WebSocket /ws)
npm run docs       # regenerate docs/RULES-DATA.md
npm run i18n       # after changing English texts (and translating them): record the English state for the sync test
npm run storybook  # Storybook on http://localhost:6006 (try out UI building blocks individually)
```
