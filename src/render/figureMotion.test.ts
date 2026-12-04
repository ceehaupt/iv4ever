import { describe, expect, it } from 'vitest';
import { jointed, moved, scaled } from './figures3d';
import { box } from './figures3d';
import { actionFigure, actionFrames, legPose, MOTION_FRAMES, movingFigure, travelFraction, WALK_HALF_STRIDE, walkPelvisHeight } from './figureMotion';
import { unitFigure } from './unitFigures';
import { lowPolyMesh, VERTEX_FLOATS } from './figures3d';

describe('figure movement', () => {
  it('articulates legs around their hips in opposition and loops without mutating the standing figure', () => {
    const fig = unitFigure('spearman', { people: 'Romans' });
    const before = JSON.stringify(fig);
    const a = movingFigure(fig, 2), b = movingFigure(fig, 6);
    const left = fig.parts.findIndex((p) => p.joint?.kind === 'leg' && p.joint.side === -1);
    const right = fig.parts.findIndex((p) => p.joint?.kind === 'leg' && p.joint.side === 1);
    const leftStride = a.parts[left].pos[0] - b.parts[left].pos[0];
    const rightStride = a.parts[right].pos[0] - b.parts[right].pos[0];
    expect(Math.abs(leftStride)).toBeGreaterThan(1);
    expect(leftStride * rightStride).toBeLessThan(0);
    expect(movingFigure(fig, 1).parts).toEqual(movingFigure(fig, MOTION_FRAMES + 1).parts);
    expect(JSON.stringify(fig)).toBe(before);
  });

  it('moves and scales articulation pivots together with the model', () => {
    const parts = jointed([box('m', [1, 2, 3], [1, 1, 1])], 'leg', 1, [0, 5, 0]);
    expect(moved(parts, [2, 3, 4])[0].joint?.pivot).toEqual([2, 8, 4]);
    expect(scaled(parts, 2, [1, 1, 1])[0].joint?.pivot).toEqual([1, 11, 1]);
  });

  it('plants feet during stance, lifts them during swing, and keeps both leg bones at their original length', () => {
    const fig = unitFigure('spearman', { people: 'Romans' });
    const leg = fig.parts.find((p) => p.joint?.segment === 'upper' && p.joint.side === 1)!.joint!;
    const length = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const upper = length(leg.pivot, leg.knee!), lower = length(leg.knee!, leg.ankle!);
    for (let frame = 0; frame < MOTION_FRAMES; frame++) {
      const bounce = walkPelvisHeight(frame / MOTION_FRAMES * Math.PI * 2);
      const pose = legPose(leg, frame / MOTION_FRAMES * Math.PI * 2, bounce);
      expect(length(leg.pivot, pose.joint)).toBeCloseTo(upper, 4);
      expect(length(pose.joint, pose.ankle)).toBeCloseTo(lower, 2);
      if (frame / MOTION_FRAMES < 0.6) {
        const contactX = pose.pitch >= 0 ? -0.85 : 2.05;
        expect(pose.ankle[1] + bounce + contactX * Math.sin(pose.pitch) - 1.37 * Math.cos(pose.pitch)).toBeCloseTo(0.03, 5);
      }
    }
    expect(legPose(leg, 0.8 * Math.PI * 2, 0).ankle[1]).toBeGreaterThan(leg.ankle![1] + 0.7);
    const forward = legPose(leg, 0.15 * Math.PI * 2, -1.15).ankle[0];
    const back = legPose(leg, 0.3 * Math.PI * 2, -1.15).ankle[0];
    expect(forward - back).toBeCloseTo(2 * WALK_HALF_STRIDE * 0.15 / 0.6, 4);
  });

  it('walks with an upright pelvis and preserves each animal knee pole', () => {
    for(let i=0;i<24;i++) expect(walkPelvisHeight(i/24*Math.PI*2)).toBeGreaterThanOrEqual(-0.61);
    for(const key of ['horseman','merchant','war_elephant']) {
      const fig=unitFigure(key);
      for(const p of fig.parts.filter(p=>p.joint?.segment==='upper' && p.joint.gaitOffset!==undefined)) {
        const j=p.joint!,pose=legPose(j,0.8,-0.5);
        const cross=(k:readonly number[],a:readonly number[]) => (k[0]-j.pivot[0])*(a[1]-j.pivot[1])-(k[1]-j.pivot[1])*(a[0]-j.pivot[0]);
        expect(Math.sign(cross(pose.joint,pose.ankle))).toBe(Math.sign(cross(j.knee!,j.ankle!)));
      }
    }
  });

  it('starts and stops smoothly, stays monotonic and does not pause at intermediate tiles', () => {
    expect(travelFraction(0)).toBe(0);
    expect(travelFraction(1)).toBe(1);
    let previous = 0;
    for (let i = 1; i <= 100; i++) {
      const next = travelFraction(i / 100);
      expect(next).toBeGreaterThan(previous); previous = next;
    }
    expect(travelFraction(0.01)).toBeLessThan(0.001);
    expect(1 - travelFraction(0.99)).toBeLessThan(0.001);
    expect(travelFraction(0.51) - travelFraction(0.5)).toBeGreaterThan(0.01);
  });

  it('breathing and attacks are distinct, finite poses; an attack returns to its starting pose', () => {
    const fig = unitFigure('swordsman', { people: 'Romans' });
    for (const action of ['idle', 'attack'] as const) {
      const count = actionFrames(action);
      expect(actionFigure(fig, Math.floor(count / 2), action).parts).not.toEqual(actionFigure(fig, 1, action).parts);
      for (let frame = 0; frame < count; frame++) expect(lowPolyMesh(actionFigure(fig, frame, action)).data.every(Number.isFinite)).toBe(true);
    }
    const first = actionFigure(fig, 0, 'attack'), last = actionFigure(fig, actionFrames('attack') - 1, 'attack');
    first.parts.forEach((p, i) => p.pos.forEach((n, k) => expect(last.parts[i].pos[k]).toBeCloseTo(n, 6)));
  });

  it.each(['worker', 'spearman', 'pikeman', 'knight', 'horse_archer', 'war_elephant', 'merchant', 'cannon', 'tank', 'galley', 'fighter', 'bomber'])('%s produces distinct, finite movement frames inside the sprite envelope', (key) => {
      const fig = unitFigure(key, { people: 'Japanese', era: 5 });
      const signatures = new Set<string>();
      for (let frame = 0; frame < MOTION_FRAMES; frame++) {
        const pose = movingFigure(fig, frame);
        signatures.add(JSON.stringify(pose.parts));
        const { data } = lowPolyMesh(pose);
        let safe = data.every(Number.isFinite);
        for (let i = 0; i < data.length; i += VERTEX_FLOATS) {
          if (Math.hypot(data[i], data[i + 2]) > 24 || data[i + 1] > 44) safe = false;
        }
        expect(safe, `${key}/${frame}`).toBe(true);
      }
      expect(signatures.size, key).toBeGreaterThan(1);
  });
});
