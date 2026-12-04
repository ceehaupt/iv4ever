# Balancing

Tool: automated test games without humans.

```bash
GAMES=12 TURNS=300 SIZE=standard SCRIPT=continents DIFFICULTY=normal SEED=1000 npm run autoplay
```

Results in `reports/` (not in the repository): one CSV row per game and a summary as Markdown
(victory types, victory turn, cities, research pace, wars, captured cities, trade routes, overseas cities, compute time).
The performance test `src/sim/perf.test.ts` runs as part of the normal `npm test`.

## Round 1 – 2026-11-26

Starting point: standard map, 6 civilizations, Normal, 300 turns; continents (12 games) and archipelago (8 games).

| Finding | Value before | Cause |
|---|---|---|
| Culture victory dominates | 18 of 20 games, Ø turn 205 | the threshold of 3 × 1500 culture is reached too early |
| Hardly any trade routes | Ø 1.3 and 0.9 per game (all civilizations) | merchants could not enter foreign territory in peace, foreign cities blocked every unit – routes abroad were practically impossible |
| No conquest or domination victory | 0 | see below |

Changes:

1. **Merchants** may enter foreign territory in peace and establish routes to foreign cities from the neighboring tile
   (rule change, bug fix). → Ø 8 routes per game on continents.
2. **Culture victory** needs three cities with **2400** instead of 1500 culture each (tested: 2000 → culture still dominant, 2500 → culture almost never).
3. **Grand project** more expensive: Launch Pad 700 (before 450), Star Drive 900 (600), Habitat Module 1100 (700) –
   otherwise the game tipped towards project victory after step 2 (11 of 12).

Result after the changes:

| Map | Victory types | Ø victory turn |
|---|---|---|
| Continents, standard (12) | culture 4 · project 8 | 244 |
| Archipelago, standard (8) | culture 6 · project 2 | 248 |
| Pangaea, small (6) | culture 3 · project 3 | 242 |

Wars have consequences (Ø 13 captured cities per game on continents), but civilizations are rarely destroyed completely.
Conquest and domination do not occur in AI-only games; that is acceptable because the AI does not wage targeted
wars of annihilation. Against humans the pressure from campaigns and the reaction to imminent victories remains.

Performance (Huge, 8 civilizations, 220 turns): map generation 38 ms, AI turn Ø 20 ms, worst 83 ms
(budget according to the roadmap: 200 ms and 1 s).

## Round 2 – 2026-11-27: alliances

Finding: AIs hardly formed alliances among each other (Ø 0.5 per game) because the memory between AIs only ever became negative and never faded.

Changes: memory fades by 1 every 10 turns towards 0; AIs offer each other open borders from attitude +2 on.

Result (8 games, standard): Ø 1.8 alliances and 2.0 open borders at the end.

## Round 3 – 2026-11-28: after worker automation

6 games, continents, standard, 250 turns. Since then the AI uses worker automation and becomes more productive as a result.

| Metric | Value |
|---|---|
| Victory types | project 4 · culture 1 · open 1 (before: project 2) |
| Ø victory turn | 239 |
| First tier 5 / 10 / 15 | turn 77 / 165 / 215 |
| Ø declarations of war / captured cities | 11.3 / 14.7 |

Not readjusted yet – sample too small (task: 12 games, archipelago too).

## Round 4 – 2026-11-28: civilizations

12 games, continents, standard, 250 turns, for the first time with the 12 historical civilizations (6 games per civilization).

| Metric | Value |
|---|---|
| Victory types | project 7 · culture 5 |
| Ø victory turn | 221 |
| Ø captured cities / destroyed civilizations | 16.7 / 0.2 |
| Gap first/second | 1.3 × |

Score per civilization (× average): Egyptians 1.37 · Mongols 1.32 · Ottomans 1.14 · Inca 1.12 · Aztecs 1.11 · Indians 1.00 ·
Chinese 0.97 · Romans 0.95 · Norsemen 0.87 · Greeks 0.77 · Japanese 0.69 · Persians 0.66.

Not readjusted yet: 6 games per civilization scatter widely, a clear pattern by trait is missing (Expansive is ahead for the
Mongols, behind for the Persians; Defensive ahead for Ottomans/Inca, behind for the Japanese). Only both Seafaring civilizations
(Greeks, Norsemen) are below average – which fits with seafaring hardly mattering on continents.
Next step: `GAMES=40`, archipelago too, then targeted improvements.

## Round 5 – 2026-11-29: civilizations and overseas

**Overseas settling:** settlers only sailed across the sea when there was no valid tile left at home at all – which practically never happened,
because a gap always remains between the own cities. Now tiles already belonging to a city barely count when choosing a site
(`freeSiteScore`); if the best site at home is below 60% of the best overseas, the settler boards a ship, and the AI
builds up to two settlers beyond its expansion goal for this. Archipelago (12 games): Ø 1.8 overseas cities (before 0.3).

**Civilizations:** 3 × 40 games on continents (seeds 1000–1039 before/after the changes, as a control 2000–2039).

| Civilization | before (1000) | after (1000) | after (2000) |
|---|---|---|---|
| Inca | 1.41 | 1.46 | 1.18 |
| Persians | 1.28 | 1.18 | 0.99 |
| Mongols | 1.07 | 1.08 | 1.34 |
| Ottomans | 1.07 | 1.11 | 1.11 |
| Egyptians | 1.01 | 1.10 | 1.05 |
| Norsemen | 1.03 | 1.01 | 1.03 |
| Indians | 0.96 | 0.86 | 1.12 |
| Romans | 0.83 | 0.98 | 0.92 |
| Japanese | 0.89 | 0.81 | 0.90 |
| Aztecs | 0.85 | 0.97 | 0.83 |
| Greeks | 0.90 | 0.78 | 0.83 |
| Chinese | 0.68 | 0.64 | 0.77 |

Changes: Scholarly +15% (before +10%) research · Expansive −20% (before −25%) on settlers ·
Terrace Builder (Inca) +25% (before +50%) work speed because it stacks with Agrarian · Crossbowman (Chinese) strength 5 (before 4).

Finding: with the same seeds the civilizations get the same start positions, so the values between the seed series vary by
±0.2. The score depends above all on the number of cities. Permanently behind are the Chinese and Greeks (≈ 6 cities) – the cause is
more their AI personality (lots of research, little expansion) than their traits; the Chinese still win
regularly (5 of 21 games in the control series). Victory types: continents ≈ 60% project, 35% culture; archipelago 7 project / 5 culture.

**Addendum personalities:** as a trial, expansion Greeks 0.5 → 0.75 and Chinese 0.6 → 0.8 (40 games, seeds 2000–2039).
Greeks: wins 1 → 3 of 22 (average ≈ 1 in 6), score unchanged ≈ 0.8 – adopted. Chinese: score 0.77 → 0.84,
but wins 5 → 9 of 21 – too strong, back to 0.6. For research-oriented civilizations wins count more than score:
they win via the grand project, not via territory.

## Round 6 – 2026-11-30: ranks and awards

New experience system (instead of the promotion tree), 40 games · 250 turns · continents · seeds 2000–2039, compared with round 5:

| Metric | before | after |
|---|---|---|
| Wins project / culture / open | 27 / 13 / 0 | 29 / 10 / 1 |
| Ø declarations of war / captured cities | 13.3 / 20.1 | 12.8 / 21.4 |
| Gap first/second | 1.3 × | 1.3 × |

Combat units at the end: 52% Veteran or higher, 0.1 awards per unit; 42% have a free pick but have earned nothing yet.
Distribution (all games): Forced March 1071 · Marksman 632 · Woodsman 308 · Breacher 104 · Tenacious 103 ·
Warden 84 · Horse Bane 32 · Bulwark 0. Forced March at first counted all tiles outside the own territory (8 games:
414 of 666) – now only foreign territory, 10 tiles. The AI never gets Bulwark because it hardly ever defends fortified
outside cities.

Finding: the games run as before, the system does not shift the overall balance. Awards are rare
and Forced March is still the most common – see open observations.

## Round 7 – 2026-12-01: European civilizations

New: French, Germans, English, Spanish, Portuguese (17 civilizations). 40 games each · 250 turns · continents,
seeds 2000–2039 and 3000–3039 (each civilization in 12–18 games).

First run: Germans behind (0.66 × Ø, 5.5 cities) – like the other research-oriented civilizations too little expansion;
the English won 7 of 16 and 7 of 17 games, the French 6 of 14 and 6 of 17 (almost only project victories).

Changes (AI personality only): Germans expansion 0.6 → 0.75 · English research 0.6 → 0.45, expansion 0.75 → 0.65 ·
French research 0.6 → 0.5, expansion 0.7 → 0.6, building 0.85 → 0.75.

| Civilization | Score (× Ø) 2000 / 3000 | Wins 2000 / 3000 |
|---|---|---|
| French | 1.13 / 1.26 | 4 of 14 / 6 of 17 |
| Spanish | 1.13 / 1.07 | 4 of 17 / 0 of 16 |
| Portuguese | 1.10 / 1.09 | 4 of 18 / 6 of 15 |
| English | 0.98 / 1.07 | 3 of 16 / 3 of 17 |
| Germans | 0.81 / 1.07 | 2 of 15 / 5 of 18 |

Finding: the new civilizations fit into the field of the old ones. Trader civilizations (Ottomans, Persians) and the French stay in the upper
third; the Chinese remain far behind in seed series 2000 (start positions), mid-field in 3000.

## Round 8 – 2026-12-01: plate tectonics and downhill rivers

New map generation: mountain ranges at plate boundaries (91% of mountain tiles in ranges of 6+ tiles, before 40%;
Ø mountain group 12.3 instead of 2.5 tiles), rivers downhill only (before 18% of river steps went uphill). Total river length
85% of the old value, but more (shorter) rivers. Shares of mountains/hills unchanged.

40 games · 250 turns · continents · seeds 2000–2039, compared with round 7:

| Metric | before | after |
|---|---|---|
| Wins project / culture / open | 26 / 12 / 2 | 28 / 10 / 2 |
| Ø cities per civilization | 9.2 | 8.4 |
| Ø declarations of war / captured cities | 11.7 / 21.5 | 9.2 / 16.9 |
| Gap first/second | 1.2 × | 1.3 × |

Finding: connected mountain ranges act as natural borders – fewer wars and conquests, somewhat fewer
cities. Victory types unchanged; no adjustment for now.

Performance (Huge, 8 civilizations, 220 turns): with the new map the AIs form alliances in the test game. Every recomputation
of vision (after every step of a unit) then also recomputes that of the allies, and the AI turn rose to Ø 81 ms
(worst 319 ms, on CI Ø 173 ms above the test limit of 150 ms). After optimizing the vision computation
(`computeVision` without a Set, one tile loop instead of two) it is Ø 40 ms, worst 144 ms, with an unchanged game course.

## Round 9 – 2026-12-03: buying with gold

New: from Currency on, a city can finish its current item for 2 gold per missing production point (double if nothing
was produced yet). The AI buys defenders for threatened cities and, with a full treasury, one started item per turn.
40 games each · 250 turns · continents · seeds 2000–2039, once with and once without buying (`NOBUY=1 npm run autoplay`).

| Metric | without buying | with buying |
|---|---|---|
| Wins project / culture / open | 26 / 13 / 1 | 27 / 13 / 0 |
| Ø victory turn | 216 | 214 |
| Ø cities / population per civilization | 8.4 / 82 | 8.2 / 81 |
| Ø technologies (end) / first tier 15 | 42.8 / turn 198 | 42.1 / turn 195 |
| Ø declarations of war / captured cities | 10.3 / 15.8 | 10.3 / 12.0 |
| Ø gold in the treasury (end) | 2317 | 360 |
| Purchases per civilization (units / buildings) | – | 27 / 38 (first in turn 57) |
| Gold spent on purchases per civilization | – | 1806 |
| Score of the weakest / strongest civilization (× Ø) | 0.68 / 1.45 | 0.72 / 1.35 |

Finding: buying does not shift the victory types or the pace of the game. It turns gold that used to pile up unused
(Ø 2300 at the end) into units and buildings – about one purchase every 4 turns per civilization. Bought defenders
make conquests rarer (−24 % captured cities). The field moves closer together: civilizations at the bottom gain
(Indians 0.68 → 0.83, Portuguese 0.81 → 0.99, Germans 0.82 → 0.97), the leaders lose a little (English 1.45 → 1.35).
The price stays as it is for now; a discount with Merchant Rule is not needed for the AI's sake.

## Open observations

- Overseas cities: on archipelago Ø 1.8 since round 5, on continents Ø 0.4 – there land at home is usually still free.
- The score gap between first and second is about 1.2–1.3 × – games stay open for a long time.
- Awards (round 6): Forced March still the most common, Bulwark never (AI), many free picks stay open.
  Possible levers: Forced March 15–20 tiles, Warden/Bulwark from 1 deed, AI fortifies at chokepoints.
