import { describe, expect, it } from 'vitest';
import { UNIT_TYPES } from '../sim/rules/units';
import { rigFigure, sampleFigureRig, MAX_FIGURE_BONES } from './figureRig';
import { unitFigure } from './unitFigures';
import { blockyUnitFigure } from './blockyUnitFigures';
import { VERTEX_FLOATS } from './figures3d';

describe('live figure rigs', () => {
  it('every unit fits the GPU bone budget and retains skin and faction-color materials', () => {
    for (const unit of UNIT_TYPES) {
      const rig = rigFigure(unitFigure(unit.key, { people: 'Japanese', era: 5 }));
      expect(rig.boneCount, unit.key).toBeLessThanOrEqual(MAX_FIGURE_BONES);
      expect(rig.data.every(Number.isFinite), unit.key).toBe(true);
      expect(rig.bones.every((b) => b >= 0 && b < rig.boneCount), unit.key).toBe(true);
      expect(rig.data.length).toBe(rig.bones.length * VERTEX_FLOATS);
      for (const clip of Object.values(rig.clips)) expect(clip.every((m) => m.every(Number.isFinite)), unit.key).toBe(true);
    }
  });
  it('interpolates sub-frame walking transforms without replacing geometry, with a continuous loop', () => {
    const rig = rigFigure(unitFigure('spearman', { people: 'Romans' }));
    const a = new Float32Array(MAX_FIGURE_BONES * 16), b = a.slice(), c = a.slice();
    sampleFigureRig(rig, 'move', 0.1, a);
    sampleFigureRig(rig, 'move', 0.101, b);
    expect(a).not.toEqual(b);
    sampleFigureRig(rig, 'move', 1.1, c);
    expect(Array.from(c).every((v, i) => Math.abs(v - a[i]) < 0.00001)).toBe(true);
    expect(rig.data.filter((_, i) => i % VERTEX_FLOATS === 6 && rig.data[i] > 0).length).toBeGreaterThan(100);
    expect(rig.data.filter((_, i) => i % VERTEX_FLOATS === 10 && rig.data[i] === 1).length).toBeGreaterThan(100);
  });
  it('keeps classic models independent and much lighter than detailed figures', () => {
    const detailed = unitFigure('spearman'), classic = blockyUnitFigure('spearman');
    expect(classic.classic).toBe(true);
    expect(detailed.classic).not.toBe(true);
    expect(classic.parts.length).toBeLessThan(detailed.parts.length);
  });
  it('preserves bone lengths between keyframes and blends a walk back to a standing pose', () => {
    const rig = rigFigure(unitFigure('worker', { people: 'Romans' }));
    const palette = new Float32Array(MAX_FIGURE_BONES * 16);
    for (const weight of [0, 0.35, 1]) for (const phase of [0.031, 0.27, 0.68, 0.999]) {
      sampleFigureRig(rig, 'move', phase, palette, weight);
      for (let bone = 0; bone < rig.boneCount; bone++) {
        const m = bone * 16;
        for (let axis = 0; axis < 3; axis++) {
          const at = m + axis * 4;
          expect(Math.hypot(palette[at], palette[at + 1], palette[at + 2])).toBeCloseTo(1, 5);
        }
        expect(palette[m] * palette[m + 4] + palette[m + 1] * palette[m + 5] + palette[m + 2] * palette[m + 6]).toBeCloseTo(0, 5);
        if (weight === 0) {
          const rest = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
          rest.forEach((v, i) => expect(palette[m + i]).toBeCloseTo(v, 7));
        }
      }
    }
  });
});
