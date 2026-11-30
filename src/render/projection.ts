import { axialRound, axialToOffsetCol, SQRT3, tileAt } from '../sim/hex';
import type { GameMap } from '../sim/map';
import type { HeightField } from './heightfield';

/**
 * 2.5D-Projektion: Die Hex-Ebene wird vertikal gestaucht (Kippung). Gezeichnet wird zeilenweise von hinten
 * (oben) nach vorn (unten), dadurch verdecken nähere Felder die weiter entfernten (Maleralgorithmus).
 * Einfache Ansicht: flache Ebene (Höhe 0). Detailansicht: durchgehendes Höhenfeld (heightfield.ts);
 * alles, was auf der Karte liegt, fragt seine Höhe hier ab (liftOf, groundHeight, tileOutline, pickTile).
 */

/** Hex-Radius (Mittelpunkt → Ecke) in Weltpixeln. */
export const HEX = 32;
/** Vertikale Stauchung: 1 = Draufsicht, kleiner = flacherer Blickwinkel. */
export const TILT = 0.62;
export const COL_W = SQRT3 * HEX;
export const ROW_H = 1.5 * HEX;
/** Wie weit Gebirge (Höhenfeld) bzw. Berg- und Baumsymbole über die Feldoberkante ragen. */
export const MAX_OVERHANG = 64;

/** Aktuelles Höhenfeld (null = flache Ebene, einfache Ansicht). */
let field: HeightField | null = null;

export function setHeightField(f: HeightField | null): void {
  field = f;
}

export function heightField(): HeightField | null {
  return field;
}

/**
 * Eckpunkte relativ zum Mittelpunkt, Winkel 30° + 60°·i (y nach unten):
 * 0 rechts unten, 1 unten, 2 links unten, 3 links oben, 4 oben, 5 rechts oben.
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

/** y der Grundebene (ohne Anhebung). */
export function centerY(r: number): number {
  return ROW_H * r * TILT;
}

/** Höhe des Feldmittelpunkts über der Grundebene. */
export function liftOf(_map: GameMap, i: number): number {
  return field ? field.center(i) : 0;
}

/** Höhe an einer Stelle der Grundebene (Weltkoordinaten ohne Anhebung). */
export function groundHeight(wx: number, wy: number): number {
  return field ? field.at(wx, wy / TILT) : 0;
}

/** Wie viele Stützpunkte je Feldkante Linien bekommen, die dem Gelände folgen. */
const EDGE_STEPS = 4;

/**
 * Feldumriss, der dem Gelände folgt (geschlossenes Polygon in Weltkoordinaten).
 * cx/cy0: Mittelpunkt in der Grundebene (ohne Anhebung); inset < 1 zieht den Umriss zur Mitte.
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

/** Linie zwischen zwei Punkten der Grundebene, die dem Gelände folgt (flache Ebene: Anfang und Ende). */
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

/** Oberseite eines Feldes als Polygon (cy bereits angehoben). */
export function topPoly(cx: number, cy: number): number[] {
  const p = new Array<number>(12);
  for (let k = 0; k < 6; k++) {
    p[2 * k] = cx + CORNER_X[k];
    p[2 * k + 1] = cy + CORNER_Y[k];
  }
  return p;
}


/** Liegt der Punkt in einem Dreieck aus Mittelpunkt und zwei benachbarten Umrisspunkten? */
function inFan(x: number, y: number, cx: number, cy: number, out: number[]): boolean {
  // Direkt auf dem Gipfel (Spitze aller Dreiecke) versagt der Dreieckstest – dort zählt die Nähe.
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
 * Feld unter einem Weltpunkt; berücksichtigt angehobene Felder davor. -1 = keins.
 * wx darf beliebig sein – bei Weltumrundung wird die Spalte normiert.
 */
export function pickTile(map: GameMap, wx: number, wy: number): number {
  const fy = wy / TILT;
  const [q, r0] = axialRound(((SQRT3 / 3) * wx - fy / 3) / HEX, ((2 / 3) * fy) / HEX);
  const c0 = axialToOffsetCol(q, r0);
  if (!field) return tileAt(map, c0, r0);
  // Gelände: Zeilen weiter vorn (größeres r) können mit ihren Bergen den Punkt überdecken.
  // Geprüft wird der Feldumriss samt Mittelpunkt (Fächer) – das deckt Gipfel über dem Umriss ab.
  for (let r = r0 + 2; r >= r0 - 1; r--) {
    for (let c = c0 - 2; c <= c0 + 2; c++) {
      const i = tileAt(map, c, r);
      if (i < 0) continue;
      const cx = centerX(c, r); // ungewrappte Spalte → Geometrie passt zum Punkt
      if (Math.abs(wx - cx) > HEX) continue;
      const out = tileOutline(cx, centerY(r));
      const top = centerY(r) - liftOf(map, i);
      if (pointInPoly(wx, wy, out) || inFan(wx, wy, cx, top, out)) return i;
    }
  }
  // Nichts getroffen (z. B. hoch über einem Gipfel): das Feld in der Grundebene
  return tileAt(map, c0, r0);
}

/** Weltgröße; bei Umrundung ist width genau eine Periode. */
export function worldSize(map: GameMap): { width: number; height: number } {
  return {
    width: COL_W * (map.wrapX ? map.width : map.width + 0.5),
    height: centerY(map.height - 1) + HEX * TILT,
  };
}
