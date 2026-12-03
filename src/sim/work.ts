import { type Msg, msg } from '../i18n/msg';
import type { GameMap, Knows } from './map';
import {
  CLEANUP_TECH, CLEANUP_TURNS, CLEAR_TECH, CLEAR_TURNS, IMPROVEMENTS, improvementForJob, type JobKind, ROAD_TECH, ROAD_TURNS,
} from './rules/improvements';
import { RESOURCES, resourceFits } from './rules/resources';
import { Feature, isWater, Relief } from './rules/terrain';
import { UNIT_TYPES } from './rules/units';

/**
 * Worker jobs – pure check and apply functions on the map,
 * so the UI (buttons) and the simulation use the same rules.
 */
export const ALL_JOBS: readonly JobKind[] = ['road', 'farm', 'mine', 'pasture', 'camp', 'plantation', 'lumbermill', 'quarry', 'fishingboats', 'clear', 'cleanup'];

/** Jobs on water (only work boats do them). */
const WATER_JOBS: readonly JobKind[] = ['fishingboats'];
const LAND_JOBS = ALL_JOBS.filter((j) => !WATER_JOBS.includes(j));

/** Jobs a worker unit type can do: work boats on water, land workers on land. */
export function jobsFor(type: number): readonly JobKind[] {
  const u = UNIT_TYPES[type];
  if (!u.canWork) return [];
  return u.naval ? WATER_JOBS : LAND_JOBS;
}

export function jobTurns(job: JobKind): number {
  if (job === 'road') return ROAD_TURNS;
  if (job === 'clear') return CLEAR_TURNS;
  if (job === 'cleanup') return CLEANUP_TURNS;
  return IMPROVEMENTS[improvementForJob(job)]!.turns;
}

export function jobTech(job: JobKind): number {
  if (job === 'road') return ROAD_TECH;
  if (job === 'clear') return CLEAR_TECH;
  if (job === 'cleanup') return CLEANUP_TECH;
  return IMPROVEMENTS[improvementForJob(job)]!.tech;
}

/** Reason why the job is not possible here – or null. */
export function jobBlocker(
  map: GameMap, tileOwner: ArrayLike<number>, owner: number, tile: number, job: JobKind, knows: Knows,
): Msg | null {
  const water = WATER_JOBS.includes(job);
  if (isWater(map.terrain[tile]) !== water) return msg(water ? 'blocker.waterOnly' : 'blocker.landOnly');
  if (map.relief[tile] === Relief.Mountain || map.feature[tile] === Feature.Ice) return msg('blocker.notOnTerrain');
  if (!knows(jobTech(job))) return msg('blocker.requiresTech', { tech: { tech: jobTech(job) } });
  const o = tileOwner[tile];
  if (o >= 0 && o !== owner) return msg('blocker.foreignTerritory');
  const res = RESOURCES[map.resource[tile]];
  if (job === 'road') return map.road[tile] ? msg('blocker.roadExists') : null;
  if (job === 'cleanup') return !map.pollution[tile] ? msg('blocker.notPolluted') : o !== owner ? msg('blocker.ownTerritoryOnly') : null;
  if (job === 'clear') {
    const f = map.feature[tile];
    if (f !== Feature.Forest && f !== Feature.Jungle) return msg('blocker.forestOnly');
    if (res && !resourceFits(res, map.terrain[tile], map.relief[tile], Feature.None)) return msg('blocker.needsVegetation', { resource: { resource: map.resource[tile] } });
    return null;
  }
  if (o !== owner) return msg('blocker.ownTerritoryOnly');
  const id = improvementForJob(job);
  if (map.improvement[tile] === id) return msg('blocker.jobExists', { job: { job } });
  const imp = IMPROVEMENTS[id]!;
  if (!imp.allowed(map.terrain[tile], map.relief[tile], map.feature[tile], res ? res.key : null)) {
    return msg('blocker.jobDoesNotFit', { job: { job } });
  }
  return null;
}

/** Apply a finished job to the map. */
export function applyJob(map: GameMap, tile: number, job: JobKind): void {
  if (job === 'road') {
    map.road[tile] = 1;
    return;
  }
  if (job === 'cleanup') {
    map.pollution[tile] = 0;
    return;
  }
  if (job === 'clear') {
    map.feature[tile] = Feature.None;
    // Improvements that needed the vegetation disappear.
    const imp = IMPROVEMENTS[map.improvement[tile]];
    const res = RESOURCES[map.resource[tile]];
    if (imp && !imp.allowed(map.terrain[tile], map.relief[tile], Feature.None, res ? res.key : null)) map.improvement[tile] = 0;
    return;
  }
  map.improvement[tile] = improvementForJob(job);
}
