import { describe, expect, it } from 'vitest';
import { UNIT_TYPES } from '../sim/rules/units';
import { unitGlyph } from './unitIcons';

describe('unit symbols (badges)', () => {
  it('every unit has a stored symbol', () => {
    expect(UNIT_TYPES.filter((t) => !unitGlyph(t.key)).map((t) => t.key)).toEqual([]);
  });

  it('unique units have their own symbol that differs from the replaced unit\'s', () => {
    const special = UNIT_TYPES.filter((t) => t.replaces !== undefined);
    expect(special.filter((t) => unitGlyph(t.key) === unitGlyph(UNIT_TYPES[t.replaces!].key)).map((t) => t.key)).toEqual([]);
    const glyphs = special.map((t) => unitGlyph(t.key));
    expect(new Set(glyphs).size).toBe(glyphs.length);
  });
});
