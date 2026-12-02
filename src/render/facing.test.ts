import { describe, expect, it } from 'vitest';
import { neighborOf, tileAt } from '../sim/hex';
import { facingBetween } from './facing';

const grid = { width: 20, height: 12, wrapX: true };

describe('Blickrichtung beim Ziehen', () => {
  it('die sechs Nachbarn ergeben sechs verschiedene Richtungen (gerade und ungerade Zeilen)', () => {
    for (const r of [4, 5]) {
      const from = tileAt(grid, 7, r);
      const seen = new Set([0, 1, 2, 3, 4, 5].map((d) => facingBetween(grid, from, neighborOf(grid, from, d))));
      expect(seen.size).toBe(6);
    }
  });

  it('Osten und Westen', () => {
    expect(facingBetween(grid, tileAt(grid, 7, 4), tileAt(grid, 8, 4))).toBe(0);
    expect(facingBetween(grid, tileAt(grid, 7, 4), tileAt(grid, 6, 4))).toBe(3);
  });

  it('über die Umrundung hinweg', () => {
    expect(facingBetween(grid, tileAt(grid, 0, 4), tileAt(grid, 19, 4))).toBe(3);
    expect(facingBetween(grid, tileAt(grid, 19, 4), tileAt(grid, 0, 4))).toBe(0);
  });
});
