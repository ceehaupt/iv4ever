import { describe, expect, it } from 'vitest';
import { UNIT_TYPES } from '../sim/rules/units';
import { lowPolyMesh, VERTEX_FLOATS } from './figures3d';
import { FIGURE_KEYS, unitFigure } from './unitFigures';

describe('3D-Figuren', () => {
  it('jede Einheit hat ein eigenes Modell', () => {
    for (const t of UNIT_TYPES) expect(FIGURE_KEYS, t.key).toContain(t.key);
  });

  it('jede Figur ergibt ein Low-Poly-Netz', () => {
    for (const t of UNIT_TYPES) {
      const f = unitFigure(t.key);
      const m = lowPolyMesh(f);
      expect(m.vertices, t.key).toBeGreaterThan(0);
      expect(m.data.length).toBe(m.vertices * VERTEX_FLOATS);
      expect(m.data.every(Number.isFinite), t.key).toBe(true);
    }
  });

  it('Figuren passen in den Bildausschnitt (waagerecht ≤ 24, Höhe ≤ 44 Einheiten)', () => {
    for (const t of UNIT_TYPES) {
      const d = lowPolyMesh(unitFigure(t.key)).data;
      for (let i = 0; i < d.length; i += VERTEX_FLOATS) {
        expect(Math.hypot(d[i], d[i + 2]), t.key).toBeLessThanOrEqual(24);
        expect(d[i + 1], t.key).toBeLessThanOrEqual(44);
      }
    }
  });

  it('Spielerfarbe ist bei jeder Figur markiert', () => {
    for (const t of UNIT_TYPES) {
      const d = lowPolyMesh(unitFigure(t.key)).data;
      let team = 0;
      for (let i = 6; i < d.length; i += VERTEX_FLOATS) if (d[i] > 0) team++;
      expect(team, t.key).toBeGreaterThan(0);
    }
  });
});
