import { describe, expect, it } from 'vitest';
import { Dir, hexDistance, neighbor, neighborOf, tileDistance, tilesInRadius } from './hex';
import { hasRiver, touchesRiver } from './map';
import { generateMap, generateWorld } from './mapgen';
import { RESOURCES, resourceFits } from './rules/resources';
import { isWater, Relief, Terrain } from './rules/terrain';

const grid = { width: 20, height: 20, wrapX: false };
const wrapGrid = { width: 20, height: 20, wrapX: true };

describe('hex', () => {
  it('Nachbarn haben Abstand 1, in beiden Zeilenparitäten', () => {
    for (const r of [4, 5]) {
      for (let dir = 0; dir < 6; dir++) {
        const n = neighbor(grid, 5, r, dir);
        expect(hexDistance(grid, 5, r, n % 20, Math.floor(n / 20))).toBe(1);
      }
    }
  });

  it('Radius 2 enthält 19 Felder', () => {
    expect(tilesInRadius(grid, 10, 10, 2)).toHaveLength(19);
    expect(new Set(tilesInRadius(grid, 10, 11, 2)).size).toBe(19);
  });

  it('Weltumrundung: Ost-Nachbar des letzten Feldes ist das erste, Distanz über die Naht', () => {
    expect(neighbor(wrapGrid, 19, 4, Dir.E)).toBe(4 * 20 + 0);
    expect(neighbor(grid, 19, 4, Dir.E)).toBe(-1);
    expect(hexDistance(wrapGrid, 0, 4, 19, 4)).toBe(1);
    expect(tilesInRadius(wrapGrid, 0, 10, 2)).toHaveLength(19);
  });

  it('Nachbarschaft ist symmetrisch (auch an der Naht)', () => {
    for (let i = 0; i < 400; i++) {
      for (let d = 0; d < 6; d++) {
        const n = neighborOf(wrapGrid, i, d);
        if (n >= 0) expect(neighborOf(wrapGrid, n, (d + 3) % 6)).toBe(i);
      }
    }
  });
});

describe('Weltgenerierung', () => {
  const opts = { width: 84, height: 52, seed: 7, players: 6 };

  it('ist deterministisch', () => {
    const a = generateWorld(opts);
    const b = generateWorld(opts);
    expect(a.map.terrain).toEqual(b.map.terrain);
    expect(a.map.river).toEqual(b.map.river);
    expect(a.map.resource).toEqual(b.map.resource);
    expect(a.starts).toEqual(b.starts);
  });

  it('trifft den Landanteil ungefähr', () => {
    const m = generateMap({ width: 84, height: 52, seed: 7, seaLevel: 'normal' });
    const land = Array.from(m.terrain).filter((t) => !isWater(t)).length;
    expect(land / m.terrain.length).toBeGreaterThan(0.33);
    expect(land / m.terrain.length).toBeLessThan(0.39);
  });

  it('Flüsse liegen nur zwischen Landfeldern und sind beidseitig sichtbar', () => {
    const { map } = generateWorld(opts);
    let edges = 0;
    for (let i = 0; i < map.terrain.length; i++) {
      for (let d = 0; d < 6; d++) {
        if (!hasRiver(map, i, d)) continue;
        edges++;
        const n = neighborOf(map, i, d);
        expect(isWater(map.terrain[i])).toBe(false);
        expect(isWater(map.terrain[n])).toBe(false);
        expect(hasRiver(map, n, (d + 3) % 6)).toBe(true);
      }
    }
    expect(edges).toBeGreaterThan(20);
  });

  it('Ressourcen passen zum Gelände', () => {
    const { map } = generateWorld(opts);
    let count = 0;
    for (let i = 0; i < map.terrain.length; i++) {
      const res = RESOURCES[map.resource[i]];
      if (!res) continue;
      count++;
      expect(resourceFits(res, map.terrain[i], map.relief[i], map.feature[i])).toBe(true);
    }
    expect(count).toBeGreaterThan(50);
  });

  it('liefert Startpositionen an Land mit Abstand', () => {
    for (const script of ['continents', 'pangaea', 'archipelago'] as const) {
      const { map, starts } = generateWorld({ ...opts, script });
      expect(starts).toHaveLength(6);
      for (const s of starts) {
        expect(isWater(map.terrain[s])).toBe(false);
        expect(map.terrain[s]).not.toBe(Terrain.Snow);
      }
      for (let a = 0; a < starts.length; a++) {
        for (let b = a + 1; b < starts.length; b++) {
          expect(tileDistance(map, starts[a], starts[b])).toBeGreaterThanOrEqual(4);
        }
      }
    }
  });

  it('Schwemmland liegt am Fluss', () => {
    const { map } = generateWorld({ ...opts, seed: 99, climate: 'warm' });
    for (let i = 0; i < map.feature.length; i++) {
      if (map.feature[i] === 4) expect(touchesRiver(map, i)).toBe(true);
    }
  });

  it('Flüsse fließen nie bergauf (Ebene < Hügel < Gebirge, Wasser am tiefsten)', () => {
    for (const script of ['continents', 'pangaea', 'archipelago'] as const) {
      for (const seed of [3, 11, 42]) {
        const { map, rivers } = generateWorld({ ...opts, seed, script });
        const lvl = (t: number) => (isWater(map.terrain[t]) ? -1 : map.relief[t] === Relief.Mountain ? 2 : map.relief[t] === Relief.Hill ? 1 : 0);
        const vh = (ts: number[]) => ts.reduce((a, t) => a + lvl(t), 0) / ts.length;
        expect(rivers!.length).toBeGreaterThan(0);
        for (const course of rivers!) {
          for (let k = 1; k < course.length; k++) expect(vh(course[k])).toBeLessThanOrEqual(vh(course[k - 1]) + 1e-9);
        }
      }
    }
  });

  it('Gebirge bilden Ketten (Plattentektonik) und behalten ihre Flächenanteile', () => {
    let mountains = 0;
    let inChains = 0;
    let land = 0;
    let hills = 0;
    for (const seed of [3, 11, 42, 77]) {
      const { map } = generateWorld({ ...opts, seed });
      const n = map.terrain.length;
      const isM = (i: number) => !isWater(map.terrain[i]) && map.relief[i] === Relief.Mountain;
      const comp = new Int32Array(n).fill(-1);
      const sizes: number[] = [];
      for (let i = 0; i < n; i++) {
        if (!isWater(map.terrain[i])) {
          land++;
          if (map.relief[i] === Relief.Hill) hills++;
        }
        if (!isM(i) || comp[i] >= 0) continue;
        const id = sizes.length;
        let size = 0;
        const q = [i];
        comp[i] = id;
        while (q.length) {
          const t = q.pop()!;
          size++;
          for (let d = 0; d < 6; d++) {
            const nb = neighborOf(map, t, d);
            if (nb >= 0 && isM(nb) && comp[nb] < 0) {
              comp[nb] = id;
              q.push(nb);
            }
          }
        }
        sizes.push(size);
      }
      for (let i = 0; i < n; i++) {
        if (!isM(i)) continue;
        mountains++;
        if (sizes[comp[i]] >= 6) inChains++;
      }
    }
    expect(inChains / mountains).toBeGreaterThan(0.75); // früher (nur Rauschen) etwa 40 %
    expect(mountains / land).toBeGreaterThan(0.06);
    expect(mountains / land).toBeLessThan(0.1);
    expect(hills / land).toBeGreaterThan(0.16);
    expect(hills / land).toBeLessThan(0.24);
  });
});

