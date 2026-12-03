import { generateRivers, type RiverCourse } from './gen/rivers';
import { plateTectonics } from './gen/tectonics';
import { placeResources } from './gen/resources';
import { chooseCityStateSites, chooseStarts } from './gen/starts';
import { forEachNeighbor, neighborOf } from './hex';
import { createMap, type GameMap } from './map';
import { WrapNoise } from './noise';
import { hash2, Rng } from './rng';
import { MAX_CITY_STATES } from './rules/cityStates';
import type { Difficulty, SeatChoice } from './rules/leaders';
import { Feature, Relief, Terrain } from './rules/terrain';

export type MapScript = 'continents' | 'pangaea' | 'archipelago';
export type SeaLevel = 'low' | 'normal' | 'high';
export type Climate = 'cool' | 'temperate' | 'warm';
export type ResourceAmount = 'low' | 'normal' | 'high';

export type Elimination = 'cities' | 'units';

export interface MapGenOptions {
  width: number;
  height: number;
  seed: number;
  players: number;
  script?: MapScript;
  seaLevel?: SeaLevel;
  climate?: Climate;
  /** How many resources the map has (missing in older save games = normal). */
  resources?: ResourceAmount;
  /** Difficulty (affects only the AI, not the map). */
  difficulty?: Difficulty;
  /** Turn limit for the score victory. */
  turnLimit?: number;
  /** When a civilization is eliminated: without cities (default) or only without cities and units. */
  elimination?: Elimination;
  /** Chosen civilization of the first human (index in PERSONAS), missing = by seed. */
  leader?: number;
  /** Leader chosen by the first human (index in PERSONAS[leader].leaders), missing = by seed. */
  ruler?: number;
  /** Self-chosen leader and civilization name of the first human (missing = the civilization's names). */
  leaderName?: string;
  peopleName?: string;
  /** Chosen color of the first human (slot in the player palette, 0 … PLAYER_COLOR_COUNT−1). */
  color?: number;
  /** Name of the scenario if the map comes from the editor. */
  scenario?: string;
  /** Multiplayer: mode and number of humans (seats 0 … humans−1). */
  mode?: 'single' | 'hotseat' | 'online';
  humans?: number;
  /** Online: choice per human seat (replaces leader/ruler/color/leaderName/peopleName of the first human). */
  seats?: SeatChoice[];
  /** Number of city-states (missing or 0 = none). */
  cityStates?: number;
}

export interface GeneratedWorld {
  map: GameMap;
  /** River courses (only for tests and analysis). */
  rivers?: RiverCourse[];
  /** Start tile per player (index 0 = human player). */
  starts: number[];
  /** City tiles of the city-states (empty without them). */
  cityStateSites?: number[];
}

/** Row spacing in column widths – noise runs in "flat" hex coordinates so nothing is distorted. */
const ROW = Math.sqrt(3) / 2;
/** Smoothing passes of the base height for the river courses. */
const RIVER_SMOOTH_PASSES = 6;
const LAND_RATIO: Record<SeaLevel, number> = { low: 0.44, normal: 0.36, high: 0.28 };
const CLIMATE_SHIFT: Record<Climate, number> = { cool: -0.08, temperate: 0, warm: 0.08 };

interface Blob {
  x: number;
  y: number;
  r: number;
  w: number;
}

function smooth01(t: number): number {
  const x = t < 0 ? 0 : t > 1 ? 1 : t;
  return x * x * (3 - 2 * x);
}

function quantile(values: ArrayLike<number>, q: number): number {
  const sorted = Float32Array.from(values).sort();
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(q * sorted.length)))];
}

function makeBlobs(script: MapScript, W: number, H: number, rng: Rng): Blob[] {
  const blobs: Blob[] = [];
  const add = (count: number, yMin: number, yMax: number, rMin: number, rMax: number, wMin: number, wMax: number) => {
    for (let k = 0; k < count; k++) {
      blobs.push({
        x: rng.range(0, W),
        y: rng.range(yMin, yMax) * H * ROW,
        r: rng.range(rMin, rMax) * W,
        w: rng.range(wMin, wMax),
      });
    }
  };
  switch (script) {
    case 'pangaea': {
      const x = rng.range(0, W);
      blobs.push({ x, y: 0.5 * H * ROW, r: 0.3 * W, w: 1 });
      blobs.push({ x: x + rng.range(-0.15, 0.15) * W, y: rng.range(0.35, 0.65) * H * ROW, r: 0.2 * W, w: 0.9 });
      add(2 + rng.int(3), 0.2, 0.8, 0.03, 0.06, 0.5, 0.75);
      break;
    }
    case 'archipelago':
      // Many small islands; a lower noise share (see detailAmp) keeps them apart.
      add(26 + rng.int(10), 0.15, 0.85, 0.028, 0.05, 0.7, 1);
      break;
    default: {
      // Spread continents evenly around the globe so they don't merge.
      const count = 2 + rng.int(3);
      const x0 = rng.range(0, W);
      for (let k = 0; k < count; k++) {
        blobs.push({
          x: x0 + (k / count) * W + rng.range(-0.06, 0.06) * W,
          y: rng.range(0.3, 0.7) * H * ROW,
          r: rng.range(0.15, 0.22) * W * (count === 2 ? 1.25 : 1),
          w: rng.range(0.85, 1),
        });
      }
      add(3 + rng.int(5), 0.15, 0.85, 0.035, 0.07, 0.55, 0.8);
    }
  }
  return blobs;
}

/**
 * Generates a wrapping world (east-west):
 * 1. Height = distorted landmass blobs + fractal noise, polar regions slope into the sea.
 * 2. Sea level via quantile → exact land share.
 * 3. Mountain ranges via ridge noise, hills around them.
 * 4. Climate from latitude + noise → biomes, forest, jungle; lakes, coast, pack ice.
 * 5. Rivers, floodplains, resources, start positions.
 */
export function generateWorld(opts: MapGenOptions): GeneratedWorld {
  const W = opts.width;
  const H = opts.height;
  const seed = opts.seed >>> 0;
  const script = opts.script ?? 'continents';
  const landRatio = LAND_RATIO[opts.seaLevel ?? 'normal'] * (script === 'archipelago' ? 0.8 : 1);
  const climateShift = CLIMATE_SHIFT[opts.climate ?? 'temperate'];
  const n = W * H;
  const map = createMap(W, H, seed, true);
  const rng = new Rng(seed);

  // Noise fields with feature size in tiles – seamless in x.
  const nWarp = new WrapNoise(W, 9);
  const nDetail = new WrapNoise(W, 7);
  const nRidge = new WrapNoise(W, 5);
  const nMoist = new WrapNoise(W, 9);
  const nTemp = new WrapNoise(W, 7);
  const nForest = new WrapNoise(W, 4);

  // --- 1. Height -----------------------------------------------------------
  const blobs = makeBlobs(script, W, H, rng);
  const elev = new Float32Array(n);
  const warp = W * (script === 'archipelago' ? 0.05 : 0.1);
  const detailAmp = script === 'archipelago' ? 0.8 : 1.4;
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      const px = c + 0.5 * (r & 1);
      const py = r * ROW;
      // Domain warping turns circles into rugged coastlines.
      const wx = px + (nWarp.fbm(px, py, seed + 21, 4) - 0.5) * 2 * warp;
      const wy = py + (nWarp.fbm(px, py, seed + 22, 4) - 0.5) * 2 * warp;
      let cont = 0;
      for (const b of blobs) {
        let dx = Math.abs(wx - b.x) % W;
        if (dx > W / 2) dx = W - dx; // shortest distance around the globe
        const dy = wy - b.y;
        // sqrt is exactly rounded (IEEE) – unlike Math.hypot it's identical everywhere.
        const d = Math.sqrt(dx * dx + dy * dy) / b.r;
        if (d < 1) cont = Math.max(cont, b.w * (1 - d * d));
      }
      let h = cont + (nDetail.fbm(px, py, seed + 11, 5) - 0.5) * detailAmp;
      const ey = Math.min(r, H - 1 - r) / (H * 0.12);
      h -= (1 - smooth01(ey)) * 1.5;
      elev[r * W + c] = h;
    }
  }

  // Plate tectonics: mountains fold up at converging plate boundaries – on land as ranges,
  // at sea as island arcs; diverging boundaries lower the land slightly.
  const { uplift } = plateTectonics(map, rng, nWarp, seed);
  for (let i = 0; i < n; i++) elev[i] += uplift[i] > 0 ? uplift[i] * 0.28 : uplift[i] * 0.1;

  const sea = quantile(elev, 1 - landRatio);
  const land: number[] = [];
  let maxElev = sea;
  for (let i = 0; i < n; i++) {
    if (elev[i] > sea) {
      land.push(i);
      if (elev[i] > maxElev) maxElev = elev[i];
    }
  }

  // --- 2. Relief -----------------------------------------------------------
  const ridge = new Float32Array(land.length);
  for (let k = 0; k < land.length; k++) {
    const i = land[k];
    const r = (i / W) | 0;
    const px = (i % W) + 0.5 * (r & 1);
    const height01 = (elev[i] - sea) / (maxElev - sea || 1);
    // Main part: uplift at plate boundaries (ranges); it varies along the range (peaks and passes).
    // Small noise part: old, eroded uplands away from the boundaries (mostly hills).
    const along = 0.6 + 0.8 * nDetail.fbm(px, r * ROW, seed + 91, 3);
    ridge[k] = Math.max(0, uplift[i]) * along + nRidge.ridged(px, r * ROW, seed + 31, 4) * 0.3 + height01 * 0.05;
  }
  const mountainT = quantile(ridge, 0.92);
  const hillT = quantile(ridge, 0.72);

  // --- 3. Climate ----------------------------------------------------------
  const moistRaw = new Float32Array(land.length);
  for (let k = 0; k < land.length; k++) {
    const i = land[k];
    const r = (i / W) | 0;
    moistRaw[k] = nMoist.fbm((i % W) + 0.5 * (r & 1), r * ROW, seed + 41, 4);
  }
  // Rank normalization: moisture uniformly distributed in [0, 1] → thresholds = area shares.
  const order = Array.from(moistRaw.keys()).sort((a, b) => moistRaw[a] - moistRaw[b]);
  const moist = new Float32Array(land.length);
  for (let k = 0; k < order.length; k++) moist[order[k]] = k / Math.max(1, order.length - 1);

  for (let k = 0; k < land.length; k++) {
    const i = land[k];
    const c = i % W;
    const r = (i / W) | 0;
    const px = c + 0.5 * (r & 1);
    const py = r * ROW;

    const relief = ridge[k] >= mountainT ? Relief.Mountain : ridge[k] >= hillT ? Relief.Hill : Relief.Flat;
    map.relief[i] = relief;

    const lat = Math.abs((r + 0.5) / H - 0.5) * 2;
    const temp =
      1 - lat + climateShift + (nTemp.fbm(px, py, seed + 51, 3) - 0.5) * 0.35 -
      (relief === Relief.Mountain ? 0.12 : relief === Relief.Hill ? 0.04 : 0);
    const m = moist[k];

    let terrain: number;
    if (temp < 0.14) terrain = Terrain.Snow;
    else if (temp < 0.3) terrain = Terrain.Tundra;
    else if (m < 0.22 && temp > 0.5) terrain = Terrain.Desert;
    else if (m < 0.5) terrain = Terrain.Plains;
    else terrain = Terrain.Grassland;

    let feature: number = Feature.None;
    if (relief !== Relief.Mountain) {
      if (temp > 0.8 && m > 0.62 && terrain !== Terrain.Desert) {
        terrain = Terrain.Grassland;
        feature = Feature.Jungle;
      } else if (
        m > 0.42 &&
        temp > 0.18 &&
        terrain !== Terrain.Desert &&
        terrain !== Terrain.Snow &&
        nForest.fbm(px, py, seed + 61, 3) > 0.52
      ) {
        feature = Feature.Forest;
      }
    }
    map.terrain[i] = terrain;
    map.feature[i] = feature;
  }

  // --- 4. Water: lakes, coast, ocean, pack ice -------------------------------
  const isLand = new Uint8Array(n);
  for (const i of land) isLand[i] = 1;
  classifyWater(map, isLand);
  for (let i = 0; i < n; i++) {
    if (isLand[i] || map.terrain[i] === Terrain.Lake) continue;
    const r = (i / W) | 0;
    const lat = Math.abs((r + 0.5) / H - 0.5) * 2;
    if (lat > 0.86 + (hash2(i % W, r, seed + 71) - 0.5) * 0.1) map.feature[i] = Feature.Ice;
  }

  // --- 5. Rivers, resources, starts ----------------------------------------
  // Terrain height for the rivers: base height plus relief – a river may never flow uphill (see gen/rivers.ts).
  // The base height is smoothed first: fine noise would otherwise create many small hollows in which a strictly
  // downhill river would get stuck (only short coastal rivers). The relief itself stays unchanged.
  const span = maxElev - sea || 1;
  let base = elev;
  for (let pass = 0; pass < RIVER_SMOOTH_PASSES; pass++) {
    const next = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let sum = base[i] * 2;
      let w = 2;
      for (let d = 0; d < 6; d++) {
        const nb = neighborOf(map, i, d);
        if (nb >= 0) {
          sum += base[nb];
          w++;
        }
      }
      next[i] = sum / w;
    }
    base = next;
  }
  const terrainHeight = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const rl = isLand[i] ? map.relief[i] : Relief.Flat;
    terrainHeight[i] = base[i] + (rl === Relief.Mountain ? 1.0 : rl === Relief.Hill ? 0.4 : 0) * span;
  }
  const rivers = generateRivers(map, { elev: terrainHeight, count: Math.round(land.length / 30), rng });
  placeResources(map, rng, opts.resources);
  const starts = chooseStarts(map, opts.players, rng);
  // Own generator: with or without city-states the world stays the same.
  const cityStateSites = chooseCityStateSites(map, starts, Math.min(MAX_CITY_STATES, opts.cityStates ?? 0), new Rng(opts.seed ^ 0xc17a57a7));
  return { map, starts, rivers, ...(cityStateSites.length ? { cityStateSites } : {}) };
}

/** Small enclosed water bodies become lakes, water next to land becomes coast. */
function classifyWater(map: GameMap, isLand: Uint8Array): void {
  const n = map.width * map.height;
  const maxLake = Math.max(6, Math.round(n * 0.003));
  const comp = new Int32Array(n).fill(-1);
  const stack: number[] = [];
  const members: number[] = [];
  for (let i = 0; i < n; i++) {
    if (isLand[i] || comp[i] >= 0) continue;
    members.length = 0;
    comp[i] = i;
    stack.push(i);
    while (stack.length) {
      const t = stack.pop()!;
      members.push(t);
      forEachNeighbor(map, t, (nb) => {
        if (!isLand[nb] && comp[nb] < 0) {
          comp[nb] = i;
          stack.push(nb);
        }
      });
    }
    const lake = members.length <= maxLake;
    for (const t of members) {
      map.relief[t] = Relief.Flat;
      map.feature[t] = Feature.None;
      if (lake) {
        map.terrain[t] = Terrain.Lake;
        continue;
      }
      let coastal = false;
      forEachNeighbor(map, t, (nb) => {
        if (isLand[nb]) coastal = true;
      });
      map.terrain[t] = coastal ? Terrain.Coast : Terrain.Ocean;
    }
  }
}

/** Compatibility for tests/tools: just the map. */
export function generateMap(opts: Omit<MapGenOptions, 'players'> & { players?: number }): GameMap {
  return generateWorld({ players: 2, ...opts }).map;
}

