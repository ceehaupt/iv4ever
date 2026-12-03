import {describe,expect,it} from 'vitest';
import {unitFigure} from './unitFigures';
import {armPose} from './figureKinematics';
import {MAX_FIGURE_BONES,rigFigure,sampleFigureRig} from './figureRig';
import {lowPolyMesh,VERTEX_FLOATS} from './figures3d';

describe('ranged release and carried equipment',()=>{
  it.each(['rifleman','musketeer','janissary','infantry','crossbowman'])('%s raises its grip to shoulder height before the shot',key=>{
    const fig=unitFigure(key,{people:'Romans',era:5});
    const joint=fig.parts.find(p=>p.joint?.kind==='arm'&&p.joint.segment==='upper'&&p.joint.pivot[2]>0)!.joint!;
    expect(armPose(joint,0.25*Math.PI*2,'attack',true).hand[1]).toBeGreaterThanOrEqual(16);
    const rig=rigFigure(fig),attachment=rig.muzzles[0]??rig.projectiles[0],palette=new Float32Array(MAX_FIGURE_BONES*16);
    sampleFigureRig(rig,'attack',0.3,palette);const m=attachment.bone*16,d=attachment.direction;
    const vertical=palette[m+1]*d[0]+palette[m+5]*d[1]+palette[m+9]*d[2];
    expect(Math.abs(vertical)).toBeLessThan(0.08);
  });
  it.each(['archer','longbow','horse_archer','crossbowman'])('%s has loaded ammunition and a separate launch attachment',key=>{
    const fig=unitFigure(key),rig=rigFigure(fig);
    expect(rig.projectiles).toHaveLength(1);expect(rig.projectiles[0].length).toBeGreaterThan(4);
    expect(rig.ammunition.some(v=>v===1)).toBe(true);expect(rig.ammunition.length).toBe(rig.bones.length);
    expect(fig.parts.filter(p=>p.ammunition).every(p=>!p.motion)).toBe(true);
  });
  it('carries the hoe blade above the grip and removes the jaguar hip block',()=>{
    const builder=unitFigure('terrace_builder');
    const heads=builder.parts.filter(p=>p.joint?.tool==='hoe'&&'nm'.includes(p.color));
    expect(heads.length).toBeGreaterThan(0);
    const mesh=lowPolyMesh({key:'hoe-head',parts:heads,shadow:0});let bottom=Infinity;
    for(let i=0;i<mesh.data.length;i+=VERTEX_FLOATS) bottom=Math.min(bottom,mesh.data[i+1]);
    expect(bottom).toBeGreaterThan(18);
    expect(unitFigure('jaguar').parts.some(p=>p.shape.kind==='box'&&p.pos[1]>8&&p.pos[1]<12&&p.shape.size[2]>4)).toBe(false);
  });
});
