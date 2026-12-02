// Automated workers: choosing the next job (tile + work) – shared by AI and human.
// Pure and deterministic; execution (walking there, issuing the job) is handled by game.ts and ai.ts.
import { type City, cityReport, knowsFn, playerContext } from './city';
import type { GameState, Unit } from './game';
import { Orders } from './game';
import { tileDistance, tilesAround } from './hex';
import { type Knows, tileYields } from './map';
import { findPath, landCost } from './path';
import { BuildingId } from './rules/buildings';
import { improvementForJob, type JobKind, RESOURCE_IMPROVEMENT } from './rules/improvements';
import { RESOURCES } from './rules/resources';
import { Feature, type Yields } from './rules/terrain';
import { MOVE_SCALE, UNIT_TYPES } from './rules/units';
import { ALL_JOBS, applyJob, jobBlocker, jobTurns } from './work';

/** Search radius around the worker. */
const SEARCH_RADIUS = 6;
/** Value of a road tile on the connection between cities (per work turn, in weighted yield points). */
const CONNECT_ROAD_VALUE = 1.2;
/** Extra value when an improvement taps a resource (luxury/strategic). */
const RESOURCE_BONUS = 2;
/** Removing pollution: extra value (health of the surroundings). */
const CLEANUP_BONUS = 1.5;
/** Minimum value below which a job is not worthwhile. */
const MIN_SCORE = 0.08;

export interface WorkerTask {
  tile: number;
  job: JobKind;
  score: number;
}

/** Road tiles that would connect unconnected cities to the capital. */
export function desiredRoads(state: GameState, pid: number): Set<number> {
  const out = new Set<number>();
  const cities = state.cities.filter((c) => c.owner === pid);
  const capital = cities.find((c) => c.buildings.includes(BuildingId.Palace));
  if (!capital) return out;
  const ctx = playerContext(state, pid);
  const cost = landCost(state.map, () => true, (i) => state.tileOwner[i] >= 0 && state.tileOwner[i] !== pid);
  for (const c of cities) {
    if (c === capital || ctx.connected.has(c.id)) continue;
    const path = findPath({ map: state.map, from: c.tile, to: capital.tile, maxMoves: MOVE_SCALE, movesLeft: MOVE_SCALE, cost, limit: 2500 });
    if (path) for (const t of path.tiles) if (!state.map.road[t]) out.add(t);
  }
  return out;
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

const weigh = (y: Yields, w: Yields) => y.food * w.food + y.prod * w.prod + y.trade * w.trade;

/**
 * Best next job for a worker: value = weighted extra yield per work turn (including the way there).
 * Worked tiles count fully, unworked own tiles reduced. Clearing only together with a
 * follow-up improvement that yields more than the forest. Existing improvements are only replaced for resources.
 */
export function chooseWorkerTask(
  state: GameState, u: Unit, roads: Set<number>, claimed: Set<number> = claimedWorkTiles(state, u), only?: number,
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
  let best: WorkerTask | null = null;
  for (const t of only !== undefined ? [only] : tilesAround(m, u.tile, SEARCH_RADIUS)) {
    if (claimed.has(t)) continue;
    const ownTile = state.tileOwner[t] === pid;
    if (!ownTile && !roads.has(t)) continue;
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
    for (const job of ALL_JOBS) {
      if (jobBlocker(m, state.tileOwner, pid, t, job, knows)) continue;
      if (job === 'road') {
        const gain = roads.has(t) ? CONNECT_ROAD_VALUE * jobTurns(job) : 0;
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
      const gain = (weigh(yieldsAfter(state, t, [job], knows), w) - now) * relevance + (unlocks ? RESOURCE_BONUS : 0);
      if (gain > 0) consider(job, gain, jobTurns(job));
    }
  }
  return best;
}
