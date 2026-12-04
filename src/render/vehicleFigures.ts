import { ball, box, disc, jointed, loft, rod, type Part, type Vec3 } from './figures3d';
import { muzzle } from './figureAttack';

/** Barrel, dark bore and turned collars share one recoil transform and one muzzle attachment. */
export function gunBarrel(start:Vec3,end:Vec3,radius:number,flashSize=1.5,burst=false):Part[] {
  const delta=end.map((v,i)=>v-start[i]) as unknown as Vec3;
  const length=Math.hypot(...delta),direction=delta.map(v=>v/length) as unknown as Vec3;
  const core=rod('n',start,end,radius,radius*0.68,24);
  const parts:Part[]=[muzzle(core,end,direction,flashSize,burst)];
  for(const t of [0.08,0.18,0.68,0.94]) {
    const center=start.map((v,i)=>v+delta[i]*t) as unknown as Vec3;
    parts.push({...disc('M',center,radius*(t>0.9?0.86:1.13),radius*0.25,[0,0,0],24),axes:core.axes});
  }
  const bore=end.map((v,i)=>v+direction[i]*0.025) as unknown as Vec3;
  parts.push({...disc('k',bore,radius*0.57,0.035,[0,0,0],24),axes:core.axes});
  return parts.map(p=>({...p,material:'steel',motion:{kind:'recoil',pivot:start,direction,amount:burst?0.8:1.6}}));
}

/** Continuous track belts, individual shoes, visible road wheels, return rollers and sprockets. */
function trackedChassis():Part[] {
  const p:Part[]=[box('G',[-0.4,4.1,0],[17.6,2.7,8.5]),
    box('t',[0,5.6,0],[16,1.3,8.7]),box('t',[7.6,4.9,0],[3.1,2.2,8.5],[0,0,-28]),
    box('G',[-8,4.5,0],[1.7,2.1,8.4],[0,0,18])];
  for(const side of [-1,1]) {
    const z=side*5;
    p.push({...loft('n',[0,2.55,z],[{y:-0.95,rx:9.3,rz:2.35},{y:0.95,rx:9.3,rz:2.35}],36),
      axes:[[1,0,0],[0,0,1],[0,-1,0]],material:'steel'},
      box('G',[-0.3,5.1,z],[19.2,0.28,2.5]));
    for(let i=0;i<36;i++) {
      const a=i/36*Math.PI*2;
      p.push(box('M',[9.35*Math.cos(a),2.55+2.38*Math.sin(a),z],[0.65,0.2,2.16],[0,0,a*180/Math.PI+90]));
    }
    for(const x of [-7,-4.2,-1.4,1.4,4.2,7]) {
      const pos:Vec3=[x,2.5,side*6.03];
      p.push(...jointed([disc('h',pos,1.48,0.22,[90,0,0],24),
        disc('G',[x,2.5,side*6.18],1.13,0.16,[90,0,0],24),
        disc('M',[x,2.5,side*6.29],0.32,0.18,[90,0,0],16),
        box('n',[x,2.5,side*6.3],[1.85,0.14,0.09])],'wheel',1,pos));
    }
    p.push(rod('n',[-7.5,5.5,side*4.25],[3.7,5.5,side*4.25],0.11,0.11,12),
      ball('x',[8.9,5.3,side*3.1],[0.15,0.29,0.36],16),
      ball('r',[-8.9,4.7,side*3.1],[0.16,0.22,0.28],12),
      rod('n',[-7.8,5.5,side*3],[-9.2,6.1,side*3],0.26,0.23,16));
  }
  for(let i=0;i<8;i++) p.push(box('n',[-5.7+i*0.43,6.3,0],[0.19,0.12,5.1]));
  for(const x of [-7.3,6.8]) for(const side of [-1,1]) p.push(rod('M',[x,5.7,side*2.2],[x,6.05,side*2.2],0.12,0.12,12));
  return p;
}

export function trackedVehicle(antiAir=false):Part[] {
  const p=trackedChassis();
  if(antiAir) {
    p.push(disc('G',[-1,6.6,0],3.8,0.65,[0,0,0],32),
      loft('t',[-1,0,0],[{y:6.8,rx:3.65,rz:3.4},{y:8.8,rx:3.5,rz:3.05},{y:9.5,rx:2.85,rz:2.6}],12),
      box('G',[-3.8,8.8,0],[2.5,1.7,4.3]),disc('G',[-2,9.7,0],1.3,0.25,[0,0,0],24));
    for(const side of [-1,1]) {
      const start:Vec3=[0.6,9.4,side*2.1],end:Vec3=[9.4,16.3,side*2.1];
      p.push(box('G',[-0.4,9,side*3.1],[3.3,2.3,1.5]),
        disc('M',[-0.3,9.5,side*2.6],1.25,1.2,[90,0,0],24),
        ...gunBarrel(start,end,0.32,1.25,true));
      for(let i=0;i<5;i++) p.push(rod('k',[2+i*0.7,10.6+i*0.55,side*2.25],
        [2.4+i*0.7,10.9+i*0.55,side*2.25],0.09,0.09,12));
    }
    p.push(rod('n',[-3.7,9,0],[-3.7,15.2,0],0.16,0.12,16),
      {...loft('M',[-3.7,14.2,0],[{y:0,rx:2.3,rz:0.14},{y:0.2,rx:2.4,rz:0.16},{y:1.3,rx:0.45,rz:0.08}],28),axes:[[0,0,1],[1,0,0],[0,1,0]]},
      rod('n',[-1.3,9.8,-1],[-1.3,15.7,-1],0.065,0.025,12),
      box('v',[1.7,9.2,0],[0.5,0.6,0.85]));
  } else {
    p.push(loft('t',[-1,0,0],[{y:6.3,rx:4.2,rz:3.7},{y:7.1,rx:4.6,rz:3.8},
      {y:9.1,x:-0.4,rx:3.7,rz:3.1},{y:9.6,x:-0.8,rx:2.8,rz:2.55}],16),
      ball('G',[3.1,8,0],[1.4,1.35,1.65],24),
      ...gunBarrel([3,8.25,0],[15,8.6,0],0.49,2.4),
      disc('G',[-2.2,9.9,1.1],1.12,0.35,[0,0,0],24),
      disc('n',[-2.2,10.1,1.1],0.78,0.1,[0,0,0],24),
      box('v',[0.4,9.65,0],[0.7,0.3,1.3]),box('v',[-2.1,10.25,1.65],[0.7,0.3,0.35]),
      rod('n',[-3.4,9.5,-1.6],[-3.4,16.1,-1.6],0.065,0.025,12),
      rod('n',[-0.7,10.3,1.1],[3.5,10.6,1.1],0.12,0.09,16),
      box('G',[-5,7.8,0],[1.2,2.5,5.1]));
    for(const side of [-1,1]) for(let i=0;i<4;i++) p.push(box('G',[-4+i*2.3,7.4,side*3.8],[1.85,1.5,0.35],[side*10,0,0]));
  }
  return p;
}

/** Combat robot: tracked chassis carrying an armored torso, a sensor head and two gun arms (no crew). */
export function combatRobot():Part[] {
  const p=trackedChassis();
  p.push(loft('t',[-0.6,0,0],[{y:6.2,rx:3.4,rz:3.2},{y:9.4,rx:3.9,rz:3.6},{y:13.2,rx:3.3,rz:3.1},{y:14,rx:2.4,rz:2.2}],16),
    box('G',[-0.6,11,0],[5.4,0.5,7.6]),
    box('G',[-0.4,15.2,0],[3.2,2.4,3.4]),
    box('v',[1.25,15.4,0],[0.3,0.7,2.6]),
    ball('r',[1.45,15.4,0],[0.25,0.32,0.32],12),
    rod('n',[-1.4,16.4,1],[-1.6,20.5,1],0.09,0.05,12),
    box('G',[-3.6,9.6,0],[1.6,3.6,4.4]));
  for(const side of [-1,1]) {
    const shoulder:Vec3=[-0.4,12.4,side*4.3];
    p.push(ball('G',shoulder,[1.3,1.3,1.3],16),
      rod('n',shoulder,[1.8,10.4,side*4.6],0.55,0.5,12),
      box('G',[2.6,10.2,side*4.6],[3.2,1.6,1.6]),
      ...gunBarrel([3.8,10.2,side*4.6],[10.4,10.6,side*4.6],0.32,1.3,true));
  }
  return p;
}
