import { describe, expect, it } from 'vitest';
import { BARBARIAN_COLOR, COLORBLIND_COLORS, contrastRatio, DARK_INK, inkColor, inkOn, LIGHT_INK, PLAYER_COLORS } from './palette';

describe('ink on player colors (accessibility)', () => {
  it('light on dark colors, dark on light ones', () => {
    expect(inkOn(0x101010)).toBe('light');
    expect(inkOn(0xf5e663)).toBe('dark'); // yellow
    expect(inkOn(0xffffff)).toBe('dark');
    expect(inkColor(0x000000)).toBe(LIGHT_INK);
    expect(inkColor(0xffffff)).toBe(DARK_INK);
  });

  it('every player color gets an ink with at least 4.5:1 contrast', () => {
    for (const c of [...PLAYER_COLORS, ...COLORBLIND_COLORS, BARBARIAN_COLOR]) {
      expect(contrastRatio(c, inkColor(c)), `color #${c.toString(16)}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});
