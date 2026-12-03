import { ball, box, disc, loft, panel, rod, type Part, type Vec3 } from './figures3d';
import { gunBarrel } from './vehicleFigures';

const shipKeys=/^(galley|war_galley|longship|work_boat|caravel|frigate|east_indiaman|ironclad|destroyer|transport|carrier)$/;
/** A flared hull and flat inset deck, with raised gunwales and individual deck boards. */
export function shipHull(len:number,width:number,height:number,wood='w',deck='W',y0=1.6,metal=false):Part[] {
  const top=y0+height*0.8;
  const parts:Part[]=[{...loft(wood,[0,0,0],[{y:y0-height,rx:len*0.28,rz:width*0.12},
    {y:y0-height*0.45,rx:len*0.77,rz:width*0.5},{y:y0,rx:len,rz:width*0.82},
    {y:top-0.4,rx:len*0.96,rz:width},{y:top,rx:len*0.94,rz:width}],48),material:metal?'steel':'wood'},
    {...loft(deck,[0,0,0],[{y:top+0.02,rx:len*0.92,rz:width*0.94},
      {y:top+0.14,rx:len*0.92,rz:width*0.94}],48),material:metal?'steel':'wood'}];
  for(let i=0;i<32;i++) {
    const point=(j:number):Vec3=>{const a=j/32*Math.PI*2;return [len*0.94*Math.cos(a),top+0.35,width*Math.sin(a)];};
    parts.push(rod(metal?'M':'W',point(i),point(i+1),metal?0.08:0.16,metal?0.08:0.16,12));
    if(metal&&i%2===0) {
      const a=point(i),b:Vec3=[a[0],a[1]+0.85,a[2]];
      parts.push(rod('M',a,b,0.055,0.055,10));
    }
  }
  for(let i=-5;i<=5;i++) {
    const x=len*i/6.5,span=width*0.9*Math.sqrt(1-(x/len)**2);
    parts.push(rod(metal?'n':'w',[x,top+0.15,-span],[x,top+0.15,span],metal?0.025:0.045,metal?0.025:0.045,8));
  }
  return parts;
}

export function shipSail(x:number,y:number,h:number,w:number,c='t'):Part[] {
  const sail:Part={...panel(c,[x+0.6,y,0],[w,h,0.1],0.65),axes:[[0,0,1],[0,1,0],[-1,0,0]],material:'cloth'};
  const parts=[sail,rod('W',[x+0.5,y+h/2+0.2,-w/2-0.4],[x+0.5,y+h/2+0.2,w/2+0.4],0.17,0.17,16)];
  for(const z of [-w*.42,-w*.21,0,w*.21,w*.42]) {
    const bend=-0.65*(1-4*(z/w)**2);
    parts.push(rod('C',[x+0.65-bend,y-h/2,z],[x+0.65-bend,y+h/2,z],0.022,0.022,8));
  }
  return parts.map(p=>({...p,motion:{kind:'sail',pivot:[x,y+h/2,0],amount:0.035}}));
}

export function shipOars(xs:number[],y:number,z:number,reach:number):Part[] {
  return xs.flatMap(x=>[-1,1].flatMap(side=>{
    const pivot:Vec3=[x,y,side*z],tip:Vec3=[x-1.6,0.1,side*(z+reach)];
    return [rod('w',pivot,tip,0.14,0.1,16),ball('W',tip,[0.65,0.12,1.3],16)]
      .map(p=>({...p,motion:{kind:'oar' as const,pivot,amount:side*0.23,axis:'y' as const}}));
  }));
}

/** Deck equipment shared by wooden craft and steel ships, kept within the existing map footprint. */
export function shipDetails(key:string,parts:Part[]):Part[] {
  if(!shipKeys.test(key)) return parts;
  const wooden=/galley|longship|work_boat|caravel|frigate|indiaman/.test(key);
  const beam=key==='work_boat'?3:4.2,deck=key==='work_boat'?4.1:5.2;
  const result=parts.map(p=>p.shape.kind==='box'&&p.shape.size[2]<0.5&&p.shape.size[0]>4&&p.shape.size[1]>5
    ?{...panel(p.color,p.pos,p.shape.size,0.5),axes:p.axes,material:'cloth' as const,
      motion:{kind:'sail' as const,pivot:[p.pos[0],p.pos[1]+p.shape.size[1]/2,p.pos[2]] as Vec3,amount:0.025}}:p);
  if(wooden) {
    for(const side of [-1,1]) {
      for(const x of [-10,-5,0,5,10]) if(key!=='work_boat'||Math.abs(x)<=5) {
        result.push(rod('W',[x,deck,side*beam],[x,deck+1.05,side*beam],0.08,0.08,12));
      }
      const length=key==='work_boat'?6.5:12;
      result.push(rod('W',[-length,deck+1,side*beam],[length,deck+1,side*beam],0.08,0.08,12));
      result.push(rod('n',[length-1,deck,side*beam],[length-1,deck-1.9,side*(beam+0.45)],0.12,0.12,16),
        rod('n',[length-1,deck-1.9,side*(beam+0.45)],[length-2.1,deck-1.5,side*(beam+0.45)],0.13,0.08,16));
    }
    result.push(box('W',[-3.4,deck+0.25,0],[3,0.4,2.4]),box('k',[-3.4,deck+0.48,0],[2.5,0.08,1.9]),
      disc('y',[-8,deck+0.6,0],0.8,0.3,[0,0,0],20));
    for(const x of [-4.3,-3.7,-3.1,-2.5]) result.push(rod('W',[x,deck+0.6,-1],[x,deck+0.6,1],0.04,0.04,8));
    if(/frigate|indiaman/.test(key)) for(const side of [-1,1]) for(const x of [-8,0,8]) {
      result.push(box('W',[x,5.3,side*3.7],[1.7,0.7,1.8]),
        ...gunBarrel([x,5.65,side*4.1],[x,5.65,side*6.4],0.24,0.95));
    }
    if(key!=='work_boat') {
      const mast=key==='caravel'?6:0;
      for(const side of [-1,1]) result.push(rod('C',[mast,21,0],[-7,deck,side*beam],0.035,0.035,8),
        rod('C',[mast,21,0],[8,deck,side*beam],0.035,0.035,8));
    }
  }
  return result;
}

export function modernShip(key:'ironclad'|'destroyer'|'transport'|'carrier'):Part[] {
  const length=key==='carrier'?20:key==='destroyer'?19:18,beam=key==='destroyer'?4.2:5.3;
  const parts=shipHull(length,beam,3.2,key==='transport'?'t':'n','M',1,true);
  const deck=3.8;
  if(key==='carrier') {
    parts.push(box('M',[0,4.7,0],[36,0.55,9.6]),box('t',[0,4.1,0],[34,0.5,9]),
      box('M',[6,7.8,3.5],[5,5.8,2]),box('v',[8.55,9.2,3.5],[0.12,0.8,1.7]),
      rod('n',[5.5,10.7,3.5],[5.5,16.3,3.5],0.1,0.07,16),
      box('M',[5.5,15,3.5],[1.6,0.3,0.25]),box('t',[-8,5.4,-1.7],[4.5,0.55,0.9]),
      box('t',[-7.5,5.4,-1.7],[1.3,0.15,5.5]),box('t',[-9.8,6,-1.7],[1,1.3,0.2]));
    for(let i=-14;i<=12;i+=4) parts.push(box('c',[i,5.03,-1.4],[2.3,0.06,0.12]));
    for(const side of [-1,1]) parts.push(rod('c',[-16,5.04,side*3],[15,5.04,side*3],0.03,0.03,8));
    for(let i=0;i<parts.length;i++) if(parts[i].color==='t'&&parts[i].pos[1]>5&&parts[i].pos[0]<0) {
      parts[i]={...parts[i],motion:{kind:'projectile',pivot:[-8,5.4,-1.7],direction:[1,0.12,0],amount:8}};
    }
  } else {
    parts.push(box('M',[-3,5.8,0],[8,3.2,beam*1.35]),
      box('M',[-0.8,8.1,0],[3.6,2.1,beam*1.14]),box('v',[1.04,8.4,0],[0.08,0.65,beam]),
      rod('n',[-0.8,9.2,0],[-0.8,16,0],0.09,0.07,16),
      box('M',[-0.8,14.4,0],[0.3,0.28,3.2]),box('t',[-5.7,9,0],[1.6,4.1,1.7]),
      box('k',[-5.7,11.1,0],[1.55,0.08,1.65]));
    for(const side of [-1,1]) {
      for(const x of [-5,-3,-1]) parts.push(ball('k',[x,6.1,side*beam*.69],[0.19,0.25,0.07],12));
      parts.push(ball('c',[-7.6,5.3,side*3.3],[2.3,0.45,0.7],24),
        rod('M',[-8.9,5,side*2.7],[-8.9,6.1,side*3.3],0.07,0.07,12));
    }
    if(key==='transport') {
      for(const x of [3.7,7.7]) for(const side of [-1,1]) {
        parts.push(box(side>0?'C':'q',[x,5,side*1.7],[3.4,2.3,2.7]));
        for(let i=0;i<4;i++) parts.push(box('W',[x-1.2+i*.8,5,side*3.08],[0.04,2,0.035]));
      }
      parts.push(rod('M',[9.5,deck,0],[9.5,14,0],0.13,0.13,16),
        rod('M',[9.5,14,0],[14,10.5,0],0.12,0.12,16),rod('C',[14,10.5,0],[14,6,0],0.04,0.04,8));
    } else {
      for(const x of [9,-12]) {
        const sign=x>0?1:-1;
        parts.push(loft('t',[x,0,0],[{y:4.3,rx:1.9,rz:1.8},{y:6,rx:1.6,rz:1.45}],16),
          ...gunBarrel([x,5.6,0],[x+sign*4.5,6.1,0],0.24,1.3));
      }
      if(key==='destroyer') parts.push(box('n',[3.8,5.1,0],[3.7,0.7,2.7]),
        ...[-1,0,1].map(z=>rod('M',[3,5.7,z*.7],[6.3,5.7,z*.7],0.19,0.19,16)));
    }
    for(const side of [-1,1]) for(let i=0;i<5;i++) parts.push(box('M',[-5.4+i*.45,5.2,side*2.3],[0.15,0.18,1.1]));
  }
  return parts;
}
