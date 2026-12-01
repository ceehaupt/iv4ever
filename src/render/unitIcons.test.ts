import { describe, expect, it } from 'vitest';
import { UNIT_TYPES } from '../sim/rules/units';
import { unitGlyph } from './unitIcons';

describe('Einheitensymbole (Plaketten)', () => {
  it('jede Einheit hat ein hinterlegtes Symbol', () => {
    expect(UNIT_TYPES.filter((t) => !unitGlyph(t.key)).map((t) => t.key)).toEqual([]);
  });

  it('Spezialeinheiten haben ein eigenes Symbol, das sich von dem der ersetzten Einheit unterscheidet', () => {
    const special = UNIT_TYPES.filter((t) => t.replaces !== undefined);
    expect(special.filter((t) => unitGlyph(t.key) === unitGlyph(UNIT_TYPES[t.replaces!].key)).map((t) => t.key)).toEqual([]);
    const glyphs = special.map((t) => unitGlyph(t.key));
    expect(new Set(glyphs).size).toBe(glyphs.length);
  });
});
