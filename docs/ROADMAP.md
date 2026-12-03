# iv4ever – Roadmap

Turn-based 4X strategy game in the browser, hex tiles, 2.5D, single player against the AI.
Genre mechanics (cities, research, units, borders, victory conditions) yes – content, names,
graphics, texts and balancing are our own design (see `CLAUDE.md`, section "Legal").

## Guard rails

- **Architecture:** the simulation (`src/sim`) is pure, deterministic TypeScript without DOM/Pixi and runs in a web worker. Main thread = rendering (PixiJS/WebGL) + DOM UI. Communication only via `src/protocol.ts`.
- **Determinism:** no `Math.random()` in `src/sim` – only `Rng` with a seed. Basis for save games, replays and tests (crash reports and test games can be reproduced on any machine).
- **Data storage:** map as struct-of-arrays (`Uint8Array`/`Int16Array` per property), units/cities as compact tables with numeric IDs.
- **Performance budget:**
  - 60 fps on "Huge" (140×88) including units and fog, frame < 4 ms CPU
  - AI turn of all opponents < 1 s with 8 civilizations (in the worker, the UI stays smooth)
  - Map generation < 200 ms, initial bundle < 300 KB gzip
  - Render only on change (no continuous rendering while idle)

## Milestones

### M0 – Foundation ✅
- Project scaffold (Vite, TypeScript strict, PixiJS 8, Vitest)
- Hex math (odd-r, neighbors, distance, radius)
- Seed-based map generator: continents, islands, mountain ranges, hills, climate biomes, forest, jungle, pack ice
- 2.5D renderer: tilted plane, raised tiles with side walls, procedural mountains/trees, row-wise culling
- Camera: drag, WASD/arrows, mouse wheel/pinch zoom towards the cursor; mouse picking accounts for the lift
- Minimap (click/drag jumps), tile info (yields, movement, defense), toggleable grid

### M1 – Deeper map ✅
- East-west world wrap: hex math (neighbors, distance, radius), seamless periodic noise, renderer with three instances (shared geometry), minimap, mouse picking across the seam
- Rivers along the hex edges (corner graph, downhill into water or another river): +1 trade, later +25% defense across the river
- Lakes (small enclosed water bodies), floodplains (flat desert along rivers)
- 19 resources (8 bonus, 8 luxury clustered regionally, 3 strategic), symbols as a texture atlas
- Start positions: site rating (radius 2, river, coast, hills), minimum distance, only on landmasses ≥ 24 tiles, weak starts get bonus resources
- Map types continents / pangaea / archipelago, sea level, climate; number of players by map size (2–10)

### M2 – Turns, units, vision ✅
- Game state in the worker: players, units, turn, turn change; opponents don't move yet (AI in M6)
- Units: settler, worker, scout, warrior; start with settler, warrior, scout; unlimited stacks (own units only)
- Movement with A* (movement costs, remaining movement may enter expensive tiles, world wrap), path preview with turn count, multi-turn move orders, replanning on obstacles
- Fog of war: unknown / explored / visible; line of sight (forest, hills, mountains block), +1 sight on hills; start area (radius 3) known; only affected map rows are redrawn
- Units as badges in the player color with movement/fortification indicator and stack counter, move animation
- Orders: move (right-click / M), fortify/sleep, skip, wake up, disband; automatic selection of the next unit
- Saving/loading in IndexedDB (versioned format, quicksave + autosave every turn)

### M3 – Cities ✅
- Founding (distance ≥ 3, not in foreign territory), palace in the first city, invented city names
- Automatic tile assignment (food first) + manually lockable tiles, specialists
- Growth/starvation, build list (units, 5 buildings), settlers cost a citizen
- Trade → research/gold via slider, upkeep for cities and units
- Our own mechanics: mood (unhappiness costs efficiency, unrest stops the city) and supply (extra food consumption)
- Culture borders (radius 1 → 2 → 3), tile ownership, border lines and minimap coloring, own territory is visible
- City view with yields on the map, event log per turn
- Save format v2 with migration from v1
- Rules documented in `docs/RULES.md`

### M4 – Research & development ✅
- Our own technology tree: 30 technologies in 7 tiers, research goal with automatic path, saving up without a goal
- Workers: road, farm, mine, pasture, hunting camp, plantation, lumber mill, quarry, clearing; resources only take effect once improved
- Roads make movement cheaper (⅓, with Engineering ¼) and together with rivers form the trade network (+2 trade, luxury goods only count when connected)
- 13 new buildings, 7 world wonders of our own (unique, the other cities' build lists are cleaned up)
- Technology overview (T), worker jobs in the unit panel, development in the tile info
- Save format v3 with migration (movement now in twelfths)

### M5 – Military & combat ✅
- Unit classes melee, ranged, mounted, siege; 9 new units, strategic resources as prerequisites
- Combat with hit points, damage formula, terrain/river/fortification/city bonuses, ranged combat without return damage
- Combat prediction when hovering the target, best defender of a stack, capture of civilians
- Experience and promotions, barracks, healing (replaced by ranks and earned awards since 2026-11-30)
- City conquest including palace relocation, elimination of players
- Raiders as a neutral faction with camps, their own simple AI and gold for destroyed camps
- Save format v4 with migration

### M5b – Seafaring ✅
- Galley, war galley, caravel; coastal or ocean sailing, built only in coastal cities
- Transport: boarding at sea or loading in the city, landing ends the move; the path preview takes ships into account
- Naval combat only between ships, sunk ships take their cargo down with them

### M6 – AI ✅
- Computer players in the worker via the same command interface as the human (all rules checked), without cheat vision
- 10 invented leaders with personality (aggression, expansion, science, building)
- Research by personality, build orders by need (defense, settlers, workers, army, buildings/wonders), tax rate
- Settlers look for sites, workers improve resources/tiles and build connecting roads, scouts explore
- Garrisons, defense against threats and camps, warlike leaders later attack foreign cities; promotions
- Difficulty levels Easy/Normal/Hard/Expert as an AI yield factor (0.8–1.5)
- Deterministic (test), ~3 ms per AI turn with 6 players

### M7 – Diplomacy & victory ✅
- First contact through vision, default state peace, declaration of war required (confirmation on attack), raiders always hostile
- Peace without open borders closes foreign territory; when peace is made, troops leave foreign territory
- Attitude with memory (declarations of war, trade, length of peace, personality)
- Offers: peace, open borders, trade with gold and technologies; the AI evaluates and answers with a reason
- AI diplomacy: declarations of war by strength and personality, peace offers, open borders among each other
- Victory conditions: conquest, domination (45% land + 50% population), culture (3 cities with 1500 each), score at the turn limit
- Diplomacy overview (D) with victory progress and ranking, victory/defeat screen; save format v5

### M8 – Later eras & systems ✅
- 24 more technologies (Printing to Spaceflight/Globalization), 15 tiers in total
- 12 new units (merchant, musketeer, cannon, cavalry, frigate, rifleman, artillery, ironclad, infantry, tank, destroyer, transport)
- 13 new buildings/wonders including factory, power plant, hospital, stock exchange, laboratory
- Doctrines as our own policy system (government/economy/society, 15 options, upheaval on change, the AI chooses too)
- Trade routes via merchants (distance, abroad, doctrines, Globalization)
- Random events (harvest, gold vein, plague, inventor, forest fire, refugees)
- Railroad (roads ⅙), Navigation (all ships ocean-going)
- Project victory via the grand project "Departure" (Launch Pad, Star Drive, Habitat Module); save format v6

### M9 – Presentation ✅
- Our own unit pictograms (canvas paths, 16 motifs) instead of emojis
- Combat effects: flash ring and rising damage numbers; animation speed fast/normal/off
- Sound: synthesized effects (click, movement, combat, founding, turn, research, victory, error; WebAudio)
  and a looped background track ("Shakkar" by Chris Murphy, CC0 – see `docs/SOURCES.md`)
- Settings (volumes, music, animations, high contrast, large text, colors for color vision deficiency), stored in the browser
- Tutorial with 7 steps that complete themselves based on the game state; handbook (F1) with all content from the rule tables
- Accessibility: focus outlines, ARIA roles for dialogs and messages, reduced motion is respected
- Bundle: first start ≈ 150 KB gzip; WebGPU/canvas renderers and the handbook are only loaded when needed

### M10 – Multiplayer ✅
- Several human players in the simulation; view per player (fog, events, diplomacy)
- Hotseat for 2–4 humans on the same device with a handoff screen; saving/loading possible
- Online in deterministic lockstep: relay server (`npm run server`, WebSocket) orders the actions, every client computes itself;
  rooms with codes, lobby, waiting indicator, checksum per turn with desync warning (replaced by the game server in M11)
- Platform-independent math in the simulation (own ln/exp/pow, sqrt instead of hypot)
- Offers between humans (peace, open borders, trade) with accept/decline
- Rejoining after a disconnect or reload (token, grace period; until then the AI plays the seat)
- Saving in online games by the host, resuming in a new room (the AI takes over missing humans)

### M11 – Server game ✅
- Game server (`server/`, Node, Docker) computes online games itself; one server runs any number of games and serves the page
- Every browser only receives its own view: explored map tiles (the rest empty, the world seed stays secret), in the fog the
  last seen state (`src/sim/memory.ts`), unknown civilizations without names; views transferred as differences (`src/net/viewDelta.ts`)
- Shared core for worker and server: view (`src/host/view.ts`) and turn flow (`src/host/session.ts`)
- Games over days: storage on the server (atomic, fallback state per turn), "My games", invite and seat links,
  turn times up to 3 days, taking back "End turn", resigning, handing absent seats to the AI
- Lobby with civilization and color per seat; event texts per recipient ("You" only for the player addressed – also in hotseat)
- Hardened: validation of all commands (fuzz test), rate and size limits, limits for new games

### After M10 – Expansion (2026-11-26 to 2026-11-29) ✅
- Technology tree view with links and highlighting
- "Explore" order (E) for all units; stops as soon as strangers come into sight; several explorers split the area
- Controls: clicking a reachable tile moves the unit, units in own cities selectable by click,
  setting "End turn automatically"
- Worker automation (Shift+A) according to the cities' needs; the AI uses the same logic
- The AI explores the sea (basis for overseas settling and invasion); AI alliances balanced (memory fades)
- Rule: war destroys trade routes between the warring parties
- Game option "Civilization eliminated" (only without cities and units)
- Title screen and game setup; **12 historical civilizations** (replacing the 10 invented leaders from M6) with two
  traits each, a unique unit and their own city names
- Legal name check (`docs/OPEN-ISSUES.md` → Legal), i18n inventory (`docs/I18N.md`)

### Language switch (2026-12-02) ✅
- The whole project switched from German to English: UI, game data, messages, code comments, tests and docs
  (`docs/AUFGABEN.md` stays German because it is synced with the Second Brain).

## Next steps

Concrete tasks are in `docs/AUFGABEN.md`. Larger open decisions:
publishing (hosting, domain), license.

## Decisions

| # | Topic | Decision (2026-11-25) |
|---|---|---|
| 1 | World wrap | east-west (cylinder) |
| 2 | Units per tile | unlimited stacks |
| 3 | City radius | grows with culture: 1 ring → 2 rings, 3rd ring late |
| 4 | Rivers | along the hex edges |
| 5 | Graphics | units as sprites from M2, procedural terrain until M9 |
| 6 | Language (2026-12-03) | English and German via an own i18n layer (`src/i18n`, see `docs/I18N.md`); the simulation sends language-neutral messages |
