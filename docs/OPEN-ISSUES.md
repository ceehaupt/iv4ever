# iv4ever – Open issues and limits

As of: 2026-11-29, after M10 and the expansion afterwards (civilizations, title screen, worker automation, see `docs/ROADMAP.md`).
176 tests green (1 skipped), build without errors. First start ≈ 170 KB gzip JavaScript (main bundle including the preloaded
canvas renderer and HUD); the WebGPU renderer is only loaded when needed.

Labels: **[Done]** = implemented · **[Bug]** = behavior is wrong or blocks the game · **[Limit]** = deliberately not implemented ·
**[Gap]** = still missing, would be useful · **[Docs]** = documentation out of date.

## Online multiplayer

- **[Done] Game server instead of lockstep (M11):** the server computes the game, every browser only receives its own view –
  reading the fog is no longer possible (former [Limit]). One server runs many games, persistent across restarts.
- **[Done] Games over days:** absent players keep their seat, "My games", turn times up to 3 days, seat link for other devices.
- **[Done] Version check** (protocol + package version + git revision); old tabs are asked to reload.
- **[Done] Server hardened:** validation of all commands (fuzz test), size and rate limits, limits for new games per IP,
  seat keys stored only as a hash; TLS via a reverse proxy (`docs/SERVER.md`).
- **[Done]** Up to 8 humans online (depending on map size), chat in the game, lobby with civilization and color per seat.
- **[Limit] No accounts:** whoever deletes their browser data without keeping the seat link can no longer reach their seat
  (the creator can hand it to the AI).
- **[Limit] Residual information:** sequential unit/city numbers reveal approximate totals; colors of unknown
  civilizations, the timing of other players' moves and the cargo of foreign ships in sight are visible.
- **[Limit]** No notification outside the page (email/push) when it is your turn.
- **[Limit]** Continuing a local save game online is no longer possible (formerly the host loaded it into a new room).

## Computer players (AI)

- **[Done] AI seafaring** (`src/sim/aiNaval.ts`): settlers without room on land sail with an escort to other islands, warlike AIs land troops at enemies overseas, warships sink enemy ships and are built when threatened. Tested in `aiNaval.test.ts`.
- **[Done] AI trade routes:** it builds merchants as long as route slots are free and picks the most worthwhile reachable city (distance, abroad).
- **[Done]** Project victory: research AIs head for spaceflight and build the parts in their most productive city; civilizations close to victory are fought jointly.
- **[Done]** Difficulty also affects behavior (chance of victory, army size, start of wars; `AI_TACTICS`).
- **[Done]** Coordinated campaigns: gathering in the city near the target, advancing together, ranged and siege units first.
- **[Done]** Performance budget measured and secured by a test (`perf.test.ts`): Huge, 8 civilizations, 220 turns – map 38 ms, AI turn Ø 20 ms, max. 83 ms.

## Game content and balancing

- **[Done] Balancing:** automated test games (`npm run autoplay`), first round evaluated and adjusted (culture victory 2400, project more expensive, merchant rule) – see `docs/BALANCING.md`.
- **[Done]** Aviation: fighter, bomber, anti-air, carrier (missions, interception, rebasing; the AI uses them).
- **[Limit]** No nuclear or espionage units.
- **[Done]** Religion: faith, founding with a tenet, spreading through pressure, missionaries, state religion in diplomacy.
- **[Limit]** No city-state system, no world congress or diplomatic voting.
- **[Done]** Alliances (defensive, shared vision) and demands/tribute. AIs hardly formed alliances among each other (Ø 0.5 per game) because the memory between AIs only ever became negative and never faded; since 2026-11-27 it fades (−1 per 10 turns) and AIs open borders from attitude +2 → Ø 1.8 alliances / 2.0 open borders at the end (8 games, standard).
- **[Done]** Environment: pollution from industry and big cities, cleaning up, Recycling Center (Ecology), climate change.
- **[Done]** Map editor with scenario files (terrain, resources, rivers, start tiles; undo; play directly).
- **[Done]** 12 historical civilizations with two traits each, a unique unit and city names; title screen with game setup (civilization, names, color).
- **[Done]** Worker automation (Shift+A, the AI uses the same logic) and Explore (E) for all units.
- **[Done]** War destroys trade routes between the warring parties (rule decision 2026-11-27).
- **[Done 2026-11-29] Balancing civilizations:** 120 games evaluated, Scholarly/Expansive/Terrace Builder/Crossbowman adjusted
  (`docs/BALANCING.md`, round 5). Range ≈ 0.7–1.35 × Ø score, mostly start position and AI personality.
  Greeks more expansive (0.75); the Chinese stay behind on score but win more often than average (grand project).
- **[Done 2026-11-29] Overseas settling:** the AI compares building sites at home with those overseas and sails over when only
  gaps remain at home → archipelago Ø 1.8 overseas cities (before 0.3). On continents it stays rare because land is usually free there.
- **[Limit]** In AI-only games there is no conquest or domination victory (culture and project win).
- **[Limit]** Scenarios only define the map and start tiles (no predefined cities, units, technologies or events) and are not available online. The editor needs a mouse (painting via keyboard is missing).

## Presentation and controls

- **[Limit]** Terrain graphics remain procedural and static. Detailed unit figures have sculpted anatomy, faction/era outfits and live GPU animation for walking, breathing and combat, with player-color clothing accents. Classic blocky sprites and symbol badges remain available (⚙ → Display); portraits follow the chosen appearance. Art direction, references and performance limits: [UNIT-FIGURES.md](UNIT-FIGURES.md).
- **[Done 2026-12-02]** Quality levels for the detailed map (low/medium/high/auto): older computers get fewer shader details and a lower
  render resolution, "high" adds warm/cool light, soft sun glint on water and shadows in forest canopies. Auto steps down while
  scrolling renders below ≈ 30 fps and remembers the level per device. Not yet measured on a really old laptop.
- **[Done]** Key bindings freely changeable (⚙ → Key bindings), including the camera; the D conflict (diplomacy/camera) is resolved: diplomacy is now `K`.
- **[Done 2026-12-02]** Language: the whole project is English now (UI, game data, comments, docs).
- **[Done 2026-12-03]** The game is bilingual (English + German) via `src/i18n` (see `docs/I18N.md`). [Limit] Leader
  biographies stay English (English Wikipedia); city and religion names are proper nouns and not translated.
- **[Done]** Setting "End turn automatically"; automatic moves are shown one after another.
- **[Done]** Touch: a long press acts like a right-click; plus the move button in the unit panel.
- **[Done]** Map cursor (`C`): arrow keys move across the map, screen readers announce every tile (terrain, city, owner, resource, units, yields); Enter selects or sends units.
- **[Done]** Debug key `X` only on the dev server and never online.

## Technology and tests

- **[Done] UI tests:** Playwright tests for game start, founding a city, turn change, saving/loading, handbook and an online game with two browsers (including a player leaving). Relay server tested with real WebSocket clients (`src/net/relay.test.ts`).
- **[Done]** Determinism across browsers: the same 80-turn AI game yields identical checksums in Node, Chromium, Firefox and WebKit (`e2e/determinism.spec.ts`).
- **[Done]** CI via GitHub Action: unit tests, build and all Playwright tests on every push.
- **[Done]** Export and import save games as files (also for other devices).
- **[Done 2026-11-29]** `fromSaveData` recomputes vision itself (previously only the worker did) – loaded states now continue identically in tests too.
- **[Limit]** Save migration only forwards; a save game from a newer version is now rejected with a clear message.

## Documentation

- **[Done]** `docs/RULES.md` up to date (civilizations, worker automation, explore, trade routes at war); tables are in `docs/RULES-DATA.md`, generated from the code (`npm run docs`, secured by a test).
- **[Done]** `CLAUDE.md` describes multiplayer and the generated data docs.

## Legal

- **[Done 2026-11-27]** Name check against the rules in `CLAUDE.md` (section "Legal", not legal advice):
  - Units, buildings, technologies, resources, improvements: general historical or descriptive terms – uncritical.
  - World wonders (Eternal Flame, Terrace Gardens, Sky Watch, Great Amphitheater, Traders' Harbor, Wall of the Ancestors,
    Academy of Sages, World Fair, Beacon of Knowledge) and grand project parts: our own names, no
    personal names, no adoption of well-known wonder lists.
  - Doctrines, religions: freely invented.
  - **[2026-11-28, at the project owner's request]** Civilizations are now historical (Romans, Greeks …) with historical leaders
    and city names. Historical names are free to use; deliberately not the most obvious leaders known from
    well-known genre titles (e.g. Itzcóatl instead of Moctezuma). Traits, unique units and their values are
    our own design – similarities remain in the list of civilizations and unique units because history dictates them.
  - **[2026-12-01, at the project owner's request]** Added French (Henry IV), Germans (Otto I), English (Alfred the Great),
    Spanish (Charles V), Portuguese (Manuel I). Deliberately not the leaders familiar from well-known genre titles (Napoleon,
    Joan of Arc, Bismarck, Frederick, Barbarossa, Elizabeth, Victoria, Isabella, Philip II, João III) and not their
    unique units (Musketeer, Landsknecht, Longbowman, Redcoat, Conquistador, Tercio, Nau). Our own unique units:
    Gendarme, Arquebusier, East Indiaman, Almogávar, Bandeirante.
  - Technology tree: our own structure and our own cost formula; similarities only where history dictates them
    (Bronze → Iron, Gunpowder → muskets).
  - **[2026-11-30, decided: variant C]** The former promotion tree (Combat I–III, Storm Troop, City Guard …)
    resembled that of a well-known genre title in its composition. Replaced by our own system: automatic ranks
    (Veteran/Elite/Legend) and awards earned through deeds instead of being chosen from a tree
    (`docs/RULES.md` → Experience, ranks and awards). Possibly still have it checked legally before publishing.
  - **[2026-12-02]** With the switch to English, unit, building and technology names now use common English terms
    (e.g. Spearman, Granary, Bronze Working). These are generic historical terms; still worth a second look before publishing,
    since English genre titles use many of the same words.
- **[Open]** The project's license is not decided yet (no `LICENSE` file).
