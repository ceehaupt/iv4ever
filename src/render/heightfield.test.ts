import { afterEach, describe, expect, it } from 'vitest';
import { createMap } from '../sim/map';
import { generateWorld } from '../sim/mapgen';
import { isWater, Relief, Terrain } from '../sim/rules/terrain';
import { HeightField } from './heightfield';
import { CORNER_X, CORNER_Y, centerX, centerY, COL_W, liftOf, pickTile, setHeightField, TILT } from './projection';

const opts = { width: 40, height: 26, seed: 77, players: 3, script: 'continents' as const };

afterEach(() => setHeightField(null));

describe('Höhenfeld der Detailansicht', () => {
  const map = generateWorld(opts).map;
  const field = new HeightField(map);

  it('ist an gemeinsamen Feldecken stetig und beim Umrunden periodisch', () => {
    const w = COL_W * map.width;
    for (let i = 0; i < map.width * map.height; i += 7) {
      const c = i % map.width;
      const r = (i / map.width) | 0;
      for (let k = 0; k < 6; k++) {
        const gx = centerX(c, r) + CORNER_X[k];
        const gy = (centerY(r) + CORNER_Y[k]) / TILT;
        const h = field.at(gx, gy);
        expect(h).toBeGreaterThanOrEqual(0);
        // Ein winziger Versatz ändert die Höhe kaum (keine Sprünge an Kanten) …
        expect(Math.abs(field.at(gx + 0.01, gy + 0.01) - h)).toBeLessThan(0.5);
        // … und eine Weltbreite weiter ist es dieselbe Stelle.
        expect(field.at(gx + w, gy)).toBeCloseTo(h, 3);
      }
    }
  });

  it('Berge stehen höher als Hügel, Hügel höher als Flachland, Wasser liegt auf 0', () => {
    const avg = (pred: (i: number) => boolean) => {
      let s = 0;
      let n = 0;
      for (let i = 0; i < map.width * map.height; i++) if (pred(i)) { s += field.center(i); n++; }
      return n ? s / n : NaN;
    };
    const land = (i: number) => !isWater(map.terrain[i]);
    const mountain = avg((i) => land(i) && map.relief[i] === Relief.Mountain);
    const hill = avg((i) => land(i) && map.relief[i] === Relief.Hill);
    const flat = avg((i) => land(i) && map.relief[i] === Relief.Flat);
    expect(mountain).toBeGreaterThan(hill + 10);
    expect(hill).toBeGreaterThan(flat + 4);
    expect(avg((i) => isWater(map.terrain[i]))).toBeLessThan(1);
  });

  it('Mausauswahl trifft das Feld unter seinem (angehobenen) Mittelpunkt', () => {
    setHeightField(field);
    let checked = 0;
    for (let i = 0; i < map.width * map.height; i += 5) {
      const c = i % map.width;
      const r = (i / map.width) | 0;
      if (r === 0 || r === map.height - 1) continue;
      const x = centerX(c, r);
      const y = centerY(r) - liftOf(map, i);
      // Vor einem Gipfel kann ein Feld der nächsten Zeile liegen – dann ist es dessen Berg, der verdeckt.
      const hit = pickTile(map, x, y);
      if (hit !== i) {
        expect((hit / map.width) | 0).toBeGreaterThan(r);
        continue;
      }
      checked++;
    }
    expect(checked).toBeGreaterThan(100);
  });

  it('Küste: ein Landfeld gibt höchstens ein Viertel seiner Fläche ans Meer ab', () => {
    const share = (m: ReturnType<typeof createMap>, i: number) => {
      const f = new HeightField(m);
      const c = i % m.width;
      const r = (i / m.width) | 0;
      let inside = 0;
      let land = 0;
      for (let y = -32; y <= 32; y += 0.5) {
        for (let x = -32; x <= 32; x += 0.5) {
          const ax = Math.abs(x);
          if (ax > 27.71 || Math.abs(y) > 32 - ax * 0.57735) continue;
          inside++;
          if (f.raw(centerX(c, r) + x, centerY(r) / TILT + y) > 0) land++;
        }
      }
      return land / inside;
    };
    const island = createMap(9, 9, 1, false);
    island.terrain.fill(Terrain.Coast);
    island.terrain[40] = Terrain.Grassland;
    const coast = createMap(9, 9, 1, false);
    coast.terrain.fill(Terrain.Grassland);
    for (let i = 0; i < 36; i++) coast.terrain[i] = Terrain.Coast;
    // Insel aus einem Feld: verliert am meisten, aber nicht mehr als ein Viertel – und doch etwas (weiche Küste)
    expect(share(island, 40)).toBeGreaterThanOrEqual(0.75);
    expect(share(island, 40)).toBeLessThan(0.95);
    // Gerade Küste: nur ein schmaler Saum
    expect(share(coast, 40)).toBeGreaterThanOrEqual(0.9);
  });

  it('Nebel: unbekannte Felder verschieben die Höhe nicht; nach dem Aufdecken wie neu berechnet', () => {
    const real = generateWorld(opts).map;
    const known = new Uint8Array(real.terrain.length);
    const land = real.terrain.findIndex((t, i) => !isWater(t) && i > real.width * 3);
    known[land] = 1;
    // Hauptthread kennt nur das eine Feld: Rest leer (Ozean), wie bei maskedMap.
    const masked = createMap(real.width, real.height, real.seed, real.wrapX);
    masked.terrain.fill(0);
    masked.terrain[land] = real.terrain[land];
    masked.relief[land] = real.relief[land];
    masked.feature[land] = real.feature[land];
    const f = new HeightField(masked);
    f.setKnown(known);
    const c = land % real.width;
    const r = (land / real.width) | 0;
    // Ohne bekannte Nachbarn bleibt der Mittelpunkt auf Landhöhe (fällt nicht zum „Meer“ ab).
    expect(f.raw(centerX(c, r), centerY(r) / TILT)).toBeGreaterThan(0);
    // Alles aufdecken: gleiche Höhen wie ein frisch gebautes Feld auf der echten Karte.
    for (const k of ['terrain', 'relief', 'feature'] as const) masked[k].set(real[k]);
    const g0 = f.generation;
    f.setKnown(null);
    f.invalidate(Array.from({ length: real.terrain.length }, (_, i) => i));
    expect(f.generation).toBeGreaterThan(g0);
    const fresh = new HeightField(real);
    for (let i = 0; i < real.terrain.length; i += 11) expect(f.center(i)).toBeCloseTo(fresh.center(i), 5);
  });
});
