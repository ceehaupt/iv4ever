# Game rules (as of 2026-11-30)

Our own design. All numbers are constants or tables in the code and can be adjusted there:
`src/sim/city.ts`, `src/sim/game.ts`, `src/sim/rules/*.ts`.

The complete tables (terrain, resources, units, ranks and awards, buildings, wonders, technologies, doctrines) are in
[`RULES-DATA.md`](RULES-DATA.md). It is generated from the code with `npm run docs`; a test checks that it is up to date.
This file contains the rules that cannot be read off the tables.

## Game start and civilizations

- When the app starts, a title screen appears (continue, new game, load, editor). Under "New game" you choose
  the civilization and one of its leaders, can change the leader and civilization names and pick one of 18 colors; no opponent
  gets the same color.
- 18 historical civilizations (`src/sim/rules/leaders.ts`, table "Civilizations" in `RULES-DATA.md`). The **civilization** has the
  **unique unit** and its own **city names** (after that, fallback names built from syllables); most civilizations have **several leaders** (the Zulu one).
  The **leader** has **two traits** and the AI personality (aggression, expansion, research, wonders).
  Without a choice (and for computer opponents) the leader is picked per seed; older save games keep the first leader.
- **Traits** (`src/sim/rules/traits.ts`): Scholarly +15% research · Builder: world wonders −20% · Trader: +1 trade
  per city, trade routes +50% · Seafaring: ships and harbors −30%, new ships battle-hardened · Expansive: settlers −20% ·
  Martial: new land units battle-hardened · Defensive: cities +25% defense, palisade/castle −50% · Agrarian:
  workers +25% speed · Devout: +50% faith, doctrine changes without upheaval. "Battle-hardened" = starts one level higher (Veteran).
- **Unique unit:** the civilization builds the standard unit (same cost, technology, resources) and receives its own
  instead; the build list shows it directly. If a civilization starts with the replaced unit (warrior), it gets its own right away.

## Terrain

Yields and movement costs per terrain: see [`RULES-DATA.md`](RULES-DATA.md#terrain).

Modifiers: hills +1 ⚒, movement 2, +25% defense · forest +1 ⚒, movement 2, +25% · jungle −1 🍞, movement 2, +15% ·
floodplain +2 🍞 · river on an edge +1 💰 · mountains and pack ice impassable · resources see [`RULES-DATA.md`](RULES-DATA.md#resources).

**Map generation** (`src/sim/mapgen.ts`, `src/sim/gen/`): the world consists of 6–16 drifting plates (plate tectonics after
Wegener's continental drift). Where plates drift towards each other, **mountain ranges** fold up along the boundary, with hills on
the flanks and the occasional pass; at sea island arcs form, and plates drifting apart lower the land slightly.
Away from the boundaries there are old, eroded hill country areas. Mountains still make up about 8%, hills about 20% of the land.
**Rivers only flow downhill** (mountains > hills > flat land > sea) – from high sources into the sea, into a lake or into another river.

**Resources only take effect with their improvement** (wheat/rice → farm, cattle/sheep/horses → pasture, game/furs → hunting camp,
stone → quarry, copper/iron/gems/gold/salt → mine, dates/wine/spices/silk → plantation, fish/pearls → fishing boats).
Game option **Resources** (new game → Map): low ×0.6, normal ×1, high ×1.6 of the usual resource density
(still at most one resource per tile and never on directly neighboring tiles). The **map number** fixes the map: empty = random,
the same number with the same settings always gives the same map.

## Terrain improvements (workers)

| Job | Technology | Turns | Effect | Allowed on |
|---|---|---|---|---|
| Road | The Wheel | 2 | Movement between two road tiles ⅓ (with Engineering ¼); trade network | land, not in foreign territory |
| Farm | Agriculture | 5 | +1 🍞 (with Irrigation +1 🍞 next to a river/lake) | flat, without vegetation (desert only floodplain) |
| Mine | Mining | 6 | +2 ⚒ | hills or a matching resource |
| Pasture | Animal Husbandry | 4 | +1 ⚒ | cattle, sheep, horses |
| Hunting camp | Hunting | 4 | +1 💰 | game, furs |
| Plantation | Calendar | 5 | +1 💰 | dates, wine, spices, silk |
| Lumber mill | Woodworking | 5 | +1 ⚒ +1 💰 | forest |
| Quarry | Masonry | 5 | +1 ⚒ | stone |
| Fishing boats | Fishing | 4 | +1 ⚒ | fish, pearls – only work boats build them |
| Clear | Bronze Working | 4 | removes forest/jungle | not if a resource needs the vegetation |

Improvements only in your own territory. Several workers on the same job add up their progress. Cities count as roads.

**Work boat** (Fishing): a worker on water – it builds fishing boats on fish and pearls and nothing else; land workers cannot.
It is built in coastal cities and in cities on a lake, and sails on coastal waters and inland lakes. Automated (Shift+A),
it looks for untapped water resources in your territory that it can reach by water. The AI builds one when a city has an untapped
water resource (at most one boat per three cities).

**Automate (Shift+A):** every turn the worker finds the most worthwhile job within 6 tiles by itself
(the AI uses the same logic). It rates the extra yield per work turn including the way there, weighted by the needs of the city
the tile belongs to: when starving, food counts triple; with weak production, production counts more. Worked tiles
(and the city tile) have priority. Tapping resources and cleaning up pollution count extra; it builds roads on the
connection of cities to the capital that are not yet linked to it by road (rivers and the sea count for trade, not here).
Connecting roads are worth clearly more than farms, mines and the like. Priorities empire-wide (also beyond the 6 tiles): first roads to big and
strategically important cities (importance = citizens + 2 per strategic resource in the city's area) and tapping strategic
resources (they count fully even on unworked tiles), then roads to smaller cities. Each road connection is a project of its own:
once a worker has taken it on, no other automated worker is sent there. It only clears forest or jungle if the follow-up improvement (e.g. farm)
yields more than the vegetation according to need, and never on resource tiles; it only replaces existing improvements to tap a
resource. Several automated workers split the tiles among themselves. Without worthwhile work it waits (needs
no order). If a war enemy or raiders are at most 2 tiles away, automation ends with a message.
Any other order, including waking up (F), ends it.

## Technologies

61 technologies in 16 tiers (costs from 24 🔬 in tier 1 to 1720 🔬 in tier 16, the same within a tier). You choose a **goal**;
the prerequisites are researched automatically in order. Without a goal, research is saved up. Unlocks:
[`RULES-DATA.md`](RULES-DATA.md#technologies) or in the game via **T**.

## Units

Stats of all units: [`RULES-DATA.md`](RULES-DATA.md#units). Start with settler, warrior and scout.

- **Seafaring:** ships are built in coastal cities and sail on coastal waters (the caravel also on the ocean), never on inland lakes (except the work boat).
  Land units go aboard by moving onto the water tile of an own transport with a free slot
  or by being loaded in a city (L). They go ashore by moving onto a land tile – landing ends the move.
  Ships only fight ships; a sunk ship takes its cargo down with it. Ships in a captured city are sunk.
  With **Navigation** all ships are ocean-going.
- Strategic resources count if they are improved, in your own territory and connected to the trade network.
  If one is missing, the unit appears greyed out in the build list with a hint on what is still missing (deposit, improvement, connection).
- **Outdated units and upgrades:** units come in lines (warrior → swordsman → musketeer; spearman → pikeman → musketeer
  → rifleman → infantry → combat robot; archer → longbow; horseman → knight → cavalry → tank; catapult → trebuchet →
  cannon → artillery; galley → caravel → transport; war galley → frigate → ironclad → destroyer). Unique units follow the
  line of the unit they replace. Each step stays in its class, so awards keep applying. A unit is **outdated** as soon as
  a successor can actually be built (technology known and strategic resources available; steps that can't be built are
  skipped, e.g. without iron the warrior goes straight to the musketeer). Outdated units disappear from the build list;
  queued ones become their successor (the stored production stays). Scouts, aircraft, anti-air, carriers and civilians
  have no line.
  **Upgrade (U):** an outdated unit in an own city with **barracks** (ships: **harbor**) becomes the best buildable
  successor (the civilization's unique unit where it has one) for **2 × the difference in production cost** in gold
  (at least 10). It keeps health, experience and awards and uses the rest of the turn; a ship must be unloaded first.
  The AI builds barracks in about every third city and upgrades units standing in such cities from gold above its
  buying reserve, the biggest gain per gold first.
- Movement internally in twelfths (roads ⅓, with Engineering ¼, Railroad ⅙).
- With the last movement point any enterable tile may still be entered (the turn is over afterwards).
- Stacking: unlimited own units per tile; foreign units and cities block.
- **Sentry (Shift+F):** like fortify (fortified +25% defense, healing as when resting), but the unit wakes up and reports
  as soon as a war enemy or raiders **newly** come into its sight. Enemies already visible when the order is given don't wake it;
  neither do foreign units in peace. Fortify (F) remains permanent sleep without waking.
- **Explore (E):** on order, every unit except aircraft moves by itself every turn to the nearest reachable tile at the edge of the known area
  (land units over land, ships over water). Only unknown tiles the unit could enter itself count as a goal: land units ignore
  unknown sea, ships ignore unknown land; territory of war enemies (and closed foreign borders) is neither a goal nor a way. "Nearest" means: at the lowest move cost (forest and hills cost more, roads less).
  If the unknown at the target has already been revealed on the way, the unit immediately looks for the nearest new target. If several own units explore, each avoids targets closer than 4 tiles
  to another one's target – only if there is no alternative do they head for the same area. It stops – with a message, even mid-move – as soon as a foreign unit
  (any civilization, including raiders) newly enters its own field of view. Units that were already visible when the order was given only count
  again once they have been out of sight; a war enemy or raiders at most 2 tiles away stop it from the next turn on, though.
  Exploring also ends when aboard or when there is nothing left to discover. Waking up (F) ends the order.
- Vision: +1 on hills; forest/jungle, hills and mountains hide what lies behind them.

## Religion

- **Faith:** Shrine +1, Cathedral +2, Eternal Flame +2 per turn. With **40 faith** and **Mysticism** a civilization founds a
  religion (each civilization at most one; in total half as many as there are civilizations, at least 2, at most 5). Founding happens in the
  **Doctrines and religion** window (P); the holy city is the city with the most faith.
- **Tenet** (chosen when founding, applies in every city of the religion, including those of other civilizations): Pilgrimage +2 culture,
  Charity +1 mood, Monastic Schools +10% research, Fellowship +1 supply, Tithe +1 gold per city of the religion for the founder.
- **Spread:** every city exerts religious pressure within 10 tiles (holy city triple, trade route +2);
  existing pressure decays by 10% per turn. From pressure 20 on, and if it exceeds that of the current religion by more than 20%,
  the city converts. Holy cities never change.
- **Missionary** (Theology, only with a state religion): converts a city immediately when in an own city or next to a foreign one (not at war)
  (key V); it is used up in the process and, like merchants, may enter foreign territory in peace.
- **State religion** = religion of the capital. A shared state religion improves two civilizations' attitude by 1, different ones worsen it by 1.
- The AI builds faith buildings as long as religions are still available, founds immediately and sends missionaries.

## Environment

- **Pollution per city and turn:** Factory +2, Power Plant +3, from size 13 on +1 per started 8 citizens; the
  **Recycling Center** (technology **Ecology**) subtracts 3. Per point there is a 4% chance each turn that a land tile in the
  city's territory becomes polluted (worked tiles first). The city view shows the value.
- **Polluted tiles** yield 1 less food, production and trade each (not below 0). Workers can **clean them up**
  (from Industrialization on, 4 turns; with Ecology 2 turns).
- **Climate change:** per 200 polluted tiles worldwide the chance per turn rises by 100% (at most 50%) that somewhere
  a tile degrades: grassland becomes plains, plains become desert.
- The AI cleans up polluted tiles with priority and builds Recycling Centers in heavily polluting cities.

## Aviation

With the technology **Aviation** (tier 13, after Combustion and Radio) four units become available:

| Unit | Role |
|---|---|
| **Fighter** | intercepts enemy air strikes within its operational radius (6); can also attack itself |
| **Bomber** | strong air strike (radius 8) on land and naval units, +25% against cities, +50% against ships |
| **Anti-Air** | land unit; fires at attacking aircraft within 2 tiles |
| **Carrier** | ship with 3 slots for aircraft |

- Aircraft **do not move across the map**. They are based in an own city or on an own carrier and have
  **one mission** per turn: an air strike on a visible target within the operational radius or **rebasing** to an own city or onto a
  carrier with a free slot (up to double the radius). Controls: right-click, "Mission" or a long press on the target.
- Air strikes are ranged attacks: the target doesn't fight back. Beforehand, however, every enemy fighter whose radius reaches the
  target and every anti-air unit nearby intercepts – **each once per turn**. Interceptor and aircraft both take damage,
  anti-air only shoots. If the aircraft is shot down, the attack is cancelled.
- Aircraft **do not defend a tile**. If their city is captured or their carrier sunk, they are lost.
- At war the AI builds fighters for defense, warlike leaders also bombers, and anti-air when enemy aircraft are
  nearby. Bombers look for the most worthwhile target (risk of interception included) and without a target rebase towards the front.

## Robotics Age

After **Computers** five technologies open the last part of the tree (tier 15, Autonomous Weapons tier 16):

| Technology | Prerequisites | Unlocks |
|---|---|---|
| **Artificial Intelligence** | Computers | **Data Center**: +25% research, +15% production, +1 pollution (requires Laboratory) |
| **Drones** | Computers, Aviation | **Drone**: cheap aircraft (strength 6, air strike 16, radius 5, sight 5) |
| **Social Media** | Computers, Ideologies | **Media Center**: +3 culture, +2 mood (requires Radio Tower) |
| **Genetic Engineering** | Computers, Medicine | **Genetics Lab**: +3 supply, 50% of food is kept after growth (requires Hospital) |
| **Autonomous Weapons** | Artificial Intelligence, Drones | **Combat Robot**: strongest land unit (strength 40, 2 moves, needs iron) |

- The drone follows the rules for aircraft above: weaker than the bomber, but cheap and with a wide view.
- At war the AI keeps about one drone per two cities; it builds combat robots like any other strong land unit.
- None of the five is needed for the grand project "Departure".

## Combat

- Every unit has **100 hit points**; wounded units fight weaker (strength × (50% + 50% × HP share)).
- **Damage** per side = 28 × (own / enemy strength)^1.3 × random 0.8–1.2. **Melee**: both sides take damage;
  **ranged** (range 2): only the defender. If both fall, the side with the smaller deficit survives with 1 HP.
- **Defense**: hills/forest +25%, jungle +15%, river between the tiles +25% (melee only), fortified or on sentry +25%,
  city +25% + buildings (Palisade 50, Castle 100) + wonders, plus unit, rank and award bonuses.
- Against a stack, its **best defender** always fights. When the last fighter falls, a melee unit moves in:
  civilians are captured (settlers become workers), cities are captured, camps destroyed (+25 gold).
  In a city, units loaded onto a ship also defend; ships and aircraft in port are lost on capture.
- **Captured cities**: −1 size, build list and production lost, the palace moves to the loser's oldest remaining city.
  Whoever has no city left is destroyed; their remaining units disappear. Before the first city is founded
  a settler keeps the civilization in the game. Game option "Eliminated: without cities and units": a civilization is only eliminated
  once its last unit has fallen too. The defeated leader then says farewell in a dialog (tone after their personality,
  a last word to the conqueror).
- Attacking ends the unit's move. The prediction (mouse over the target) shows the chance of victory and damage ranges.
- **Healing** at the start of a turn if the unit neither moved nor was attacked: +10 in the field, +15 in own territory,
  +25 in an own city. With "Tenacious" +10 extra, even after combat or movement.

- **Pillaging** (button or Shift+P): a land combat unit (no workers, civilians, ships or aircraft) in foreign territory
  destroys the improvement on its tile (mine, plantation …); once none is left, the road. One pillage per turn: it
  uses the rest of the move (at least one movement point needed), brings **+20 gold** (improvement) or **+5 gold**
  (road) and heals the unit by 15 HP. Not on city tiles. Pillaging a civilization at peace declares war on it
  (the game asks first). The AI pillages enemy land its units stand on when there is nothing to attack (armies on the
  march only when wounded).

### Experience, ranks and awards

Our own design (since 2026-11-30, replaces the former promotion tree): ranks come automatically, awards
are earned through deeds instead of being chosen from a tree. Data: `src/sim/rules/veterancy.ts`, logic: `src/sim/veterancy.ts`.

- **Experience:** melee victory +3, ranged hit +1 (+2 on a kill), surviving as defender +2.
- **Ranks** come automatically: Veteran from 5 XP (+10% strength), Elite from 15 (+20%), Legend from 30 (+30%); after that one more
  level every +25 XP without a strength bonus. Every level-up heals +25 HP and grants **one free award**.
- **Awards** are tied to deeds. Every unit keeps count of what it does (e.g. repelled melee attacks in a city,
  victories in the forest, tiles in foreign territory). An award is only offered once the deed has been done often enough;
  at most two are offered, the most over-fulfilled first. If nothing has been earned, the pick stays open.
- Sitting out bombardment does not count as a deed for the defender; capturing a city counts double for "Breacher".
- **Barracks** and **Martial/Seafaring** each make new units start one level higher (both: Elite);
  Power State gives +5 XP. Unique units start with a fixed award or as Veteran (Samurai).
- The AI takes the first award offered – i.e. the one that best fits the unit's role so far.
- Save games up to format 8 are converted: rank from experience, Ranger → Woodsman, Storm Troop → Breacher,
  City Guard → Warden, Flank Guard → Horse Bane, Forced March stays, Field Medic → Tenacious.

### Eras

From the highest researched technology tier (`src/sim/rules/eras.ts`): Antiquity (from tier 1), Middle Ages (6), Enlightenment (8),
Industrial Age (10), Modern Age (12), Robotics Age (14, with "Computers"). So far only used for rendering: in the detailed view
cities change their look accordingly.

## Doctrines

One doctrine applies per category; a change costs one turn of **upheaval** (no research, no gold). Details: `src/sim/rules/doctrines.ts` or in the game via **P**.

| Category | Doctrines |
|---|---|
| Government | Tribal Council · Hereditary Monarchy (Mysticism) · Civic Republic (Law) · Rule of the People (Constitution) · Power State (Ideologies) |
| Economy | Barter Economy · Guild System (Currency) · Merchant Rule (Banking) · Free Market (Economics) · Planned Economy (Industrialization) |
| Society | Ancestor Worship · Temple Duty (Theology) · Ideal of Learning (Education) · Civil Liberties (Constitution) · Welfare State (Medicine) |

## Trade routes and events

- A **merchant** in or next to a city at least 6 tiles away establishes a route from the nearest own city
  to it (at most 2 per city). Yield: 2 + 1 per 8 tiles + 1 abroad (+ doctrine/Globalization); the destination city gets +1.
- In peace merchants may **enter foreign territory** (even without open borders), but not foreign cities – the route
  to a foreign city is created from the neighboring tile. This does not apply at war.
- **War destroys trade routes** between the cities of the warring parties (on the declaration of war, when an alliance is triggered and
  when a city falls to an enemy). A peace treaty does not restore them – that requires new merchants.
- **Random events**: 4% per turn and civilization (from turn 10 on) – good harvest, gold vein, plague (Aqueduct/Hospital protect),
  inventor, forest fire, refugees.

## Diplomacy

- Civilizations meet as soon as they see the other's units, cities or territory. The default state is **peace**.
- Attacks on civilizations at peace require a **declaration of war** (confirmation on attack or in diplomacy, K).
  Raiders are always hostile.
- In peace without **open borders** you may not enter foreign territory; when peace is made, troops
  in foreign territory return to their nearest own city (ships with their cargo to the nearest coastal city).
- **Attitude** (−10 … +10): −4 at war, up to +3 through a long peace, +2 open borders, ±memory
  (declaration of war suffered −4, trade +1, third parties −1 towards aggressors; fades by 1 towards 0 every 10 turns),
  aggressive leaders −1 to −2. AIs offer each other open borders from attitude +2 on.
- **Negotiation table** (diplomacy, K): both sides put items on the table – gold once, **gold per turn** for 10, 20 or
  30 turns (tribute), a technology, a **city** (never the capital). At war the table is a peace offer (empty = plain
  peace). Each side may put one item of each kind on the table.
- **AI valuation** in gold: gold counts fully, tribute 0.8 × total, a technology 1.2 × its cost, a city
  60 + 35 per size + half the cost of its buildings (its own cities 1.5 ×). Markup depending on attitude
  0.9 / 1.0 / 1.3; from −6 no trade. Open borders from attitude +1 or with peaceful leaders; alliance as below.
- **Peace** (after at least 6 turns of war): an AI that is outmatched (strength ratio < 1.2), at war for over 25 turns or
  not too hostile wants peace – if clearly losing it would even pay for it. With the upper hand it wants compensation:
  (40 + 150 × (ratio − 1.2)) × (1 + turn ÷ 80) gold, at most 600 × that factor and at most 60 % of what the loser could
  hand over (treasury, 20 turns of income, cities other than the capital).
- **Counter-proposals:** if the AI rejects a deal only because of its value, it answers with a counter-proposal (open
  offer: the same deal plus what it wants: gold, a technology, tribute, a city). Every offer to you can be accepted,
  declined or **negotiated**: change it in the table and send it back. "Propose trade" with nothing offered asks for the
  price (no demand – the AI answers with what it wants). The diplomacy window shows each answer in the civilization's
  card: accepted (the table is cleared), refused with the AI's reason and its counter-proposal, or why it was not possible.
- **Treaties:** tribute is paid at the start of every turn. Whoever cannot pay or declares war on the treaty partner
  **breaks the treaty**: the payments end, the partner's attitude −3, everyone who knows the breaker −1.
- **Ceded cities** keep their size and buildings (unlike conquest); the build list is cleared and the old owner's units
  in the city return to their nearest own city.

- **Alliance** (defensive alliance, only with open borders): shared vision; if a third party declares war on one partner,
  the other joins automatically. You cannot declare war on allies – cancel first (partner's attitude −3).
- **Demand:** what you get, with nothing in return – gold, tribute, a technology or a city. The AI only yields to clearly
  stronger parties (strength ratio ≥ 1.5 + its aggression, a city +0.6); the demanded side's attitude −2. If a warlike
  AI's demand is rejected, it is more likely to declare war.
- **Ultimatum:** a demand with war as the alternative. Refused → the demander declares war. The AI yields earlier
  (ratio ≥ 1.2 + 0.8 × aggression). Strong warlike AIs make demands themselves, often as ultimatums; very strong ones
  (3 × the strength) sometimes demand a city.
- **AI peace offers:** when losing or after a long war – then with a payment if it is clearly losing; when clearly winning
  (1.5 × the strength) it dictates terms.

## City-states

Optional (game setup: switch "City-states" on and choose how many, 2–12; suggested: 2 / 4 / 6 / 8 / 10 by world size).
Details: `src/sim/cityStates.ts`, numbers in `src/sim/rules/cityStates.ts`.

- **Placement:** good city sites away from the civilizations' starts and from each other (also on smaller islands); the
  world itself is the same with or without city-states. Each starts with its city (palace) and 2 warriors.
- **Kinds:** seafaring, artisan, martial, merchant (spread evenly). City-states never found cities, cannot win, don't count
  for the score, conquest victory or the number of religions. They don't research: each turn they learn one technology
  that half of the civilizations know. They keep 2–4 defenders (more when threatened, they buy one with gold if needed),
  one worker, and otherwise build buildings (no wonders). Their borders are open to everyone.
- **Influence** per civilization (−60 … +150), drifts 1 per turn towards 0 (at war anger does not fade).
  - **Friend** from 30, **ally** = most influence of all, at least 60 (on a tie the current ally stays), not at war.
  - **Gold gift** (diplomacy, 50 / 100 / 250 gold, at least 25): influence = gold × 40 ÷ (100 + turn), so gifts are worth less later.
  - **Quests** (one at a time, open to all who know the city-state, 30 turns, then 6–14 turns' pause): destroy the raider
    camp within 8 tiles, establish a trade route to it, complete a named world wonder, or bring it your religion.
    The first to fulfill it gets +40 influence.
  - **War** on a city-state: influence −60 with it and −15 with every other city-state that knows the aggressor;
    **conquering** one costs −25 with all others.
- **Bonuses per turn** (friend / ally):

  | Kind | Friend | Ally |
  |---|---|---|
  | Seafaring | +2 food in the capital | +3 food in the capital, +1 in every other city |
  | Artisan | +2 culture in the capital | +5 culture in the capital |
  | Martial | a combat unit every 20 turns | a combat unit every 11 turns |
  | Merchant | +3 gold | +7 gold |

- **Wars:** a city-state is at war with every civilization its ally is at war with (if it has met it) and makes peace again
  when the ally does or it loses the ally. Peace with a city-state: proposed in diplomacy, accepted after 8 turns of war
  (not while it fights at its ally's side); city-states offer humans peace after 15 turns. Only peace can be negotiated –
  no trade, borders or alliances.
- **AI:** gives gold from what lies above a reserve (150 + 15 per city) when that wins a friendship or the alliance,
  weighting the kinds by its personality; warlike AIs occasionally attack a weak city-state that is not friendly to them.

## Victory conditions

- **Conquest**: all other civilizations destroyed.
- **Domination**: at least 45% of the land and 50% of the world population.
- **Culture**: three own cities with at least 2400 culture each.
- **Project**: all three parts of the grand project "Departure" (Launch Pad, Star Drive, Habitat Module) in own cities.
- **Score**: at the turn limit (default 300) the highest score wins
  (population ×3, land ÷3, technologies ×6, wonders ×20, culture ÷50).

## Computer players

- Historical civilizations with their own AI personality (`src/sim/rules/leaders.ts`); the personality determines research, expansion, military and buildings.
- Difficulty: the AI gets a factor on production, research and food surplus –
  Easy 0.8 · Normal 1.0 · Hard 1.25 · Expert 1.5. The AI only sees what it has explored.
- The difficulty also changes the **behavior** (`AI_TACTICS`):

  | | Easy | Normal | Hard | Expert |
  |---|---|---|---|---|
  | Minimum chance of victory for attacks | 70% | 55% | 50% | 45% |
  | Army size for a campaign | 6 | 4 | 4 | 5 |
  | Declarations of war from turn | 80 | 35 | 30 | 25 |
  | Army relative to the number of cities | 0.7 | 1.0 | 1.2 | 1.4 |

- **Campaigns:** warlike leaders gather their army in the city closest to the target and only set off
  together; ranged and siege units attack first. Every leader at war with a civilization strikes back the same way
  once it has at least two combat units per city.
- **Strikes:** at the start of its turn every combat unit – garrisons included – attacks an enemy within reach
  (adjacent, ranged units within range) if its chance of victory reaches the minimum above; ranged units fire first.
  A melee unit leaves its city for this only if another defender stays inside. Units in the field also attack
  enemies within 3 tiles of themselves, not only near their own cities.
- **Seafaring:** if a settler finds no more room on land – or the best site at home is less than 60% as good as the
  best known overseas site (tiles already belonging to a city barely count) – a transport brings it with an
  escort to another landmass. If nothing worthwhile is left at home but there is overseas, the AI builds up to two
  settlers beyond its expansion goal. Warlike leaders land troops at enemies overseas; warships attack enemy ships.
  From turn 30 on (with at least two cities) a ship explores the coasts as long as known water borders unexplored areas –
  only that way does the AI learn about other landmasses.
- **Merchants:** the AI builds merchants as long as route slots are free and picks the most worthwhile reachable city.
- **Grand project:** research-oriented leaders head for spaceflight from the mid game on and build the parts
  in their most productive city.
- **Imminent victory:** if a civilization is close to victory (two project parts, one culture city short or 80%
  of the domination thresholds), even peaceful leaders are more likely to declare war on it and offer no peace;
  campaigns preferably target its cities.

## Raiders

- Neutral faction from turn 15 on. Every 4 turns a camp may appear: on free land outside every border, unobserved,
  at least 5 tiles from cities (at most 1 camp per 160 land tiles).
- Camps spawn a unit every 7 turns (at most 3 per camp); the types get stronger over time.
- Raiders attack targets within 7 tiles if the damage trade is favorable; civilians and empty cities always.
  Without a worthwhile target they pillage the improvement or road they stand on.

## Tribal villages

- At the start one village per 70 land tiles is scattered on walkable land (not on mountains or ice), at least
  4 tiles from every start position and 5 tiles from each other. Older save games continue without villages.
- The first land unit of a civilization to enter a village claims it; the village then disappears. Raiders, ships
  and aircraft ignore villages. Explorers (order or AI scouts) head for known villages nearby (8 / 10 tiles).
- Outcome by weight, only among those whose condition holds:

  | Outcome | Weight | Condition |
  |---|---|---|
  | 20–35 gold | 28 | – |
  | 50–80 gold | 10 | – |
  | Map: surroundings within 5 tiles explored | 20 | fewer than 6 new tiles → 20–35 gold instead |
  | Unit: scout or warrior (unique unit of the civilization if any), moves next turn | 15 | – |
  | Technology: a random one of the lowest researchable tier | 8 | from turn 10 |
  | Settler | 4 | the civilization already has a city |
  | Hostile: 2 raiders appear next to the village (3 from turn 60), the unit stops | 15 | from turn 15, entering unit has strength > 0 |

## Cities

- **Founding:** on land (not mountains/ice), at least 3 tiles from any other city, not in foreign territory.
  The first city gets the palace.
- **City tile:** yields at least 2 🍞 / 1 ⚒ / 1 💰 and is always worked.
- **Citizens:** every citizen eats 2 🍞 and works a tile in the city's own territory. If no worthwhile tile can be found,
  they become a specialist (+2 💰). Tiles can be locked in the city view; the automation distributes the rest
  (food first, until a surplus of +2 is reached).
- **Growth:** the surplus fills the store; the requirement for the next size = 14 + 6 × size. When starving, the city shrinks.
- **Production:** build list, at most one finished item per turn; surplus production is kept,
  also when switching the item.
- **Conversions** (in the build list, `rules/processes.ts`): instead of an item the city turns its production 1 : 1 into
  research (Research, from Writing), gold (Wealth, from Currency) or culture (Festivals, from Drama). A conversion never
  finishes; it always stands last in the build list (at most one) and runs while nothing else is queued. Stored production
  is kept for the next item. **A city without any order** turns its production into gold (even without Currency).
  The AI converts when nothing is worth building (gold with a shrinking treasury, otherwise research).
- **Culture and borders:** 1 culture per turn + buildings. Radius 1 → 2 (from 15 culture) → 3 (from 150 culture).
  Where territories overlap, a tile belongs to the closer city, on a tie to the older one.
- **Trade network:** roads, rivers and cities connect (not through foreign territory); with Seafaring all own
  coastal cities are connected to each other. Every city connected to the palace gets +2 💰.
- **Mood:** contentment limit = 4 + 1 per distinct luxury good (improved, in own territory, connected) + buildings/wonders.
  Every citizen above it is unhappy: −10% production and trade. If at least half are unhappy,
  there is **unrest**: no production, no trade, no culture.
- **Supply:** supply limit = 4 + 2 with fresh water (river or lake at the city tile) + buildings.
  Every citizen above it eats 1 extra 🍞.

### Buildings and wonders

Costs, prerequisites and effects: [`RULES-DATA.md`](RULES-DATA.md#buildings) and
[Wonders and project](RULES-DATA.md#wonders-and-project). In general:

- The first city gets the **Palace**. Some buildings require another one (e.g. Bank → Market, University → Library,
  Castle → Palisade).
- A **world wonder** exists only once in the world. If a wonder is completed elsewhere first, it disappears from the build list;
  the production is kept.
- The **grand project "Departure"** consists of Launch Pad, Star Drive and Habitat Module (see victory conditions).

## Economy

- Each city's trade is split by a slider: research (default 60%) and gold; after that,
  building bonuses apply (Library, Market …).
- **Upkeep:** cities from the fourth on 1 gold each (Courthouse exempts); units above the free allowance
  (3 + 2 per city, with Feudalism 3 per city) 1 gold each.
  If gold is lacking, the deficit is covered by the turn's research.
- **Buying** (from Currency): in the city view the current unit or building can be bought with gold –
  2 gold per missing production point, double if nothing has been produced for it yet. It is finished at the next
  turn change (no defender out of nowhere in the middle of an attack); once per city and turn, and the bought item can't be
  swapped that turn. Wonders can't be bought; settlers need a city of size 2. The AI buys defenders for threatened cities and,
  with a full treasury, at most one started item per turn. Details: `src/sim/purchase.ts`.

## Multiplayer

- **Hotseat:** 2–4 humans on the same device; between turns a handoff screen hides the map. Saving and loading possible.
- **Online (2–8 humans):** the game server computes the game; everyone only sees what they have explored, in the fog as they
  last saw it (foreign cities, roads and improvements only change there at the next look). Humans move simultaneously;
  the turn ends when all living humans have pressed "End turn" (can be taken back while others are still moving) –
  or when the turn time runs out (off, 1–10 minutes or 1 hour to 3 days). Then only move orders and automation continue.
- **Absence:** whoever leaves keeps their seat; the game waits. The AI only takes over when someone resigns (permanently) or
  the creator hands over the seat of an absent player – when they return, they play again themselves.
- **Saving:** the server saves online games itself (after every turn); there is no export as a file online.
- Offers between humans (peace, open borders, trade) must be accepted by the other side.

## Map editor and scenarios

- **Editor** (header bar "🗺️ Editor" or `editor.html`): random map as a starting point or an empty map (ocean) in all sizes.
  Tools: terrain, elevation, vegetation, resource (only where it fits), rivers (click two neighboring tiles one after the other = river on the
  shared edge on/off), remove rivers, start tiles; brush single or radius 1/2; Ctrl/⌘+Z undoes.
  Click paints, drag pans the map. The work in progress is kept in the browser.
- A scenario is **playable** with 2–10 start tiles on land (no mountains) and at least 4 tiles apart; problems are shown at the bottom right.
  Start tile 1 belongs to the (first) human, the others to the AI or further hotseat players. Optional: name, description, turn limit.
- **Save** as a file (`*.iv4ever-scenario.json`); **Play** starts immediately. In the game, "Load ▾ → Load save game or
  scenario from file" starts a scenario with the difficulty and mode from the header bar. Online games with scenarios are not available yet.
