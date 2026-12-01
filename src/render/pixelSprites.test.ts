import { describe, expect, it } from 'vitest';
import { UNIT_TYPES } from '../sim/rules/units';
import { PIXEL_FEET_ROW, PIXEL_PALETTE, PIXEL_SIZE, PIXEL_SPRITES, pixelColor, teamValue } from './pixelSprites';

const entries = Object.entries(PIXEL_SPRITES);

describe('Pixelfiguren', () => {
  it('jeder Einheitentyp hat eine eigene Figur', () => {
    expect(UNIT_TYPES.filter((t) => !PIXEL_SPRITES[t.key]).map((t) => t.key)).toEqual([]);
  });

  it('Raster sind 32×32, nutzen nur Palettenfarben und haben eine passende Schattenebene', () => {
    for (const [key, { rows, shade }] of entries) {
      expect(rows.length, key).toBe(PIXEL_SIZE);
      expect(shade.length, key).toBe(PIXEL_SIZE);
      rows.forEach((row, y) => {
        expect(row.length, key).toBe(PIXEL_SIZE);
        expect(shade[y].length, key).toBe(PIXEL_SIZE);
        for (const ch of row) expect(ch === '.' || ch in PIXEL_PALETTE, `${key}: ${ch}`).toBe(true);
        for (let x = 0; x < row.length; x++) if (row[x] === '.') expect(shade[y][x], key).toBe('.');
      });
    }
  });

  it('jede Figur zeigt die Spielerfarbe', () => {
    expect(entries.filter(([, s]) => !s.rows.join('').includes('t')).map(([k]) => k)).toEqual([]);
  });

  it('keine zwei Einheiten sehen gleich aus', () => {
    const seen = new Map<string, string>();
    for (const [key, { rows }] of entries) {
      const sig = rows.join('\n');
      expect(seen.get(sig), `${key} gleicht ${seen.get(sig)}`).toBeUndefined();
      seen.set(sig, key);
    }
  });

  it('Rand bleibt frei bzw. ist Kontur (nichts wird abgeschnitten)', () => {
    const cut = entries
      .filter(([, { rows }]) => /[^.k]/.test(rows[0] + rows[PIXEL_SIZE - 1] + rows.map((r) => r[0] + r[PIXEL_SIZE - 1]).join('')))
      .map(([key]) => key);
    expect(cut).toEqual([]);
  });

  it('Landeinheiten stehen auf der Fußzeile', () => {
    const floating = UNIT_TYPES.filter((t) => !t.naval && !t.air)
      .filter((t) => !/[^.k]/.test(PIXEL_SPRITES[t.key].rows[PIXEL_FEET_ROW]))
      .map((t) => t.key);
    expect(floating).toEqual([]);
  });

  it('Spielerfarbe wird mit Licht und Schatten eingefärbt', () => {
    expect(pixelColor('t', 0xff8000)).toBe(pixelColor('t', 0xff8000, '.'));
    expect(teamValue('t', '+')!).toBeGreaterThan(teamValue('t', '.')!);
    expect(teamValue('t', '-')!).toBeLessThan(teamValue('t', '.')!);
    expect(teamValue('T', '.')!).toBeLessThan(teamValue('t', '.')!);
    expect(teamValue('m', '.')).toBeUndefined();
    expect(pixelColor('.', 0xff8000)).toBeNull();
  });
});
