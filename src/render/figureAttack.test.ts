import {describe,expect,it} from 'vitest';
import {attackStroke} from './figureAttack';
import {FIGURE_KEYS,unitFigure} from './unitFigures';
import {actionFigure,ATTACK_FRAMES} from './figureMotion';
import {moved,scaled} from './figures3d';
import {rigFigure} from './figureRig';

describe('authored attacks and equipment',()=>{
  it('prepares, strikes and recovers, with no residual recoil at the endpoints',()=>{
    expect(attackStroke(0)).toEqual({ready:0,strike:0,recoil:0});
    expect(attackStroke(1)).toEqual({ready:0,strike:0,recoil:0});
    expect(attackStroke(0.35).recoil).toBeGreaterThan(0.95);
  });
  it.each(FIGURE_KEYS)('%s has a distinct attack and returns to its carried pose',key=>{
    const fig=unitFigure(key,{people:'Romans'}),start=actionFigure(fig,0,'attack'),end=actionFigure(fig,ATTACK_FRAMES-1,'attack');
    const middle=actionFigure(fig,6,'attack');
    expect(middle.parts.some((p,i)=>p.pos.some((v,k)=>Math.abs(v-start.parts[i].pos[k])>0.5))).toBe(true);
    start.parts.forEach((p,i)=>{p.pos.forEach((v,k)=>expect(end.parts[i].pos[k]).toBeCloseTo(v,5));
      p.axes.forEach((axis,j)=>axis.forEach((v,k)=>expect(end.parts[i].axes[j][k]).toBeCloseTo(v,5)));});
  });
  it.each(['janissary','musketeer','rifleman','infantry','bandeirante','flak','tank','cannon','artillery','frigate','ironclad','destroyer','fighter'])('%s has a finite muzzle bound to the weapon bone',key=>{
    const fig=unitFigure(key,{people:'Romans',era:5}),rig=rigFigure(fig);
    expect(rig.muzzles.length).toBeGreaterThan(0);
    for(const m of rig.muzzles) {expect(m.tip.every(Number.isFinite)).toBe(true);expect(Math.hypot(...m.direction)).toBeCloseTo(1,5);expect(m.bone).toBeLessThan(rig.boneCount);}
  });
  it('moves and scales muzzle attachments with the equipment',()=>{
    const part=unitFigure('janissary').parts.find(p=>p.muzzle)!;
    expect(moved([part],[2,3,4])[0].muzzle!.tip).toEqual(part.muzzle!.tip.map((v,i)=>v+[2,3,4][i]));
    expect(scaled([part],2)[0].muzzle!.tip).toEqual(part.muzzle!.tip.map(v=>v*2));
  });
  it('keeps the backup javelin on the back and the chariot standing compartment open',()=>{
    const almogavar=unitFigure('almogavar');
    expect(almogavar.parts.some(p=>p.secondary?.kind==='gear'&&p.pos[0]<-2&&p.shape.kind==='frustum')).toBe(true);
    const chariot=unitFigure('chariot');
    expect(chariot.parts.some(p=>p.shape.kind==='box'&&p.pos[0]<-3&&p.pos[1]>8&&p.pos[1]<11&&p.shape.size[0]>4&&p.shape.size[2]>5)).toBe(false);
  });
});
