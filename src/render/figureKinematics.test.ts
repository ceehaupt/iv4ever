import { describe,expect,it } from 'vitest';
import { armPose,workStroke } from './figureKinematics';
import { unitFigure } from './unitFigures';
import { actionFigure,actionFrames } from './figureMotion';
import { moved,scaled } from './figures3d';

const distance=(a:readonly number[],b:readonly number[])=>Math.hypot(...a.map((v,i)=>v-b[i]));
describe('anatomical animation',()=>{
  it('bends elbows without stretching either arm bone, including held tools and two-handed weapons',()=>{
    for(const key of ['worker','spearman','infantry','samurai']) {
      const figure=unitFigure(key,{people:'Japanese',era:5});
      const arms=figure.parts.filter(p=>p.joint?.kind==='arm' && p.joint.segment==='upper');
      expect(arms.length).toBeGreaterThan(0);
      for(const part of arms) for(const action of ['move','idle','work','attack'] as const) for(let frame=0;frame<24;frame++) {
        const joint=part.joint!,pose=armPose(joint,frame/24*Math.PI*2,action,key==='infantry');
        expect(distance(joint.pivot,pose.elbow)).toBeCloseTo(distance(joint.pivot,joint.elbow!),5);
        expect(distance(pose.elbow,pose.hand)).toBeCloseTo(distance(joint.elbow!,joint.hand!),5);
      }
    }
  });
  it('keeps held hands steady while the free hand swings, and transforms wrist/elbow attachment points with the model',()=>{
    const figure=unitFigure('worker',{people:'Romans'});
    const held=figure.parts.find(p=>p.joint?.held && p.joint.segment==='upper')!;
    const free=figure.parts.find(p=>p.joint?.held===false && p.joint.segment==='upper')!;
    const a=armPose(held.joint!,Math.PI/2,'move'),b=armPose(free.joint!,Math.PI/2,'move');
    expect(distance(a.hand,held.joint!.hand!)).toBeLessThan(0.2);
    expect(distance(b.hand,free.joint!.hand!)).toBeGreaterThan(0.8);
    const translated=moved([held],[2,3,4])[0].joint!;
    expect(translated.elbow).toEqual(held.joint!.elbow!.map((v,i)=>v+[2,3,4][i]));
    const enlarged=scaled([held],2)[0].joint!;
    expect(enlarged.hand).toEqual(held.joint!.hand!.map(v=>v*2));
  });
  it('has a slow work preparation, distinct impact, recovery and a stable loop',()=>{
    expect(workStroke(0)).toEqual(workStroke(1));
    expect(workStroke(0.4).lift).toBeGreaterThan(0.95);
    expect(workStroke(0.64).strike).toBeGreaterThan(0.95);
    const figure=unitFigure('worker');
    expect(actionFigure(figure,0,'work').parts).not.toEqual(actionFigure(figure,12,'work').parts);
    expect(actionFigure(figure,0,'work').parts).toEqual(actionFigure(figure,actionFrames('work'),'work').parts);
  });
  it('keeps both hands on the same rigid weapon through walking and combat',()=>{
    for(const key of ['samurai','infantry','musketeer']) {
      const figure=unitFigure(key,{people:'Japanese',era:5});
      const right=figure.parts.find(p=>p.joint?.kind==='arm'&&p.joint.segment==='hand'&&p.joint.pivot[2]>0)!.joint!;
      const left=figure.parts.find(p=>p.joint?.kind==='arm'&&p.joint.segment==='hand'&&p.joint.pivot[2]<0)!.joint!;
      for(const action of ['move','attack'] as const) for(let frame=0;frame<24;frame++) {
        const phase=frame/24*Math.PI*2;
        const a=armPose(right,phase,action,key!=='samurai'),b=armPose(left,phase,action,key!=='samurai');
        const offset=left.hand!.map((v,i)=>v-right.hand![i]);
        const expected=[a.hand[0]+offset[0]*Math.cos(a.pitch)-offset[1]*Math.sin(a.pitch),
          a.hand[1]+offset[0]*Math.sin(a.pitch)+offset[1]*Math.cos(a.pitch),a.hand[2]+offset[2]];
        expect(distance(expected,b.hand),`${key}/${action}/${frame}`).toBeLessThan(0.12);
      }
    }
  });
  it('uses four separately phased, jointed horse legs and shared secondary motion for head and cloth',()=>{
    const horse=unitFigure('horseman',{people:'Romans'});
    expect(new Set(horse.parts.flatMap(p=>p.joint?.gaitOffset!==undefined ? [p.joint.gaitOffset] : [])).size).toBe(4);
    const scout=unitFigure('scout',{people:'Romans'});
    expect(scout.parts.some(p=>p.secondary?.kind==='head')).toBe(true);
    expect(scout.parts.some(p=>p.secondary?.kind==='cloth')).toBe(true);
  });
});
