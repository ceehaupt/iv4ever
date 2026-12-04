import { ball, box, disc, jointed, limb, loft, rod, type FigureRing, type Part, type Vec3 } from './figures3d';

export interface HorseOpts { body?: string; shade?: string; caparison?: boolean; armored?: boolean; barding?: boolean; draft?:boolean }
const surface=(p:Part,material:Part['material']):Part=>({...p,material});
const attached=(p:Part,kind:NonNullable<Part['secondary']>['kind'],pivot:Vec3):Part=>({...p,secondary:{kind,pivot}});
/** Cross sections along the spine, rather than a stretched sphere: rump, barrel, withers and chest. */
function barrel(color:string,pos:Vec3,rings:FigureRing[],material:Part['material']='fur'):Part {
  return {...loft(color,pos,rings,32),axes:[[0,0,1],[1,0,0],[0,1,0]],material};
}
function animalLeg(color:string,pivot:Vec3,knee:Vec3,ankle:Vec3,width:number,offset:number,kind:'horse'|'camel'|'elephant'):Part[] {
  const material=kind==='elephant'?'hide':'fur';
  const rig=(parts:Part[],segment:'upper'|'lower'|'foot')=>jointed(parts,'leg',Math.sign(pivot[2]),pivot)
    .map(p=>({...p,material:p.material??material,joint:{...p.joint!,knee,ankle,segment,gaitOffset:offset}}));
  const foot=kind==='horse'?[surface(loft('n',[ankle[0]+0.2,0,ankle[2]],[
    {y:0.03,x:0.2,rx:0.91,rz:0.72},{y:0.16,x:0.2,rx:0.94,rz:0.74},
    {y:0.75,x:0.07,rx:0.7,rz:0.64},{y:1.28,rx:0.46,rz:0.46}],20),'bone')]
    :kind==='camel'?[-1,1].map(side=>surface(ball('Y',[ankle[0]+0.25,0.42,ankle[2]+side*0.36],[0.92,0.4,0.42],20),'hide'))
      :[surface(ball(color,[ankle[0],0.7,ankle[2]],[1.68,0.69,1.56],24),'hide'),
        ...[-1,0,1].map(toe=>surface(ball('c',[ankle[0]+1.28,0.35,ankle[2]+toe*0.68],[0.28,0.3,0.29],12),'bone'))];
  return [...rig([limb(color,pivot,knee,width,width*(kind==='elephant'?0.85:0.48)),
    ball(color,[pivot[0],pivot[1]-0.8,pivot[2]],[width*1.25,width*1.8,width*1.1],24)],'upper'),
    ...rig([ball(color,knee,[width*0.58,width*0.7,width*0.58],20),
      limb(color,knee,ankle,width*(kind==='elephant'?0.85:0.5),width*(kind==='elephant'?0.8:0.29))],'lower'),
    ...rig(foot,'foot')];
}

export function horse(o:HorseOpts={}):Part[] {
  const b=o.body??'b',d=o.shade??'B';
  const p:Part[]=[barrel(b,[0,11,0],[{y:-7,rx:0.2,rz:0.6},{y:-6,rx:2.1,rz:2.8},
    {y:-4.6,rx:3.05,rz:3.45,z:0.25},{y:-2,rx:3.2,rz:3.6,z:-0.2},{y:1,rx:3.1,rz:3.5,z:-0.3},
    {y:3.7,rx:2.75,rz:3.8,z:0.1},{y:5.4,rx:2.15,rz:3.4,z:0.3},{y:6.3,rx:0.2,rz:1.1}])];
  for(const x of [4.6,-4.6]) for(const z of [1.8,-1.8]) p.push(...animalLeg(b,[x,10,z],
    [x+(x>0?-0.5:1.2),5.5,z],[x+0.4,1.4,z],1.05,(x<0?0:0.25)+(z<0?0.5:0),'horse'));
  p.push(surface(loft(b,[0,0,0],[{y:11,x:4.6,rx:2.1,rz:2.4},{y:13,x:5.3,rx:2.5,rz:2.1},
    {y:15,x:6.4,rx:2.1,rz:1.7},{y:17,x:7.5,rx:1.55,rz:1.35},{y:19,x:8.4,rx:1.05,rz:1.02}],32),'fur'),
    surface(ball(b,[9.1,18.3,0],[2.25,1.9,1.25],32,[0,0,-28]),'fur'),
    surface(ball(b,[10.8,16.9,0],[1.65,1.05,1.03],28,[0,0,-28]),'fur'),
    surface(ball(d,[11.8,16.2,0],[0.78,0.6,1.02],24),'hide'));
  for(const side of [-1,1]) {
    p.push(ball('k',[9.55,19.05,side*1.12],[0.22,0.2,0.13],16),
      ball('x',[9.62,19.12,side*1.24],[0.055,0.055,0.025],10),
      surface(ball('n',[12,16.55,side*0.73],[0.26,0.18,0.14],16),'hide'),
      rod('B',[11.1,15.78,side*0.73],[12.35,15.95,side*0.6],0.045,0.03,8),
      attached(surface(loft(b,[8.4,19.3,side*0.74],[{y:0,rx:0.4,rz:0.26},{y:0.6,x:-0.1,rx:0.42,rz:0.19},
        {y:1.6,x:-0.3,rx:0.22,rz:0.12},{y:2,x:-0.4,rx:0.025,rz:0.025}],20),'fur'),'ear',[8.4,19.3,side*0.74]),
      surface(rod('l',[8.9,19.4,side*1.16],[11.4,16.5,side*1.05],0.11,0.11,12),'leather'),
      surface(rod('l',[11.5,16.7,side*1.05],[3,18,side*2.6],0.075,0.075,10),'leather'),
      disc('M',[11.35,16.5,side*1.1],0.26,0.12,[90,0,0],16));
    if(!o.draft) p.push(surface(rod('l',[0,15,side*3.1],[0.6,10.8,side*3.5],0.16,0.16,12),'leather'),
      box('M',[0.8,10.7,side*3.5],[1.5,0.17,0.65]));
    else p.push(surface(rod('l',[4.2,13.2,side*2.6],[2.5,8.8,side*2.6],0.2,0.2,16),'leather'));
  }
  for(let i=0;i<10;i++) {
    const t=i/9;
    p.push(surface(rod(d,[4.1+t*3.7,14+t*5.7,0],[3.6+t*3.7,13.4+t*5.7,0],0.28,0.1,12),'fur'));
  }
  p.push(attached(surface(loft(d,[-6.3,12.4,0],[{y:0,rx:0.52,rz:0.45},{y:-1.7,x:-0.85,rx:0.6,rz:0.45},
    {y:-4.5,x:-1.25,rx:0.65,rz:0.42},{y:-6.4,x:-1.6,rx:0.25,rz:0.2}].reverse(),24),'fur'),'tail',[-6.3,12.4,0]));
  if(o.caparison||o.barding) p.push(barrel(o.barding?'M':'t',[-0.2,11.1,0],[{y:-6.1,rx:1.8,rz:2.5},
    {y:-4,rx:3.35,rz:3.8},{y:0,rx:3.5,rz:3.85},{y:3,rx:3.15,rz:4.05},{y:5,rx:2.1,rz:3.2}],o.barding?'steel':'cloth'));
  if(!o.draft) p.push(surface(ball('t',[-0.5,14.55,0],[3.1,0.65,3.8],24),'cloth'),
    surface(ball('l',[-0.5,15,0],[2.5,0.6,2.4],24),'leather'));
  if(o.armored) p.push(surface(ball('M',[9.9,18.6,0],[2.2,1.1,1.35],24,[0,0,-28]),'steel'));
  return p;
}

export function camel():Part[] {
  const p:Part[]=[barrel('y',[0,12.5,0],[{y:-6.7,rx:0.2,rz:0.5},{y:-5.5,rx:2.4,rz:2.8},
    {y:-2,rx:3.1,rz:3.4},{y:1.8,rx:2.9,rz:3.25},{y:4.5,rx:2,rz:3},{y:6,rx:0.5,rz:1.2}]),
    surface(loft('y',[-0.8,14,0],[{y:0,rx:3.5,rz:2.6},{y:1.7,rx:2.8,rz:2.3},
      {y:3.4,x:-0.3,rx:1.65,rz:1.6},{y:4.3,x:-0.5,rx:0.2,rz:0.3}],28),'fur'),
    surface(loft('y',[0,0,0],[{y:12,x:4.8,rx:1.5,rz:1.6},{y:14,x:7.1,rx:1.6,rz:1.4},
      {y:16,x:8.7,rx:1.2,rz:1.1},{y:19,x:9.6,rx:0.95,rz:0.9},{y:20,x:10.1,rx:0.8,rz:0.85}],28),'fur'),
    surface(ball('y',[11.1,20.2,0],[2,1.1,1.05],28),'fur'),
    surface(ball('Y',[12.5,19.9,0],[0.9,0.65,0.95],24),'hide')];
  for(const x of [4.4,-4.4]) for(const z of [1.6,-1.6]) p.push(...animalLeg('y',[x,10.5,z],
    [x+(x>0?-0.35:0.9),5.8,z],[x+0.3,1.2,z],0.9,(z<0?0.5:0)+(x<0?0.08:0),'camel'));
  for(const side of [-1,1]) p.push(ball('k',[11.3,20.6,side*0.95],[0.16,0.17,0.1],16),
    ball('n',[12.9,20.15,side*0.6],[0.18,0.1,0.08],12),
    attached(surface(ball('Y',[9.9,20.7,side*1.05],[0.48,0.31,0.75],20),'fur'),'ear',[9.9,20.7,side*0.6]),
    surface(ball('t',[-0.5,13.1,side*3.5],[2.6,2.6,1.05],24),'cloth'),
    surface(rod('l',[-1.4,16.2,side*3.4],[-1.4,10.7,side*4.2],0.15,0.15,12),'leather'),
    box('y',[-1.4,13.4,side*4.55],[0.5,0.6,0.12]));
  p.push(attached(surface(rod('Y',[-6.4,13,0],[-7.5,7.8,0],0.24,0.12,16),'fur'),'tail',[-6.4,13,0]),
    surface(ball('c',[-0.5,18.7,0],[2.3,0.9,1.9],24),'cloth'));
  return p;
}

export function elephant():Part[] {
  const p:Part[]=[barrel('e',[-0.5,13,0],[{y:-7.9,rx:0.3,rz:1.1},{y:-6.5,rx:3.2,rz:4.2},
    {y:-3.8,rx:4.5,rz:5.3},{y:0,rx:4.65,rz:5.5},{y:3.2,rx:4.1,rz:5.1},{y:5.8,rx:2.8,rz:3.8},{y:7.2,rx:0.5,rz:1.6}],'hide'),
    surface(ball('e',[7.1,15.4,0],[3.5,3.9,3.15],32),'hide')];
  for(const x of [4.6,-5]) for(const z of [2.4,-2.4]) p.push(...animalLeg('e',[x,10,z],
    [x+(x>0?-0.25:0.6),5.3,z],[x+0.2,1.4,z],1.65,(x<0?0:0.25)+(z<0?0.5:0),'elephant'));
  for(const side of [-1,1]) {
    const pivot:Vec3=[5.7,17,side*2.55];
    p.push(attached(surface(loft('E',[5.5,12.4,side*3.1],[{y:0,x:0.1,rx:0.2,rz:0.12},
      {y:0.8,x:-0.6,rx:1.2,rz:0.21},{y:2.3,x:-0.45,rx:2.3,rz:0.29},
      {y:4.2,x:-0.1,rx:2.45,rz:0.28},{y:5.6,x:0.2,rx:1.9,rz:0.23},{y:6.1,x:0.4,rx:0.2,rz:0.1}],32),'hide'),'ear',pivot),
      barrel('x',[9,12.4,side*1.5],[{y:0,rx:0.43,rz:0.43},{y:1.1,z:-0.65,rx:0.36,rz:0.36},
        {y:2.5,z:-0.9,rx:0.24,rz:0.24},{y:3.6,z:-0.5,rx:0.13,rz:0.13},{y:4.2,z:0.05,rx:0.015,rz:0.015}],'bone'),
      ball('k',[9.35,16.7,side*1.92],[0.18,0.21,0.12],16),
      ball('c',[9.4,16.78,side*2.02],[0.045,0.045,0.025],10));
  }
  p.push(attached(surface(loft('e',[0,0,0],[{y:2.5,x:12.3,rx:0.45,rz:0.5},{y:3.1,x:11.5,rx:0.65,rz:0.65},
    {y:5,x:11,rx:0.78,rz:0.8},{y:8,x:10.6,rx:0.95,rz:0.95},{y:11,x:10,rx:1.1,rz:1.1},
    {y:14,x:9.4,rx:1.25,rz:1.2}],32),'hide'),'trunk',[9.4,14,0]),
    attached(surface(rod('E',[-8,14,0],[-9.2,7.6,0],0.28,0.12,16),'hide'),'tail',[-8,14,0]),
    box('T',[-1.6,18.6,0],[8,1.2,8.6]),box('t',[-1.6,21,0],[6.6,3.6,6]),
    box('y',[-1.6,22.9,0],[6.8,0.5,6.2]),box('y',[-1.6,18,0],[8.2,0.4,8.8]));
  return p;
}
