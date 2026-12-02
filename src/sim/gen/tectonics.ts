import { neighborOf } from '../hex';
import type { GameMap } from '../map';
import type { WrapNoise } from '../noise';
import type { Rng } from '../rng';

/**
 * Plate tectonics (after Wegener's continental drift, as modern geology understands it) – for map generation only.
 *
 * The world is divided into plates with irregular edges; each drifts in one direction. At boundaries where two
 * plates drift towards each other (convergent), a mountain range folds up – as a chain along the boundary, sloping
 * outwards (hills on the flanks). Where they drift apart (divergent), the land sinks slightly (rift valley).
 * The result is an uplift per tile (0 = none, ~1 = main ridge) that determines relief and height.
 *
 * Deterministic (only Rng and basic arithmetic/Math.sqrt), wrapping in x.
 */

const ROW = Math.sqrt(3) / 2;
/** How far the uplift reaches inland from the boundary (tiles) and how strongly it falls off per distance. */
const FALLOFF = [1, 0.72, 0.42, 0.18];

interface Plate {
  x: number;
  y: number;
  /** Size weight: larger values → larger plate. */
  w: number;
  vx: number;
  vy: number;
}

export interface Tectonics {
  /** Uplift per tile (≥ 0 mountain building, < 0 depression at diverging boundaries). */
  uplift: Float32Array;
  /** Plate per tile (for analysis and tests). */
  plate: Int16Array;
}

export function plateTectonics(map: GameMap, rng: Rng, warpNoise: WrapNoise, seed: number): Tectonics {
  const W = map.width;
  const H = map.height;
  const n = W * H;
  const count = Math.max(6, Math.min(16, Math.round(n / 450)));
  const plates: Plate[] = [];
  for (let k = 0; k < count; k++) {
    // Random direction without trig functions: pick a point in the unit circle and normalize.
    let vx = 0;
    let vy = 0;
    let len = 0;
    do {
      vx = rng.range(-1, 1);
      vy = rng.range(-1, 1);
      len = Math.sqrt(vx * vx + vy * vy);
    } while (len < 0.2 || len > 1);
    const speed = rng.range(0.5, 1);
    plates.push({ x: rng.range(0, W), y: rng.range(0.05, 0.95) * H * ROW, w: rng.range(0.75, 1.3), vx: (vx / len) * speed, vy: (vy / len) * speed });
  }

  // Assign tiles to plates (weighted Voronoi on distorted coordinates → irregular edges).
  const plate = new Int16Array(n);
  const px = new Float32Array(n);
  const py = new Float32Array(n);
  const warp = W * 0.06;
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      const i = r * W + c;
      const x = c + 0.5 * (r & 1);
      const y = r * ROW;
      px[i] = x;
      py[i] = y;
      const wx = x + (warpNoise.fbm(x, y, seed + 81, 3) - 0.5) * 2 * warp;
      const wy = y + (warpNoise.fbm(x, y, seed + 82, 3) - 0.5) * 2 * warp;
      let best = 0;
      let bestD = Infinity;
      for (let k = 0; k < count; k++) {
        const p = plates[k];
        let dx = Math.abs(wx - p.x) % W;
        if (dx > W / 2) dx = W - dx;
        const dy = wy - p.y;
        const d = Math.sqrt(dx * dx + dy * dy) / p.w;
        if (d < bestD) {
          bestD = d;
          best = k;
        }
      }
      plate[i] = best;
    }
  }

  // Boundaries: approach of the plates perpendicular to the boundary (relative velocity · direction to the neighbor tile).
  const boundary = new Float32Array(n);
  const onBoundary: number[] = [];
  for (let i = 0; i < n; i++) {
    let conv = 0;
    let any = false;
    for (let d = 0; d < 6; d++) {
      const j = neighborOf(map, i, d);
      if (j < 0 || plate[j] === plate[i]) continue;
      any = true;
      let dx = px[j] - px[i];
      if (dx > W / 2) dx -= W;
      else if (dx < -W / 2) dx += W;
      const dy = py[j] - py[i];
      const len = Math.sqrt(dx * dx + dy * dy) || 1;
      const a = plates[plate[i]];
      const b = plates[plate[j]];
      const c = ((a.vx - b.vx) * dx + (a.vy - b.vy) * dy) / len;
      if (Math.abs(c) > Math.abs(conv)) conv = c;
    }
    if (any) {
      boundary[i] = conv;
      onBoundary.push(i);
    }
  }

  // Carry uplift inland from the boundaries (BFS up to FALLOFF.length − 1 tiles), the strongest boundary wins.
  const uplift = new Float32Array(n);
  const dist = new Int8Array(n).fill(-1);
  for (const src of onBoundary) {
    const conv = boundary[src];
    if (Math.abs(conv) < 0.15) continue; // transform boundary: hardly any uplift
    dist[src] = 0;
    const queue = [src];
    for (let head = 0; head < queue.length; head++) {
      const t = queue[head];
      const d = dist[t];
      const v = conv * FALLOFF[d];
      if (conv > 0 ? v > uplift[t] : v < uplift[t] && uplift[t] <= 0) uplift[t] = v;
      if (d + 1 >= FALLOFF.length) continue;
      for (let k = 0; k < 6; k++) {
        const nb = neighborOf(map, t, k);
        if (nb >= 0 && dist[nb] < 0) {
          dist[nb] = d + 1;
          queue.push(nb);
        }
      }
    }
    for (const t of queue) dist[t] = -1; // reset only what was visited
  }
  return { uplift, plate };
}
