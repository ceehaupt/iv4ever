import { axialRound, axialToOffsetCol, SQRT3, tileAt } from '../sim/hex';
import type { GameMap } from '../sim/map';
import type { HeightField } from './heightfield';

/**
 * 2.5D projection: the hex plane is compressed vertically (tilt). Drawing goes row by row from the back
 * (top) to the front (bottom), so nearer tiles cover those further away (painter's algorithm).
 * Simple view: flat plane (height 0). Detailed view: continuous heightfield (heightfield.ts);
 * everything lying on the map queries its height here (liftOf, groundHeight, tileOutline, pickTile).
 */

/** Hex radius (center → corner) in world pixels. */
export const HEX = 32;
/** Vertical compression: 1 = top-down, smaller = flatter viewing angle. */
export const TILT = 0.62;
export const COL_W = SQRT3 * HEX;
export const ROW_H = 1.5 * HEX;
/** How far mountains (heightfield) or mountain and tree symbols rise above the top edge of the tile. */
export const MAX_OVERHANG = 64;

/** Current heightfield (null = flat plane, simple view). */
let field: HeightField | null = null;

export function setHeightField(f: HeightField | null): void {
  field = f;
}

export function heightField(): HeightField | null {
  return field;
}

/**
 * Corner points relative to the center, angle 30° + 60°·i (y pointing down):
 * 0 bottom right, 1 bottom, 2 bottom left, 3 top left, 4 top, 5 top right.
 */
export const CORNER_X = new Float64Array(6);
export const CORNER_Y = new Float64Array(6);
for (let i = 0; i < 6; i++) {
  const a = (Math.PI / 180) * (60 * i + 30);
  CORNER_X[i] = HEX * Math.cos(a);
  CORNER_Y[i] = HEX * Math.sin(a) * TILT;
}

export function centerX(c: number, r: number): number {
  return COL_W * (c + 0.5 * (r & 1));
}

/** y of the ground plane (without lift). */
export function centerY(r: number): number {
  return ROW_H * r * TILT;
}

/** Height of the tile center above the ground plane. */
export function liftOf(_map: GameMap, i: number): number {
  return field ? field.center(i) : 0;
}

/** Height at a point of the ground plane (world coordinates without lift). */
export function groundHeight(wx: number, wy: number): number {
  return field ? field.at(wx, wy / TILT) : 0;
}

/** How many support points per tile edge lines following the terrain get. */
const EDGE_STEPS = 4;

/**
 * Tile outline following the terrain (closed polygon in world coordinates).
 * cx/cy0: center in the ground plane (without lift); inset < 1 pulls the outline towards the center.
 */
export function tileOutline(cx: number, cy0: number, inset = 1): number[] {
  const steps = field ? EDGE_STEPS : 1;
  const p: number[] = [];
  for (let k = 0; k < 6; k++) {
    const k1 = (k + 1) % 6;
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const x = cx + (CORNER_X[k] + (CORNER_X[k1] - CORNER_X[k]) * t) * inset;
      const y = cy0 + (CORNER_Y[k] + (CORNER_Y[k1] - CORNER_Y[k]) * t) * inset;
      p.push(x, y - groundHeight(x, y));
    }
  }
  return p;
}

/** Line between two points of the ground plane that follows the terrain (flat plane: start and end). */
export function groundLine(ax: number, ay: number, bx: number, by: number, steps = EDGE_STEPS): number[] {
  const n = field ? steps : 1;
  const p: number[] = [];
  for (let s = 0; s <= n; s++) {
    const t = s / n;
    const x = ax + (bx - ax) * t;
    const y = ay + (by - ay) * t;
    p.push(x, y - groundHeight(x, y));
  }
  return p;
}

/** Top side of a tile as a polygon (cy already lifted). */
export function topPoly(cx: number, cy: number): number[] {
  const p = new Array<number>(12);
  for (let k = 0; k < 6; k++) {
    p[2 * k] = cx + CORNER_X[k];
    p[2 * k + 1] = cy + CORNER_Y[k];
  }
  return p;
}


/** Is the point inside a triangle of the center and two adjacent outline points? */
function inFan(x: number, y: number, cx: number, cy: number, out: number[]): boolean {
  // Right on the peak (apex of all triangles) the triangle test fails – there proximity counts.
  if ((x - cx) * (x - cx) + (y - cy) * (y - cy) < 4) return true;
  const n = out.length / 2;
  for (let k = 0; k < n; k++) {
    const k1 = (k + 1) % n;
    if (pointInPoly(x, y, [cx, cy, out[2 * k], out[2 * k + 1], out[2 * k1], out[2 * k1 + 1]])) return true;
  }
  return false;
}

function pointInPoly(x: number, y: number, p: number[]): boolean {
  let inside = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const xi = p[i];
    const yi = p[i + 1];
    const xj = p[j];
    const yj = p[j + 1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * Tile under a world point; takes lifted tiles in front into account. -1 = none.
 * wx may be anything – with world wrap the column is normalized.
 */
export function pickTile(map: GameMap, wx: number, wy: number): number {
  const fy = wy / TILT;
  const [q, r0] = axialRound(((SQRT3 / 3) * wx - fy / 3) / HEX, ((2 / 3) * fy) / HEX);
  const c0 = axialToOffsetCol(q, r0);
  if (!field) return tileAt(map, c0, r0);
  // Terrain: rows further to the front (larger r) can cover the point with their mountains.
  // The tile outline including the center is tested (fan) – that covers peaks above the outline.
  for (let r = r0 + 2; r >= r0 - 1; r--) {
    for (let c = c0 - 2; c <= c0 + 2; c++) {
      const i = tileAt(map, c, r);
      if (i < 0) continue;
      const cx = centerX(c, r); // unwrapped column → geometry matches the point
      if (Math.abs(wx - cx) > HEX) continue;
      const out = tileOutline(cx, centerY(r));
      const top = centerY(r) - liftOf(map, i);
      if (pointInPoly(wx, wy, out) || inFan(wx, wy, cx, top, out)) return i;
    }
  }
  // Nothing hit (e.g. high above a peak): the tile in the ground plane
  return tileAt(map, c0, r0);
}

/** World size; with world wrap width is exactly one period. */
export function worldSize(map: GameMap): { width: number; height: number } {
  return {
    width: COL_W * (map.wrapX ? map.width : map.width + 0.5),
    height: centerY(map.height - 1) + HEX * TILT,
  };
}
