import { neighborOf } from '../hex';
import { type GameMap, setRiver, touchesRiver } from '../map';
import type { Rng } from '../rng';
import { Feature, isWater, Relief, Terrain } from '../rules/terrain';

/**
 * Rivers along the hex edges.
 *
 * Every hex corner is either the top (corner 4) or the bottom (corner 1) corner of exactly one tile.
 * So every corner has a unique ID: tile * 2 + (0 top | 1 bottom).
 * A river wanders from corner to corner downhill; every edge it passes separates two land tiles.
 */

// Corners of a tile (angle 30° + 60°·k): 0 bottom right, 1 bottom, 2 bottom left, 3 top left, 4 top, 5 top right.
// The edge in direction d lies between these corners:
const EDGE_CORNERS: readonly (readonly [number, number])[] = [
  [5, 0], // E
  [4, 5], // NE
  [3, 4], // NW
  [2, 3], // W
  [1, 2], // SW
  [0, 1], // SE
];

const TOP = 0;
const BOTTOM = 1;

/** Canonical corner ID of corner k of tile i, -1 at the map edge. */
function vertexId(m: GameMap, i: number, k: number): number {
  switch (k) {
    case 4: return i * 2 + TOP;
    case 1: return i * 2 + BOTTOM;
    case 5: { const n = neighborOf(m, i, 1); return n < 0 ? -1 : n * 2 + BOTTOM; } // NE neighbor, bottom
    case 3: { const n = neighborOf(m, i, 2); return n < 0 ? -1 : n * 2 + BOTTOM; } // NW neighbor, bottom
    case 0: { const n = neighborOf(m, i, 5); return n < 0 ? -1 : n * 2 + TOP; } // SE neighbor, top
    case 2: { const n = neighborOf(m, i, 4); return n < 0 ? -1 : n * 2 + TOP; } // SW neighbor, top
  }
  return -1;
}

interface VEdge {
  to: number;
  /** Tile on whose edge (direction dir) the river lies. */
  tile: number;
  dir: number;
  other: number;
}

export interface RiverOptions {
  /** Terrain height per tile including relief (mountains > hills > flat). Rivers flow strictly downhill on it. */
  elev: Float32Array;
  count: number;
  rng: Rng;
}

/** A river course as a sequence of corners; per corner the adjacent tiles (source first, mouth last). */
export type RiverCourse = number[][];

export function generateRivers(m: GameMap, o: RiverOptions): RiverCourse[] {
  const courses: RiverCourse[] = [];
  const n = m.width * m.height;
  const vCount = n * 2;

  // Build the corner graph: neighboring corners + the two tiles at the edge.
  const adj: VEdge[][] = Array.from({ length: vCount }, () => []);
  const vTiles: number[][] = Array.from({ length: vCount }, () => []);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 6; k++) {
      const v = vertexId(m, i, k);
      if (v >= 0) vTiles[v].push(i);
    }
    for (let d = 0; d < 6; d++) {
      const other = neighborOf(m, i, d);
      if (other < 0 || other < i) continue; // each edge once
      const a = vertexId(m, i, EDGE_CORNERS[d][0]);
      const b = vertexId(m, i, EDGE_CORNERS[d][1]);
      if (a < 0 || b < 0) continue;
      adj[a].push({ to: b, tile: i, dir: d, other });
      adj[b].push({ to: a, tile: i, dir: d, other });
    }
  }

  const isLand = (t: number) => !isWater(m.terrain[t]);
  const vHeight = new Float32Array(vCount);
  const vWet = new Uint8Array(vCount);
  for (let v = 0; v < vCount; v++) {
    const ts = vTiles[v];
    let h = 0;
    for (const t of ts) {
      h += o.elev[t];
      if (!isLand(t)) vWet[v] = 1;
    }
    vHeight[v] = ts.length ? h / ts.length : 0;
  }

  // Sources: high corners inland, at hills or mountains.
  const sources: number[] = [];
  for (let v = 0; v < vCount; v++) {
    const ts = vTiles[v];
    if (ts.length < 3 || vWet[v]) continue;
    if (ts.some((t) => m.relief[t] !== Relief.Flat) && ts.every((t) => m.terrain[t] !== Terrain.Snow)) {
      sources.push(v);
    }
  }
  sources.sort((a, b) => vHeight[b] - vHeight[a]);

  const onRiver = new Uint8Array(vCount);
  const usedSourceTiles = new Set<number>();
  let made = 0;
  for (let s = 0; s < sources.length && made < o.count; s++) {
    // Random selection among the higher candidates, spaced apart from each other.
    if (o.rng.next() < 0.6) continue;
    const src = sources[s];
    if (onRiver[src] || vTiles[src].some((t) => usedSourceTiles.has(t))) continue;

    const path: VEdge[] = [];
    const visited = new Set<number>([src]);
    let v = src;
    let ok = false;
    for (let step = 0; step < 80; step++) {
      if (vWet[v] || (step > 0 && onRiver[v])) {
        ok = true; // mouth into water or into another river
        break;
      }
      let best: VEdge | null = null;
      let bestH = Infinity;
      for (const e of adj[v]) {
        if (visited.has(e.to)) continue;
        // The edge must lie between two land tiles.
        if (!isLand(e.tile) || !isLand(e.other)) continue;
        // Physics: water only flows downhill. Corners at equal or greater height are ruled out.
        if (vHeight[e.to] >= vHeight[v]) continue;
        const h = vHeight[e.to] + o.rng.next() * 0.02;
        if (h < bestH) {
          bestH = h;
          best = e;
        }
      }
        // No way downhill (sink): this river is not created – better try another source.
      if (!best) break;
      path.push(best);
      visited.add(best.to);
      v = best.to;
    }
    if (!ok || path.length < 3) continue;

    for (const e of path) setRiver(m, e.tile, e.dir);
    for (const e of path) {
      onRiver[e.to] = 1;
      usedSourceTiles.add(e.tile);
      usedSourceTiles.add(e.other);
    }
    onRiver[src] = 1;
    courses.push([vTiles[src], ...path.map((e) => vTiles[e.to])]);
    made++;
  }

  // Floodplain: flat desert along the river.
  for (let i = 0; i < n; i++) {
    if (m.terrain[i] !== Terrain.Desert || m.relief[i] !== Relief.Flat || m.feature[i] !== Feature.None) continue;
    if (touchesRiver(m, i)) m.feature[i] = Feature.Floodplain;
  }
  return courses;
}
