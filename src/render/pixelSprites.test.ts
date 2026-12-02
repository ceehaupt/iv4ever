import { describe, expect, it } from 'vitest';
import { UNIT_TYPES } from '../sim/rules/units';
import { PIXEL_FEET_ROW, PIXEL_PALETTE, PIXEL_SIZE, PIXEL_SPRITES, pixelColor, teamValue } from './pixelSprites';

const entries = Object.entries(PIXEL_SPRITES);

describe('pixel figures', () => {
  it('every unit type has its own figure', () => {
    expect(UNIT_TYPES.filter((t) => !PIXEL_SPRITES[t.key]).map((t) => t.key)).toEqual([]);
  });

  it('grids are 32×32, use only palette colors and have a matching shadow layer', () => {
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

  it('every figure shows the player color', () => {
    expect(entries.filter(([, s]) => !s.rows.join('').includes('t')).map(([k]) => k)).toEqual([]);
  });

  it('no two units look alike', () => {
    const seen = new Map<string, string>();
    for (const [key, { rows }] of entries) {
      const sig = rows.join('\n');
      expect(seen.get(sig), `${key} equals ${seen.get(sig)}`).toBeUndefined();
      seen.set(sig, key);
    }
  });

  it('the border stays empty or is outline (nothing gets cut off)', () => {
    const cut = entries
      .filter(([, { rows }]) => /[^.k]/.test(rows[0] + rows[PIXEL_SIZE - 1] + rows.map((r) => r[0] + r[PIXEL_SIZE - 1]).join('')))
      .map(([key]) => key);
    expect(cut).toEqual([]);
  });

  it('land units stand on the footer row', () => {
    const floating = UNIT_TYPES.filter((t) => !t.naval && !t.air)
      .filter((t) => !/[^.k]/.test(PIXEL_SPRITES[t.key].rows[PIXEL_FEET_ROW]))
      .map((t) => t.key);
    expect(floating).toEqual([]);
  });

  it('the player color is tinted with light and shadow', () => {
    expect(pixelColor('t', 0xff8000)).toBe(pixelColor('t', 0xff8000, '.'));
    expect(teamValue('t', '+')!).toBeGreaterThan(teamValue('t', '.')!);
    expect(teamValue('t', '-')!).toBeLessThan(teamValue('t', '.')!);
    expect(teamValue('T', '.')!).toBeLessThan(teamValue('t', '.')!);
    expect(teamValue('m', '.')).toBeUndefined();
    expect(pixelColor('.', 0xff8000)).toBeNull();
  });
});
