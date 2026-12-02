import { COL_W, centerX, centerY, TILT } from './projection';

/** Blickrichtung ohne bisherige Bewegung: Südosten (Index in FACING_DEGREES). */
export const DEFAULT_FACING = 1;

/**
 * Blickrichtung (Index in FACING_DEGREES: O, SO, SW, W, NW, NO) für einen Schritt von Feld a nach b.
 * Über die Kartenebene gerechnet (ohne Höhe), mit Umrundung ost-west.
 */
export function facingBetween(grid: { readonly width: number }, a: number, b: number): number {
  const ca = a % grid.width;
  const ra = (a / grid.width) | 0;
  const cb = b % grid.width;
  const rb = (b / grid.width) | 0;
  const span = COL_W * grid.width;
  let dx = centerX(cb, rb) - centerX(ca, ra);
  if (dx > span / 2) dx -= span;
  else if (dx < -span / 2) dx += span;
  const dy = (centerY(rb) - centerY(ra)) / TILT;
  if (dx === 0 && dy === 0) return DEFAULT_FACING;
  const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
  return ((Math.round(deg / 60) % 6) + 6) % 6;
}
