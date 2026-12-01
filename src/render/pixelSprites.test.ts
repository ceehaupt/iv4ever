import { describe, expect, it } from 'vitest';
import { UNIT_TYPES } from '../sim/rules/units';
import { PIXEL_PALETTE, PIXEL_SIZE, PIXEL_SPRITES, pixelColor } from './pixelSprites';

describe('Pixelfiguren', () => {
  it('jeder Einheitentyp hat eine eigene Figur', () => {
    for (const t of UNIT_TYPES) expect(PIXEL_SPRITES[t.key], t.key).toBeDefined();
  });

  it('Raster sind 24×24 und nutzen nur Palettenfarben', () => {
    for (const [key, rows] of Object.entries(PIXEL_SPRITES)) {
      expect(rows.length, key).toBe(PIXEL_SIZE);
      for (const row of rows) {
        expect(row.length, key).toBe(PIXEL_SIZE);
        for (const ch of row) expect(ch === '.' || ch in PIXEL_PALETTE, `${key}: ${ch}`).toBe(true);
      }
    }
  });

  it('jede Figur zeigt die Spielerfarbe', () => {
    for (const [key, rows] of Object.entries(PIXEL_SPRITES)) expect(rows.join('').includes('t'), key).toBe(true);
  });

  it('keine zwei Einheiten sehen gleich aus', () => {
    const seen = new Map<string, string>();
    for (const [key, rows] of Object.entries(PIXEL_SPRITES)) {
      const sig = rows.join('\n');
      expect(seen.get(sig), `${key} gleicht ${seen.get(sig)}`).toBeUndefined();
      seen.set(sig, key);
    }
  });

  it('Rand bleibt frei bzw. ist Kontur (nichts wird abgeschnitten)', () => {
    const cut = Object.entries(PIXEL_SPRITES)
      .filter(([, rows]) => /[^.k]/.test(rows[0] + rows[PIXEL_SIZE - 1] + rows.map((r) => r[0] + r[PIXEL_SIZE - 1]).join('')))
      .map(([key]) => key);
    expect(cut).toEqual([]);
  });

  it('Spielerfarbe wird hell und dunkel eingefärbt', () => {
    expect(pixelColor('t', 0xff8000)).toBe('#ff8000');
    expect(pixelColor('T', 0xff8000)).toBe('#9e4f00');
    expect(pixelColor('.', 0xff8000)).toBeNull();
  });
});
