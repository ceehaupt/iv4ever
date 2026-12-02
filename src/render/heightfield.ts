import { axialRound, axialToOffsetCol, neighborOf, SQRT3, tileAt } from '../sim/hex';
import type { GameMap } from '../sim/map';
import { Feature, isWater, Relief, Terrain } from '../sim/rules/terrain';

/**
 * Continuous heightfield for the detailed view (rendering only, not part of the simulation).
 *
 * Ground coordinates: gx = world x, gy = world y of the ground plane / TILT (i.e. without compression).
 * Every tile contributes a base height (sea below 0, flat land just above, hills, mountains),
 * weighted with a smooth kernel around its center that falls to 0 exactly at the neighbor's center.
 * That makes the height continuous everywhere: shared edges of two tiles get the same height.
 * On top come ridges (mountains), knolls (hills) and fine bumps; water stays flat (height 0).
 * The noise is periodic in x so the wrap seam has no jump.
 */

const HEX = 32;
const COL_W = SQRT3 * HEX;
const ROW_H = 1.5 * HEX;
/** Kernel radius = distance between neighboring tile centers. */
const KERNEL_R2 = COL_W * COL_W;

/**
 * Base height per tile (world pixels). The ratio flat land : shallow water determines how much a land tile
 * cedes to the sea: at most a quarter (single-tile island), on a straight coast only a narrow fringe (see test).
 */
function elevation(map: GameMap, i: number): number {
  const t = map.terrain[i];
  if (isWater(t)) return t === Terrain.Ocean ? -8 : -3.75;
  const rl = map.relief[i];
  if (rl === Relief.Mountain) return 30;
  if (rl === Relief.Hill) return 12;
  return map.feature[i] === Feature.Ice ? 1 : 4;
}

// --- periodic value noise (rendering only, Math.* allowed) -----------------

function hash(ix: number, iy: number): number {
  let h = (ix * 374761393 + iy * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Value noise; px > 0: grid periodic in x with period px (integer). */
function noise(x: number, y: number, px: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const wrap = (v: number) => (px > 0 ? ((v % px) + px) % px : v);
  const a = wrap(x0);
  const b = wrap(x0 + 1);
  const h00 = hash(a, y0);
  const h10 = hash(b, y0);
  const h01 = hash(a, y0 + 1);
  const h11 = hash(b, y0 + 1);
  return (h00 + (h10 - h00) * ux) + ((h01 + (h11 - h01) * ux) - (h00 + (h10 - h00) * ux)) * uy;
}

export class HeightField {
  private readonly worldW: number;
  private readonly wrap: boolean;
  /** Base frequencies chosen so that one world width is an integer number of noise cells. */
  private readonly fRidge: number;
  private readonly fHill: number;
  private readonly fFine: number;
  private readonly pRidge: number;
  private readonly pHill: number;
  private readonly pFine: number;
  private readonly elev: Float32Array;
  private readonly centers = new Map<number, number>();
  /** Cache for at() (outlines and lines query the same points again and again), grid 1/8 pixel. */
  private readonly memo = new Map<number, number>();
  /**
   * Known tiles (1) – unknown ones contribute nothing to the height: the main thread only has empty values there (terrain 0
   * = ocean), otherwise the edge of the explored area would drop towards the sea. null = everything known (editor, debug reveal).
   */
  private known: Uint8Array | null = null;
  /** Counts every change of the heights – derived caches (satellite.ts) discard themselves by it. */
  generation = 0;

  constructor(private readonly map: GameMap) {
    this.wrap = map.wrapX;
    this.worldW = COL_W * map.width;
    const fit = (f: number) => {
      if (!this.wrap) return { f, p: 0 };
      const p = Math.max(1, Math.round(this.worldW * f));
      return { f: p / this.worldW, p };
    };
    ({ f: this.fRidge, p: this.pRidge } = fit(1 / 22));
    ({ f: this.fHill, p: this.pHill } = fit(1 / 30));
    ({ f: this.fFine, p: this.pFine } = fit(1 / 9));
    this.elev = new Float32Array(map.width * map.height);
    for (let i = 0; i < this.elev.length; i++) this.elev[i] = elevation(map, i);
  }

  /**
   * Take over the fog (fog > 0 = known). Tiles that became known are re-evaluated; redrawing the rows is up to
   * the caller (changedRows).
   */
  setKnown(fog: Uint8Array | null): void {
    const prev = this.known;
    if (!fog) {
      this.known = null;
      if (prev) this.invalidate([]);
      return;
    }
    const next = new Uint8Array(fog.length);
    const changed: number[] = [];
    for (let i = 0; i < fog.length; i++) {
      next[i] = fog[i] ? 1 : 0;
      if (!prev || prev[i] !== next[i]) changed.push(i);
    }
    this.known = next;
    if (changed.length) this.invalidate(changed);
  }

  /** Tiles have changed (newly explored, climate change): new base height, clear caches. */
  invalidate(tiles: readonly number[]): void {
    for (const t of tiles) this.elev[t] = elevation(this.map, t);
    this.memo.clear();
    this.centers.clear();
    this.generation++;
  }

  /** Height at the tile center (for units, cities, markers). */
  center(i: number): number {
    let h = this.centers.get(i);
    if (h === undefined) {
      const c = i % this.map.width;
      const r = (i / this.map.width) | 0;
      h = this.at(COL_W * (c + 0.5 * (r & 1)), ROW_H * r);
      this.centers.set(i, h);
    }
    return h;
  }

  /** Surface height at a ground point (world pixels, ≥ 0; water lies at 0). */
  at(gx: number, gy: number): number {
    const h = this.raw(gx, gy);
    return h > 0 ? h : 0;
  }

  /**
   * Terrain height without the water level: below 0 is seabed. The zero line is the coast – it runs
   * smoothly through the tiles instead of along the hexagon edges (flat land cedes a strip to the sea).
   */
  raw(gx: number, gy: number): number {
    const key = Math.round(gx * 8) * 200003 + Math.round(gy * 8);
    const hit = this.memo.get(key);
    if (hit !== undefined) return hit;
    const h = this.compute(gx, gy);
    if (this.memo.size > 400_000) this.memo.clear();
    this.memo.set(key, h);
    return h;
  }

  private compute(gx: number, gy: number): number {
    const map = this.map;
    const [q, r0] = axialRound(((SQRT3 / 3) * gx - gy / 3) / HEX, ((2 / 3) * gy) / HEX);
    const c0 = axialToOffsetCol(q, r0);
    const home = tileAt(map, c0, Math.max(0, Math.min(map.height - 1, r0)));
    if (home < 0) return 0;
    let sw = 0;
    let se = 0;
    let sm = 0;
    let sh = 0;
    let sl = 0;
    const known = this.known;
    const add = (t: number) => {
      if (known && !known[t]) return;
      const c = t % map.width;
      const r = (t / map.width) | 0;
      let dx = COL_W * (c + 0.5 * (r & 1)) - gx;
      if (this.wrap) dx -= Math.round(dx / this.worldW) * this.worldW;
      const dy = ROW_H * r - gy;
      const k = 1 - (dx * dx + dy * dy) / KERNEL_R2;
      if (k <= 0) return;
      const w = k * k;
      sw += w;
      se += w * this.elev[t];
      const rl = map.relief[t];
      const land = !isWater(map.terrain[t]);
      if (land && rl === Relief.Mountain) sm += w;
      else if (land && rl === Relief.Hill) sh += w;
      if (land) sl += w;
    };
    add(home);
    for (let d = 0; d < 6; d++) {
      const n = neighborOf(map, home, d);
      if (n >= 0) add(n);
    }
    if (sw <= 0) return 0;
    const mount = sm / sw;
    const hill = sh / sw;
    const land = sl / sw;
    let h = se / sw;
    if (mount > 0.01) h += mount * this.ridged(gx, gy) * 18;
    if (hill > 0.01) h += hill * (this.fbm(gx * this.fHill, gy * this.fHill, this.pHill, 3) - 0.35) * 9;
    if (land > 0.01) h += land * (noise(gx * this.fFine, gy * this.fFine, this.pFine) - 0.5) * 1.6;
    return h;
  }

  /** Light value (0–1, light from top left) and steepness (0 flat – 1 vertical) at a ground point. */
  shape(gx: number, gy: number, h: number): { light: number; slope: number } {
    const e = 2;
    const hx = this.at(gx + e, gy) - h;
    const hy = this.at(gx, gy + e) - h;
    // Surface normal (−∂h/∂x, −∂h/∂y, 1), normalized
    const nx = -hx / e;
    const ny = -hy / e;
    const len = Math.sqrt(nx * nx + ny * ny + 1);
    const lx = -0.6;
    const ly = -0.7;
    const lz = 0.75;
    const ll = Math.sqrt(lx * lx + ly * ly + lz * lz);
    const light = Math.max(0, (nx * lx + ny * ly + lz) / (len * ll));
    return { light, slope: 1 - 1 / len };
  }

  private ridged(gx: number, gy: number): number {
    let v = 0;
    let a = 0.55;
    let f = this.fRidge;
    let p = this.pRidge;
    for (let k = 0; k < 4; k++) {
      v += a * (1 - Math.abs(noise(gx * f, gy * f, p) * 2 - 1));
      f *= 2;
      p *= 2;
      a *= 0.5;
    }
    return v;
  }

  private fbm(x: number, y: number, p: number, octaves: number): number {
    let v = 0;
    let a = 0.5;
    let s = 1;
    for (let k = 0; k < octaves; k++) {
      v += a * noise(x * s, y * s, p * s);
      s *= 2;
      a *= 0.5;
    }
    return v;
  }
}
