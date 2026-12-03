import { ball, limb, loft, type Part, type Vec3 } from './figures3d';

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export function elbowOf(shoulder: Vec3, hand: Vec3): Vec3 {
  const side = Math.sign(shoulder[2]) || 1;
  return [(shoulder[0] + hand[0]) / 2, (shoulder[1] + hand[1]) / 2 - 0.6,
    (shoulder[2] + hand[2]) / 2 + side * 0.45];
}

/** Palm planes and three phalanges per finger; the curled grip actually closes around a carried shaft. */
export function figureHand(at: Vec3, side: number, gripping: boolean): Part[] {
  const p: Part[] = [loft('s', at, [
    { y: -0.5, x: 0.02, rx: 0.2, rz: 0.28 }, { y: -0.2, x: 0.04, rx: 0.27, rz: 0.34 },
    { y: 0.25, rx: 0.22, rz: 0.3 }, { y: 0.52, rx: 0.17, rz: 0.22 },
  ], 16)];
  for (let finger = 0; finger < 4; finger++) {
    const z = side * (-0.23 + finger * 0.15), length = finger === 0 || finger === 3 ? 0.38 : 0.46;
    const a = add(at, [0.1, -0.23, z]);
    const b = add(a, [gripping ? 0.33 : 0.09, -length * 0.65, 0]);
    const c = add(b, [gripping ? -0.03 : 0.06, gripping ? -0.1 : -length * 0.55, 0]);
    const d = add(c, [gripping ? -0.19 : 0.01, gripping ? 0.06 : -0.13, 0]);
    p.push(limb('s', a, b, 0.095, 0.085), limb('s', b, c, 0.085, 0.072), limb('s', c, d, 0.072, 0.055),
      ball('s', b, [0.09, 0.1, 0.09], 10));
  }
  const thumb = add(at, [0.04, 0.05, -side * 0.31]);
  const bend = add(thumb, [0.3, -0.18, -side * 0.09]);
  p.push(limb('s', thumb, bend, 0.13, 0.1), limb('s', bend, add(bend, [0.05, -0.28, side * 0.14]), 0.1, 0.07));
  return p;
}

/** Detailed anatomical arm, with elbow and wrist segments independently available to the animator. */
export function figureArm(sleeve: string, shoulder: Vec3, hand: Vec3, forearm: string, held: boolean): Part[] {
  const side = Math.sign(shoulder[2]) || 1, elbow = elbowOf(shoulder, hand);
  const along = (t: number): Vec3 => [shoulder[0] + (elbow[0] - shoulder[0]) * t,
    shoulder[1] + (elbow[1] - shoulder[1]) * t, shoulder[2] + (elbow[2] - shoulder[2]) * t];
  const rig = (parts: Part[], segment: 'upper' | 'lower' | 'hand'): Part[] => parts.map(p => ({ ...p,
    joint: { kind: 'arm', side, pivot: shoulder, elbow, hand, held, segment } }));
  return [
    ...rig([limb(sleeve, shoulder, elbow, 0.78, 0.56),
      limb('t', along(sleeve === 's' ? 0.3 : 0), along(0.7), sleeve === 's' ? 0.9 : 0.85, 0.82)], 'upper'),
    ...rig([ball(forearm, elbow, [0.56, 0.59, 0.55], 18), limb(forearm, elbow, hand, 0.6, 0.29),
      ...[0, 1].map(i => limb(forearm, add(elbow, [0.12 + i * 0.12, -0.2, side * 0.16]),
        add(hand, [0.08 + i * 0.1, 0.36, side * 0.12]), 0.035, 0.025))], 'lower'),
    ...rig(figureHand(hand, side, held), 'hand'),
  ];
}

/** Secondary motion is shared by the entire attachment, so straps and buckles never drift apart. */
export function attached(parts: Part[], kind: 'cloth' | 'gear' | 'head', pivot: Vec3): Part[] {
  return parts.map(p => ({ ...p, secondary: { kind, pivot } }));
}
