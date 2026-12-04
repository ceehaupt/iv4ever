import { describe,expect,it } from 'vitest';
import { box, lowPolyMesh, VERTEX_FLOATS, type Vec3 } from './figures3d';
import { weaponParts } from './figureEquipment';
import { horse,camel,elephant } from './animalFigures';

describe('detailed equipment and animals',()=>{
  it('enlarges weapon geometry by exactly ten percent around the unchanged grip',()=>{
    const grip:Vec3=[2,12,4];
    const p={...box('m',[3,18,4],[1,8,0.4]),joint:{kind:'arm' as const,side:1,pivot:[0,17,2] as Vec3,hand:grip}};
    const result=weaponParts([p],grip)[0];
    expect(result.joint).toBe(p.joint);
    const before=lowPolyMesh({key:'before',parts:[p],shadow:0}).data,after=lowPolyMesh({key:'after',parts:[result],shadow:0}).data;
    for(let i=0;i<before.length;i+=VERTEX_FLOATS) for(let d=0;d<3;d++) expect(after[i+d]-grip[d]).toBeCloseTo((before[i+d]-grip[d])*1.1,5);
  });
  it.each([horse,camel,elephant])('%s has four articulated legs, smooth body surfaces and secondary motion',(factory)=>{
    const parts=factory();
    expect(new Set(parts.filter(p=>p.joint?.segment==='foot').map(p=>p.joint!.pivot.join(','))).size).toBe(4);
    expect(parts.some(p=>p.shape.kind==='loft' && p.shape.seg>=28)).toBe(true);
    expect(parts.some(p=>p.secondary?.kind==='tail')).toBe(true);
    expect(parts.some(p=>p.material==='fur'||p.material==='hide')).toBe(true);
    expect(parts.filter(p=>p.joint?.kind==='leg').every(p=>p.joint!.knee && p.joint!.ankle)).toBe(true);
  });
});
