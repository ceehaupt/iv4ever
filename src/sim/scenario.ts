// Scenarios: custom-built maps with start tiles (map editor ⇄ file ⇄ new game).
// File format: JSON, map layers as Base64. Runs in the browser, in the worker and in Node.
import { forEachNeighbor, tileDistance } from './hex';
import { createMap, type GameMap, hasRiver, setRiver } from './map';
import type { GeneratedWorld } from './mapgen';
import { fromBase64, toBase64 } from './saveCodec';
import { RESOURCES } from './rules/resources';
import { FEATURE, isWater, RELIEF, Relief, TERRAIN } from './rules/terrain';

export const SCENARIO_KIND = 'iv4ever-scenario';
export const SCENARIO_VERSION = 1;
export const MIN_STARTS = 2;
export const MAX_STARTS = 10;
/** Minimum distance between start tiles. */
export const MIN_START_DISTANCE = 4;
export const MIN_SIZE = 16;
export const MAX_SIZE = 160;

/** Map layers stored in the scenario (improvements, roads, pollution are not included). */
const FIELDS = ['terrain', 'relief', 'feature', 'resource', 'river'] as const;

export interface Scenario {
  name: string;
  description: string;
  map: GameMap;
  /** Start tile per civilization; index 0 = first human. */
  starts: number[];
  /** Optional: turn limit for the score victory. */
  turnLimit?: number;
}

export class ScenarioError extends Error {}

export function encodeScenario(s: Scenario): string {
  const map: Record<string, unknown> = { width: s.map.width, height: s.map.height, wrapX: s.map.wrapX, seed: s.map.seed };
  for (const f of FIELDS) map[f] = toBase64(s.map[f]);
  return JSON.stringify({
    kind: SCENARIO_KIND, version: SCENARIO_VERSION, name: s.name, description: s.description, starts: s.starts,
    ...(s.turnLimit ? { turnLimit: s.turnLimit } : {}), map,
  }, null, 1);
}

/** check = false: only validate format and map values, not playability (drafts in the editor). */
export function decodeScenario(text: string, check = true): Scenario {
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new ScenarioError('Not a valid JSON file');
  }
  if (raw?.kind !== SCENARIO_KIND) throw new ScenarioError('Not an iv4ever scenario file');
  if (typeof raw.version !== 'number' || raw.version > SCENARIO_VERSION) {
    throw new ScenarioError('The scenario comes from a newer version of iv4ever');
  }
  const m = raw.map as Record<string, unknown> | undefined;
  const width = Number(m?.width);
  const height = Number(m?.height);
  if (!m || !Number.isInteger(width) || !Number.isInteger(height) || width < MIN_SIZE || height < MIN_SIZE || width > MAX_SIZE || height > MAX_SIZE) {
    throw new ScenarioError('Invalid map size');
  }
  const map = createMap(width, height, Number(m.seed) >>> 0, m.wrapX !== false);
  for (const f of FIELDS) {
    let bytes: Uint8Array;
    try {
      bytes = fromBase64(String(m[f] ?? ''));
    } catch {
      throw new ScenarioError(`Map layer "${f}" is corrupted`);
    }
    if (bytes.length !== width * height) throw new ScenarioError(`Map layer "${f}" has the wrong size`);
    map[f].set(bytes);
  }
  const starts = Array.isArray(raw.starts) ? raw.starts.map(Number) : [];
  const s: Scenario = {
    name: String(raw.name ?? 'Untitled').slice(0, 80),
    description: String(raw.description ?? '').slice(0, 2000),
    map,
    starts,
    turnLimit: Number.isInteger(raw.turnLimit) && Number(raw.turnLimit) > 0 ? Number(raw.turnLimit) : undefined,
  };
  const problems = validateScenario(s).filter((p) => check || !/start tile/i.test(p));
  if (problems.length) throw new ScenarioError(problems[0]);
  if (!check) s.starts = s.starts.filter((t) => Number.isInteger(t) && !startBlocker(map, t));
  return s;
}

/** Is the tile suitable as a start tile? */
export function startBlocker(map: GameMap, tile: number): string | null {
  if (tile < 0 || tile >= map.terrain.length) return 'outside the map';
  if (isWater(map.terrain[tile])) return 'water';
  if (map.relief[tile] === Relief.Mountain) return 'mountain';
  return null;
}

/** All problems of a scenario (empty = playable). */
export function validateScenario(s: Scenario): string[] {
  const out: string[] = [];
  const m = s.map;
  const n = m.width * m.height;
  for (let i = 0; i < n; i++) {
    if (m.terrain[i] >= TERRAIN.length || m.relief[i] >= RELIEF.length || m.feature[i] >= FEATURE.length || m.resource[i] >= RESOURCES.length || m.river[i] > 63) {
      out.push(`Invalid value on tile ${i % m.width}, ${(i / m.width) | 0}`);
      break;
    }
  }
  if (s.starts.length < MIN_STARTS) out.push(`Place at least ${MIN_STARTS} start tiles`);
  if (s.starts.length > MAX_STARTS) out.push(`At most ${MAX_STARTS} start tiles`);
  s.starts.forEach((t, k) => {
    if (!Number.isInteger(t)) {
      out.push(`Start tile ${k + 1} is invalid`);
      return;
    }
    const b = startBlocker(m, t);
    if (b) out.push(`Start tile ${k + 1} is on an unsuitable tile (${b})`);
    for (let j = 0; j < k; j++) {
      if (Number.isInteger(s.starts[j]) && t >= 0 && t < n && tileDistance(m, t, s.starts[j]) < MIN_START_DISTANCE) {
        out.push(`Start tiles ${j + 1} and ${k + 1} are too close together (at least ${MIN_START_DISTANCE} tiles)`);
      }
    }
  });
  return out;
}

/** World for createGame. The map is copied so the scenario stays unchanged. */
export function scenarioWorld(s: Scenario): GeneratedWorld {
  const map = createMap(s.map.width, s.map.height, s.map.seed, s.map.wrapX);
  for (const f of FIELDS) map[f].set(s.map[f]);
  return { map, starts: s.starts.slice() };
}

/** Adjusts vegetation, resource and relief to the terrain (after a change in the editor). */
export function tidyTile(map: GameMap, i: number): void {
  const water = isWater(map.terrain[i]);
  if (water) {
    map.relief[i] = Relief.Flat;
    map.feature[i] = 0;
  }
  const r = RESOURCES[map.resource[i]];
  if (r && (!r.terrains.includes(map.terrain[i]) || !r.reliefs.includes(map.relief[i]) || !r.features.includes(map.feature[i]))) {
    map.resource[i] = 0;
  }
}

/** Remove rivers at the tile (including the edges stored at the neighbor). */
export function clearRivers(map: GameMap, i: number): void {
  map.river[i] = 0;
  forEachNeighbor(map, i, (nb, dir) => {
    map.river[nb] &= ~(1 << ((dir + 3) % 6));
  });
}

/** Toggle a river on the shared edge of two neighboring tiles. false = not neighbors. */
export function toggleRiverEdge(map: GameMap, a: number, b: number): boolean {
  let dir = -1;
  forEachNeighbor(map, a, (nb, d) => {
    if (nb === b) dir = d;
  });
  if (dir < 0) return false;
  if (hasRiver(map, a, dir)) {
    // The edge is stored either at a (direction dir) or at b (opposite direction).
    map.river[a] &= ~(1 << dir);
    map.river[b] &= ~(1 << ((dir + 3) % 6));
  } else setRiver(map, a, dir);
  return true;
}
