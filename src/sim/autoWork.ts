// Automated workers: choosing the next job (tile + work) – shared by AI and human.
// Pure and deterministic; execution (walking there, issuing the job) is handled by game.ts and ai.ts.
import { type City, cityReport, knowsFn } from './city';
import type { GameState, Unit } from './game';
import { Orders } from './game';
import { forEachNeighbor, tileDistance, tilesAround } from './hex';
import { sailable } from './naval';
import { TechId } from './rules/techs';
import { type Knows, tileYields } from './map';
import { findPath, landCost } from './path';
import { BuildingId } from './rules/buildings';
import { improvementForJob, type JobKind, RESOURCE_IMPROVEMENT } from './rules/improvements';
import { ResourceKind, RESOURCES } from './rules/resources';
import { Feature, type Yields } from './rules/terrain';
import { MOVE_SCALE, UNIT_TYPES } from './rules/units';
import { ALL_JOBS, applyJob, jobBlocker, jobsFor, jobTurns } from './work';

/** Search radius around the worker. */
const SEARCH_RADIUS = 6;
/**
 * Value of a road tile on the connection between cities (per work turn, in weighted yield points). Clearly above
 * ordinary improvements (farm/mine: about 0.4–0.8 per turn) so that connecting roads come first even with some way to go.
 */
const CONNECT_ROAD_VALUE = 3;
/** Extra value when an improvement taps a resource (bonus/luxury). */
const RESOURCE_BONUS = 2;
/** Extra value when an improvement taps a strategic resource (needed for units) – on a par with roads for big cities. */
const STRATEGIC_BONUS = 12;
/** Weight of a strategic resource in a city's importance for its road connection (like this many citizens). */
const STRATEGIC_CITY_WEIGHT = 2;
/** Removing pollution: extra value (health of the surroundings). */
const CLEANUP_BONUS = 1.5;
/** Work boats: how many water tiles the reachability search covers at most. */
const SAIL_LIMIT = 3000;
/** Minimum value below which a job is not worthwhile. */
const MIN_SCORE = 0.08;

export interface WorkerTask {
  tile: number;
  job: JobKind;
  score: number;
}

/**
 * Road projects: one per own city that is not yet connected to the capital. Each project is the list of
 * still missing road tiles on the way to the capital. Bigger and strategically important cities (strategic
 * resources in their area) come first; a tile shared by several projects belongs to the most important one.
 */
export interface RoadPlan {
  /** All missing road tiles of all projects. */
  tiles: Set<number>;
  /** Road tile → project (ID of the city to connect). */
  project: Map<number, number>;
  /** Project → priority factor for its road value (≥ 0.5; grows with size and strategic resources). */
  priority: Map<number, number>;
}

/** Strategic resources per city area (city ID → count), one pass over the map. */
function strategicPerCity(state: GameState): Map<number, number> {
  const out = new Map<number, number>();
  for (let t = 0; t < state.tileCity.length; t++) {
    const c = state.tileCity[t];
    if (c >= 0 && RESOURCES[state.map.resource[t]]?.kind === ResourceKind.Strategic) out.set(c, (out.get(c) ?? 0) + 1);
  }
  return out;
}

/**
 * Own cities linked to the capital by an unbroken road (cities count as road; not through foreign territory).
 * Deliberately stricter than the trade network: rivers and the sea carry trade, but no troops.
 */
export function roadConnected(state: GameState, pid: number, capital: City): Set<number> {
  const m = state.map;
  const cityByTile = new Map(state.cities.filter((c) => c.owner === pid).map((c) => [c.tile, c.id]));
  const out = new Set<number>();
  const seen = new Uint8Array(m.width * m.height);
  const queue = [capital.tile];
  seen[capital.tile] = 1;
  while (queue.length) {
    const t = queue.pop()!;
    const id = cityByTile.get(t);
    if (id !== undefined) out.add(id);
    forEachNeighbor(m, t, (n) => {
      if (seen[n] || !(m.road[n] === 1 || cityByTile.has(n))) return;
      if (state.tileOwner[n] >= 0 && state.tileOwner[n] !== pid) return;
      seen[n] = 1;
      queue.push(n);
    });
  }
  return out;
}

/** Road projects that would connect cities to the capital by road (see RoadPlan). */
export function desiredRoads(state: GameState, pid: number): RoadPlan {
  const plan: RoadPlan = { tiles: new Set(), project: new Map(), priority: new Map() };
  const cities = state.cities.filter((c) => c.owner === pid);
  const capital = cities.find((c) => c.buildings.includes(BuildingId.Palace));
  if (!capital) return plan;
  const connected = roadConnected(state, pid, capital);
  const cost = landCost(state.map, () => true, (i) => state.tileOwner[i] >= 0 && state.tileOwner[i] !== pid);
  const strategic = strategicPerCity(state);
  // Importance of a city for its connection: citizens plus strategic resources in its area.
  const open = cities
    .filter((c) => c !== capital && !connected.has(c.id))
    .map((c) => ({ c, importance: c.size + STRATEGIC_CITY_WEIGHT * (strategic.get(c.id) ?? 0) }))
    // Most important first (ties: lower ID, deterministic).
    .sort((a, b) => b.importance - a.importance || a.c.id - b.c.id);
  for (const { c, importance } of open) {
    const path = findPath({ map: state.map, from: c.tile, to: capital.tile, maxMoves: MOVE_SCALE, movesLeft: MOVE_SCALE, cost, limit: 2500 });
    if (!path) continue;
    plan.priority.set(c.id, 0.5 + importance / 4);
    for (const t of path.tiles) {
      if (state.map.road[t] || plan.tiles.has(t)) continue;
      plan.tiles.add(t);
      plan.project.set(t, c.id);
    }
  }
  return plan;
}

/** Tiles that other own workers are already working on or heading to. */
export function claimedWorkTiles(state: GameState, u: Unit): Set<number> {
  const out = new Set<number>();
  for (const o of state.units) {
    if (o === u || o.owner !== u.owner || !UNIT_TYPES[o.type].canWork) continue;
    if (o.orders === Orders.Work) out.add(o.tile);
    if (o.aiTarget !== undefined) out.add(o.aiTarget);
  }
  return out;
}

/** Weights per yield type by the city's needs: hunger → food, weak production → production. */
function needWeights(state: GameState, c: City | undefined): Yields {
  if (!c) return { food: 1.2, prod: 1.5, trade: 0.8 };
  const r = cityReport(state, c);
  const food = r.surplus <= 0 ? 3 : r.surplus < 2 ? 2 : 1.2;
  const prod = r.yields.prod < 3 ? 2.4 : r.yields.prod < 6 ? 1.8 : 1.4;
  return { food, prod, trade: 0.9 };
}

/** Tile yield after the given jobs (simulated on a copy of the tile values). */
function yieldsAfter(state: GameState, t: number, jobs: JobKind[], knows: Knows): Yields {
  const m = state.map;
  const saved = [m.improvement[t], m.feature[t], m.road[t], m.pollution[t]] as const;
  for (const j of jobs) applyJob(m, t, j);
  const y = tileYields(m, t, knows);
  [m.improvement[t], m.feature[t], m.road[t], m.pollution[t]] = saved;
  return y;
}

/** Tiles a ship can reach from its position (flood fill over sailable tiles, bounded). */
function sailableFrom(state: GameState, u: Unit): Set<number> {
  const m = state.map;
  const ownCities = new Set(state.cities.filter((c) => c.owner === u.owner).map((c) => c.tile));
  const navigation = state.players[u.owner].techs[TechId.Navigation] === 1;
  const seen = new Set([u.tile]);
  const queue = [u.tile];
  for (let k = 0; k < queue.length && seen.size < SAIL_LIMIT; k++) {
    forEachNeighbor(m, queue[k], (n) => {
      if (seen.has(n) || !sailable(m, u.type, n, ownCities, navigation)) return;
      seen.add(n);
      queue.push(n);
    });
  }
  return seen;
}

const weigh = (y: Yields, w: Yields) => y.food * w.food + y.prod * w.prod + y.trade * w.trade;

/**
 * Best next job for a worker: value = weighted extra yield per work turn (including the way there).
 * Worked tiles count fully, unworked own tiles reduced. Clearing only together with a
 * follow-up improvement that yields more than the forest. Existing improvements are only replaced for resources.
 */
export function chooseWorkerTask(
  state: GameState, u: Unit, roads: RoadPlan, claimed: Set<number> = claimedWorkTiles(state, u), only?: number,
): WorkerTask | null {
  const pid = u.owner;
  const m = state.map;
  const knows = knowsFn(state, pid);
  const speed = Math.max(1, UNIT_TYPES[u.type].moves);
  const weights = new Map<number, Yields>();
  const weightsFor = (cityId: number) => {
    let w = weights.get(cityId);
    if (!w) {
      w = needWeights(state, state.cities.find((c) => c.id === cityId));
      weights.set(cityId, w);
    }
    return w;
  };
  // Teamwork: a road project that another worker has already taken on is left to them.
  const takenProjects = new Set<number>();
  for (const t of claimed) {
    const p = roads.project.get(t);
    if (p !== undefined) takenProjects.add(p);
  }
  const freeRoad = (t: number) => {
    const p = roads.project.get(t);
    return p !== undefined && !takenProjects.has(p);
  };
  const jobs = jobsFor(u.type);
  // Work boats: only water they can sail to (separate seas and lakes are out of reach).
  const reach = UNIT_TYPES[u.type].naval ? sailableFrom(state, u) : null;
  // Candidates: the surroundings, plus – empire-wide – free road projects and untapped strategic resources
  // (work boats: all own water resources).
  let candidates: Iterable<number>;
  if (only !== undefined) candidates = [only];
  else if (reach) {
    const set = new Set<number>();
    for (const t of reach) if (state.tileOwner[t] === pid && m.resource[t]) set.add(t);
    candidates = set;
  } else {
    const set = new Set(tilesAround(m, u.tile, SEARCH_RADIUS));
    for (const t of roads.tiles) if (freeRoad(t)) set.add(t);
    for (let t = 0; t < state.tileOwner.length; t++) {
      if (state.tileOwner[t] === pid && RESOURCES[m.resource[t]]?.kind === ResourceKind.Strategic) set.add(t);
    }
    candidates = set;
  }
  let best: WorkerTask | null = null;
  for (const t of candidates) {
    if (claimed.has(t)) continue;
    if (reach && !reach.has(t)) continue;
    const ownTile = state.tileOwner[t] === pid;
    if (!ownTile && !roads.tiles.has(t)) continue;
    const cityId = state.tileCity[t];
    const city = cityId >= 0 ? state.cities.find((c) => c.id === cityId) : undefined;
    const worked = city ? t === city.tile || city.worked.includes(t) : false; // the city tile is always worked
    // Unworked tiles only pay off once the city grows.
    const relevance = worked ? 1 : city ? 0.55 : 0.3;
    const w = weightsFor(cityId);
    const now = weigh(tileYields(m, t, knows), w);
    const res = RESOURCES[m.resource[t]];
    const travel = Math.ceil(tileDistance(m, u.tile, t) / speed);
    const consider = (job: JobKind, gain: number, turns: number) => {
      const score = gain / (turns + travel);
      if (score > MIN_SCORE && (!best || score > best.score)) best = { tile: t, job, score };
    };
    for (const job of jobs) {
      if (jobBlocker(m, state.tileOwner, pid, t, job, knows)) continue;
      if (job === 'road') {
        const gain = freeRoad(t) ? CONNECT_ROAD_VALUE * (roads.priority.get(roads.project.get(t)!) ?? 1) * jobTurns(job) : 0;
        if (gain > 0) consider(job, gain, jobTurns(job));
        continue;
      }
      if (job === 'cleanup') {
        consider(job, (weigh(yieldsAfter(state, t, [job], knows), w) - now) * relevance + CLEANUP_BONUS, jobTurns(job));
        continue;
      }
      if (job === 'clear') {
        // Clearing only pays off with a follow-up improvement (e.g. farm) – never on resource tiles.
        if (res) continue;
        for (const next of ALL_JOBS) {
          if (next === 'road' || next === 'clear' || next === 'cleanup') continue;
          const saved = m.feature[t];
          m.feature[t] = Feature.None;
          const blocked = jobBlocker(m, state.tileOwner, pid, t, next, knows);
          m.feature[t] = saved;
          if (blocked) continue;
          const gain = (weigh(yieldsAfter(state, t, ['clear', next], knows), w) - now) * relevance;
          if (gain > 0) consider(job, gain, jobTurns(job) + jobTurns(next));
        }
        continue;
      }
      const imp = improvementForJob(job);
      const unlocks = res !== undefined && res !== null && RESOURCE_IMPROVEMENT[res.key] === imp;
      // Replace an existing improvement only if the new one taps a resource (no back and forth).
      if (m.improvement[t] && !unlocks) continue;
      if (imp && m.improvement[t] === imp) continue; // already there
      // Strategic resources count fully even on unworked tiles: they unlock units for the whole empire.
      const strategic = unlocks && res?.kind === ResourceKind.Strategic;
      const bonus = !unlocks ? 0 : strategic ? STRATEGIC_BONUS : RESOURCE_BONUS;
      const gain = (weigh(yieldsAfter(state, t, [job], knows), w) - now) * (strategic ? 1 : relevance) + bonus;
      if (gain > 0) consider(job, gain, jobTurns(job));
    }
  }
  return best;
}
