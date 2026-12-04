import type { Figure, Part, Vec3 } from './figures3d';
import { articulatedArm, workStroke } from './figureKinematics';
import { attackStroke } from './figureAttack';

export const MOTION_FRAMES = 24;
export const IDLE_FRAMES = 12;
export const ATTACK_FRAMES = 16;
export const WORK_FRAMES = 24;
export type FigureAction = 'move' | 'idle' | 'attack' | 'work';
export const WALK_HALF_STRIDE = 3;
export const WALK_STANCE = 0.6;
/** Ground travel per complete left/right cycle, in model units. */
export const WALK_CYCLE_DISTANCE = 2 * WALK_HALF_STRIDE / WALK_STANCE;
/** A nearly extended stance leg: lowest at double support, highest over the planted foot. */
export const walkPelvisHeight = (phase: number): number => -0.05 - 0.275 * (1 + Math.cos(phase * 2));

/** Accelerate/decelerate only at the ends of the route, rather than stopping at every hex. */
export function travelFraction(time: number): number {
  const t = Math.max(0, Math.min(1, time)), ramp = 0.12;
  return t < ramp ? t * t / (2 * ramp * (1 - ramp))
    : t > 1 - ramp ? 1 - (1 - t) ** 2 / (2 * ramp * (1 - ramp))
      : (t - ramp / 2) / (1 - ramp);
}

function rotate(v: Vec3, angle: number, axis: 'x' | 'y' | 'z'): Vec3 {
  const c = Math.cos(angle), s = Math.sin(angle);
  return axis === 'z' ? [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]]
    : axis === 'y' ? [v[0] * c - v[2] * s, v[1], v[0] * s + v[2] * c]
      : [v[0], v[1] * c - v[2] * s, v[1] * s + v[2] * c];
}
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const distance = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

function turned(p: Part, pivot: Vec3, angle: number, axis: 'x' | 'y' | 'z' = 'z', delta: Vec3 = [0, 0, 0]): Part {
  return { ...p, pos: add(add(rotate(sub(p.pos, pivot), angle, axis), pivot), delta),
    axes: p.axes.map((v) => rotate(v, angle, axis)) as unknown as Part['axes'] };
}

/** Two-bone leg solve: a planted foot travels backwards beneath the body, then lifts and swings forward.
 * Bones retain their lengths; the knee is solved independently instead of moving a rigid leg as a pendulum. */
export function legPose(joint: NonNullable<Part['joint']>, phase: number, bounce: number): { hip: number; knee: number; ankle: Vec3; joint: Vec3; pitch: number } {
  const hip = joint.pivot, knee = joint.knee!, ankle = joint.ankle!;
  const quadruped = joint.gaitOffset !== undefined;
  const cycle = ((phase / (2 * Math.PI) + (joint.gaitOffset ?? (joint.side > 0 ? 0 : 0.5))) % 1 + 1) % 1;
  const stance = quadruped ? 0.68 : WALK_STANCE;
  const swing = Math.max(0, (cycle - stance) / (1 - stance));
  // Match backward stance velocity at toe-off and heel strike; avoid an abrupt swing-foot stop.
  const progress = cycle < stance ? 1 - cycle / stance : swing * swing * (3 - 2 * swing)
    - (1 - stance) / stance * swing * (1 - swing) * (1 - 2 * swing);
  const upper = distance(hip, knee), lower = distance(knee, ankle);
  const pitch = cycle < stance ? 0.10 * Math.max(0, 1 - cycle / 0.12)
    - 0.18 * Math.max(0, (cycle - stance + 0.1) / 0.1) : 0.10 - 0.28 * Math.cos(swing * Math.PI / 2);
  // Keep the contacting heel/toe on the ground while the foot rolls, then clear it during swing.
  const contactX = pitch >= 0 ? quadruped ? -0.6 : -0.85 : quadruped ? 1.0 : 2.05;
  const soleLift = (quadruped ? 1.4 : 1.37) * (Math.cos(pitch) - 1) - contactX * Math.sin(pitch);
  const y = ankle[1] + Math.sin(swing * Math.PI) ** 2 * 0.9 + soleLift - bounce;
  const reach = upper + lower - 0.025;
  const maxStride = Math.sqrt(Math.max(0, reach * reach - (hip[1] - y) ** 2));
  const x = Math.max(hip[0] - maxStride, Math.min(hip[0] + maxStride, hip[0] + (progress * 2 - 1) * (quadruped ? 2.5 : WALK_HALF_STRIDE)));
  const target: Vec3 = [x, y, ankle[2]];
  const d = Math.max(Math.abs(upper - lower) + 0.01, Math.min(upper + lower - 0.025, distance(hip, target)));
  const direction = Math.atan2(target[0] - hip[0], hip[1] - target[1]);
  const bend = Math.acos(Math.max(-1, Math.min(1, (upper * upper + d * d - lower * lower) / (2 * upper * d))));
  const pole = Math.sign(knee[0] - (hip[0] + (ankle[0] - hip[0]) * upper / (upper + lower))) || 1;
  const nextKnee: Vec3 = [hip[0] + Math.sin(direction + bend * pole) * upper,
    hip[1] - Math.cos(direction + bend * pole) * upper, knee[2]];
  const angle = (a: Vec3, b: Vec3) => Math.atan2(b[1] - a[1], b[0] - a[0]);
  return { hip: angle(hip, nextKnee) - angle(hip, knee), knee: angle(nextKnee, target) - angle(knee, ankle),
    ankle: target, joint: nextKnee, pitch };
}

export function actionFrames(action: FigureAction): number {
  return action === 'move' ? MOTION_FRAMES : action === 'idle' ? IDLE_FRAMES : action === 'work' ? WORK_FRAMES : ATTACK_FRAMES;
}

/** Shared authored poses: compiled into GPU bone clips for live units, also available to offline art studies. */
export function actionFigure(fig: Figure, frame: number, action: FigureAction, spinPropellers=true): Figure {
  if(action==='work' && !/^(worker|terrace_builder)(:|$)/.test(fig.key)) {
    return actionFigure(fig,frame/WORK_FRAMES*IDLE_FRAMES,'idle',spinPropellers);
  }
  const frames = actionFrames(action);
  const phase = (action==='attack'?Math.max(0,Math.min(1,frame/(frames-1))):((frame % frames) + frames) % frames / frames) * Math.PI * 2;
  const key = fig.key.split(':')[0];
  const ship = /galley|longship|work_boat|caravel|frigate|indiaman|ironclad|destroyer|transport|carrier/.test(key);
  const air = /^(fighter|bomber|drone)$/.test(key);
  const machine = /^(tank|flak|catapult|trebuchet|cannon|artillery|combat_robot)$/.test(key);
  const mounted = /horse|knight|gendarme|cavalry|chariot|elephant|merchant/.test(key);
  const ranged = /archer|longbow|crossbow|musket|rifle|infantry|janissary|arquebus|bandeirante/.test(key);
  const moving = action === 'move', idle = action === 'idle';
  const pulse = Math.sin(frame / (frames - 1) * Math.PI);
  const strike = Math.sin(Math.max(0, frame / (frames - 1) - 0.2) / 0.8 * Math.PI);
  const work = workStroke(frame / frames);
  const attack=attackStroke(frame/(frames-1));
  const bounce = moving ? ship ? Math.sin(phase * 2) * 0.13 : air ? Math.sin(phase) * 0.22
    : machine ? Math.cos(phase * 2) * 0.07 : mounted ? -0.55 + (1 - Math.cos(phase * 4)) * 0.05
      : walkPelvisHeight(phase) : 0;
  const roll = ship ? Math.sin(phase) * (moving ? 0.025 : 0.012) : air ? Math.sin(phase) * 0.025 : 0;
  const parts = fig.parts.map((original): Part => {
    const joint = original.joint;
    let p = original;
    const leg = joint?.kind === 'leg';
    if(joint?.kind==='propeller') {
      // Offline studies use a resolvable turn per clip; live rigs add continuous spin after sampling the aircraft pose.
      if(spinPropellers) p=turned(p,joint.pivot,-phase,'x');
    } else if (joint?.kind === 'arm' && joint.elbow && joint.hand) {
      p = articulatedArm(p, action === 'attack' ? frame / (frames-1) * Math.PI * 2 : phase, action, ranged);
    } else if (moving && joint) {
      if (joint.kind === 'leg' && joint.knee && joint.ankle && key !== 'chariot') {
        const pose = legPose(joint, phase, bounce);
        p = joint.segment === 'upper' ? turned(p, joint.pivot, pose.hip)
          : joint.segment === 'lower' ? turned(p, joint.knee, pose.knee, 'z', sub(pose.joint, joint.knee))
            : turned(p, joint.ankle, pose.pitch, 'z', sub(pose.ankle, joint.ankle));
      } else if (!(joint.segment && key === 'chariot')) {
        const angle = joint.kind === 'wheel' ? -phase
          : Math.sin(phase) * joint.side * (joint.kind === 'arm' ? joint.side > 0 ? -0.055 : -0.24 : 0.2);
        p = turned(p, joint.pivot, angle);
      }
    } else if (action === 'attack') {
      if (joint?.kind === 'arm') p = turned(p, joint.pivot, ranged ? pulse * 0.045
        : joint.side >= 0 ? -0.3 * pulse + strike * 0.95 : strike * -0.12);
    } else if (idle && !leg && !ship && !air && !machine) {
      const breath = Math.sin(phase);
      if (p.shape.kind === 'loft' && p.pos[1] < 2 && p.shape.rings.some((r) => r.y > 14 && r.y < 17)) {
        p = { ...p, shape: { ...p.shape, rings: p.shape.rings.map((r) => r.y > 12 && r.y < 17.5
          ? { ...r, rx: r.rx * (1 + breath * 0.022), rz: r.rz * (1 + breath * 0.012) } : r) } };
      }
      if (p.secondary?.kind === 'head') p = turned(p, p.secondary.pivot, breath * 0.045, 'y');
      if (p.pos[1] > 10 || (p.secondary && p.secondary.pivot[1]>10)) p = { ...p, pos: add(p.pos, [breath * 0.12, breath * 0.035, 0]) };
    }
    if (action === 'attack') {
      if (!leg && !ship && !air && !machine) p = turned(p, [0, mounted ? 17 : 10, 0], ranged?-attack.recoil*0.015:-strike*0.09);
      if (!leg && !ship && !air && !machine) p = turned(p,[0,mounted?17:10,0],ranged?(attack.ready-attack.strike)*0.06:attack.ready*0.1-attack.strike*0.27,'y');
      if ((ranged && !leg) || machine || ship) p = { ...p, pos: add(p.pos, [-strike * 0.35, 0, 0]) };
      if(machine) p=turned(p,[0,3,0],attack.recoil*0.025);
      if(ship) p=turned(p,[0,1.5,0],-attack.recoil*0.055,'x',[attack.strike*0.8,0,0]);
      if(air) p=turned(p,[0,11,0],attack.ready*0.16-attack.strike*0.3,'x',[attack.strike*0.6,-attack.strike*0.35,0]);
    }
    const motion=original.motion;
    if(motion) {
      if(action==='attack'&&(motion.kind==='recoil'||motion.kind==='projectile')) {
        const amount=motion.amount*(motion.kind==='recoil'?-attack.recoil:attack.strike);
        p={...p,pos:add(p.pos,(motion.direction??[1,0,0]).map(v=>v*amount) as unknown as Vec3)};
      } else if(action==='attack'&&motion.kind==='lever') p=turned(p,motion.pivot,attack.strike*motion.amount,motion.axis??'z');
      else if(moving&&motion.kind==='oar') p=turned(p,motion.pivot,Math.sin(phase)*motion.amount,motion.axis??'y');
      else if((moving||idle)&&motion.kind==='sail') p=turned(p,motion.pivot,Math.sin(phase-0.4)*motion.amount,motion.axis??'x');
    }
    if (action === 'work' && !leg && !ship && !air && !machine) p = turned(p,[0,10,0],work.lift*0.035-work.strike*(key==='terrace_builder'?0.38:0.18));
    if (moving && !ship && !air && !machine && !mounted && !leg) {
      // The shoulders counter the legs; the planted lower body keeps its ground contact.
      p = turned(p, [0, 10, 0], Math.sin(phase) * 0.035, 'y', [0, 0, Math.cos(phase) * 0.1]);
    }
    const attachment = p.secondary;
    if (attachment && (moving || idle || action === 'work')) {
      const lag = attachment.kind === 'cloth' ? 0.65 : 0.4;
      const angle = Math.sin(phase * (attachment.kind === 'gear' ? 2 : 1) - lag)
        * (attachment.kind === 'cloth' ? moving ? 0.075 : 0.015 : attachment.kind === 'gear' ? moving ? 0.025 : 0.006 : 0);
      if (angle) p = turned(p,attachment.pivot,angle);
      if (attachment.kind === 'head' && moving) p = turned(p,attachment.pivot,-Math.sin(phase)*0.028,'y',[0,-bounce*0.28,0]);
      if (attachment.kind === 'head' && action==='work') p = turned(p,attachment.pivot,-work.strike*0.15);
      if (attachment.kind === 'ear') p = turned(p,attachment.pivot,Math.sin(phase*0.5+attachment.pivot[2])*0.07,'x');
      if (attachment.kind === 'tail') p = turned(p,attachment.pivot,Math.sin(phase-0.8)*(moving?0.13:0.06),'x');
      if (attachment.kind === 'trunk') p = turned(p,attachment.pivot,Math.sin(phase-0.6)*(moving?0.035:0.018));
    }
    const pos = rotate(p.pos, roll, 'x');
    return { ...p, pos: [pos[0], pos[1] + bounce, pos[2]],
      axes: p.axes.map((v) => rotate(v, roll, 'x')) as unknown as Part['axes'] };
  });
  return { ...fig, key: `${fig.key}:${action}:${frame}`, parts };
}

export function movingFigure(fig: Figure, frame: number): Figure { return actionFigure(fig, frame, 'move'); }
