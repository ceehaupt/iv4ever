/// <reference types="node" />
// Automated test games (AI only) for balancing. Runs only with `npm run autoplay`, not in the normal test run.
//   GAMES=12 TURNS=300 SIZE=standard SCRIPT=continents DIFFICULTY=normal npm run autoplay
// NOBUY=1 switches off buying with gold (comparison run for balancing). CITYSTATES=6 plays with city-states.
// Result: reports/autoplay-<time>.csv (one row per game) and reports/autoplay-<time>.md (summary).
import { mkdirSync, writeFileSync } from 'node:fs';
import { it, vi } from 'vitest';
import { landmasses } from '../sim/aiCommon';
import { pollutedTiles } from '../sim/environment';
import { createGame, endTurn, type GameState } from '../sim/game';
import { generateWorld, type MapGenOptions } from '../sim/mapgen';
import type { Difficulty } from '../sim/rules/leaders';
import { TECHS } from '../sim/rules/techs';
import { isNaval, UNIT_TYPES } from '../sim/rules/units';
import { AWARDS } from '../sim/rules/veterancy';
import { awardChoices } from '../sim/veterancy';
import { isMajor } from '../sim/players';
import { score, VICTORY_NAMES } from '../sim/victory';

// Comparison run without buying: every purchase is blocked (the AI asks buyBlocker before buying).
vi.mock('../sim/purchase', async (importOriginal) => {
  const real = await importOriginal<typeof import('../sim/purchase')>();
  if (!process.env.NOBUY) return real;
  return { ...real, buyBlocker: () => ({ key: 'blocker.buyNothing' }) };
});

const SIZES = {
  duel: { width: 48, height: 30, players: 2 },
  small: { width: 64, height: 40, players: 4 },
  standard: { width: 84, height: 52, players: 6 },
  large: { width: 108, height: 68, players: 8 },
  huge: { width: 140, height: 88, players: 10 },
} as const;

interface GameStats {
  seed: number;
  winner: string;
  victory: string;
  victoryTurn: number;
  turns: number;
  alive: number;
  citiesAvg: number;
  citiesMax: number;
  popAvg: number;
  techsAvg: number;
  techsMax: number;
  /** Turn in which somebody first knew a technology of tier 5 / 10 / 15. */
  tier5: number;
  tier10: number;
  tier15: number;
  wars: number;
  /** Cities captured by civilizations (not raiders). */
  captures: number;
  eliminated: number;
  routes: number;
  /** Alliances at the end of the game. */
  alliances: number;
  alliancesFormed: number;
  openBorders: number;
  overseasCities: number;
  maxShips: number;
  maxPlanes: number;
  polluted: number;
  religions: number;
  religiousCities: number;
  maxPolluted: number;
  airStrikes: number;
  /** Share of combat units (end) of Veteran rank or higher, in %. */
  veterans: number;
  /** Awards per combat unit (end). */
  awardsPerUnit: number;
  /** Share of combat units with a free pick but no earned award yet, in %. */
  waitingPicks: number;
  /** Purchases with gold per civilization and game: units / buildings, gold spent. */
  buysUnits: number;
  buysBuildings: number;
  buyGold: number;
  /** Turn of the first purchase in the game (-1 = none). */
  firstBuy: number;
  /** Ø gold in the treasury per civilization at the end. */
  goldEnd: number;
  /** City-states: alive at the end, gifts and quests fulfilled per game, alliances at the end. */
  csAlive: number;
  csGifts: number;
  csQuests: number;
  csAllies: number;
  msPerTurn: number;
  scoreSpread: number;
}

function maxTier(s: GameState): number {
  let t = 0;
  for (const p of s.players) TECHS.forEach((tech, id) => {
    if (p.techs[id]) t = Math.max(t, tech.tier);
  });
  return t;
}

function play(opts: MapGenOptions, turns: number): GameStats {
  const s = createGame(generateWorld(opts), opts);
  const civs = () => s.players.filter((p) => isMajor(p));
  let wars = 0;
  let captures = 0;
  let alliancesFormed = 0;
  let maxShips = 0;
  let maxPlanes = 0;
  let maxPolluted = 0;
  let airStrikes = 0;
  let buysUnits = 0;
  let buysBuildings = 0;
  let buyGold = 0;
  let firstBuy = -1;
  let csGifts = 0;
  let csQuests = 0;
  const tierTurn: Record<number, number> = { 5: -1, 10: -1, 15: -1 };
  const t0 = performance.now();
  let played = 0;
  for (let t = 0; t < turns && !s.winner; t++) {
    const res = endTurn(s);
    played++;
    for (const e of res.events) {
      // Events are reported per player; count each event only once (the message to the declaring party).
      const first = (e.msg.params?.a as { player?: number } | undefined)?.player;
      if (e.msg.key === 'event.alliance' && first === e.player) alliancesFormed++;
      if (e.msg.key === 'event.warDeclared' && first === e.player) wars++;
      if (e.msg.key === 'event.boughtUnit' || e.msg.key === 'event.boughtBuilding') {
        if (e.msg.key === 'event.boughtUnit') buysUnits++;
        else buysBuildings++;
        buyGold += Number(e.msg.params?.gold ?? 0);
        if (firstBuy < 0) firstBuy = s.turn;
      }
      if (e.msg.key === 'event.cityStateGift') csGifts++;
      if (e.msg.key === 'event.cityStateQuestDone') csQuests++;
    }
    captures += res.combats.filter((c) => c.capturedCity && !s.players[c.attackerOwner].barbarian).length;
    maxPolluted = Math.max(maxPolluted, pollutedTiles(s));
    maxPlanes = Math.max(maxPlanes, s.units.filter((u) => UNIT_TYPES[u.type].air).length);
    airStrikes += res.combats.filter((c) => UNIT_TYPES[c.attackerType].air && c.ranged && !UNIT_TYPES[c.defenderType ?? 0].air).length;
    maxShips = Math.max(maxShips, s.units.filter((u) => isNaval(u.type)).length);
    const tier = maxTier(s);
    for (const k of [5, 10, 15]) if (tierTurn[k] < 0 && tier >= k) tierTurn[k] = s.turn;
  }
  const ms = (performance.now() - t0) / Math.max(1, played);
  recordPeoples(s);
  const mass = landmasses(s.map);
  const alive = civs().filter((p) => p.alive);
  const cityCount = alive.map((p) => s.cities.filter((c) => c.owner === p.id).length);
  const pop = alive.map((p) => s.cities.filter((c) => c.owner === p.id).reduce((a, c) => a + c.size, 0));
  const techs = alive.map((p) => p.techs.reduce((a, b) => a + b, 0));
  const scores = alive.map((p) => score(s, p.id)).sort((a, b) => b - a);
  const overseas = s.cities.filter((c) => {
    const cap = s.cities.find((o) => o.owner === c.owner && o.buildings.includes(0));
    return cap && mass[cap.tile] !== mass[c.tile];
  }).length;
  const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  return {
    seed: opts.seed,
    winner: s.winner ? `${s.players[s.winner.player].name} (${s.players[s.winner.player].persona?.leader ?? ''})` : '–',
    victory: s.winner ? VICTORY_NAMES[s.winner.type] : 'open',
    victoryTurn: s.winner?.turn ?? -1,
    turns: played,
    alive: alive.length,
    citiesAvg: avg(cityCount),
    citiesMax: Math.max(0, ...cityCount),
    popAvg: avg(pop),
    techsAvg: avg(techs),
    techsMax: Math.max(0, ...techs),
    tier5: tierTurn[5],
    tier10: tierTurn[10],
    tier15: tierTurn[15],
    wars,
    captures,
    eliminated: civs().length - alive.length,
    routes: s.routes.length,
    alliances: Object.values(s.diplomacy.relations).filter((r) => r.alliance).length,
    alliancesFormed,
    openBorders: Object.values(s.diplomacy.relations).filter((r) => r.openBorders).length,
    overseasCities: overseas,
    maxShips,
    maxPlanes,
    polluted: pollutedTiles(s),
    religions: s.religions.length,
    religiousCities: s.cities.length ? Math.round((100 * s.cities.filter((c) => c.religion !== undefined).length) / s.cities.length) : 0,
    maxPolluted,
    airStrikes,
    ...veterancyStats(s),
    buysUnits: buysUnits / civs().length,
    buysBuildings: buysBuildings / civs().length,
    buyGold: buyGold / civs().length,
    firstBuy,
    goldEnd: avg(alive.map((p) => p.gold)),
    csAlive: s.players.filter((p) => p.cityState && p.alive).length,
    csGifts,
    csQuests,
    csAllies: s.players.filter((p) => p.cityState && p.alive && p.cityState.ally >= 0).length,
    msPerTurn: ms,
    scoreSpread: scores.length > 1 ? scores[0] / Math.max(1, scores[1]) : 1,
  };
}

/** Distribution of awards over all games (surviving combat units at the end). */
const awardCounts = AWARDS.map(() => 0);

function veterancyStats(s: GameState): { veterans: number; awardsPerUnit: number; waitingPicks: number } {
  const units = s.units.filter((u) => UNIT_TYPES[u.type].strength > 0 && !s.players[u.owner].barbarian);
  for (const u of units) for (const a of u.awards) awardCounts[a]++;
  const n = Math.max(1, units.length);
  return {
    veterans: Math.round((100 * units.filter((u) => u.level >= 1).length) / n),
    awardsPerUnit: units.reduce((a, u) => a + u.awards.length, 0) / n,
    waitingPicks: Math.round((100 * units.filter((u) => u.picks > 0 && !awardChoices(u).length).length) / n),
  };
}

/** Per civilization over all games: score relative to the game average, victories, cities. */
const peopleStats = new Map<string, { games: number; rel: number; wins: number; cities: number }>();

function recordPeoples(s: GameState): void {
  const civs = s.players.filter((p) => isMajor(p));
  const scores = civs.map((p) => (p.alive ? score(s, p.id) : 0));
  const avgScore = Math.max(1, scores.reduce((a, b) => a + b, 0) / Math.max(1, scores.length));
  civs.forEach((p, i) => {
    const key = p.persona?.people ?? p.name;
    const e = peopleStats.get(key) ?? { games: 0, rel: 0, wins: 0, cities: 0 };
    e.games++;
    e.rel += scores[i] / avgScore;
    if (s.winner?.player === p.id) e.wins++;
    e.cities += s.cities.filter((c) => c.owner === p.id).length;
    peopleStats.set(key, e);
  });
}

const fmt = (v: unknown) => (typeof v === 'number' ? (Number.isInteger(v) ? String(v) : v.toFixed(1)) : String(v));

it.skipIf(!process.env.AUTOPLAY)('automated test games', () => {
  const games = Number(process.env.GAMES ?? 8);
  const turns = Number(process.env.TURNS ?? 300);
  const sizeKey = (process.env.SIZE ?? 'standard') as keyof typeof SIZES;
  const size = SIZES[sizeKey];
  const script = (process.env.SCRIPT ?? 'continents') as MapGenOptions['script'];
  const difficulty = (process.env.DIFFICULTY ?? 'normal') as Difficulty;
  const firstSeed = Number(process.env.SEED ?? 1000);
  const rows: GameStats[] = [];
  for (let g = 0; g < games; g++) {
    const cityStates = Number(process.env.CITYSTATES ?? 0);
    rows.push(play({ ...size, seed: firstSeed + g, script, difficulty, humans: 0, ...(cityStates ? { cityStates } : {}) }, turns));
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const dir = new URL('../../reports/', import.meta.url);
  mkdirSync(dir, { recursive: true });
  const keys = Object.keys(rows[0]) as (keyof GameStats)[];
  writeFileSync(new URL(`autoplay-${stamp}.csv`, dir), [keys.join(';'), ...rows.map((r) => keys.map((k) => fmt(r[k])).join(';'))].join('\n') + '\n');

  const count = (f: (r: GameStats) => boolean) => rows.filter(f).length;
  const mean = (k: keyof GameStats, f: (r: GameStats) => boolean = () => true) => {
    const v = rows.filter(f).map((r) => r[k] as number).filter((x) => x >= 0);
    return v.length ? (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1) : '–';
  };
  const victories = Object.values(VICTORY_NAMES).concat('open').map((v) => `${v}: ${count((r) => r.victory === v)}`).join(' · ');
  const md = `# Automated test games ${stamp}

${games} games · ${turns} turns max. · ${sizeKey} · ${script} · ${difficulty} · Seeds ${firstSeed}–${firstSeed + games - 1}${process.env.NOBUY ? ' · buying off' : ''}${process.env.CITYSTATES ? ` · ${process.env.CITYSTATES} city-states` : ''}

| Metric | Value |
|---|---|
| Victory types | ${victories} |
| Ø victory turn | ${mean('victoryTurn', (r) => r.victoryTurn > 0)} |
| Ø cities per civilization (end) | ${mean('citiesAvg')} (max. ${Math.max(...rows.map((r) => r.citiesMax))}) |
| Ø population per civilization | ${mean('popAvg')} |
| Ø technologies per civilization (end) | ${mean('techsAvg')} of ${TECHS.length} |
| First tier 5 / 10 / 15 (turn) | ${mean('tier5')} / ${mean('tier10')} / ${mean('tier15')} |
| Ø declarations of war per game | ${mean('wars')} |
| Ø cities captured per game | ${mean('captures')} |
| Ø civilizations destroyed | ${mean('eliminated')} |
| Ø trade routes (end) | ${mean('routes')} |
| Ø alliances (end / formed) | ${mean('alliances')} / ${mean('alliancesFormed')} |
| Ø open borders (end) | ${mean('openBorders')} |
| Ø overseas cities | ${mean('overseasCities')} |
| Ø max. ships at once | ${mean('maxShips')} |
| Ø religions / cities with a religion | ${mean('religions')} / ${mean('religiousCities')}% |
| Ø polluted tiles (end / max.) | ${mean('polluted')} / ${mean('maxPolluted')} |
| Ø max. aircraft / air strikes | ${mean('maxPlanes')} / ${mean('airStrikes')} |
| Combat units Veteran+ / awards per unit | ${mean('veterans')}% / ${mean('awardsPerUnit')} |
| Combat units with a pick but nothing earned yet | ${mean('waitingPicks')}% |
| Awards (end, all games) | ${AWARDS.map((a, i) => `${a.name} ${awardCounts[i]}`).join(' · ')} |
| Ø purchases per civilization: units / buildings | ${mean('buysUnits')} / ${mean('buysBuildings')} |
| Ø gold spent on purchases per civilization / first purchase (turn) | ${mean('buyGold')} / ${mean('firstBuy')} |
| Ø gold in the treasury (end) | ${mean('goldEnd')} |
| City-states alive (end) / with an ally (end) | ${mean('csAlive')} / ${mean('csAllies')} |
| City-states: gifts / quests fulfilled per game | ${mean('csGifts')} / ${mean('csQuests')} |
| Gap first/second (score) | ${mean('scoreSpread')} × |
| Ø compute time per turn | ${mean('msPerTurn')} ms |

${[...peopleStats.entries()].sort((a, b) => b[1].rel / b[1].games - a[1].rel / a[1].games)
    .map(([k, e], i) => `${i === 0 ? '| Civilization | Games | Score (× Ø) | Wins | Ø cities |\n|---|---|---|---|---|\n' : ''}| ${k} | ${e.games} | ${(e.rel / e.games).toFixed(2)} | ${e.wins} | ${(e.cities / e.games).toFixed(1)} |`).join('\n')}

| Seed | Winner | Victory | Turn | Alive | Ø cities | Techs Ø/max | Wars | Routes | Overseas |
|---|---|---|---|---|---|---|---|---|---|
${rows.map((r) => `| ${r.seed} | ${r.winner} | ${r.victory} | ${r.victoryTurn} | ${r.alive} | ${fmt(r.citiesAvg)} | ${fmt(r.techsAvg)}/${r.techsMax} | ${r.wars} | ${r.routes} | ${r.overseasCities} |`).join('\n')}
`;
  writeFileSync(new URL(`autoplay-${stamp}.md`, dir), md);
  process.stdout.write(md);
}, 3_600_000);
