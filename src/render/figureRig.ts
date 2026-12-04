import { actionFigure, actionFrames, type FigureAction } from './figureMotion';
import { lowPolyMesh, VERTEX_FLOATS, type Figure, type Part, type Vec3 } from './figures3d';

/** Fits WebGL2's minimum vertex-uniform budget, including Pixi's transforms. */
export const MAX_FIGURE_BONES = 40;
export interface FigureRig {
  readonly muzzles: readonly (NonNullable<Part['muzzle']> & {bone:number})[];
  readonly projectiles:readonly (NonNullable<Part['projectile']>&{bone:number})[];
  readonly ammunition:Float32Array;
  readonly rotors:readonly {bone:number;pivot:Vec3}[];
  readonly data: Float32Array;
  readonly bones: Float32Array;
  readonly blendBones: Float32Array;
  readonly boneCount: number;
  readonly clips: Record<FigureAction, Float32Array[]>;
  readonly rotations: Record<FigureAction, Float32Array[]>;
}

/** Rest-to-pose quaternion, compiled once so runtime interpolation preserves rigid bone lengths. */
function rotation(m: Float32Array, at: number, out: Float32Array, q: number): void {
  const xx = m[at], yy = m[at + 5], zz = m[at + 10], trace = xx + yy + zz;
  let x: number, y: number, z: number, w: number;
  if (trace > 0) {
    const s = Math.sqrt(trace + 1) * 2;
    x = (m[at + 6] - m[at + 9]) / s; y = (m[at + 8] - m[at + 2]) / s;
    z = (m[at + 1] - m[at + 4]) / s; w = s / 4;
  } else if (xx > yy && xx > zz) {
    const s = Math.sqrt(1 + xx - yy - zz) * 2;
    x = s / 4; y = (m[at + 4] + m[at + 1]) / s; z = (m[at + 8] + m[at + 2]) / s;
    w = (m[at + 6] - m[at + 9]) / s;
  } else if (yy > zz) {
    const s = Math.sqrt(1 + yy - xx - zz) * 2;
    x = (m[at + 4] + m[at + 1]) / s; y = s / 4; z = (m[at + 9] + m[at + 6]) / s;
    w = (m[at + 8] - m[at + 2]) / s;
  } else {
    const s = Math.sqrt(1 + zz - xx - yy) * 2;
    x = (m[at + 8] + m[at + 2]) / s; y = (m[at + 9] + m[at + 6]) / s; z = s / 4;
    w = (m[at + 1] - m[at + 4]) / s;
  }
  const length = Math.hypot(x, y, z, w);
  out[q] = x / length; out[q + 1] = y / length; out[q + 2] = z / length; out[q + 3] = w / length;
}

/** Rigid rest-to-pose matrix, column major. Part axes are orthonormal. */
function transform(rest: Part, pose: Part): Float32Array {
  const m = new Float32Array(16);
  for (let col = 0; col < 3; col++) for (let row = 0; row < 3; row++) {
    m[col * 4 + row] = pose.axes.reduce((n, axis, k) => n + axis[row] * rest.axes[k][col], 0);
  }
  for (let row = 0; row < 3; row++) m[12 + row] = pose.pos[row]
    - m[row] * rest.pos[0] - m[4 + row] * rest.pos[1] - m[8 + row] * rest.pos[2];
  m[15] = 1;
  return m;
}

/** Compile once per encountered model. Keyframes contain bone transforms, never rendered images. */
export function rigFigure(figure: Figure): FigureRig {
  const canWork=/^(worker|terrace_builder)(:|$)/.test(figure.key);
  const actions: FigureAction[] = canWork ? ['move', 'idle', 'attack', 'work'] : ['move', 'idle', 'attack'];
  const poses = actions.map((action) => Array.from({ length: actionFrames(action) }, (_, f) => actionFigure(figure, f, action,false)));
  const transforms: Float32Array[][] = [];
  const unique = new Map<string, number>();
  const assignments: number[] = [];
  for (let p = 0; p < figure.parts.length; p++) {
    const matrices = poses.flatMap((clip) => clip.map((pose) => transform(figure.parts[p], pose.parts[p])));
    // Parts on the same articulated segment share a bone, including weapon and clothing details.
    const rotor=figure.parts[p].joint?.kind==='propeller'?`:rotor:${figure.parts[p].joint!.pivot.join(',')}`:'';
    const key = matrices.map((m) => Array.from(m, (v) => Math.round(v * 10000)).join(',')).join(';')+rotor;
    let bone = unique.get(key);
    if (bone === undefined) {
      bone = unique.size;
      unique.set(key, bone);
      transforms.push(matrices);
    }
    assignments.push(bone);
  }
  if (transforms.length > MAX_FIGURE_BONES) throw new Error(`Figure ${figure.key} needs ${transforms.length} bones`);
  const meshes = figure.parts.map((part) => lowPolyMesh({ ...figure, parts: [part] }));
  const limbGroups = new Map<string, Partial<Record<'upper'|'lower',number>>>();
  const limbKey = (part: Part): string => `${part.joint!.kind}:${part.joint!.pivot.join(',')}:${(part.joint!.elbow ?? part.joint!.knee)?.join(',')}`;
  figure.parts.forEach((part,index)=>{
    const joint=part.joint;
    if(joint && (joint.segment==='upper'||joint.segment==='lower')) {
      const key=limbKey(part), group=limbGroups.get(key) ?? {};
      group[joint.segment]=assignments[index]; limbGroups.set(key,group);
    }
  });
  const vertices = meshes.reduce((n, mesh) => n + mesh.vertices, 0);
  const data = new Float32Array(vertices * VERTEX_FLOATS);
  const bones = new Float32Array(vertices);
  const blendBones = new Float32Array(vertices*2);
  const ammunition=new Float32Array(vertices);
  let at = 0;
  meshes.forEach((mesh, p) => {
    data.set(mesh.data, at * VERTEX_FLOATS);
    bones.fill(assignments[p], at, at + mesh.vertices);
    if(figure.parts[p].ammunition) ammunition.fill(1,at,at+mesh.vertices);
    const part=figure.parts[p], joint=part.joint;
    if(joint && (joint.segment==='upper'||joint.segment==='lower') && !'mMnyY'.includes(part.color)) {
      const other=limbGroups.get(limbKey(part))?.[joint.segment==='upper' ? 'lower' : 'upper'];
      const bend=joint.elbow ?? joint.knee;
      if(other!==undefined && bend) {
        const end=joint.hand ?? joint.ankle!;
        const direction=joint.segment==='upper' ? bend.map((v,k)=>v-joint.pivot[k]) : end.map((v,k)=>v-bend[k]);
        const length=Math.hypot(...direction);
        for(let v=0;v<mesh.vertices;v++) {
          const offset=v*VERTEX_FLOATS;
          const distance=Math.abs(direction.reduce((sum,d,k)=>sum+(mesh.data[offset+k]-bend[k])*d,0)/length);
          const t=Math.max(0,Math.min(1,distance/1.1)), weight=0.5*(1-t*t*(3-2*t));
          blendBones[(at+v)*2]=other; blendBones[(at+v)*2+1]=weight;
        }
      }
    }
    at += mesh.vertices;
  });
  let frame = 0;
  const clips = {} as FigureRig['clips'];
  for (const action of actions) {
    clips[action] = Array.from({ length: actionFrames(action) }, () => {
      const palette = new Float32Array(MAX_FIGURE_BONES * 16);
      transforms.forEach((matrices, bone) => palette.set(matrices[frame], bone * 16));
      frame++;
      return palette;
    });
  }
  const rotations = {} as FigureRig['rotations'];
  for (const action of actions) rotations[action] = clips[action].map((palette) => {
    const quaternions = new Float32Array(transforms.length * 4);
    for (let bone = 0; bone < transforms.length; bone++) rotation(palette, bone * 16, quaternions, bone * 4);
    return quaternions;
  });
  if(!canWork) { clips.work=clips.idle; rotations.work=rotations.idle; }
  const muzzles=figure.parts.flatMap((part,index)=>part.muzzle?[{...part.muzzle,bone:assignments[index]}]:[]);
  const projectiles=figure.parts.flatMap((part,index)=>part.projectile?[{...part.projectile,bone:assignments[index]}]:[]);
  const rotorBones=new Map<number,Vec3>();
  figure.parts.forEach((part,index)=>{if(part.joint?.kind==='propeller')rotorBones.set(assignments[index],part.joint.pivot);});
  const rotors=Array.from(rotorBones,([bone,pivot])=>({bone,pivot}));
  return { data, bones, blendBones, boneCount: transforms.length, clips, rotations, muzzles,projectiles,ammunition,rotors };
}

/** Continuous GPU bone palette. Reuses the caller's storage; no mesh rebuild or per-frame allocation. */
export function sampleFigureRig(rig: FigureRig, action: FigureAction, phase: number, out: Float32Array, weight = 1): void {
  const clip = rig.clips[action];
  const time = action === 'attack' ? Math.max(0, Math.min(1, phase)) * (clip.length - 1)
    : ((phase % 1) + 1) % 1 * clip.length;
  const frame = Math.floor(time), fraction = time - frame;
  const a = clip[frame], b = clip[(frame + 1) % clip.length];
  const qa = rig.rotations[action][frame], qb = rig.rotations[action][(frame + 1) % clip.length];
  const amount = Math.max(0, Math.min(1, weight));
  for (let bone = 0; bone < rig.boneCount; bone++) {
    const q = bone * 4, m = bone * 16;
    const dot = qa[q] * qb[q] + qa[q + 1] * qb[q + 1] + qa[q + 2] * qb[q + 2] + qa[q + 3] * qb[q + 3];
    const sign = dot < 0 ? -1 : 1;
    let left = 1 - fraction, right = fraction;
    if (Math.abs(dot) < 0.9995) {
      const angle = Math.acos(Math.min(1, Math.abs(dot))), sine = Math.sin(angle);
      left = Math.sin((1 - fraction) * angle) / sine; right = Math.sin(fraction * angle) / sine;
    }
    let x = qa[q] * left + qb[q] * right * sign, y = qa[q + 1] * left + qb[q + 1] * right * sign;
    let z = qa[q + 2] * left + qb[q + 2] * right * sign, w = qa[q + 3] * left + qb[q + 3] * right * sign;
    const restSign = w < 0 ? -1 : 1;
    x *= amount; y *= amount; z *= amount; w = w * amount + restSign * (1 - amount);
    const length = Math.hypot(x, y, z, w); x /= length; y /= length; z /= length; w /= length;
    out[m] = 1 - 2 * (y * y + z * z); out[m + 1] = 2 * (x * y + z * w); out[m + 2] = 2 * (x * z - y * w); out[m + 3] = 0;
    out[m + 4] = 2 * (x * y - z * w); out[m + 5] = 1 - 2 * (x * x + z * z); out[m + 6] = 2 * (y * z + x * w); out[m + 7] = 0;
    out[m + 8] = 2 * (x * z + y * w); out[m + 9] = 2 * (y * z - x * w); out[m + 10] = 1 - 2 * (x * x + y * y); out[m + 11] = 0;
    for (let j = 12; j < 15; j++) out[m + j] = (a[m + j] + (b[m + j] - a[m + j]) * fraction) * amount;
    out[m + 15] = 1;
  }
  if(rig.rotors.length) {
    const angle=-Math.PI*2*4*(action==='attack'?Math.max(0,Math.min(1,phase)):phase)*amount;
    const c=Math.cos(angle),s=Math.sin(angle);
    for(const rotor of rig.rotors) {
      const m=rotor.bone*16,py=rotor.pivot[1],pz=rotor.pivot[2];
      const dy=py*(1-c)+pz*s,dz=pz*(1-c)-py*s;
      // Compose local rotor rotation with the sampled fuselage transform; the hub stays attached while banking.
      for(let row=0;row<3;row++) {
        const y=out[m+4+row],z=out[m+8+row];
        out[m+4+row]=y*c+z*s;out[m+8+row]=z*c-y*s;
        out[m+12+row]+=y*dy+z*dz;
      }
    }
  }
}
