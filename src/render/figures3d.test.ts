import { describe, expect, it } from 'vitest';
import { UNIT_TYPES } from '../sim/rules/units';
import { lowPolyMesh, VERTEX_FLOATS } from './figures3d';
import { FIGURE_KEYS, unitFigure } from './unitFigures';

describe('3D figures', () => {
  it('every unit has its own model', () => {
    for (const t of UNIT_TYPES) expect(FIGURE_KEYS, t.key).toContain(t.key);
  });

  it('every figure yields a low-poly mesh', () => {
    for (const t of UNIT_TYPES) {
      const f = unitFigure(t.key);
      const m = lowPolyMesh(f);
      expect(m.vertices, t.key).toBeGreaterThan(0);
      expect(m.data.length).toBe(m.vertices * VERTEX_FLOATS);
      expect(m.data.every(Number.isFinite), t.key).toBe(true);
    }
  });

  it('figures fit into the frame (horizontal ≤ 24, height ≤ 44 units)', () => {
    for (const t of UNIT_TYPES) {
      const d = lowPolyMesh(unitFigure(t.key)).data;
      let radius = 0, height = -Infinity;
      for (let i = 0; i < d.length; i += VERTEX_FLOATS) {
        radius = Math.max(radius, Math.hypot(d[i], d[i + 2]));
        height = Math.max(height, d[i + 1]);
      }
      expect(radius, t.key).toBeLessThanOrEqual(24);
      expect(height, t.key).toBeLessThanOrEqual(44);
    }
  });

  it('player color is marked on every figure', () => {
    for (const t of UNIT_TYPES) {
      const d = lowPolyMesh(unitFigure(t.key)).data;
      let team = 0;
      for (let i = 6; i < d.length; i += VERTEX_FLOATS) if (d[i] > 0) team++;
      expect(team, t.key).toBeGreaterThan(0);
    }
  });
});
