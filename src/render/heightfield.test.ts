import { afterEach, describe, expect, it } from 'vitest';
import { createMap } from '../sim/map';
import { generateWorld } from '../sim/mapgen';
import { isWater, Relief, Terrain } from '../sim/rules/terrain';
import { HeightField } from './heightfield';
import { CORNER_X, CORNER_Y, centerX, centerY, COL_W, liftOf, pickTile, setHeightField, TILT } from './projection';

const opts = { width: 40, height: 26, seed: 77, players: 3, script: 'continents' as const };

afterEach(() => setHeightField(null));

describe('heightfield of the detailed view', () => {
  const map = generateWorld(opts).map;
  const field = new HeightField(map);

  it('is continuous at shared tile corners and periodic when wrapping', () => {
    const w = COL_W * map.width;
    for (let i = 0; i < map.width * map.height; i += 7) {
      const c = i % map.width;
      const r = (i / map.width) | 0;
      for (let k = 0; k < 6; k++) {
        const gx = centerX(c, r) + CORNER_X[k];
        const gy = (centerY(r) + CORNER_Y[k]) / TILT;
        const h = field.at(gx, gy);
        expect(h).toBeGreaterThanOrEqual(0);
        // A tiny offset barely changes the height (no jumps at edges) …
        expect(Math.abs(field.at(gx + 0.01, gy + 0.01) - h)).toBeLessThan(0.5);
        // … and one world width further it is the same spot.
        expect(field.at(gx + w, gy)).toBeCloseTo(h, 3);
      }
    }
  });

  it('mountains stand higher than hills, hills higher than flat land, water lies at 0', () => {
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

  it('mouse picking hits the tile under its (lifted) center', () => {
    setHeightField(field);
    let checked = 0;
    for (let i = 0; i < map.width * map.height; i += 5) {
      const c = i % map.width;
      const r = (i / map.width) | 0;
      if (r === 0 || r === map.height - 1) continue;
      const x = centerX(c, r);
      const y = centerY(r) - liftOf(map, i);
      // In front of a peak there may be a tile of the next row – then it is its mountain that covers.
      const hit = pickTile(map, x, y);
      if (hit !== i) {
        expect((hit / map.width) | 0).toBeGreaterThan(r);
        continue;
      }
      checked++;
    }
    expect(checked).toBeGreaterThan(100);
  });

  it('coast: a land tile cedes at most a quarter of its area to the sea', () => {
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
    // Single-tile island: loses the most, but not more than a quarter – and yet some (soft coast)
    expect(share(island, 40)).toBeGreaterThanOrEqual(0.75);
    expect(share(island, 40)).toBeLessThan(0.95);
    // Straight coast: only a narrow fringe
    expect(share(coast, 40)).toBeGreaterThanOrEqual(0.9);
  });

  it('fog: unknown tiles do not shift the height; after revealing as if computed anew', () => {
    const real = generateWorld(opts).map;
    const known = new Uint8Array(real.terrain.length);
    const land = real.terrain.findIndex((t, i) => !isWater(t) && i > real.width * 3);
    known[land] = 1;
    // The main thread only knows the one tile: the rest is empty (ocean), as with maskedMap.
    const masked = createMap(real.width, real.height, real.seed, real.wrapX);
    masked.terrain.fill(0);
    masked.terrain[land] = real.terrain[land];
    masked.relief[land] = real.relief[land];
    masked.feature[land] = real.feature[land];
    const f = new HeightField(masked);
    f.setKnown(known);
    const c = land % real.width;
    const r = (land / real.width) | 0;
    // Without known neighbors the center stays at land height (does not drop towards the "sea").
    expect(f.raw(centerX(c, r), centerY(r) / TILT)).toBeGreaterThan(0);
    // Reveal everything: the same heights as a freshly built field on the real map.
    for (const k of ['terrain', 'relief', 'feature'] as const) masked[k].set(real[k]);
    const g0 = f.generation;
    f.setKnown(null);
    f.invalidate(Array.from({ length: real.terrain.length }, (_, i) => i));
    expect(f.generation).toBeGreaterThan(g0);
    const fresh = new HeightField(real);
    for (let i = 0; i < real.terrain.length; i += 11) expect(f.center(i)).toBeCloseTo(fresh.center(i), 5);
  });
});
