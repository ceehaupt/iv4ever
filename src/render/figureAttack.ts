import type { Part, Vec3 } from './figures3d';

const smooth=(t:number)=>{const v=Math.max(0,Math.min(1,t));return v*v*(3-2*v);};
/** Prepare, fire/strike, then recover. First and last attack poses are exactly the carried pose. */
export function attackStroke(cycle:number):{ready:number;strike:number;recoil:number} {
  const t=Math.max(0,Math.min(1,cycle));
  return {ready:smooth(t/0.22)*(1-smooth((t-0.64)/0.36)),
    strike:smooth((t-0.22)/0.13)*(1-smooth((t-0.46)/0.45)),
    recoil:smooth((t-0.3)/0.045)*(1-smooth((t-0.36)/0.22))};
}
/** A gun's authored bore, rather than a guessed offset from the whole figure. */
export function muzzle(part:Part,tip:Vec3,direction:Vec3,size=1,burst=false):Part {
  const length=Math.hypot(...direction)||1;
  return {...part,muzzle:{tip,direction:direction.map(v=>v/length) as unknown as Vec3,size,burst}};
}
