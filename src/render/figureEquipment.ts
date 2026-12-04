import { ball, disc, loft, scaled, type Part, type Vec3 } from './figures3d';
import { muzzle } from './figureAttack';

/** Enlarge the object around the grip, without changing hand positions or the skeleton. */
export function weaponParts(parts: readonly Part[], grip: Vec3): Part[] {
  return scaled(parts, 1.1, grip.map(n => -n * 0.1) as unknown as Vec3)
    .map((p, i) => ({ ...p, joint: parts[i].joint, secondary: parts[i].secondary }));
}

/** Authored fittings follow the equipment's own axis, including slanted muskets and swords. */
export function weaponDetails(name: string, parts: readonly Part[], grip: Vec3): Part[] {
  const result = [...parts];
  const shaft = parts.find(p => p.shape.kind === 'frustum');
  if (shaft) {
    const axis = shaft.axes[1];
    const point = (t: number): Vec3 => [grip[0]+axis[0]*t, grip[1]+axis[1]*t, grip[2]+axis[2]*t];
    const radius = shaft.shape.kind === 'frustum' ? Math.min(shaft.shape.r1, shaft.shape.r2) : 0.3;
    for (let i=0;i<9;i++) result.push({ ...disc('l',point((i-4)*0.14),radius+0.045,0.055,[0,0,0],16), axes:shaft.axes, material:'leather' });
    if (/musket|rifle|carbine|arquebus/.test(name)) {
      const barrel=parts.find(p=>p.shape.kind==='frustum' && 'nG'.includes(p.color));
      if(barrel && barrel.shape.kind==='frustum') {
        const height=barrel.shape.h;
        const tip=barrel.pos.map((v,i)=>v+barrel.axes[1][i]*height/2) as unknown as Vec3;
        result[parts.indexOf(barrel)]=muzzle(barrel,tip,barrel.axes[1],0.85,/carbine/.test(name));
        for(const t of [-0.32,0.18,0.4]) result.push({ ...disc('M',barrel.pos.map((v,i)=>v+barrel.axes[1][i]*height*t) as unknown as Vec3,
          barrel.shape.r1+0.09,0.16,[0,0,0],20),axes:barrel.axes,material:'steel' });
      }
      result.push(ball('y',[grip[0]+0.1,grip[1]+0.7,grip[2]+0.5],[0.12,0.12,0.1],12));
      // Curved trigger guard and exposed lock, distinct from the wood stock.
      for(let i=0;i<7;i++) {
        const a=i/6*Math.PI;
        result.push(ball('n',[grip[0]+0.5+Math.sin(a)*0.45,grip[1]-0.45+Math.cos(a)*0.55,grip[2]],[0.1,0.14,0.1],10));
      }
    }
  }
  for(let i=0;i<result.length;i++) {
    const p=result[i];
    if(/^(sword|gladius)$/.test(name) && p.color==='m' && p.shape.kind==='box') {
      const [x,y,z]=p.shape.size, alongX=x>y, length=Math.max(x,y), width=Math.min(x,y);
      const blade=loft('m',p.pos,[{y:-length/2,rx:width*.46,rz:z*.5},
        {y:-length*.35,rx:width*.5,rz:z*.55},{y:length*.27,rx:width*.39,rz:z*.38},
        {y:length/2,rx:0.012,rz:0.012}],8);
      const axes:Part['axes']=alongX?[p.axes[1],p.axes[0],p.axes[2]]:p.axes;
      result[i]={...blade,axes,material:'steel'};
      const fuller=loft('M',p.pos,[{y:-length*.35,rx:width*.085,rz:z*.57},
        {y:length*.18,rx:width*.055,rz:z*.43},{y:length*.27,rx:0.005,rz:0.005}],8);
      result.push({...fuller,axes,material:'steel'});
    }
  }
  return result;
}
