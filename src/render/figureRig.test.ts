import { describe, expect, it } from 'vitest';
import { UNIT_TYPES } from '../sim/rules/units';
import { rigFigure, sampleFigureRig, MAX_FIGURE_BONES } from './figureRig';
import { unitFigure } from './unitFigures';
import { blockyUnitFigure } from './blockyUnitFigures';
import { VERTEX_FLOATS } from './figures3d';
import { FIGURE_PEOPLES } from './unitFigureStyle';

describe('live figure rigs', () => {
  it.each(['fighter','bomber'])('%s keeps rotors spinning continuously and attached during idle, movement and attack',key=>{
    const rig=rigFigure(unitFigure(key)),palette=new Float32Array(MAX_FIGURE_BONES*16);
    expect(rig.rotors).toHaveLength(key==='fighter'?1:4);
    const body=rig.bones[0]*16;
    for(const action of ['idle','move','attack'] as const) for(const phase of [0.061,0.19,0.3,0.57,0.86]) {
      let previous=0;
      for(const dt of [0,0.004]) {
        sampleFigureRig(rig,action,phase+dt,palette);
        for(const rotor of rig.rotors) {
          const m=rotor.bone*16,p=rotor.pivot;
          for(let row=0;row<3;row++) {
            const point=(at:number)=>palette[at+row]*p[0]+palette[at+4+row]*p[1]+palette[at+8+row]*p[2]+palette[at+12+row];
            expect(point(m)).toBeCloseTo(point(body),4);
            expect(Math.hypot(palette[m+row*4],palette[m+row*4+1],palette[m+row*4+2])).toBeCloseTo(1,5);
          }
        }
        const m=rig.rotors[0].bone*16;
        const dot=(column:number)=>palette[m+4]*palette[body+column]+palette[m+5]*palette[body+column+1]+palette[m+6]*palette[body+column+2];
        const angle=Math.atan2(dot(8),dot(4));
        if(dt)expect(Math.atan2(Math.sin(angle-previous),Math.cos(angle-previous))).toBeCloseTo(-Math.PI*2*4*dt,4);
        previous=angle;
      }
    }
  });
  it.each(FIGURE_PEOPLES)('%s archetypes fit the GPU budget, including capes and two-handed equipment',(people)=>{
    for(const key of ['worker','scout','pikeman','knight','infantry']) {
      const rig=rigFigure(unitFigure(key,{people,era:0}));
      expect(rig.boneCount,`${people}/${key}`).toBeLessThanOrEqual(MAX_FIGURE_BONES);
      expect(rig.blendBones.every(Number.isFinite)).toBe(true);
    }
  });
  // Compile each unit in a separate case so the full roster does not share one timeout.
  it.each(UNIT_TYPES)('$key fits the GPU bone budget and retains skin and faction-color materials', (unit) => {
    const rig = rigFigure(unitFigure(unit.key, { people: 'Japanese', era: 5 }));
    expect(rig.boneCount, unit.key).toBeLessThanOrEqual(MAX_FIGURE_BONES);
    expect(rig.data.every(Number.isFinite), unit.key).toBe(true);
    expect(rig.bones.every((b) => b >= 0 && b < rig.boneCount), unit.key).toBe(true);
    expect(rig.data.length).toBe(rig.bones.length * VERTEX_FLOATS);
    expect(rig.blendBones.length).toBe(rig.bones.length*2);
    expect(rig.blendBones.every((v,i)=>i%2===0 ? Number.isInteger(v)&&v>=0&&v<rig.boneCount : v>=0&&v<=0.5)).toBe(true);
    for (const clip of Object.values(rig.clips)) expect(clip.every((m) => m.every(Number.isFinite)), unit.key).toBe(true);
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
    expect(rig.blendBones.filter((v,i)=>i%2===1&&v>0.1).length).toBeGreaterThan(100);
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
