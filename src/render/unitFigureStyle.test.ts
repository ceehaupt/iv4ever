import { describe, expect, it } from 'vitest';
import type { CityView, PlayerView, ResearchView } from '../protocol';
import { PERSONAS } from '../sim/rules/leaders';
import { TechId } from '../sim/rules/techs';
import { UNIT_TYPES } from '../sim/rules/units';
import { FIGURE_PALETTE } from './figurePalette';
import { lowPolyMesh, VERTEX_FLOATS } from './figures3d';
import { unitFigure } from './unitFigures';
import { figureStyle, UNIT_CULTURES, visibleFigureStyles } from './unitFigureStyle';

describe('unit cultures and periods', () => {
  it('every playable civilization has an explicit visual direction', () => {
    expect(Object.keys(UNIT_CULTURES).sort()).toEqual(PERSONAS.map((p) => p.people).sort());
    const models = PERSONAS.map((p) => JSON.stringify(unitFigure('spearman', { people: p.people }).parts));
    expect(new Set(models).size).toBe(PERSONAS.length);
  });

  it('keeps equipment periods and cache identities stable while civilian and modern outfits evolve', () => {
    const ancient = { people: 'Romans', era: 0 }, modern = { people: 'Romans', era: 5 };
    expect(unitFigure('spearman', ancient)).toBe(unitFigure('spearman', modern));
    expect(unitFigure('worker', ancient)).not.toBe(unitFigure('worker', modern));
    expect(unitFigure('infantry', { ...modern, era: 4 })).not.toBe(unitFigure('infantry', modern));
    expect(unitFigure('worker', { ...modern, era: 99 })).toBe(unitFigure('worker', modern));
    expect(figureStyle('worker', { people: 'missing', era: Number.NaN })).toEqual({ people: '', era: 0 });
    expect(unitFigure('missing')).toBe(unitFigure('warrior'));
  });

  it('uses only own research and already visible city eras; raiders and unknown factions use the generic model', () => {
    const players = [
      { id: 0, slot: 0 }, { id: 1, slot: 8 }, { id: 2, slot: 2, unknown: true }, { id: 3, slot: 0, barbarian: true },
    ] as PlayerView[];
    const cities = [{ owner: 1, era: 2 }, { owner: 1, era: 1 }] as CityView[];
    const styles = visibleFigureStyles(players, cities, 0, { known: [TechId.Computers] } as ResearchView);
    expect(styles.get(0)).toEqual({ people: 'Romans', era: 5 });
    expect(styles.get(1)).toEqual({ people: 'Japanese', era: 2 });
    expect(styles.get(2)?.people).toBeUndefined();
    expect(styles.get(3)?.people).toBeUndefined();
  });

  it('all faction/period variants have valid materials, finite unit normals, player markings and safe sprite bounds', () => {
    const seen = new Set<string>();
    for (const people of Object.keys(UNIT_CULTURES)) for (const era of [0, 1, 2, 3, 4, 5]) for (const type of UNIT_TYPES) {
      const fig = unitFigure(type.key, { people, era });
      if (seen.has(fig.key)) continue;
      seen.add(fig.key);
      expect(fig.parts.every((p) => FIGURE_PALETTE[p.color]), fig.key).toBe(true);
      const { data } = lowPolyMesh(fig);
      let valid = true, team = false;
      for (let i = 0; i < data.length; i += VERTEX_FLOATS) {
        const n = Math.hypot(data[i + 7], data[i + 8], data[i + 9]);
        if (Math.hypot(data[i], data[i + 2]) > 24.001 || data[i + 1] > 44 || Math.abs(n - 1) > 0.0001) valid = false;
        if (data[i + 6] > 0) team = true;
      }
      expect(data.every(Number.isFinite) && valid, fig.key).toBe(true);
      expect(team, fig.key).toBe(true);
    }
  }, 30_000);
});
