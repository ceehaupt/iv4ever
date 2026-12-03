import type { FigureAction } from './figureMotion';
import type { Part, Vec3 } from './figures3d';
import { attackStroke } from './figureAttack';

const add = (a: Vec3, b: Vec3): Vec3 => [a[0]+b[0], a[1]+b[1], a[2]+b[2]];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0]-b[0], a[1]-b[1], a[2]-b[2]];
const mul = (a: Vec3, k: number): Vec3 => [a[0]*k, a[1]*k, a[2]*k];
const dot = (a: Vec3, b: Vec3) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const length = (a: Vec3) => Math.hypot(...a);
const norm = (a: Vec3): Vec3 => mul(a, 1 / Math.max(0.00001, length(a)));
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const rz = (v: Vec3, a: number): Vec3 => [v[0]*Math.cos(a)-v[1]*Math.sin(a), v[0]*Math.sin(a)+v[1]*Math.cos(a), v[2]];
const smooth = (t: number) => { const x = Math.max(0, Math.min(1, t)); return x*x*(3-2*x); };

/** Slow preparation, quick impact, then recovery. Shared by the tool and both gripping hands. */
export function workStroke(cycle: number): { lift: number; strike: number } {
  const t = ((cycle % 1)+1)%1;
  return { lift: smooth(t / 0.4) * (1-smooth((t-0.44)/0.14)),
    strike: smooth((t-0.44)/0.16) * (1-smooth((t-0.64)/0.36)) };
}

export interface ArmPose { elbow: Vec3; hand: Vec3; pitch: number; delta: Vec3 }
/** Two-bone 3D solve with an outward elbow pole. Held hands share the same rigid grip transform. */
export function armPose(joint: NonNullable<Part['joint']>, phase: number, action: FigureAction, ranged = false): ArmPose {
  const shoulder = joint.pivot, elbow = joint.elbow!, rest = joint.hand!, grip = joint.grip ?? rest;
  const held = joint.held || joint.side === 0;
  let delta: Vec3 = [0,0,0], pitch = 0;
  if (action === 'move') {
    if (held) { delta = [Math.sin(phase)*0.1, (1-Math.cos(phase*2))*0.025, 0]; pitch = Math.sin(phase)*0.018; }
    else {
      const swing = -Math.sin(phase)*joint.side*0.26;
      delta = sub(add(shoulder, rz(sub(rest, shoulder), swing)), rest);
      delta = add(delta, [0, (1-Math.cos(phase))*0.17, 0]); pitch = swing * 0.4;
    }
  } else if (action === 'work') {
    const {lift, strike} = workStroke(phase/(2*Math.PI));
    if (held) { delta = [lift*0.1+strike*1.1, lift*1.1-strike*(joint.tool==='hoe'?2.4:1.4), 0]; pitch = lift*0.35-strike*(joint.tool==='hoe'?2.35:1.8); }
    else delta = [strike*0.35, -strike*0.15, 0];
  } else if (action === 'attack') {
    const {ready,strike,recoil}=attackStroke(phase/(2*Math.PI));
    const mode=joint.attack??(held?(ranged?'firearm':joint.side<0?'guard':'slash'):'guard');
    if(mode==='firearm') {delta=[-ready*0.7-recoil*0.45,ready*3.8,0];pitch=ready*(joint.aim??-0.25)+recoil*0.035;}
    else if(mode==='crossbow') {delta=[-ready*0.35-recoil*0.12,ready*3.1,0];pitch=ready*(joint.aim??0);}
    else if(mode==='thrust'||mode==='throw') {
      delta=[-ready*0.5+strike*(joint.side===0?1.15:2.5),ready*0.6,0];
      pitch=ready*(joint.aim??(joint.side===0?-0.25:-1.1))+strike*0.12;
    } else if(mode==='bowDraw') {delta=[-ready*0.8+strike*1.1,ready*0.55,0];pitch=-ready*0.08;}
    else if(mode==='bowHold') {delta=[ready*0.3,ready*0.5,0];pitch=-ready*0.035;}
    else if(mode==='guard') {delta=[ready*0.35,ready*0.3,0];pitch=ready*0.05;}
    else {delta=[-ready*0.55+strike*2.15,ready*0.5,0];pitch=ready*0.3-strike*(joint.side===0?0.48:1.15);}
  } else if (action === 'idle') delta = [Math.sin(phase)*0.025, Math.sin(phase)*0.035, 0];
  if(joint.partner) {
    // Both arms constrain the same rigid grip. Independent reach clamping would pull a supporting hand off the weapon.
    const reachable=(pivot:Vec3,elbow:Vec3,hand:Vec3,amount:number):boolean=>{
      const target=add(add(grip,rz(sub(hand,grip),pitch*amount)),mul(delta,amount));
      return length(sub(target,pivot))<=length(sub(elbow,pivot))+length(sub(hand,elbow))-0.011;
    };
    const partner=joint.partner;
    if(!reachable(shoulder,elbow,rest,1)||!reachable(partner.pivot,partner.elbow,partner.hand,1)) {
      let low=0,high=1;
      for(let i=0;i<14;i++) {const mid=(low+high)/2;if(reachable(shoulder,elbow,rest,mid)&&reachable(partner.pivot,partner.elbow,partner.hand,mid)) low=mid;else high=mid;}
      delta=mul(delta,low);pitch*=low;
    }
  }
  let target = add(add(grip, rz(sub(rest, grip), pitch)), delta);
  const upper = length(sub(elbow, shoulder)), lower = length(sub(rest, elbow));
  const direction = norm(sub(target, shoulder));
  const d = Math.max(Math.abs(upper-lower)+0.01, Math.min(upper+lower-0.01, length(sub(target, shoulder))));
  target = add(shoulder, mul(direction, d));
  const projection = (upper*upper-lower*lower+d*d)/(2*d);
  const originalPole = sub(elbow, shoulder);
  let pole = sub(originalPole, mul(direction, dot(originalPole,direction)));
  if (length(pole)<0.0001) pole = cross(direction, [1,0,0]);
  const nextElbow = add(add(shoulder, mul(direction, projection)), mul(norm(pole), Math.sqrt(Math.max(0,upper*upper-projection*projection))));
  return { elbow: nextElbow, hand: target, pitch, delta };
}

/** Rigidly align one bone in 3D. No geometry scaling, so wrists, fingers and sleeves retain their shape. */
function aligned(part: Part, a: Vec3, b: Vec3, c: Vec3, d: Vec3): Part {
  const from = norm(sub(b,a)), to = norm(sub(d,c)), axis = cross(from,to), cosine = Math.max(-1,Math.min(1,dot(from,to)));
  const turn = (v: Vec3): Vec3 => {
    if (cosine>0.999999) return v;
    if (cosine < -0.99999) {
      const perpendicular=norm(cross(from,Math.abs(from[1])<0.9 ? [0,1,0] : [1,0,0]));
      return sub(mul(perpendicular,2*dot(perpendicular,v)),v);
    }
    const first = cross(axis,v), second = cross(axis,first);
    return add(add(v,first),mul(second,1/Math.max(0.00001,1+cosine)));
  };
  return { ...part, pos:add(c,turn(sub(part.pos,a))), axes:part.axes.map(turn) as unknown as Part['axes'] };
}

export function articulatedArm(part: Part, phase: number, action: FigureAction, ranged: boolean): Part {
  const joint = part.joint!, pose = armPose(joint,phase,action,ranged);
  if (joint.segment==='upper') return aligned(part,joint.pivot,joint.elbow!,joint.pivot,pose.elbow);
  if (joint.segment==='lower') return aligned(part,joint.elbow!,joint.hand!,pose.elbow,pose.hand);
  if (!joint.held && joint.side!==0) return aligned(part,joint.elbow!,joint.hand!,pose.elbow,pose.hand);
  return { ...part, pos:add(pose.hand,rz(sub(part.pos,joint.hand!),pose.pitch)),
    axes:part.axes.map(v=>rz(v,pose.pitch)) as unknown as Part['axes'] };
}
