/**
 * Low-poly models of all units – our own design. Every unit should be recognizable by headgear, armor and weapon
 * (player color on clothing, shields, sails, vehicles).
 * Coordinates as in figures3d.ts: x = facing, y = up, z = right side; feet/waterline at y = 0.
 * Weapon hand right (+z), shield left (−z).
 */
import { ball, box, disc, type Figure, moved, type Part, rod, scaled, type Vec3 } from './blockyFigures3d';

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const UP: [number, number, number] = [0, 0, 0];

// ---------------------------------------------------------------- Headgear

type HeadKind =
  | 'bare' | 'band' | 'scout' | 'hood' | 'monk' | 'leather' | 'fur' | 'round' | 'nasal' | 'crest' | 'galea' | 'tiara'
  | 'morion' | 'kettle' | 'feather' | 'bork' | 'shako' | 'steel' | 'kabuto' | 'jaguar' | 'straw' | 'brim' | 'cap'
  | 'greathelm' | 'plume' | 'kepi';

/** Head (skin, eyes) including headgear; hc = head center. */
function headParts(kind: HeadKind, hc: Vec3): Part[] {
  const at = (x: number, y: number, z: number): Vec3 => add(hc, [x, y, z]);
  const face = [ball('s', hc, [2.3, 2.6, 2.2]), box('k', at(2.1, 0.3, 0.9), [0.4, 0.6, 0.5]), box('k', at(2.1, 0.3, -0.9), [0.4, 0.6, 0.5])];
  const hair = ball('h', at(-0.6, 1, 0), [2.4, 2, 2.4]);
  const band = disc('t', at(-0.1, 0.9, 0), 2.45, 0.8, UP);
  const greathelm = [
    disc('m', at(0, 0.4, 0), 2.75, 5.2, UP, 10),
    box('k', at(2.65, 0.6, 0), [0.4, 0.5, 3]),
    box('M', at(2.7, -0.6, 0), [0.3, 2, 0.4]),
  ];
  const g: Record<HeadKind, Part[]> = {
    bare: [hair],
    band: [hair, band],
    scout: [hair, band, rod('c', at(-1.8, 1.5, 0.8), at(-2.8, 5, 1.2), 0.4, 0.1, 4)],
    hood: [ball('t', at(-0.8, 0.5, 0), [2.6, 3, 2.7])],
    monk: [ball('w', at(-0.8, 0.5, 0), [2.6, 3, 2.7])],
    leather: [ball('l', at(-0.4, 1, 0), [2.5, 2, 2.5]), box('h', at(1.7, -1.6, 0), [1.4, 1.6, 2.6])],
    fur: [disc('l', at(-0.2, 1.6, 0), 2.7, 2.6, UP), disc('h', at(-0.2, 0.5, 0), 2.8, 0.6, UP)],
    round: [ball('M', at(-0.1, 0.9, 0), [2.55, 2.2, 2.5])],
    nasal: [ball('M', at(-0.1, 0.9, 0), [2.55, 2.2, 2.5]), box('M', at(2.4, 0.1, 0), [0.5, 1.8, 0.6]), rod('M', at(0, 2.8, 0), at(0, 4, 0), 0.6, 0.05, 4)],
    crest: [
      ball('y', at(-0.1, 0.6, 0), [2.7, 2.6, 2.6]),
      box('k', at(2.45, 0.4, 0), [0.4, 0.5, 2.6]),
      box('t', at(-0.6, 3.4, 0), [5.2, 1.8, 0.8]),
      box('T', at(-3, 2.2, 0), [0.8, 2.6, 0.7]),
    ],
    galea: [ball('m', at(-0.2, 0.9, 0), [2.55, 2.2, 2.5]), box('t', at(-0.2, 3.2, 0), [3.4, 1.4, 0.7]), box('m', at(-2.2, -0.6, 0), [0.6, 1.4, 4])],
    tiara: [disc('c', at(-0.2, 1.6, 0), 2.6, 3, UP), disc('y', at(-0.2, 0.4, 0), 2.65, 0.6, UP)],
    morion: [ball('m', at(-0.1, 1, 0), [2.5, 2.3, 2.5]), disc('M', at(0, 0.3, 0), 3.6, 0.4, UP, 12), box('m', at(-0.1, 3, 0), [3.8, 1.4, 0.5])],
    kettle: [ball('M', at(-0.1, 1, 0), [2.5, 2.1, 2.5]), disc('M', at(0, 0.6, 0), 3.9, 0.4, UP, 12)],
    feather: [
      disc('h', at(0, 1.2, 0), 3.8, 0.4, UP, 12),
      disc('h', at(-0.2, 2.2, 0), 2.2, 2, UP),
      rod('c', at(-1, 2.4, 1.6), at(-4, 5.5, 2.2), 0.55, 0.15, 4),
    ],
    bork: [disc('c', at(-1.2, 3.6, 0), 2.2, 6, [0, 0, 25]), disc('y', at(-0.1, 0.8, 0), 2.55, 0.7, UP)],
    shako: [
      disc('n', at(-0.1, 2.6, 0), 2.5, 3.8, UP),
      box('n', at(2.2, 0.9, 0), [1.6, 0.3, 3]),
      ball('t', at(0.6, 4.9, 0), [0.7, 1, 0.7], 6),
      box('y', at(2.5, 2.4, 0), [0.3, 1, 0.8]),
    ],
    steel: [ball('g', at(0, 1, 0), [2.7, 2, 2.7]), disc('g', at(0, 0.5, 0), 3.4, 0.35, UP, 12)],
    kabuto: [
      ball('n', at(-0.1, 1, 0), [2.6, 2.2, 2.6]),
      disc('T', at(-0.9, -0.2, 0), 3.4, 1.8, [0, 0, 0], 10),
      rod('y', at(1.8, 2.2, 0.8), at(2.6, 4.4, 1.8), 0.3, 0.15, 4),
      rod('y', at(1.8, 2.2, -0.8), at(2.6, 4.4, -1.8), 0.3, 0.15, 4),
    ],
    jaguar: [
      ball('y', at(-0.5, 1, 0), [2.8, 2.5, 2.7]),
      box('y', at(1.9, 2.4, 0), [1.8, 0.9, 2.6]),
      box('k', at(-0.8, 3.2, 1), [0.8, 0.4, 0.8]),
      box('k', at(-2, 2, -1.4), [0.8, 0.8, 0.4]),
      box('k', at(-1.6, 2.4, 1.6), [0.8, 0.8, 0.4]),
      rod('y', at(0.6, 3, 1.4), at(0.6, 4.2, 1.6), 0.6, 0.1, 4),
      rod('y', at(0.6, 3, -1.4), at(0.6, 4.2, -1.6), 0.6, 0.1, 4),
    ],
    straw: [hair, rod('y', at(0, 0.8, 0), at(0, 3.8, 0), 4.3, 0.2, 10)],
    brim: [disc('W', at(0, 1, 0), 3.9, 0.4, UP, 12), disc('W', at(-0.1, 2.2, 0), 2.1, 2.2, UP)],
    cap: [ball('T', at(-0.3, 1.1, 0), [2.5, 1.9, 2.5]), box('T', at(2.4, 0.6, 0), [1.8, 0.35, 2.6])],
    greathelm: [...greathelm, ball('t', at(0, 3.3, 0), [1, 0.8, 1], 6)],
    plume: [...greathelm, ball('c', at(-1, 3.9, 0), [2, 1.4, 1.2], 6)],
    kepi: [
      disc('n', at(-0.2, 1.9, 0), 2.3, 2.4, [0, 0, -10]),
      box('h', at(2.2, 0.8, 0), [1.6, 0.3, 2.6]),
      disc('t', at(-0.4, 3.1, 0), 2.1, 0.3, [0, 0, -10]),
    ],
  };
  return [...face, ...g[kind]];
}

// ---------------------------------------------------------------- Foot soldiers

type Body = 'tunic' | 'chain' | 'plate' | 'lamellar' | 'coat' | 'robe' | 'gambeson' | 'bare';

interface Foot {
  head: HeadKind;
  body: Body;
  legs?: string;
  /** Long skirt/coat reaching below the knees. */
  long?: boolean;
}

interface Hands {
  right?: Vec3;
  left?: Vec3;
}

const RIGHT: Vec3 = [1.4, 10.5, 3.7];
const LEFT: Vec3 = [1.4, 10.5, -3.7];

function mainColor(b: Body): string {
  return b === 'robe' ? 'w' : b === 'bare' ? 's' : b === 'lamellar' ? 'T' : 't';
}

/** Arm from shoulder to hand, elbow slightly outwards and down. */
function arm(sleeve: string, shoulder: Vec3, hand: Vec3): Part[] {
  const side = Math.sign(shoulder[2]) || 1;
  const elbow: Vec3 = [
    (shoulder[0] + hand[0]) / 2,
    (shoulder[1] + hand[1]) / 2 - 0.8,
    (shoulder[2] + hand[2]) / 2 + side * 0.5,
  ];
  return [rod(sleeve, shoulder, elbow, 1.15, 1.05), rod(sleeve, elbow, hand, 1, 0.9), ball('s', hand, [0.85, 0.85, 0.85], 6)];
}

/**
 * Torso, arms and head; built in standing coordinates and moved by d (rider: higher and a bit back).
 * Hands are given in figure coordinates.
 */
function upper(o: Foot, d: Vec3, h: Hands): Part[] {
  const main = mainColor(o.body);
  const p: Part[] = [box(main, [0, 14.2, 0], [3.6, 6.4, 5.4])];
  switch (o.body) {
    case 'chain':
      p.push(box('M', [0, 16, 0], [3.9, 3, 5.8]));
      break;
    case 'plate':
      p.push(box('m', [1.5, 14, 0], [1, 5.8, 4.6]), ball('M', [0, 17, 3], [1.7, 1.3, 1.7], 6), ball('M', [0, 17, -3], [1.7, 1.3, 1.7], 6));
      break;
    case 'lamellar':
      p.push(box('y', [0, 16.9, 0], [3.8, 0.5, 5.6]), box('y', [0, 13.6, 0], [3.8, 0.4, 5.6]), box('T', [0, 16.3, 3.4], [2.6, 2.6, 1]), box('T', [0, 16.3, -3.4], [2.6, 2.6, 1]));
      break;
    case 'gambeson':
      for (const y of [12.8, 14.6, 16.4]) p.push(box('T', [0, y, 0], [3.7, 0.4, 5.5]));
      break;
    case 'coat':
      p.push(box('y', [1.85, 15.6, 0.4], [0.3, 0.5, 0.5]), box('y', [1.85, 13.8, 0.4], [0.3, 0.5, 0.5]), box('c', [0.4, 17.4, 0], [2.6, 0.7, 4]));
      break;
    case 'robe':
      p.push(box('t', [1.85, 14.2, 1], [0.3, 6.4, 0.7]), box('t', [1.85, 14.2, -1], [0.3, 6.4, 0.7]));
      break;
    default:
      break;
  }
  if (o.body !== 'robe' && o.body !== 'bare') p.push(box('l', [0, 11.4, 0], [4, 1, 6]), box('y', [2.05, 11.4, 0], [0.3, 0.8, 0.9]));
  const sleeve = o.body === 'plate' ? 'M' : main;
  const local = (v: Vec3): Vec3 => [v[0] - d[0], v[1] - d[1], v[2] - d[2]];
  p.push(...arm(sleeve, [0, 16.6, 3.4], local(h.right ?? RIGHT)), ...arm(sleeve, [0, 16.6, -3.4], local(h.left ?? LEFT)));
  p.push(box('s', [0, 17.9, 0], [1.6, 1.4, 1.8]), ...headParts(o.head, [0.2, 20.2, 0]));
  return moved(p, d);
}

/** Standing figure, ≈ 23 units tall (without headgear). */
function foot(o: Foot, h: Hands = {}): Part[] {
  const legs = o.legs ?? 'h';
  const boot = legs === 's' ? 'l' : 'B';
  const main = mainColor(o.body);
  const hips = o.body === 'bare' ? 't' : o.body === 'chain' ? 'M' : main;
  const p: Part[] = [
    box(boot, [0.3, 1.2, 1.5], [3.4, 2.4, 2.3]),
    box(boot, [0.3, 1.2, -1.5], [3.4, 2.4, 2.3]),
    box(legs, [0, 5.4, 1.5], [2.4, 6.2, 2.1]),
    box(legs, [0, 5.4, -1.5], [2.4, 6.2, 2.1]),
    box(hips, [0, 10, 0], [3.8, 3.2, 5.8]),
  ];
  if (o.long || o.body === 'robe') p.push(disc(main, [0, 7.4, 0], 3.1, 6.2, UP, 8));
  if (o.body === 'robe') p.push(box('t', [2.75, 7.4, 1], [0.3, 6, 0.7]), box('t', [2.75, 7.4, -1], [0.3, 6, 0.7]));
  if (o.body === 'coat' && !o.long) p.push(box(main, [-0.3, 8.6, 0], [3.5, 3, 5.9]));
  return [...p, ...upper(o, [0, 0, 0], h)];
}

/** Rider in the saddle (saddle height ≈ 15). */
function rider(o: Foot, h: Hands = {}, seat: Vec3 = [0, 0, 0]): Part[] {
  const legs = o.legs ?? 'h';
  const main = mainColor(o.body);
  const p: Part[] = [box(o.body === 'plate' ? 'M' : main, [-0.6, 16.4, 0], [3.6, 2, 5.2])];
  for (const z of [1, -1]) {
    p.push(
      rod(o.body === 'plate' ? 'M' : legs, [-0.6, 16, 2.4 * z], [2.2, 15.2, 3.5 * z], 1.15),
      rod(o.body === 'plate' ? 'M' : legs, [2.2, 15.2, 3.6 * z], [1.4, 11, 3.6 * z], 1, 0.9),
      box('B', [1.8, 10.6, 3.6 * z], [2.4, 1.4, 1.4]),
    );
  }
  const right = h.right ?? [1.6, 18.6, 3.6];
  const left = h.left ?? [2.4, 18, -2.4];
  return moved([...p, ...upper(o, [-0.6, 3.6, 0], { right, left })], seat);
}

// ---------------------------------------------------------------- Weapons

interface Gear extends Hands {
  parts: Part[];
}

const R = 3.85; // z of the weapon hand

const WEAPONS = {
  spear: (top = 29): Gear => ({
    right: [1.8, 12.5, R],
    parts: [rod('W', [1.5, 1.5, R], [2.3, top, R], 0.45), rod('m', [2.3, top, R], [2.4, top + 3.2, R], 0.9, 0.05, 4)],
  }),
  pike: (): Gear => ({
    right: [2.6, 12.6, 3.4],
    left: [3.4, 15.6, -0.8],
    parts: [rod('w', [-4.5, 4, 2.6], [12, 31, 0.6], 0.45), rod('m', [12, 31, 0.6], [13.6, 33.8, 0.4], 0.8, 0.05, 4)],
  }),
  javelins: (): Gear => ({
    right: [2, 13, R],
    parts: [
      rod('w', [1.6, 3, R], [2.2, 27, R], 0.4),
      rod('m', [2.2, 27, R], [2.3, 29.4, R], 0.7, 0.05, 4),
      rod('W', [0.6, 3.6, R + 0.9], [1.2, 26, R + 0.9], 0.4),
      rod('m', [1.2, 26, R + 0.9], [1.3, 28.4, R + 0.9], 0.7, 0.05, 4),
    ],
  }),
  club: (): Gear => ({
    right: [2.6, 12, R],
    parts: [rod('w', [1.8, 9.5, R], [4.4, 19.6, R], 0.7, 1.1), ball('W', [4.8, 20.8, R], [2.1, 2.1, 2.1], 6), box('n', [6.6, 21, R], [1, 1, 1]), box('n', [4.6, 22.8, R], [1, 1, 1])],
  }),
  macuahuitl: (): Gear => ({
    right: [2.6, 12, R],
    parts: [
      rod('w', [1.8, 9.5, R], [2.4, 12.5, R], 0.55),
      box('w', [3.4, 17, R], [2.2, 9, 0.6], [0, 0, -14]),
      box('n', [4.6, 17, R], [0.5, 8.6, 0.8], [0, 0, -14]),
      box('n', [2.4, 17.2, R], [0.4, 8, 0.8], [0, 0, -14]),
    ],
  }),
  sword: (): Gear => ({
    right: [2.8, 12.2, R],
    parts: [
      rod('h', [2.6, 11.2, R], [3.1, 13.2, R], 0.4),
      box('y', [3.2, 13.4, R], [0.6, 0.5, 2.6], [0, 0, -20]),
      box('m', [4.8, 17.6, R], [0.9, 8, 0.35], [0, 0, -20]),
    ],
  }),
  gladius: (): Gear => ({
    right: [2.8, 12.4, R],
    parts: [box('y', [3.6, 12.4, R], [0.5, 0.5, 2.2]), box('m', [6.4, 12.4, R], [5, 1, 0.35])],
  }),
  katana: (): Gear => ({
    right: [2.8, 14, 1.6],
    left: [2.6, 13, 0.6],
    parts: [
      rod('h', [2.4, 12, 1.2], [3.2, 15, 1.4], 0.45),
      rod('m', [3.2, 15, 1.4], [5.2, 21.5, 1.6], 0.35, 0.3, 4),
      rod('m', [5.2, 21.5, 1.6], [5.4, 25, 1.7], 0.3, 0.1, 4),
      disc('y', [3.2, 15.1, 1.4], 0.9, 0.3, [0, 0, -17]),
    ],
  }),
  bow: (tall = false): Gear => {
    const a = tall ? 3 : 7;
    const b = tall ? 27 : 21;
    const m = (a + b) / 2;
    return {
      right: [3, 13.4, R],
      left: [3, 13.4, R - 1],
      parts: [
        rod('w', [3.4, a, R], [6, m - 4, R], 0.55, 0.7, 5),
        rod('w', [6, m - 4, R], [6, m + 4, R], 0.7, 0.7, 5),
        rod('w', [6, m + 4, R], [3.4, b, R], 0.7, 0.55, 5),
        rod('c', [3.4, a, R], [3.4, b, R], 0.22, 0.22, 3),
      ],
    };
  },
  crossbow: (): Gear => ({
    right: [1.4, 13.6, 2.2],
    left: [4.6, 13.6, 1.4],
    parts: [
      box('w', [3.6, 13.8, 1.8], [8, 1.1, 1]),
      rod('n', [7, 14, -2.2], [7, 14, 5.8], 0.35),
      rod('c', [7, 14.2, -2], [4, 14.4, 1.8], 0.12, 0.12, 3),
      rod('c', [7, 14.2, 5.6], [4, 14.4, 1.8], 0.12, 0.12, 3),
    ],
  }),
  musket: (): Gear => ({
    right: [2.2, 12.6, 2.6],
    left: [2.6, 15.6, 0.6],
    parts: [rod('w', [0.8, 7.4, 2.8], [2, 14, 2], 0.8, 0.6), rod('n', [2, 14, 2], [3.6, 25.5, 1.2], 0.35)],
  }),
  arquebus: (): Gear => ({
    right: [1.2, 14, 2.4],
    left: [4.6, 14, 1.2],
    parts: [
      box('w', [2.2, 14.6, 1.8], [4, 1.4, 1]),
      rod('n', [4.2, 14.8, 1.8], [12, 14.8, 1.8], 0.4),
      rod('W', [8.5, 0, 1.8], [8.5, 14.4, 1.8], 0.35),
      rod('W', [8.5, 14.4, 1.8], [8.5, 15.4, 2.6], 0.25, 0.25, 3),
      rod('W', [8.5, 14.4, 1.8], [8.5, 15.4, 1], 0.25, 0.25, 3),
    ],
  }),
  rifle: (bayonet = true): Gear => ({
    right: [1.8, 12.4, R],
    parts: [
      rod('w', [1.6, 2.4, R], [1.7, 9, R], 0.7, 0.55),
      rod('n', [1.7, 9, R], [2, 20, R], 0.35),
      ...(bayonet ? [rod('m', [2, 20, R], [2.1, 23.6, R], 0.25, 0.05, 3)] : []),
    ],
  }),
  carbine: (): Gear => ({
    right: [2.2, 12.6, 2.6],
    left: [3.4, 15, 0.8],
    parts: [rod('w', [0.8, 9.6, 2.8], [2.2, 13.6, 2.2], 0.75, 0.6), rod('G', [2.2, 13.6, 2.2], [5.6, 20.4, 1.2], 0.35)],
  }),
  staff: (): Gear => ({
    right: [1.8, 12.5, R],
    parts: [rod('W', [1.6, 0, R], [2, 24, R], 0.45), ball('f', [2, 25.4, R], [1, 1.2, 1], 6), disc('n', [2, 26.6, R], 1.1, 0.4, UP, 6), disc('n', [2, 24.2, R], 1.1, 0.4, UP, 6)],
  }),
  pick: (): Gear => ({
    right: [2.8, 14, 3.6],
    parts: [rod('w', [1.8, 11, 3.7], [4.2, 20.8, 3.7], 0.5), box('n', [4.4, 21.2, 3.7], [5.6, 1, 0.8], [0, 0, -14]), box('m', [6.8, 20.6, 3.7], [1, 0.8, 0.6], [0, 0, -14])],
  }),
  hoe: (): Gear => ({
    right: [1.8, 12.5, R],
    parts: [rod('w', [1.8, 1.6, R], [2.2, 24, R], 0.45), box('n', [3, 1.4, R], [2.4, 1.4, 1.6], [0, 0, 20])],
  }),
  spyglass: (): Gear => ({
    right: [2.2, 19, 1.6],
    parts: [rod('y', [2.2, 19.6, 1.2], [6.2, 20.4, 1.2], 0.6, 0.5), disc('n', [6.3, 20.4, 1.2], 0.6, 0.4, [0, 0, -80])],
  }),
};

// ---------------------------------------------------------------- Shields and backs

const SL = -4.8; // z of the shield (left)

const SHIELDS = {
  round: (): Part[] => [disc('M', [1.8, 12.4, SL], 4.2, 0.5, [90, 0, 0], 12), disc('t', [1.8, 12.4, SL - 0.25], 3.7, 0.5, [90, 0, 0], 12), ball('m', [1.8, 12.4, SL - 0.6], [0.9, 0.9, 0.5], 6)],
  aspis: (): Part[] => [
    disc('y', [2, 12.6, SL], 5.3, 0.6, [90, 0, 0], 14),
    disc('t', [2, 12.6, SL - 0.3], 4.6, 0.6, [90, 0, 0], 14),
    ball('y', [2, 12.6, SL - 0.7], [1.1, 1.1, 0.5], 6),
  ],
  scutum: (): Part[] => [
    box('t', [2, 11.6, SL], [5.6, 11, 0.8], [0, 0, 0]),
    box('Y', [2, 17.2, SL], [5.8, 0.5, 0.9]),
    box('Y', [2, 6, SL], [5.8, 0.5, 0.9]),
    ball('y', [2, 11.6, SL - 0.5], [1, 1, 0.5], 6),
  ],
  heater: (): Part[] => [
    box('t', [1.8, 14, SL], [5, 5, 0.7]),
    box('t', [1.8, 11.2, SL], [3.6, 3.6, 0.7], [0, 0, 45]),
    box('M', [1.8, 16.6, SL], [5.2, 0.6, 0.8]),
  ],
  wicker: (): Part[] => [box('y', [1.8, 12.4, SL], [5, 12, 0.7]), box('t', [1.8, 12.8, SL - 0.3], [2.6, 3.6, 0.5])],
  quiver: (): Part[] => [
    rod('l', [-2.2, 10.6, 1], [-2.8, 18, 1.6], 0.9),
    rod('c', [-2.8, 18, 1.6], [-3, 19.6, 1.8], 0.25, 0.25, 3),
    rod('x', [-2.6, 18, 1.2], [-2.7, 19.4, 1.1], 0.25, 0.25, 3),
  ],
  pack: (c = 'C'): Part[] => [box(c, [-2.6, 14.4, 0], [2.2, 5.6, 4]), box('l', [-1.6, 14.6, 0], [0.4, 0.6, 4.4])],
  basket: (): Part[] => [disc('w', [-3, 15.5, 0], 2.2, 5, UP, 8), ball('M', [-3, 18.2, 0], [1.6, 0.8, 1.6], 6)],
};

const armed = (body: Part[], ...gear: (Gear | Part[])[]): Part[] => [
  ...body,
  ...gear.flatMap((g) => (Array.isArray(g) ? g : g.parts)),
];

/** Foot soldier with a weapon (hands follow the weapon) and optionally shield/back. */
function soldier(o: Foot, w: Gear, ...extra: Part[][]): Part[] {
  return armed(foot(o, w), w, ...extra);
}

// ---------------------------------------------------------------- Animals

interface HorseOpts {
  body?: string;
  shade?: string;
  caparison?: boolean;
  armored?: boolean;
  /** Horse armor (metal) over the body. */
  barding?: boolean;
}

function horse(o: HorseOpts = {}): Part[] {
  const b = o.body ?? 'b';
  const d = o.shade ?? 'B';
  const p: Part[] = [ball(b, [0, 11, 0], [7.5, 4, 3.3], 10)];
  for (const x of [4.6, -4.6]) {
    for (const z of [1.8, -1.8]) p.push(rod(b, [x, 9.5, z], [x + 0.4, 1.4, z], 1.05, 0.75), box('n', [x + 0.6, 0.7, z], [1.8, 1.4, 1.5]));
  }
  p.push(
    rod(b, [4.8, 12, 0], [8.6, 18, 0], 2.3, 1.6),
    rod(d, [4.2, 14.2, 0], [8, 20, 0], 0.8),
    box(b, [10.4, 17.9, 0], [5, 2.6, 2.4], [0, 0, -32]),
    rod(d, [9, 19.6, 0.7], [8.8, 21.4, 0.7], 0.45, 0.1, 4),
    rod(d, [9, 19.6, -0.7], [8.8, 21.4, -0.7], 0.45, 0.1, 4),
    rod(d, [-7, 12.5, 0], [-8.8, 6.5, 0], 1.1, 0.5),
    rod('l', [9.4, 18.4, 1.3], [3, 18, 2.6], 0.15, 0.15, 3),
    rod('l', [9.4, 18.4, -1.3], [3, 18, -2.6], 0.15, 0.15, 3),
  );
  if (o.caparison) p.push(ball('t', [-0.2, 10.6, 0], [7.9, 4.2, 3.7], 10), box('y', [-0.5, 14.6, 0], [5, 0.6, 3]));
  else if (o.barding) p.push(ball('M', [0, 11.4, 0], [7.8, 3.9, 3.6], 10), box('t', [-0.5, 14.8, 0], [5.4, 1, 7.4]));
  else p.push(box('t', [-0.5, 14.8, 0], [5.4, 1, 7.4]), box('y', [-0.5, 15.3, 0], [5.6, 0.2, 7.5]));
  if (o.armored) p.push(box('m', [10.8, 18.4, 0], [4, 1.4, 2.6], [0, 0, -32]));
  return p;
}

function camel(): Part[] {
  const p: Part[] = [ball('y', [0, 12.5, 0], [7, 3.6, 3.2], 10), ball('y', [-0.5, 15.6, 0], [3.6, 3, 2.6], 8)];
  for (const x of [4.4, -4.4]) for (const z of [1.6, -1.6]) p.push(rod('Y', [x, 10, z], [x + 0.3, 1.2, z], 0.95, 0.6), box('W', [x + 0.4, 0.6, z], [1.8, 1.2, 1.4]));
  p.push(
    rod('y', [5, 13, 0], [9, 15.5, 0], 1.6, 1.3),
    rod('y', [9, 15.5, 0], [10, 20, 0], 1.3, 1.1),
    box('y', [11.4, 20.6, 0], [3.8, 2, 2]),
    rod('Y', [-6.6, 13, 0], [-7.6, 8, 0], 0.6, 0.3, 4),
    box('t', [-0.5, 13.2, 3.7], [4.2, 5, 1.6]),
    box('t', [-0.5, 13.2, -3.7], [4.2, 5, 1.6]),
    box('y', [-0.5, 13.8, 4.6], [4.3, 0.6, 0.3]),
    box('y', [-0.5, 13.8, -4.6], [4.3, 0.6, 0.3]),
    box('c', [-0.5, 18.9, 0], [4.2, 2, 3.6]),
    box('l', [-0.5, 19.9, 0], [3, 0.4, 3.8]),
  );
  return p;
}

function elephant(): Part[] {
  const p: Part[] = [ball('e', [-0.5, 13, 0], [8, 5.5, 4.6], 10)];
  for (const x of [4.6, -5]) for (const z of [2.4, -2.4]) p.push(disc('e', [x, 4.6, z], 1.9, 9.2, UP, 8), disc('c', [x + 0.4, 0.4, z], 1.7, 0.8, UP, 8));
  p.push(
    ball('e', [7, 15.5, 0], [3.4, 3.8, 3.2], 8),
    ball('E', [5.6, 16, 3.3], [2.2, 3, 0.6], 6),
    ball('E', [5.6, 16, -3.3], [2.2, 3, 0.6], 6),
    rod('e', [9.4, 14, 0], [10.8, 9, 0], 1.3, 1),
    rod('e', [10.8, 9, 0], [11.4, 4, 0], 1, 0.8),
    rod('e', [11.4, 4, 0], [12.6, 2.4, 0], 0.8, 0.6),
    rod('x', [9, 12.4, 1.4], [12.2, 11, 1.8], 0.45, 0.15, 4),
    rod('x', [9, 12.4, -1.4], [12.2, 11, -1.8], 0.45, 0.15, 4),
    box('k', [9.2, 17, 1.8], [0.5, 0.6, 0.4]),
    box('k', [9.2, 17, -1.8], [0.5, 0.6, 0.4]),
    rod('E', [-8.4, 14, 0], [-9.4, 8, 0], 0.6, 0.3, 4),
    box('T', [-1.6, 18.6, 0], [8, 1.2, 8.6]),
    box('t', [-1.6, 21, 0], [6.6, 3.6, 6]),
    box('y', [-1.6, 22.9, 0], [6.8, 0.5, 6.2]),
    box('y', [-1.6, 18, 0], [8.2, 0.4, 8.8]),
  );
  return p;
}

function wheel(rim: string, hub: string, pos: Vec3, r: number, w = 0.7): Part[] {
  return [disc(rim, pos, r, w, [90, 0, 0], 12), disc(hub, pos, r * 0.3, w + 0.4, [90, 0, 0], 6)];
}

/** Pennant on a pole (player color) – for guns without a crew. */
function banner(pos: Vec3, len = 14): Part[] {
  const top = add(pos, [0, len, 0]);
  return [
    rod('W', pos, top, 0.35),
    ball('y', add(top, [0, 0.5, 0]), [0.5, 0.5, 0.5], 4),
    box('t', add(top, [-2.6, -1.8, 0]), [5, 3.2, 0.3]),
    box('T', add(top, [-2.6, -3.3, 0]), [5, 0.4, 0.32]),
  ];
}

// ---------------------------------------------------------------- Ships

/** Wooden hull: ellipsoid, flattened on top by the deck. */
function hull(len: number, width: number, height: number, wood = 'w', deck = 'W', y0 = 1.6): Part[] {
  return [ball(wood, [0, y0, 0], [len, height, width], 12), box(deck, [0, y0 + height * 0.79, 0], [len * 1.45, 0.6, width * 1.15])];
}

/** Square sail across the ship (mast at x). */
function squareSail(x: number, y: number, h: number, w: number, c = 't'): Part[] {
  return [box(c, [x + 0.6, y, 0], [0.5, h, w]), rod('W', [x + 0.5, y + h / 2 + 0.2, -w / 2 - 0.4], [x + 0.5, y + h / 2 + 0.2, w / 2 + 0.4], 0.3)];
}

function oars(xs: number[], y: number, z: number, reach = 6.5): Part[] {
  return xs.flatMap((x) => [rod('w', [x, y, z], [x - 1.6, -0.5, z + reach], 0.35), rod('w', [x, y, -z], [x - 1.6, -0.5, -z - reach], 0.35)]);
}

function shieldRow(xs: number[], y: number, z: number, boss: string): Part[] {
  return xs.flatMap((x) => [
    disc('t', [x, y, z], 1.1, 0.4, [90, 0, 0], 8),
    disc('t', [x, y, -z], 1.1, 0.4, [90, 0, 0], 8),
    ball(boss, [x, y, z + 0.3], [0.35, 0.35, 0.3], 4),
    ball(boss, [x, y, -z - 0.3], [0.35, 0.35, 0.3], 4),
  ]);
}

// ---------------------------------------------------------------- The figures

/** Crew missing, aircraft hover: height above the ground. */
const AIR_LIFT = 11;

const FIGURE_PARTS: Record<string, () => Part[]> = {
  // Civilian
  settler: () => [
    ...foot({ head: 'straw', body: 'tunic', legs: 'C' }, { right: [1.8, 12.5, R] }),
    rod('W', [1.6, 0, R], [2, 24, R], 0.45),
    box('w', [-6.5, 5.4, 0], [5.4, 2.6, 5]),
    ...wheel('W', 'n', [-6.5, 2.4, 3], 2.4),
    ...wheel('W', 'n', [-6.5, 2.4, -3], 2.4),
    ball('C', [-6.6, 8.2, 0], [2.8, 1.8, 2.3], 8),
    ball('c', [-7.2, 9.4, 0.4], [1.6, 1, 1.4], 6),
    rod('W', [-3.8, 6, 2], [-1.2, 9.6, 2.6], 0.3),
    rod('W', [-3.8, 6, -2], [-1.2, 9.6, -2.6], 0.3),
  ],
  worker: () => soldier({ head: 'cap', body: 'tunic', legs: 'C' }, WEAPONS.pick()),
  terrace_builder: () => soldier({ head: 'straw', body: 'bare', legs: 's' }, WEAPONS.hoe(), SHIELDS.basket()),
  scout: () => soldier({ head: 'scout', body: 'tunic', legs: 'l' }, WEAPONS.spyglass(), SHIELDS.pack()),
  bandeirante: () => [
    ...foot({ head: 'brim', body: 'coat', legs: 'l' }, { right: [2.4, 11.8, R] }),
    ...SHIELDS.pack(),
    rod('n', [-3.6, 7, -2], [-2.4, 24, 2.6], 0.35),
    rod('w', [-3.6, 7, -2], [-3.4, 10, -1.3], 0.7),
    box('m', [3.4, 9.4, R], [0.4, 4.4, 0.8], [0, 0, -15]),
  ],
  missionary: () => [
    ...foot({ head: 'monk', body: 'robe', legs: 'B', long: true }, { right: WEAPONS.staff().right, left: [2.6, 13, -2.2] }),
    ...WEAPONS.staff().parts,
    box('c', [3.4, 13.4, -2.2], [1.2, 2.6, 2.2]),
    box('C', [3.4, 13.4, -2.2], [1.25, 2.4, 0.3]),
  ],
  merchant: () => camel(),

  // Melee
  warrior: () => soldier({ head: 'band', body: 'bare', legs: 's' }, WEAPONS.club()),
  jaguar: () => [
    ...soldier({ head: 'jaguar', body: 'bare', legs: 's' }, WEAPONS.macuahuitl()),
    box('y', [0, 10, 0], [4, 3.4, 6]),
    box('k', [2, 10.6, 1.2], [0.2, 0.6, 0.6]),
    box('k', [2, 9.4, -1.4], [0.2, 0.6, 0.6]),
    box('t', [-2.1, 13.6, 0], [0.6, 8, 5.4]),
  ],
  spearman: () => soldier({ head: 'round', body: 'tunic', legs: 's' }, WEAPONS.spear(), SHIELDS.round()),
  hoplite: () => soldier({ head: 'crest', body: 'tunic', legs: 'y' }, WEAPONS.spear(30), SHIELDS.aspis()),
  immortal: () => [
    ...soldier({ head: 'tiara', body: 'tunic', legs: 'h', long: true }, WEAPONS.spear(), SHIELDS.wicker(), SHIELDS.quiver()),
    disc('y', [0, 4.5, 0], 3.15, 0.5, UP, 8),
  ],
  swordsman: () => soldier({ head: 'nasal', body: 'chain', legs: 'h' }, WEAPONS.sword(), SHIELDS.heater()),
  legionary: () => [
    ...soldier({ head: 'galea', body: 'chain', legs: 's' }, WEAPONS.gladius(), SHIELDS.scutum()),
    box('m', [0, 14.4, 0], [3.9, 0.6, 5.7]),
    box('m', [0, 12.8, 0], [3.9, 0.6, 5.7]),
  ],
  // Zulu iklwa warrior: tall oval cowhide shield (team color with light patches), short broad-bladed spear
  iklwa: () => [
    ...foot({ head: 'band', body: 'bare', legs: 's' }, { right: [2.4, 12.6, R], left: [1.6, 12.6, -3.9] }),
    ball('t', [1.9, 13, -5], [3.4, 8.4, 0.7], 10),
    ball('x', [2.3, 15.6, -5.5], [1.2, 1.6, 0.3], 6),
    ball('x', [1.5, 10.4, -5.5], [1.4, 1.2, 0.3], 6),
    rod('W', [1.9, 4.6, -5.6], [1.9, 21.4, -5.6], 0.35),
    rod('W', [1.6, 8, R], [3, 19, R], 0.45),
    rod('m', [3, 19, R], [3.5, 24.5, R], 1.1, 0.05, 4),
    disc('c', [0, 10.4, 0], 3.2, 1, [0, 0, 0], 8),
  ],
  almogavar: () => [...soldier({ head: 'leather', body: 'tunic', legs: 's' }, WEAPONS.javelins()), rod('l', [1.85, 17, -2.6], [1.85, 11.6, 2.6], 0.35)],
  pikeman: () => soldier({ head: 'morion', body: 'plate', legs: 't' }, WEAPONS.pike()),
  samurai: () => soldier({ head: 'kabuto', body: 'lamellar', legs: 'T' }, WEAPONS.katana()),
  musketeer: () => [...soldier({ head: 'feather', body: 'coat', legs: 'h' }, WEAPONS.musket()), rod('c', [1.85, 17, 2.4], [1.85, 10.8, -2.6], 0.4)],
  janissary: () => [...soldier({ head: 'bork', body: 'coat', legs: 'c', long: true }, WEAPONS.musket()), box('y', [0, 11.4, 0], [4.1, 1, 6.1])],
  arquebusier: () => soldier({ head: 'morion', body: 'gambeson', legs: 'h' }, WEAPONS.arquebus()),
  rifleman: () => [
    ...soldier({ head: 'shako', body: 'coat', legs: 'c' }, WEAPONS.rifle()),
    rod('x', [1.85, 17, 2.4], [1.85, 11.8, -2.4], 0.3),
    rod('x', [1.85, 17, -2.4], [1.85, 11.8, 2.4], 0.3),
  ],
  infantry: () => soldier({ head: 'steel', body: 'coat', legs: 'g' }, WEAPONS.carbine(), SHIELDS.pack('g')),
  flak: () => [
    box('G', [0, 2.8, 0], [14, 1.6, 10]),
    ...wheel('n', 'G', [-4.5, 1.4, 5.3], 1.4),
    ...wheel('n', 'G', [4.5, 1.4, 5.3], 1.4),
    ...wheel('n', 'G', [-4.5, 1.4, -5.3], 1.4),
    ...wheel('n', 'G', [4.5, 1.4, -5.3], 1.4),
    disc('g', [0, 4.2, 0], 3.6, 1.2, UP, 10),
    box('t', [0, 6.4, 0], [6, 3.4, 6]),
    box('c', [2.9, 6.8, 0], [0.4, 1.4, 2.6]),
    rod('n', [1, 7.6, 1.3], [8, 17, 1.3], 0.5),
    rod('n', [1, 7.6, -1.3], [8, 17, -1.3], 0.5),
    box('g', [-1.6, 8.6, 0], [2, 1.2, 3]),
  ],

  // Ranged
  archer: () => soldier({ head: 'hood', body: 'tunic', legs: 'h' }, WEAPONS.bow(), SHIELDS.quiver()),
  longbow: () => [...soldier({ head: 'feather', body: 'tunic', legs: 'T' }, WEAPONS.bow(true), SHIELDS.quiver()), disc('g', [0, 22.4, 0], 2.25, 2, UP)],
  crossbowman: () => soldier({ head: 'kettle', body: 'gambeson', legs: 'h' }, WEAPONS.crossbow()),

  // Mounted
  horseman: () => [
    ...horse(),
    ...rider({ head: 'bare', body: 'tunic', legs: 's' }, { right: [1.6, 18.6, 3.8] }),
    rod('w', [1.2, 9, 3.9], [2, 31, 3.9], 0.45),
    rod('m', [2, 31, 3.9], [2.1, 34, 3.9], 0.85, 0.05, 4),
  ],
  horse_archer: () => {
    const bow = moved(WEAPONS.bow().parts, [-1.6, 5.8, 0]);
    return [...horse({ body: 'y', shade: 'Y' }), ...rider({ head: 'fur', body: 'tunic', legs: 'h' }, { right: [1.4, 19.2, R], left: [1.4, 19.2, R - 1] }), ...bow];
  },
  chariot: () => [
    ...scaled(horse(), 0.8, [7, 0, 0]),
    box('t', [-5, 7.4, 0], [5, 4.6, 6.4]),
    box('y', [-5, 9.8, 0], [5.2, 0.5, 6.6]),
    ...wheel('W', 'y', [-5.4, 3.6, 3.8], 3.6),
    ...wheel('W', 'y', [-5.4, 3.6, -3.8], 3.6),
    rod('W', [-2.6, 5.6, 0], [5.5, 9, 0], 0.4),
    ...moved(foot({ head: 'round', body: 'tunic', legs: 's' }, { right: [1.6, 12.5, 3.6], left: [3, 12, -2] }), [-5.4, 5.4, 0]),
    rod('w', [-3.8, 8, 3.6], [-3.2, 34, 3.6], 0.4),
    rod('m', [-3.2, 34, 3.6], [-3.1, 36.4, 3.6], 0.75, 0.05, 4),
  ],
  knight: () => [
    ...horse({ caparison: true, armored: true }),
    ...rider({ head: 'greathelm', body: 'plate', legs: 'M' }, { right: [1.2, 18, 3.6], left: [2, 18, -3] }),
    ...moved(SHIELDS.heater(), [-1.4, 6, 0.6]),
    rod('w', [-5.5, 15.4, 3.9], [14, 23.8, 3.9], 0.5),
    rod('m', [14, 23.8, 3.9], [16.4, 24.9, 3.9], 0.7, 0.05, 4),
    box('t', [11.6, 24.4, 3.9], [3, 1.8, 0.2], [0, 0, 24]),
  ],
  gendarme: () => [
    ...horse({ body: 'B', shade: 'h', armored: true, barding: true }),
    ...rider({ head: 'plume', body: 'plate', legs: 'M' }, { right: [1.2, 18, 3.6] }),
    rod('w', [-5.5, 15.4, 3.9], [14, 23.8, 3.9], 0.5),
    rod('m', [14, 23.8, 3.9], [16.4, 24.9, 3.9], 0.7, 0.05, 4),
  ],
  cavalry: () => [
    ...horse({ body: 'B', shade: 'h' }),
    ...rider({ head: 'kepi', body: 'coat', legs: 'c' }, { right: [2, 22.6, 3.8] }),
    rod('y', [2, 22, 3.8], [2.2, 23.6, 3.8], 0.4),
    rod('m', [2.2, 23.6, 3.8], [5.6, 30.6, 3.8], 0.35, 0.2, 4),
    disc('y', [2.2, 23.6, 3.8], 0.8, 0.3, [0, 0, -25]),
  ],
  war_elephant: () => [
    ...elephant(),
    ...upper({ head: 'round', body: 'tunic' }, [-1.6, 9.4, 0], { right: [0.6, 22.6, 3.6], left: [0.2, 21.6, -3.2] }),
    rod('w', [0.4, 18, 3.7], [1, 37, 3.7], 0.4),
    rod('m', [1, 37, 3.7], [1.1, 39.4, 3.7], 0.75, 0.05, 4),
  ],

  // Siege and guns
  catapult: () => [
    box('w', [0, 3.6, 3], [14, 1.4, 1.2]),
    box('w', [0, 3.6, -3], [14, 1.4, 1.2]),
    box('W', [-4, 3.6, 0], [1.2, 1.2, 6.4]),
    box('W', [4, 3.6, 0], [1.2, 1.2, 6.4]),
    ...[-4.5, 4.5].flatMap((x) => [...wheel('W', 'n', [x, 2.4, 3.9], 2.4), ...wheel('W', 'n', [x, 2.4, -3.9], 2.4)]),
    rod('W', [-0.5, 4, 3], [1.6, 11, 2.6], 0.6),
    rod('W', [3.5, 4, 3], [1.6, 11, 2.6], 0.6),
    rod('W', [-0.5, 4, -3], [1.6, 11, -2.6], 0.6),
    rod('W', [3.5, 4, -3], [1.6, 11, -2.6], 0.6),
    box('w', [1.6, 11, 0], [1.2, 1.2, 6]),
    rod('w', [-4.6, 4.6, 0], [6.4, 15.4, 0], 0.7),
    ball('W', [6.9, 16, 0], [1.7, 0.8, 1.7], 6),
    ball('M', [6.9, 16.8, 0], [1, 0.8, 1], 6),
    rod('c', [-2, 7.2, 0], [-1, 4.4, 0], 0.2, 0.2, 3),
    ...banner([-7.6, 4.2, -2.4], 13),
  ],
  trebuchet: () => [
    box('w', [0, 2.4, 3.2], [14, 1.4, 1.2]),
    box('w', [0, 2.4, -3.2], [14, 1.4, 1.2]),
    box('W', [-5, 2.4, 0], [1.2, 1.2, 6.8]),
    box('W', [5, 2.4, 0], [1.2, 1.2, 6.8]),
    ...[-5.5, 5.5].flatMap((x) => [...wheel('W', 'n', [x, 1.2, 4], 1.2), ...wheel('W', 'n', [x, 1.2, -4], 1.2)]),
    rod('W', [-4, 3, 3.2], [0, 17, 2.4], 0.6),
    rod('W', [4, 3, 3.2], [0, 17, 2.4], 0.6),
    rod('W', [-4, 3, -3.2], [0, 17, -2.4], 0.6),
    rod('W', [4, 3, -3.2], [0, 17, -2.4], 0.6),
    rod('n', [0, 17, -2.8], [0, 17, 2.8], 0.4),
    rod('w', [-10, 24, 0], [5, 12.6, 0], 0.6),
    box('n', [5.4, 9, 0], [4, 4, 4]),
    rod('n', [5, 12.6, 0], [5.4, 11, 0], 0.25, 0.25, 3),
    rod('c', [-10, 24, 0], [-10.2, 19, 0], 0.15, 0.15, 3),
    ball('M', [-10.2, 18.4, 0], [0.9, 0.9, 0.9], 6),
    ...banner([7.2, 3, -3.2], 12),
  ],
  cannon: () => [
    rod('n', [-3, 5.6, 0], [8.6, 8.6, 0], 1.55, 1),
    ball('n', [-3.2, 5.5, 0], [1.4, 1.4, 1.4], 6),
    disc('n', [8.3, 8.5, 0], 1.3, 0.8, [0, 0, -76]),
    box('w', [-2, 4, 0], [7, 2, 3]),
    rod('w', [-4, 3.6, 0], [-10, 0.6, 0], 0.9),
    ...wheel('W', 'n', [0, 3.6, 2.4], 3.6),
    ...wheel('W', 'n', [0, 3.6, -2.4], 3.6),
    ...banner([-8, 1, -2.6], 15),
  ],
  artillery: () => [
    box('G', [-1.2, 4.2, 0], [7, 2.2, 3.4]),
    rod('G', [-3, 3.6, 1.2], [-11, 0.6, 3], 0.7),
    rod('G', [-3, 3.6, -1.2], [-11, 0.6, -3], 0.7),
    rod('g', [-2, 5.8, 0], [12.4, 10.6, 0], 1.1, 0.7),
    rod('g', [-2.6, 5.4, 0], [3, 7.4, 0], 1.6, 1.4),
    box('t', [1.6, 6.4, 0], [0.6, 5.2, 7.6]),
    box('c', [1.95, 7.2, 1.6], [0.3, 1.2, 2]),
    ...wheel('h', 'g', [0, 3.6, 3], 3.6, 1),
    ...wheel('h', 'g', [0, 3.6, -3], 3.6, 1),
  ],
  tank: () => [
    box('n', [0, 2.4, 4.4], [18, 3.8, 2.4]),
    box('n', [0, 2.4, -4.4], [18, 3.8, 2.4]),
    ...[-6, -3, 0, 3, 6].flatMap((x) => [disc('M', [x, 2.2, 5.7], 1.3, 0.4, [90, 0, 0], 8), disc('M', [x, 2.2, -5.7], 1.3, 0.4, [90, 0, 0], 8)]),
    box('t', [-0.5, 5, 0], [16, 3, 8.4]),
    box('t', [8, 4.4, 0], [3, 2.6, 8.4], [0, 0, -35]),
    box('g', [-0.5, 6.6, 0], [16.2, 0.3, 8.6]),
    ball('t', [-1, 8.2, 0], [4.6, 2.2, 3.9], 10),
    disc('g', [-2.4, 10.4, 1.4], 1, 0.5, UP, 6),
    rod('n', [2, 8.4, 0], [13.6, 8.8, 0], 0.6),
    disc('n', [13.4, 8.8, 0], 0.8, 1.2, [0, 0, -88]),
  ],

  // Ships
  galley: () => [
    ...hull(15, 4.8, 3.8),
    rod('W', [13.5, 1.6, 0], [17.5, 4.5, 0], 1.1, 0.4),
    rod('W', [-12.6, 4, 0], [-15.6, 9.5, 0], 1.3, 0.6),
    ...oars([-7.5, -3, 1.5, 6], 4.6, 4.2),
    rod('W', [0, 4, 0], [0, 22.5, 0], 0.6),
    ...squareSail(0, 14.8, 10.6, 13.4),
    box('T', [0.95, 17.4, 0], [0.5, 1, 13.4]),
    box('T', [0.95, 13.4, 0], [0.5, 1, 13.4]),
  ],
  war_galley: () => [
    ...hull(16, 5, 3.9),
    rod('M', [14.5, 1.4, 0], [19.5, 1, 0], 1.3, 0.2),
    box('W', [11, 6.2, 0], [4, 2, 5.4]),
    rod('W', [-13.6, 4, 0], [-16, 9, 0], 1.3, 0.6),
    ...shieldRow([-8, -4, 0, 4, 8], 5.4, 4.4, 'M'),
    ...oars([-6, -2, 2, 6], 4.6, 4.4),
    rod('W', [0, 4, 0], [0, 23, 0], 0.6),
    ...squareSail(0, 15, 11, 14.4),
    box('c', [0.95, 17.6, 0], [0.5, 1, 14.4]),
    box('c', [0.95, 13.4, 0], [0.5, 1, 14.4]),
  ],
  longship: () => [
    ...hull(15, 4, 3.6),
    rod('w', [13, 4, 0], [16.4, 10, 0], 1, 0.8),
    rod('w', [16.4, 10, 0], [16, 13, 0], 0.8, 0.7),
    box('y', [17, 13.6, 0], [2.4, 1.6, 1.2]),
    box('k', [17.4, 14, 0.6], [0.4, 0.4, 0.2]),
    rod('w', [-13, 4, 0], [-16, 10, 0], 1, 0.5),
    ...shieldRow([-9, -6, -3, 0, 3, 6, 9], 5, 3.7, 'y'),
    rod('W', [0, 4, 0], [0, 22, 0], 0.6),
    ...squareSail(0, 14.4, 10.6, 13),
    ...[-4.4, -1.4, 1.6, 4.6].map((z) => box('c', [0.95, 14.4, z], [0.5, 10.6, 1])),
  ],
  // Small fishing boat: lateen sail in the player color, boom with a hanging net at the stern, baskets on deck
  work_boat: () => [
    ...hull(9.5, 3.6, 3),
    rod('W', [8.4, 3.4, 0], [10.6, 5.6, 0], 0.7, 0.3),
    rod('W', [1, 4, 0], [1, 17, 0], 0.45),
    box('t', [3.4, 10.4, 0], [5.6, 11, 0.35], [0, 0, -16]),
    rod('W', [-1.4, 5.2, 0], [6.6, 4.6, 0], 0.3),
    rod('W', [-6, 4, 0], [-11.6, 9.6, 0], 0.35),
    rod('c', [-11.6, 9.6, 0], [-12, 5.4, 0], 0.12, 0.12, 3),
    ball('c', [-12, 4.2, 0], [1.6, 2, 1.6], 6),
    disc('w', [-3.6, 5.4, 1.4], 1.1, 1.2, UP, 8),
    disc('w', [-3.6, 5.4, -1.3], 1, 1, UP, 8),
  ],
  caravel: () => [
    ...hull(15, 5.4, 4.6),
    box('w', [-11, 7.8, 0], [6, 3.6, 7]),
    box('W', [-11, 9.8, 0], [6.2, 0.5, 7.2]),
    box('k', [-14, 7.6, 1.6], [0.3, 1, 1]),
    box('k', [-14, 7.6, -1.6], [0.3, 1, 1]),
    rod('W', [13, 5, 0], [18.6, 9, 0], 0.5),
    rod('W', [-4, 5, 0], [-4, 23, 0], 0.55),
    rod('W', [6, 5, 0], [6, 25, 0], 0.6),
    box('t', [-4.6, 15.6, 0], [9, 10, 0.4], [0, 0, -18]),
    box('t', [5.4, 16.6, 0], [10, 12, 0.4], [0, 0, -18]),
    box('t', [-4, 23.6, 0], [1.6, 1, 0.2]),
    box('t', [6, 25.6, 0], [1.6, 1, 0.2]),
  ],
  frigate: () => [
    ...hull(19, 5.2, 4.4, 'W', 'w'),
    box('y', [0, 4.8, 0], [30, 0.8, 9.4]),
    ...[-12, -8, -4, 0, 4, 8, 12].flatMap((x) => [box('k', [x, 4.8, 4.75], [1, 0.7, 0.2]), box('k', [x, 4.8, -4.75], [1, 0.7, 0.2])]),
    rod('W', [17, 5, 0], [23, 9, 0], 0.5),
    ...[-8, 0, 8].flatMap((x) => [
      rod('W', [x, 5, 0], [x, 27, 0], 0.55),
      ...squareSail(x, 13, 6, 9),
      ...squareSail(x, 21, 5, 7.4),
    ]),
  ],
  east_indiaman: () => [
    ...hull(19, 5.4, 4.6),
    box('t', [0, 3.8, 0], [30, 1.4, 9.6]),
    box('w', [-14, 8.6, 0], [6, 3.6, 7.4]),
    box('y', [-14, 10.6, 0], [6.2, 0.5, 7.6]),
    rod('W', [17, 5, 0], [23, 9, 0], 0.5),
    ...[-7, 1, 9].flatMap((x) => [
      rod('W', [x, 5, 0], [x, 27, 0], 0.55),
      ...squareSail(x, 13, 6, 9, 'c'),
      ...squareSail(x, 21, 5, 7.4, 'c'),
      box('t', [x - 1.2, 27, 0], [2.4, 1.2, 0.2]),
    ]),
  ],
  ironclad: () => [
    ball('n', [0, 1, 0], [17, 3, 5], 12),
    box('t', [0, 3.6, 0], [26, 0.6, 7.6]),
    box('M', [0, 5.4, 0], [12, 3, 7]),
    box('m', [0, 7, 0], [11, 0.4, 6]),
    ...[-4, 0, 4].flatMap((x) => [box('k', [x, 5.4, 3.55], [1, 0.9, 0.2]), box('k', [x, 5.4, -3.55], [1, 0.9, 0.2])]),
    disc('t', [1, 10, 0], 1.3, 6, UP, 8),
    disc('k', [1, 13.1, 0], 1.3, 0.3, UP, 8),
    ball('M', [0, 15.4, 0], [1.6, 1.2, 1.6], 6),
    ball('M', [-1.6, 17.2, 0], [2, 1.4, 2], 6),
    rod('W', [-11, 4, 0], [-11, 12, 0], 0.3),
    box('t', [-12.4, 11, 0], [2.8, 1.8, 0.2]),
  ],
  destroyer: () => [
    ball('M', [0, 1, 0], [19, 3, 4.2], 12),
    box('m', [0, 3.5, 0], [30, 0.5, 6.2]),
    box('t', [0, 2.6, 0], [30, 0.6, 6.6]),
    box('M', [-1, 5.4, 0], [9, 3, 5]),
    box('M', [2.4, 8.2, 0], [3.4, 2.6, 4]),
    box('k', [4.1, 8.6, 0], [0.2, 0.6, 3]),
    rod('n', [1.4, 9, 0], [1.4, 15.6, 0], 0.3),
    rod('n', [1.4, 13.6, -2], [1.4, 13.6, 2], 0.2, 0.2, 3),
    disc('t', [-3.2, 8.6, 0], 1.1, 3.4, UP, 8),
    disc('t', [-5.8, 8.2, 0], 1.1, 2.6, UP, 8),
    box('n', [9, 4.6, 0], [3, 1.8, 3]),
    rod('n', [10, 4.8, 0], [14.6, 5.4, 0], 0.3),
    box('n', [-10, 4.6, 0], [3, 1.8, 3]),
    rod('n', [-11, 4.8, 0], [-15.4, 5.4, 0], 0.3),
  ],
  transport: () => [
    ball('t', [0, 1.2, 0], [18, 3.4, 5.4], 12),
    box('x', [0, 4, 0], [27, 0.6, 7.4]),
    box('x', [-11, 7, 0], [5, 4.4, 7]),
    box('c', [-11, 9.4, 0], [5.2, 0.4, 7.2]),
    ...[-2, 0, 2].map((z) => box('k', [-8.4, 8, z], [0.2, 0.8, 1])),
    disc('n', [-12, 11.6, 0], 1.2, 4, UP, 8),
    disc('t', [-12, 12.6, 0], 1.25, 1, UP, 8),
    box('C', [0, 5.6, 1.8], [3.4, 2.6, 3]),
    box('C', [4.4, 5.6, -1.6], [3.4, 2.6, 3]),
    box('c', [0, 7, 1.8], [3.5, 0.3, 3.1]),
    rod('W', [7, 4, 0], [7, 14, 0], 0.4),
    rod('W', [7, 14, 0], [13, 10, 0], 0.3),
    rod('c', [13, 10, 0], [13, 7, 0], 0.15, 0.15, 3),
  ],
  carrier: () => [
    ball('n', [0, 1.2, 0], [20, 3.4, 5.6], 12),
    box('M', [0, 4.8, 0], [36, 0.8, 9.6]),
    ...[-12, -6, 0, 6].map((x) => box('x', [x, 5.25, -1], [2.4, 0.1, 0.5])),
    box('t', [0, 3.6, 0], [34, 0.6, 9]),
    box('M', [7, 8.4, 4], [5, 6.4, 2.2]),
    box('k', [9.55, 10, 4], [0.2, 0.8, 1.8]),
    rod('n', [6.4, 11.6, 4], [6.4, 15.6, 4], 0.3),
    box('t', [-9, 5.8, -1.6], [5, 0.8, 0.9]),
    box('t', [-8.6, 5.8, -1.6], [1.4, 0.4, 5.4]),
    box('t', [-11, 6.2, -1.6], [0.8, 1, 0.3]),
  ],

  // Aircraft (hover above the tile)
  fighter: () =>
    moved(
      [
        rod('t', [-7, 0, 0], [5.6, 0, 0], 1.1, 1.45),
        rod('n', [5.6, 0, 0], [7, 0, 0], 1.45, 0.6),
        disc('M', [7.2, 0, 0], 2.6, 0.2, [0, 0, 90], 8),
        box('t', [1, -0.4, 0], [3.6, 0.5, 16]),
        box('T', [-6.4, 1.4, 0], [2, 2.6, 0.4]),
        box('T', [-6.4, 0.1, 0], [1.6, 0.4, 6]),
        ball('c', [1.6, 1.2, 0], [1.6, 0.9, 0.9], 6),
        box('x', [1, -0.1, 6], [2.4, 0.1, 1.2]),
        box('x', [1, -0.1, -6], [2.4, 0.1, 1.2]),
      ],
      [0, AIR_LIFT, 0],
    ),
  bomber: () =>
    moved(
      [
        rod('t', [-10, 0, 0], [8, 0, 0], 1.5, 2),
        ball('c', [8.6, 0, 0], [2, 1.9, 1.9], 6),
        box('t', [1, -0.2, 0], [4.4, 0.6, 26]),
        ...[4.6, 9.2].flatMap((z) => [
          rod('n', [0.6, -0.6, z], [4.6, -0.6, z], 0.9, 0.8),
          rod('n', [0.6, -0.6, -z], [4.6, -0.6, -z], 0.9, 0.8),
          disc('M', [4.8, -0.6, z], 1.8, 0.15, [0, 0, 90], 6),
          disc('M', [4.8, -0.6, -z], 1.8, 0.15, [0, 0, 90], 6),
        ]),
        box('T', [-9.4, 2, 0], [2.6, 3.4, 0.4]),
        box('T', [-9.4, 0.3, 0], [2.2, 0.4, 9]),
      ],
      [0, AIR_LIFT + 1, 0],
    ),
  drone: () =>
    moved(
      [
        rod('t', [-7, 0, 0], [5, 0, 0], 0.8, 1.1),
        ball('t', [5.6, 0.2, 0], [1.9, 1.3, 1.2], 6),
        ball('k', [3.4, -1.2, 0], [0.9, 0.9, 0.9], 6),
        box('t', [0.4, 0.5, 0], [2, 0.3, 20]),
        box('T', [-6.8, 1.3, 1.2], [1.6, 0.3, 3.4], [-35, 0, 0]),
        box('T', [-6.8, 1.3, -1.2], [1.6, 0.3, 3.4], [35, 0, 0]),
        disc('M', [-8.2, 0, 0], 2, 0.2, [0, 0, 90], 6),
        rod('M', [-1.2, -0.7, 4], [2.2, -0.7, 4], 0.3),
        rod('M', [-1.2, -0.7, -4], [2.2, -0.7, -4], 0.3),
      ],
      [0, AIR_LIFT, 0],
    ),
  combat_robot: () => [
    box('n', [0, 2.4, 4.4], [16, 3.8, 2.4]),
    box('n', [0, 2.4, -4.4], [16, 3.8, 2.4]),
    ...[-5, -1.7, 1.7, 5].flatMap((x) => [disc('M', [x, 2.2, 5.7], 1.3, 0.4, [90, 0, 0], 8), disc('M', [x, 2.2, -5.7], 1.3, 0.4, [90, 0, 0], 8)]),
    box('g', [0, 4.8, 0], [14, 1.6, 7.6]),
    box('t', [-0.6, 9.6, 0], [6, 7, 6.4]),
    box('g', [-0.4, 14.6, 0], [3.2, 2.4, 3.4]),
    box('c', [1.2, 14.8, 0], [0.4, 0.8, 2.6]),
    rod('n', [-1.4, 15.8, 1], [-1.6, 20, 1], 0.15),
    ...[-1, 1].flatMap((side) => [
      box('g', [0.6, 11.4, side * 4.4], [2.4, 2, 2]),
      rod('n', [1.6, 10.6, side * 4.6], [10, 10.8, side * 4.6], 0.4),
    ]),
  ],
};

/** Ground shadow per figure (figure units; 0 = none). */
function shadowOf(key: string): number {
  if (/galley|longship|work_boat|caravel|frigate|indiaman|ironclad|destroyer|transport|carrier/.test(key)) return 0;
  if (/horse|knight|gendarme|cavalry|chariot|elephant|merchant|tank|flak|catapult|trebuchet|cannon|artillery|fighter|bomber|drone|combat_robot/.test(key)) return 9;
  return 6;
}

const cache = new Map<string, Figure>();

/** Model for a unit key; unknown ones fall back to the warrior. */
export function blockyUnitFigure(key: string): Figure {
  const k = FIGURE_PARTS[key] ? key : 'warrior';
  let f = cache.get(k);
  if (!f) {
    f = { key: k + ':classic', classic: true, parts: FIGURE_PARTS[k](), shadow: shadowOf(k) };
    cache.set(k, f);
  }
  return f;
}

/** Keys that have their own model. */
export const FIGURE_KEYS: readonly string[] = Object.keys(FIGURE_PARTS);
