/**
 * Original procedural figures with fitted anatomy, clothing and equipment. Units remain recognizable by headgear, armor and weapon
 * (player color on clothing, shields, sails, vehicles).
 * Coordinates as in figures3d.ts: x = facing, y = up, z = right side; feet/waterline at y = 0.
 * Weapon hand right (+z), shield left (−z).
 */
import { ball, box, disc, type Figure, jointed, limb, loft, moved, panel, type Part, rod, scaled, type Vec3 } from './figures3d';
import { DEFAULT_FIGURE_STYLE, figureStyle, outfitFor, UNIT_CULTURES, type Body, type FigureStyle, type HeadKind, type Outfit, type UnitCulture } from './unitFigureStyle';
import { attached, elbowOf, figureArm } from './figureAnatomy';
import { weaponDetails, weaponParts } from './figureEquipment';
import { horse, camel, elephant } from './animalFigures';
import { trackedVehicle, gunBarrel, combatRobot } from './vehicleFigures';
import { shipHull, shipSail, shipOars, shipDetails, modernShip } from './shipFigures';
import { muzzle } from './figureAttack';

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const UP: [number, number, number] = [0, 0, 0];

// ---------------------------------------------------------------- Headgear

/** Head (skin, eyes) including headgear; hc = head center. */
function headParts(kind: HeadKind, hc: Vec3): Part[] {
  const at = (x: number, y: number, z: number): Vec3 => add(hc, [x, y, z]);
  // A helmet is an open bowl above the brow, rather than a sphere hiding the entire face.
  const crown = (color: string): Part => loft(color, hc, [
    { y: 0.8, x: -0.15, rx: 2.45, rz: 2.4 }, { y: 1.2, x: -0.15, rx: 2.5, rz: 2.45 },
    { y: 2.1, x: -0.2, rx: 2.05, rz: 2.05 }, { y: 2.85, x: -0.2, rx: 1.1, rz: 1.2 },
    { y: 3.05, x: -0.2, rx: 0.1, rz: 0.15 },
  ], 24);
  const face = [
    loft('s', hc, [
      { y: -1.6, x: 0.35, rx: 0.38, rz: 0.45 }, { y: -1.3, x: 0.2, rx: 0.67, rz: 0.72 },
      { y: -1.05, x: 0.13, rx: 0.8, rz: 0.84 }, { y: -0.75, x: 0.05, rx: 0.97, rz: 0.94 },
      { y: -0.35, rx: 1.04, rz: 1.02 }, { y: 0, rx: 1.08, rz: 1.04 },
      { y: 0.3, rx: 1.07, rz: 1.01 },
      { y: 0.6, x: -0.05, rx: 1.05, rz: 1.02 }, { y: 1.1, x: -0.1, rx: 0.85, rz: 0.85 },
      { y: 1.45, x: -0.15, rx: 0.44, rz: 0.5 }, { y: 1.55, x: -0.15, rx: 0.06, rz: 0.09 },
    ], 48, 'face'),
    limb('s', at(1.01, 0.36, 0), at(1.32, -0.3, 0), 0.11, 0.15),
    ball('s', at(1.25, -0.3, 0), [0.23, 0.17, 0.2], 18),
    ...[-1, 1].map(side => ball('S', at(1.28, -0.4, side * 0.13), [0.075, 0.045, 0.055], 12)),
    rod('S', at(0.97, -0.83, -0.29), at(0.97, -0.83, 0.29), 0.045, 0.045, 8),
    limb('s', at(1.0, -0.99, -0.2), at(1.0, -0.99, 0.2), 0.055, 0.055),
    ...[-1, 1].flatMap((side) => [
      ball('s', at(-0.02, -0.1, side * 1.02), [0.22, 0.38, 0.18], 12),
      ball('S', at(0.08, -0.1, side * 1.13), [0.11, 0.23, 0.045], 14),
      limb('s', at(0.08, -0.28, side * 1.15), at(0.1, 0.12, side * 1.16), 0.04, 0.045),
      rod('h', at(0.88, 0.43, side * 0.48), at(0.85, 0.43, side * 0.82), 0.05, 0.04, 8),
      ball('c', at(0.99, 0.21, side * 0.61), [0.045, 0.06, 0.12], 12),
      ball('h', at(1.025, 0.21, side * 0.61), [0.025, 0.055, 0.055], 12),
      rod('S', at(0.98, 0.14, side * 0.5), at(0.91, 0.14, side * 0.75), 0.025, 0.02, 8),
    ]),
  ];
  const hair = loft('h', at(-0.35, 0, 0), [
    { y: 0.15, x: -0.45, rx: 1.35, rz: 1.65 }, { y: 1.0, x: -0.12, rx: 1.9, rz: 1.95 },
    { y: 1.9, rx: 1.7, rz: 1.8 }, { y: 2.65, x: -0.1, rx: 0.95, rz: 1.05 },
    { y: 2.9, x: -0.1, rx: 0.12, rz: 0.15 },
  ], 32, 'cloth');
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
    hood: [ball('t', at(-0.9, 0.7, 0), [1.85, 2.8, 2.45], 20)],
    monk: [ball('w', at(-0.9, 0.7, 0), [1.85, 2.8, 2.45], 20)],
    leather: [ball('l', at(-0.4, 1, 0), [2.5, 2, 2.5]), box('h', at(1.7, -1.6, 0), [1.4, 1.6, 2.6])],
    fur: [disc('l', at(-0.2, 1.6, 0), 2.7, 2.6, UP), disc('h', at(-0.2, 0.5, 0), 2.8, 0.6, UP)],
    round: [crown('M')],
    nasal: [crown('M'), box('M', at(2.4, 0.1, 0), [0.25, 1.8, 0.35]), rod('M', at(0, 2.8, 0), at(0, 4, 0), 0.3, 0.05, 10)],
    crest: [
      crown('y'),
      box('k', at(2.45, 0.4, 0), [0.4, 0.5, 2.6]),
      box('t', at(-0.6, 3.4, 0), [5.2, 1.8, 0.8]),
      box('T', at(-3, 2.2, 0), [0.8, 2.6, 0.7]),
    ],
    galea: [crown('m'), box('t', at(-0.2, 3.2, 0), [3.4, 1, 0.45]),
      ball('m', at(-2, -0.1, 0), [0.7, 0.35, 2.6], 20),
      ...[-1, 1].map((side) => limb('M', at(0.7, 0.7, side * 2.1), at(1.35, -1.5, side * 1.5), 0.35, 0.45))],
    tiara: [disc('c', at(-0.2, 2.5, 0), 2.4, 2.6, UP, 20), disc('Y', at(-0.2, 1.2, 0), 2.45, 0.3, UP, 20)],
    morion: [crown('m'), disc('M', at(0, 0.8, 0), 3.3, 0.2, UP, 20), box('m', at(-0.1, 3, 0), [3.8, 1.2, 0.25])],
    kettle: [crown('M'), disc('M', at(0, 0.9, 0), 3.6, 0.22, UP, 24)],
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
    steel: [crown('g'), disc('g', at(0, 0.8, 0), 2.8, 0.2, UP, 24)],
    kabuto: [
      crown('n'),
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
    cap: [crown('T'), box('T', at(2.4, 0.9, 0), [1.4, 0.2, 2.6])],
    greathelm: [...greathelm, ball('t', at(0, 3.3, 0), [1, 0.8, 1], 6)],
    plume: [...greathelm, ball('c', at(-1, 3.9, 0), [2, 1.4, 1.2], 6)],
    kepi: [
      disc('n', at(-0.2, 1.9, 0), 2.3, 2.4, [0, 0, -10]),
      box('h', at(2.2, 0.8, 0), [1.6, 0.3, 2.6]),
      disc('t', at(-0.4, 3.1, 0), 2.1, 0.3, [0, 0, -10]),
    ],
    turban: [crown('c'),
      ...[1.2, 1.7, 2.2].map((y) => disc('C', at(-0.1, y, 0), 2.7 - y * 0.25, 0.14, [0, 0, 8], 24)),
      box('t', at(-2, -1.5, -1), [0.5, 4, 1.4], [0, 0, -12])],
    conical: [rod('n', at(0, 0.8, 0), at(-0.4, 4.2, 0), 2.7, 0.3, 16),
      disc('M', at(0, 0.9, 0), 2.8, 0.35, UP, 16), box('T', at(-1.6, -0.5, 0), [1, 2.2, 4.2])],
    padded: [ball('c', at(-0.5, 0.8, 0), [2.55, 2.6, 2.55], 14), box('t', at(1.8, 2.3, 0), [1, 0.4, 3.6])],
    braid: [hair, ball('h', at(-1.1, 3.2, 0), [1.2, 0.85, 1.2], 12), band],
    bicorne: [ball('h', at(-0.1, 1.2, 0), [2.5, 1.4, 2.5], 12),
      ball('h', at(0, 2, 0), [1, 2, 5], 12), disc('t', at(0.95, 2.3, 0.8), 0.6, 0.3, [0, 0, 90], 12)],
    pickelhaube: [ball('h', at(-0.1, 1, 0), [2.6, 2.1, 2.55], 16),
      rod('y', at(0, 2.7, 0), at(0, 4.3, 0), 0.55, 0.08, 12),
      box('h', at(2.2, 0.5, 0), [1.3, 0.3, 3]), box('y', at(2.45, 1.3, 0), [0.2, 1, 1.4])],
    adrian: [crown('d'), disc('d', at(0, 0.8, 0), 3.1, 0.2, UP, 24),
      ball('M', at(-0.2, 2.6, 0), [2.2, 0.4, 0.32], 12)],
    brodie: [crown('q'), disc('q', at(0, 1.1, 0), 3.6, 0.2, UP, 24)],
    fieldcap: [crown('q'), box('q', at(2.1, 0.9, 0), [1.6, 0.18, 3])],
    ballistic: [crown('g'),
      box('v', at(2.4, 0.7, 0), [0.4, 0.9, 3.6]), box('G', at(2.45, 1.4, 0), [0.4, 0.35, 3.8]),
      ...[-1, 1].map((side) => ball('G', at(-0.6, -0.5, side * 2.5), [1, 1.2, 0.5], 12))],
    hardhat: [crown('y'), disc('y', at(0.2, 0.9, 0), 3.2, 0.2, UP, 24),
      box('Y', at(0, 2.8, 0), [3.4, 0.25, 0.35])],
  };
  const straps = /round|nasal|galea|crest|morion|kettle|steel|kabuto|adrian|brodie|ballistic/.test(kind)
    ? [-1, 1].map((side) => limb('l', at(-0.15, 0.5, side * 1.07), at(0.35, -1.48, side * 0.45), 0.055, 0.055)) : [];
  return attached([...face, ...straps, ...moved(scaled(moved(g[kind], [-hc[0], -hc[1], -hc[2]]), 0.55), hc)], 'head', at(0, -1.6, 0));
}

// ---------------------------------------------------------------- Foot soldiers

interface Foot {
  head: HeadKind;
  body: Body;
  legs?: string;
  /** Long skirt/coat reaching below the knees. */
  long?: boolean;
  cloth?: string;
}

interface Hands {
  right?: Vec3;
  left?: Vec3;
  coupled?: boolean;
  attack?: NonNullable<Part['joint']>['attack'];
  aim?: number;
  tool?:'hoe';
}

const RIGHT: Vec3 = [1.4, 10.5, 3.7];
const LEFT: Vec3 = [1.4, 10.5, -3.7];

function mainColor(b: Body): string {
  return b === 'robe' ? 'w' : b === 'bare' ? 's' : b === 'lamellar' ? 'T' : 't';
}

/** Arm from shoulder to hand, elbow slightly outwards and down. */
/** Rib cage, waist and collar are one continuous silhouette. The armor follows the same fitted contour. */
function torso(color: string, armor = false): Part {
  const extra = armor ? 0.12 : 0;
  return loft(color, [0, 0, 0], [
    { y: 10.7, x: -0.1, rx: 1.22 + extra, rz: 1.8 + extra },
    { y: 11.6, x: -0.1, rx: 1.28 + extra, rz: 1.75 + extra },
    { y: 12.8, rx: 1.35 + extra, rz: 1.85 + extra },
    { y: 13.6, x: -0.06, rx: 1.52 + extra, rz: 2.02 + extra },
    { y: 14.6, x: -0.1, rx: 1.65 + extra, rz: 2.15 + extra },
    { y: 16.1, x: -0.15, rx: 1.6 + extra, rz: 2.25 + extra },
    { y: 17.1, x: -0.1, rx: 1.17 + extra, rz: 1.8 + extra },
    { y: 17.7, rx: 0.62 + extra, rz: 0.8 + extra },
  ], 32, armor ? undefined : color === 's' ? 'torso' : 'cloth');
}

/**
 * Torso, arms and head; built in standing coordinates and moved by d (rider: higher and a bit back).
 * Hands are given in figure coordinates.
 */
function upper(o: Foot, d: Vec3, h: Hands): Part[] {
  const main = o.cloth ?? mainColor(o.body);
  const p: Part[] = [torso(main)];
  switch (o.body) {
    case 'chain':
      p.push({ ...torso('M', true), material: 'mail' });
      for (const y of [12.5, 13.3, 14.1, 14.9, 15.7, 16.5]) p.push(rod('n', [1.6, y, -0.8], [1.6, y, 0.8], 0.035, 0.035, 6));
      break;
    case 'plate':
      p.push(torso('m', true),
        ball('M', [0, 16.65, 2.25], [0.9, 0.75, 0.95], 18), ball('M', [0, 16.65, -2.25], [0.9, 0.75, 0.95], 18),
        rod('y', [1.2, 17, -0.8], [1.2, 17, 0.8], 0.08, 0.08, 8));
      for (const side of [-1, 1]) for (const y of [14.2, 15.6, 16.3]) {
        p.push(ball('Y', [1.2, y, side * 1.5], [0.075, 0.075, 0.075], 10));
      }
      for (const y of [11.8,12.25,12.7]) p.push(loft('M',[0,0,0],[
        {y,rx:1.43,rz:1.98},{y:y+0.18,rx:1.48,rz:2.02},{y:y+0.4,rx:1.44,rz:1.98},
      ],28));
      break;
    case 'lamellar':
      p.push(torso('T', true));
      for (const y of [12.6, 13.6, 14.6, 15.6, 16.6]) {
        p.push(rod('y', [1.65, y, -0.9], [1.65, y, 0.9], 0.05, 0.05, 8));
      }
      for (const side of [-1, 1]) p.push(ball('T', [0, 16.4, side * 2.4], [0.95, 1.1, 0.45], 18),
        ball('T', [0, 10.4, side * 1.8], [1.3, 1.6, 0.35], 16));
      for (let row=0;row<5;row++) for(let col=0;col<5;col++) {
        const z=(col-2)*0.58,y=12.4+row*0.76,x=1.73*Math.sqrt(1-(z/2.2)**2);
        p.push(box('M',[x,y,z],[0.12,0.68,0.48],[0,-Math.asin(z/2.2)*180/Math.PI,0]),
          ball('C',[x+0.08,y+0.2,z],[0.035,0.065,0.035],8));
      }
      break;
    case 'gambeson':
      for (const z of [-1.4, -0.7, 0, 0.7, 1.4]) {
        const x = 1.55 * Math.sqrt(1 - (z / 2.2) ** 2);
        p.push(limb(main, [x, 12.2, z * 0.82], [x, 16.5, z], 0.13, 0.1));
      }
      break;
    case 'coat':
      p.push(ball('Y', [1.58, 15.6, 0.1], [0.09, 0.1, 0.09], 10), ball('Y', [1.54, 13.8, 0.1], [0.09, 0.1, 0.09], 10));
      for (const side of [-1, 1]) p.push(limb('C', [0.5, 17.35, side * 0.95], [1.52, 15.3, side * 0.25], 0.21, 0.1));
      break;
    case 'robe':
      for (const side of [-1, 1]) p.push(limb('t', [0.5, 17.3, side * 0.85], [1.2, 11.6, side * 0.65], 0.16, 0.2));
      break;
    case 'field':
      p.push(torso('G', true));
      for (const z of [-1.1, 0, 1.1]) p.push(box('q', [1.65, 13.2, z], [0.65, 1.6, 0.85]));
      p.push(...SHIELDS.pack('g'), rod('n', [-2.4, 16, 1.3], [-2.4, 20.5, 1.3], 0.08, 0.06, 8));
      break;
    default:
      break;
  }
  if (o.body !== 'robe' && o.body !== 'bare') p.push(loft('l', [0, 0, 0], [
    { y: 11.15, rx: 1.42, rz: 1.94 }, { y: 11.65, rx: 1.42, rz: 1.94 },
  ]), box('Y', [1.48, 11.4, 0], [0.15, 0.46, 0.6]));
  if(o.body!=='bare') {
    // Turned collar, shoulder seams and a stitched placket, rather than a featureless tube.
    for(const side of [-1,1]) p.push(limb(main,[0.37,17.45,side*0.62],[0.95,16.9,side*1.1],0.11,0.14),
      limb('C',[-0.1,16.95,side*1.9],[-0.2,16.7,side*2.35],0.025,0.025));
    if(o.body==='coat'||o.body==='tunic'||o.body==='gambeson') {
      p.push(limb(main,[1.55,16.7,0.1],[1.39,12.1,0.1],0.11,0.09));
      for(const y of [12.5,13.3,14.1,14.9,15.7,16.5]) p.push(ball('Y',[1.64,y,0.12],[0.055,0.065,0.055],10));
    }
  }
  // A broad waist sash reads at map scale without recoloring historical uniforms.
  if (o.body !== 'bare') p.push(loft('t', [0, 0, 0], [
    { y: 10.6, x: -0.1, rx: 1.46, rz: 2.03 }, { y: 11.35, x: -0.1, rx: 1.48, rz: 2.03 },
  ], 32, 'cloth'));
  // Cloth panels conform to the breastplate/coat; both front and back remain recognizable when turned.
  if (o.body !== 'bare') for (const back of [-1, 1]) p.push(loft('t', [back > 0 ? 1.3 : -1.5, 0, 0], [
    { y: 12.0, x: back * 0.05, rx: 0.12, rz: 0.7 },
    { y: 14.6, x: back * 0.36, rx: 0.13, rz: 0.9 },
    { y: 16.7, x: back * 0.13, rx: 0.14, rz: 0.95 },
    { y: 17.1, x: back * 0.04, rx: 0.12, rz: 0.9 },
  ], 16, 'cloth'));
  const sleeve = o.body === 'plate' ? 'M' : main;
  const forearm = o.body === 'tunic' || o.body === 'bare' ? 's' : sleeve;
  const local = (v: Vec3): Vec3 => [v[0] - d[0], v[1] - d[1], v[2] - d[2]];
  const twoHanded = h.coupled ?? (!!h.left && !!h.right);
  p.push(...jointed(figureArm(sleeve, [0, 16.6, 2.5], local(h.right ?? RIGHT), forearm, !!h.right), 'arm', twoHanded ? 0 : 1, [0, 16.6, 2.5]),
    ...jointed(figureArm(sleeve, [0, 16.6, -2.5], local(h.left ?? LEFT), forearm, !!h.left), 'arm', twoHanded ? 0 : -1, [0, 16.6, -2.5]));
  if (twoHanded) for (let i=0;i<p.length;i++) if (p[i].joint?.kind==='arm') {
    const side=p[i].joint!.pivot[2]>0?-1:1,shoulder:Vec3=[0,16.6,side*2.5],hand=local(side>0?h.right!:h.left!);
    p[i] = { ...p[i], joint: { ...p[i].joint!, grip: local(h.right!),partner:{pivot:shoulder,elbow:elbowOf(shoulder,hand),hand} } };
  }
  for(let i=0;i<p.length;i++) if(p[i].joint?.kind==='arm') {
    const right=p[i].joint!.pivot[2]>0;
    p[i]={...p[i],joint:{...p[i].joint!,attack:h.attack==='bowHold'?(right?'bowDraw':'bowHold')
      :!right&&!twoHanded?'guard':h.attack,aim:h.aim,tool:h.tool}};
  }
  p.push(limb('s', [0, 17.4, 0], [0.1, 19.2, 0], 0.58, 0.52), ...headParts(o.head, [0.2, 20.2, 0]));
  return moved(p, d);
}

/** Standing figure, ≈ 23 units tall (without headgear). */
function foot(o: Foot, h: Hands = {}): Part[] {
  const legs = o.legs ?? 'h';
  const boot = legs === 's' ? 'l' : 'B';
  const main = o.cloth ?? mainColor(o.body);
  const hips = o.body === 'bare' ? 't' : o.body === 'chain' ? 'M' : main;
  const p: Part[] = [
    ...[-1, 1].flatMap((side) => {
      const step = side * 0.55;
      const knee: Vec3 = [step + 0.35, 5.8, side * 1.5];
      const ankle: Vec3 = [step, 1.4, side * 1.4];
      const hip: Vec3 = [0, 10, side * 1.35];
      const rig = (parts: Part[], segment: 'upper' | 'lower' | 'foot') => jointed(parts, 'leg', side, hip)
        .map((p) => ({ ...p, joint: { ...p.joint!, knee, ankle, segment } }));
      return [...rig([loft(boot, [step, 0, side * 1.4], [
        { y: 0.05, x: 0.6, rx: 1.45, rz: 0.67 }, { y: 0.35, x: 0.6, rx: 1.45, rz: 0.67 },
        { y: 0.75, x: 0.35, rx: 1.15, rz: 0.6 }, { y: 1.25, x: 0.05, rx: 0.63, rz: 0.54 },
        { y: 1.7, rx: 0.55, rz: 0.53 },
      ], 20), loft('h', [step, 0, side * 1.4], [{ y: 0.03, x: 0.6, rx: 1.47, rz: 0.69 },
        { y: 0.18, x: 0.6, rx: 1.47, rz: 0.69 }], 20),
        ...[0.8, 0.95, 1.1, 1.25].map((y) => rod('C', [step + 2.7 - y * 1.6, y, side * 1.4 - 0.24],
          [step + 2.7 - y * 1.6, y + 0.08, side * 1.4 + 0.24], 0.025, 0.025, 8)),
      ], 'foot'), ...rig([limb(legs, hip, knee, 0.96, 0.68)], 'upper'),
        ...rig([ball(legs, knee, [0.67, 0.7, 0.67], 16), limb(legs, knee, ankle, 0.75, 0.47)], 'lower')];
    }),
    loft(hips, [0, 0, 0], [{ y: 8.7, rx: 1.15, rz: 1.8 }, { y: 9.6, x: -0.2, rx: 1.45, rz: 2.1 },
      { y: 10.5, x: -0.1, rx: 1.35, rz: 1.95 }, { y: 11, x: -0.1, rx: 1.25, rz: 1.8 }], 24),
  ];
  if (o.long || o.body === 'robe') {
    p.push(loft(main, [0, 0, 0], [{ y: 3.2, x: -0.25, rx: 1.8, rz: 2.7 }, { y: 5.8, x: -0.2, rx: 1.65, rz: 2.4 },
      { y: 8.6, x: -0.1, rx: 1.45, rz: 2.1 }, { y: 11.1, x: -0.1, rx: 1.25, rz: 1.85 }], 24));
    for (const z of [-1.6, -0.5, 0.5, 1.6]) {
      p.push(limb(main, [1.1, 10.1, z * 0.7], [1.4, 3.6, z], 0.08, 0.16));
    }
  }
  if (o.body === 'robe') for (const side of [-1, 1]) {
    p.push(limb('t', [1.2, 10.2, side * 0.65], [1.6, 3.5, side * 0.9], 0.18, 0.2));
  }
  if (o.body === 'coat' && !o.long) for (const side of [-1, 1]) {
    p.push(loft(main, [-0.2, 0, side * 1.1], [{ y: 7.6, rx: 1.3, rz: 0.8 }, { y: 9.2, rx: 1.4, rz: 0.9 },
      { y: 11, rx: 1.2, rz: 0.7 }], 20));
  }
  return [...p, ...upper(o, [0, 0, 0], h)];
}

/** Rider in the saddle (saddle height ≈ 15). */
function rider(o: Foot, h: Hands = {}, seat: Vec3 = [0, 0, 0]): Part[] {
  const legs = o.legs ?? 'h';
  const main = o.cloth ?? mainColor(o.body);
  const p: Part[] = [loft(o.body === 'plate' ? 'M' : main, [-0.6,0,0],[
    {y:15.1,x:-0.1,rx:1.15,rz:1.9},{y:15.7,x:-0.15,rx:1.4,rz:2.25},
    {y:16.5,rx:1.35,rz:2.05},{y:17.2,rx:1.15,rz:1.8}],28,'cloth')];
  for (const z of [1, -1]) {
    p.push(
      limb(o.body === 'plate' ? 'M' : legs, [-0.6, 16, 2.1 * z], [2.1, 14.7, 3.25 * z], 1,0.65),
      ball(legs,[2.1,14.7,3.25*z],[0.68,0.73,0.67],20),
      limb(o.body === 'plate' ? 'M' : legs, [2.1, 14.7, 3.25 * z], [1.3, 11.2, 3.5 * z], 0.72, 0.48),
      loft('B',[1.3,0,3.5*z],[{y:10.1,x:0.35,rx:1.1,rz:0.58},{y:10.6,x:0.35,rx:1.1,rz:0.58},
        {y:11.2,rx:0.62,rz:0.5},{y:12.4,rx:0.58,rz:0.49}],24),
    );
  }
  const right = h.right ?? [1.6, 18.6, 3.6];
  const left = h.left ?? [2.4, 18, -2.4];
  return moved([...p, ...upper(o, [-0.6, 3.6, 0], { ...h,right, left, coupled:h.coupled ?? !!h.left })], seat);
}

// ---------------------------------------------------------------- Weapons

interface Gear extends Hands {
  parts: Part[];
}

const R = 3.85; // z of the weapon hand

/** Carried at low ready, so aiming does not swing a vertical musket through the face or the supporting hand. */
function longGun(kind:'musket'|'arquebus'|'rifle'|'carbine',bayonet=false):Gear {
  const end=kind==='carbine'?9.5:kind==='arquebus'?11:12.4;
  const parts:Part[]=[rod('w',[0.1,11.8,2.4],[5.3,14.2,0.35],0.53,0.35,20),
    rod('n',[3.5,13.7,1.05],[end,16.3,-1],0.25,0.17,20),
    box('h',[0.2,11.9,2.3],[1.35,1.6,0.6],[0,-18,-20]),
    box('n',[3.1,13.3,1.3],[0.9,0.55,0.65],[0,0,15]),
    rod('M',[end-0.8,16.25,-0.9],[end-0.8,16.55,-0.9],0.07,0.07,12)];
  if(bayonet) parts.push(rod('m',[end,16.3,-1],[end+2.7,17.1,-1.6],0.18,0.015,8));
  return {right:[2.2,12.8,2],left:[4.8,14.4,0.2],attack:'firearm',aim:-0.28,parts};
}

const RAW_WEAPONS = {
  spear: (top = 29): Gear => ({
    right: [1.8, 12.5, R],
    parts: [rod('W', [1.5, 1.5, R], [2.3, top, R], 0.23, 0.2, 16),
      loft('m',[2.3,top,R],[{y:-0.3,rx:0.19,rz:0.16},{y:0.5,rx:0.48,rz:0.12},
        {y:1.2,x:0.03,rx:0.4,rz:0.09},{y:2.3,x:0.07,rx:0.2,rz:0.06},{y:3.2,x:0.1,rx:0.015,rz:0.015}],16),
      ...[0,0.15,0.3,0.45].map(y=>disc('l',[2.25,top-0.8+y,R],0.235,0.07,UP,16))],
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
    ],
  }),
  club: (): Gear => ({
    right: [2.6, 12, R],
    parts: [rod('w', [1.8, 9.5, R], [4, 18.5, R], 0.28, 0.45, 12),
      ball('W', [4.15, 19.1, R], [0.82, 1.15, 0.82], 14),
      box('n', [4.65, 19.2, R], [0.3, 0.55, 0.45], [0, 0, -15])],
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
      right: [1.2, 14.4, -1.8],
      left: [5.6, 14.4, -1.8],coupled:false,attack:'bowHold',
      parts: moved([
        ...Array.from({length:16},(_,i)=>{
          const point=(j:number):Vec3=>{const t=j/16;return [3.4+2.6*Math.sin(t*Math.PI),a+(b-a)*t,R];};
          return rod('w',point(i),point(i+1),0.18+0.12*Math.sin(i/16*Math.PI),0.18+0.12*Math.sin((i+1)/16*Math.PI),12);
        }),
        rod('c',[3.4,a,R],[1.2,m,R],0.045,0.045,8),
        rod('c',[1.2,m,R],[3.4,b,R],0.045,0.045,8),
        ...[{...rod('W',[0.4,m,R-0.4],[9,m,R-0.4],0.07,0.07,10),
          projectile:{origin:[5.15,m,R-0.4] as Vec3,direction:[1,0,0] as Vec3,length:9.5}},
          rod('m',[9,m,R-0.4],[9.9,m,R-0.4],0.2,0.01,8),
          ...[-1,1].map(side=>box('c',[1.1,m+side*0.16,R-0.4],[1.2,0.12,0.32],[side*14,0,0]))]
          .map(p=>({...p,ammunition:true})),
      ],[0,0.4,-R-1.8]),
    };
  },
  crossbow: (): Gear => ({
    right: [1.4, 13.6, 2.2],
    left: [4.6, 13.6, 1.4],
    attack:'crossbow',aim:0,
    parts: [
      box('w', [3.6, 13.8, 1.8], [8, 1.1, 1]),
      rod('n', [7, 14, -2.2], [7, 14, 5.8], 0.35),
      rod('c', [7, 14.2, -2], [4, 14.4, 1.8], 0.12, 0.12, 3),
      rod('c', [7, 14.2, 5.6], [4, 14.4, 1.8], 0.12, 0.12, 3),
      {...rod('W',[3.5,14.55,1.8],[8,14.55,1.8],0.065,0.065,12),ammunition:true,
        projectile:{origin:[6.1,14.55,1.8],direction:[1,0,0],length:5.2}},
      {...rod('m',[8,14.55,1.8],[8.7,14.55,1.8],0.18,0.01,8),ammunition:true},
      ...[-1,1].map(side=>({...box('c',[3.7,14.55+side*0.12,1.8],[0.8,0.09,0.3]),ammunition:true})),
    ],
  }),
  musket: (): Gear => longGun('musket'),
  arquebus: (): Gear => longGun('arquebus'),
  rifle: (bayonet=true): Gear => longGun('rifle',bayonet),
  carbine: (): Gear => longGun('carbine'),
  staff: (): Gear => ({
    right: [1.8, 12.5, R],
    parts: [rod('W', [1.6, 0, R], [2, 24, R], 0.45), ball('f', [2, 25.4, R], [1, 1.2, 1], 6), disc('n', [2, 26.6, R], 1.1, 0.4, UP, 6), disc('n', [2, 24.2, R], 1.1, 0.4, UP, 6)],
  }),
  pick: (): Gear => ({
    right: [2.8, 14, 3.6],
    parts: [rod('w', [1.8, 11, 3.7], [4.2, 20.8, 3.7], 0.5), box('n', [4.4, 21.2, 3.7], [5.6, 1, 0.8], [0, 0, -14]), box('m', [6.8, 20.6, 3.7], [1, 0.8, 0.6], [0, 0, -14])],
  }),
  hoe: (): Gear => ({
    right: [2.8,14,3.6],tool:'hoe',
    parts: [rod('w',[1.8,10,3.6],[4.3,20.8,3.6],0.28,0.25,20),
      rod('n',[4.3,20.8,3.6],[6.1,20.2,3.6],0.3,0.23,20),
      loft('n',[6,0,3.6],[{y:18.8,x:0.6,rx:0.6,rz:0.85},{y:19.2,x:0.45,rx:0.7,rz:0.95},
        {y:20.3,rx:0.18,rz:0.45}],20),rod('m',[6,18.82,2.77],[7.1,18.82,4.43],0.04,0.04,12)],
  }),
  spyglass: (): Gear => ({
    right: [2.2, 19, 1.6],
    parts: [rod('y', [2.2, 19.6, 1.2], [6.2, 20.4, 1.2], 0.6, 0.5), disc('n', [6.3, 20.4, 1.2], 0.6, 0.4, [0, 0, -80])],
  }),
};

const WEAPONS = Object.fromEntries(Object.entries(RAW_WEAPONS).map(([name,factory])=>[name,(...args:never[])=>{
  const gear=(factory as (...args:never[])=>Gear)(...args);
  const parts=weaponDetails(name,gear.parts,gear.attack==='bowHold'?gear.left!:gear.right!);
  const attack:Hands['attack']=gear.attack??(/spear|pike/.test(name)?'thrust':name==='javelins'?'throw':/musket|rifle|carbine|arquebus/.test(name)?'firearm':'slash');
  return {...gear,attack,parts:/^(staff|pick|hoe|spyglass)$/.test(name)?parts:weaponParts(parts,gear.attack==='bowHold'?gear.left!:gear.right!)};
}])) as typeof RAW_WEAPONS;

// ---------------------------------------------------------------- Shields and backs

const SL = -4.8; // z of the shield (left)

const SHIELDS = {
  round: (): Part[] => [disc('M', [1.8, 12.4, SL], 4.2, 0.5, [90, 0, 0], 12), disc('t', [1.8, 12.4, SL - 0.25], 3.7, 0.5, [90, 0, 0], 12), ball('m', [1.8, 12.4, SL - 0.6], [0.9, 0.9, 0.5], 6)],
  aspis: (): Part[] => [
    ball('y', [2, 12.6, SL], [5.3, 5.3, 0.85], 24),
    ball('t', [2, 12.6, SL - 0.35], [4.6, 4.6, 0.8], 24),
    ball('y', [2, 12.6, SL - 1.1], [1, 1, 0.3], 16),
  ],
  scutum: (): Part[] => [
    panel('t', [2, 11.6, SL], [5.6, 11, 0.2], 0.7),
    ...[6.1, 17.1].flatMap((y) => Array.from({ length: 10 }, (_, i) => {
      const point = (j: number): Vec3 => { const u = j / 10 - 0.5; return [2 + u * 5.6, y, SL - 0.7 * (1 - 4 * u * u) - 0.1]; };
      return rod('Y', point(i), point(i + 1), 0.09, 0.09, 8);
    })),
    ball('M', [2, 11.6, SL - 0.95], [0.85, 0.85, 0.45], 20),
  ],
  heater: (): Part[] => [
    box('t', [1.8, 14, SL], [5, 5, 0.7]),
    box('t', [1.8, 11.2, SL], [3.6, 3.6, 0.7], [0, 0, 45]),
    box('M', [1.8, 16.6, SL], [5.2, 0.6, 0.8]),
  ],
  wicker: (): Part[] => [box('y', [1.8, 12.4, SL], [5, 12, 0.7]), box('t', [1.8, 12.8, SL - 0.3], [2.6, 3.6, 0.5])],
  hide: (): Part[] => [ball('C', [1.8, 12.4, SL], [3.3, 6.7, 0.6], 18),
    ball('h', [1.2, 14.6, SL - 0.45], [1.4, 1.8, 0.25], 12),
    ball('c', [2.4, 10.1, SL - 0.5], [1.2, 1.7, 0.25], 12),
    rod('W', [1.8, 5.2, SL - 0.6], [1.8, 19.8, SL - 0.6], 0.2, 0.2, 10)],
  quiver: (): Part[] => [
    rod('l', [-2.2, 10.6, 1], [-2.8, 18, 1.6], 0.9),
    rod('c', [-2.8, 18, 1.6], [-3, 19.6, 1.8], 0.25, 0.25, 3),
    rod('x', [-2.6, 18, 1.2], [-2.7, 19.4, 1.1], 0.25, 0.25, 3),
  ],
  pack: (c = 'C'): Part[] => attached([loft(c, [-2.2, 0, 0], [{ y: 11.8, rx: 0.35, rz: 1.2 },
    { y: 12.2, rx: 0.65, rz: 1.55 }, { y: 15.8, rx: 0.65, rz: 1.55 }, { y: 16.8, rx: 0.35, rz: 1.3 }], 20),
    rod('c', [-2.35, 17, -1.6], [-2.35, 17, 1.6], 0.55, 0.55, 16),
    ...[-1, 1].map((side) => limb('l', [-1.7, 16, side * 1.2], [-2.85, 12.3, side * 1.15], 0.09, 0.09)),
    box('Y', [-2.92, 14.2, 0], [0.1, 0.45, 0.5]),
    ...[-1,1].map(side=>limb('C',[-2.8,12.3,side*1.35],[-2.8,15.7,side*1.35],0.027,0.027))], 'gear',[-1.8,17,0]),
  basket: (): Part[] => [disc('w', [-3, 15.5, 0], 2.2, 5, UP, 8), ball('M', [-3, 18.2, 0], [1.6, 0.8, 1.6], 6)],
};

const armed = (body: Part[], ...gear: (Gear | Part[])[]): Part[] => [
  ...body,
  ...gear.flatMap((g) => (Array.isArray(g) ? g : g.parts)),
];

/** Foot soldier with a weapon (hands follow the weapon) and optionally shield/back. */
function soldier(o: Foot, w: Gear, ...extra: Part[][]): Part[] {
  const leftShoulder: Vec3 = [0,16.6,-2.5], leftHand = w.left ?? LEFT;
  const coupled=w.coupled??!!w.left;
  let shield = false;
  const gear = extra.flat().map((p) => p.pos[2] < -3.8 && p.pos[1] < 18
    ? (shield=true, { ...p, joint: { kind:'arm' as const, side:coupled ? 0 : -1, pivot:leftShoulder,
      elbow:elbowOf(leftShoulder,leftHand),hand:leftHand,grip:coupled ? w.right : leftHand,held:true,segment:'hand' as const,attack:'guard' as const } }) : p);
  const bow=w.attack==='bowHold';
  const shoulder: Vec3 = bow?leftShoulder:[0, 16.6, 2.5], hand = (bow?w.left:w.right) ?? RIGHT;
  const weapon = jointed(w.parts, 'arm', bow?-1:coupled ? 0 : 1, shoulder).map(p => ({ ...p,
    joint: { ...p.joint!, elbow: elbowOf(shoulder, hand), hand, held: true, segment: 'hand' as const,attack:w.attack,aim:w.aim,tool:w.tool,
      partner:coupled?{pivot:leftShoulder,elbow:elbowOf(leftShoulder,leftHand),hand:leftHand}:undefined } }));
  const body = foot(o,w).map(p => shield && p.joint?.kind==='arm' && p.joint.pivot[2]<0
    ? { ...p, joint: { ...p.joint, held:true,attack:'guard' as const } } : p);
  return armed(body, weapon, gear);
}

/** Shared rider/equipment attachment, including unique troops: no loose weapons left behind during a strike. */
function mountedSoldier(o:Foot,w:Gear,horseOptions:Parameters<typeof horse>[0]={}):Part[] {
  const seat:Vec3=[-0.6,3.6,0],bow=w.attack==='bowHold';
  const hands:Hands={...w,right:add(w.right??RIGHT,seat),left:bow?add(w.left!,seat):[2.4,18,-2.4],coupled:false};
  const shoulder:Vec3=[-0.6,20.2,bow?-2.5:2.5],hand=(bow?hands.left:hands.right)!;
  const weapon=moved(w.parts,seat).map(p=>({...p,joint:{kind:'arm' as const,side:bow?-1:1,pivot:shoulder,
    elbow:elbowOf(shoulder,hand),hand,held:true,segment:'hand' as const,attack:w.attack,aim:w.aim}}));
  return [...horse(horseOptions),...rider(o,hands),...weapon];
}

// ---------------------------------------------------------------- Animals

function wheel(rim: string, hub: string, pos: Vec3, r: number, w = 0.7): Part[] {
  return jointed([disc(rim, pos, r, w, [90, 0, 0], 16), disc(hub, pos, r * 0.3, w + 0.4, [90, 0, 0], 12),
    box(hub, pos, [r * 1.7, 0.18, w + 0.15]), box(hub, pos, [0.18, r * 1.7, w + 0.15])], 'wheel', 1, pos);
}

function propeller(pos: Vec3, radius: number): Part[] {
  return jointed([ball('n', pos, [0.4, 0.4, 0.4], 12), ...[0, 120, 240].map((degrees) => {
    const a = degrees * Math.PI / 180;
    return rod('M', add(pos, [0, Math.cos(a) * 0.2, Math.sin(a) * 0.2]),
      add(pos, [0, Math.cos(a) * radius, Math.sin(a) * radius]), 0.2, 0.12, 10);
  })], 'propeller', 1, pos);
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
  return shipHull(len,width,height,wood,deck,y0);
}

/** Square sail across the ship (mast at x). */
function squareSail(x: number, y: number, h: number, w: number, c = 't'): Part[] {
  return shipSail(x,y,h,w,c);
}

function oars(xs: number[], y: number, z: number, reach = 6.5): Part[] {
  return shipOars(xs,y,z,reach);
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
  bandeirante: () => soldier({head:'brim',body:'coat',legs:'l'},WEAPONS.musket(),SHIELDS.pack()),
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
    loft('y',[0,0,0],[{y:8.3,rx:1.2,rz:1.85},{y:9.4,rx:1.4,rz:2.05},{y:10.7,rx:1.3,rz:1.95}],28,'cloth'),
    ...[-1,1].map(side=>ball('h',[1.3,9.3,side*0.8],[0.045,0.21,0.26],12)),
    ...attached([loft('t',[-1.85,0,0],[{y:9,x:-0.35,rx:0.14,rz:2.45},{y:13,rx:0.15,rz:2.2},
      {y:17.2,x:0.2,rx:0.1,rz:1.65}],28,'cloth')],'cloth',[-1.6,17,0]),
  ],
  spearman: () => soldier({ head: 'round', body: 'tunic', legs: 's' }, WEAPONS.spear(), SHIELDS.round()),
  hoplite: () => soldier({ head: 'crest', body: 'tunic', legs: 'y' }, WEAPONS.spear(30), SHIELDS.aspis()),
  immortal: () => [
    ...soldier({ head: 'tiara', body: 'tunic', legs: 'h', long: true }, WEAPONS.spear(), SHIELDS.wicker(), SHIELDS.quiver()),
    disc('y', [0, 4.5, 0], 3.15, 0.5, UP, 8),
  ],
  swordsman: () => soldier({ head: 'nasal', body: 'chain', legs: 'h' }, WEAPONS.sword(), SHIELDS.heater()),
  legionary: () => [
    ...soldier({ head:'galea',body:'chain',legs:'s' },WEAPONS.gladius(),SHIELDS.scutum()),
    ...[12.4,13.2,14,14.8].map(y=>loft('m',[0,0,0],[{y,rx:1.55,rz:2.05},{y:y+0.38,rx:1.62,rz:2.1}],32)),
  ],
  // Zulu iklwa warrior: tall oval cowhide shield (team color with light patches), short broad-bladed spear
  iklwa: () => [
    ...soldier({head:'band',body:'bare',legs:'s'}, {right:[2.4,12.6,R],left:[1.6,12.6,-3.9],coupled:false,attack:'thrust',
      parts:weaponParts([rod('W',[1.6,8,R],[3,19,R],0.27,0.22,16),
        loft('m',[3,19,R],[{y:0,rx:0.2,rz:0.13},{y:0.6,rx:0.8,rz:0.12},{y:2.2,rx:0.65,rz:0.1},{y:4.7,rx:0.01,rz:0.01}],16)], [2.4,12.6,R])},SHIELDS.hide()),
    loft('l',[0,0,0],[{y:9.3,rx:1.25,rz:1.9},{y:10.3,rx:1.35,rz:2.05}],24,'cloth'),
  ],
  almogavar: () => [...soldier({head:'leather',body:'tunic',legs:'s'},WEAPONS.javelins()),
    ...attached([rod('W',[-2.2,5,0.4],[-3.3,25.5,-0.5],0.2,0.17,16),
      rod('m',[-3.3,25.5,-0.5],[-3.4,28,-0.6],0.5,0.015,12)],'gear',[-2,17,0]),
    rod('l',[1.6,17,-1.7],[1.5,11.6,1.8],0.12,0.12,12)],
  pikeman: () => soldier({ head: 'morion', body: 'plate', legs: 't' }, WEAPONS.pike()),
  samurai: () => soldier({ head: 'kabuto', body: 'lamellar', legs: 'T' }, WEAPONS.katana()),
  musketeer: () => [...soldier({ head: 'feather', body: 'coat', legs: 'h' }, WEAPONS.musket()), rod('c', [1.85, 17, 2.4], [1.85, 10.8, -2.6], 0.4)],
  janissary: () => [...soldier({ head: 'bork', body: 'coat', legs: 'c', long: true }, WEAPONS.musket()), loft('y',[0,0,0],[{y:11.35,rx:1.45,rz:1.99},{y:11.8,rx:1.45,rz:1.99}],32)],
  arquebusier: () => soldier({ head: 'morion', body: 'gambeson', legs: 'h' }, WEAPONS.arquebus()),
  rifleman: () => [
    ...soldier({ head: 'shako', body: 'coat', legs: 'c' }, WEAPONS.rifle()),
    rod('x', [1.85, 17, 2.4], [1.85, 11.8, -2.4], 0.3),
    rod('x', [1.85, 17, -2.4], [1.85, 11.8, 2.4], 0.3),
  ],
  infantry: () => soldier({ head: 'steel', body: 'coat', legs: 'g' }, WEAPONS.carbine(), SHIELDS.pack('g')),
  flak: () => trackedVehicle(true),

  // Ranged
  archer: () => soldier({ head: 'hood', body: 'tunic', legs: 'h' }, WEAPONS.bow(), SHIELDS.quiver()),
  longbow: () => [...soldier({ head: 'feather', body: 'tunic', legs: 'T' }, WEAPONS.bow(true), SHIELDS.quiver()), disc('g', [0, 22.4, 0], 2.25, 2, UP)],
  crossbowman: () => soldier({ head: 'kettle', body: 'gambeson', legs: 'h' }, WEAPONS.crossbow()),

  // Mounted
  horseman: () => mountedSoldier({head:'bare',body:'tunic',legs:'s'},WEAPONS.spear()),
  horse_archer: () => mountedSoldier({head:'fur',body:'tunic',legs:'h'},WEAPONS.bow(),{body:'y',shade:'Y'}),
  chariot: () => {
    const w=WEAPONS.spear(29),seat:Vec3=[-5.4,5.4,0];
    return [...scaled(horse({draft:true}),0.8,[7,0,0]),
      box('W',[-5,5.1,0],[5.3,0.6,6.6]),
      box('t',[-2.5,7.3,0],[0.45,4.2,6.8]),
      ...[-1,1].flatMap(side=>[box('t',[-5,7.3,side*3.2],[5,4.2,0.4]),
        rod('y',[-7.5,9.5,side*3.3],[-2.3,9.5,side*3.3],0.15,0.15,16),
        ...wheel('W','y',[-5.4,3.6,side*3.8],3.6),
        rod('W',[-2.6,5.6,side*2],[6,9,side*1.6],0.23,0.23,16)]),
      rod('y',[-2.3,9.5,-3.3],[-2.3,9.5,3.3],0.15,0.15,16),
      ...moved(soldier({head:'round',body:'tunic',legs:'s'},w),seat)];
  },
  knight: () => mountedSoldier({head:'greathelm',body:'plate',legs:'M'},WEAPONS.spear(),{caparison:true,armored:true}),
  gendarme: () => mountedSoldier({head:'plume',body:'plate',legs:'M'},WEAPONS.spear(),{body:'B',shade:'h',armored:true,barding:true}),
  cavalry: () => mountedSoldier({head:'kepi',body:'coat',legs:'c'},WEAPONS.sword(),{body:'B',shade:'h'}),
  war_elephant: () => {
    const w=WEAPONS.spear(27),seat:Vec3=[-1.6,9.4,0],hand=add(w.right!,seat),shoulder:Vec3=[-1.6,26,2.5];
    return [...elephant(),...upper({head:'round',body:'tunic'},seat,{right:hand,left:[0.2,21.6,-3.2],coupled:false,attack:'thrust'}),
      ...moved(w.parts,seat).map(p=>({...p,joint:{kind:'arm' as const,side:1,pivot:shoulder,elbow:elbowOf(shoulder,hand),
        hand,held:true,segment:'hand' as const,attack:'thrust' as const}}))];
  },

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
    {...rod('w', [-4.6,4.6,0], [6.4,15.4,0],0.7),motion:{kind:'lever',pivot:[1.6,11,0],amount:-1.1}},
    {...ball('W',[6.9,16,0],[1.7,0.8,1.7],16),motion:{kind:'lever',pivot:[1.6,11,0],amount:-1.1}},
    {...ball('M',[6.9,16.8,0],[1,0.8,1],16),motion:{kind:'lever',pivot:[1.6,11,0],amount:-1.1}},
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
    {...rod('w', [-10, 24, 0], [5, 12.6, 0], 0.6),motion:{kind:'lever',pivot:[0,17,0],amount:-1.1}},
    {...box('n', [5.4, 9, 0], [4, 4, 4]),motion:{kind:'lever',pivot:[0,17,0],amount:-1.1}},
    {...rod('n', [5, 12.6, 0], [5.4, 11, 0], 0.25, 0.25, 3),motion:{kind:'lever',pivot:[0,17,0],amount:-1.1}},
    {...rod('c', [-10, 24, 0], [-10.2, 19, 0], 0.15, 0.15, 3),motion:{kind:'lever',pivot:[0,17,0],amount:-1.1}},
    {...ball('M', [-10.2, 18.4, 0], [0.9, 0.9, 0.9], 6),motion:{kind:'lever',pivot:[0,17,0],amount:-1.1}},
    ...banner([7.2, 3, -3.2], 12),
  ],
  cannon: () => [
    ...gunBarrel([-3,5.6,0],[8.6,8.6,0],1,2.7),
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
    ...gunBarrel([-2,5.8,0],[12.4,10.6,0],0.7,2.7),
    rod('g', [-2.6, 5.4, 0], [3, 7.4, 0], 1.6, 1.4),
    box('t', [1.6, 6.4, 0], [0.6, 5.2, 7.6]),
    box('c', [1.95, 7.2, 1.6], [0.3, 1.2, 2]),
    ...wheel('h', 'g', [0, 3.6, 3], 3.6, 1),
    ...wheel('h', 'g', [0, 3.6, -3], 3.6, 1),
  ],
  tank: () => trackedVehicle(),
  combat_robot: () => combatRobot(),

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
  ironclad: () => modernShip('ironclad'),
  destroyer: () => modernShip('destroyer'),
  transport: () => modernShip('transport'),
  carrier: () => modernShip('carrier'),

  // Aircraft (hover above the tile)
  fighter: () =>
    moved(
      [
        rod('t', [-7, 0, 0], [5.6, 0, 0], 1.1, 1.45),
        rod('n', [5.6, 0, 0], [7, 0, 0], 1.45, 0.6),
        ...propeller([7.2, 0, 0], 2.6),
        box('t', [1, -0.4, 0], [3.6, 0.5, 16]),
        box('T', [-6.4, 1.4, 0], [2, 2.6, 0.4]),
        box('T', [-6.4, 0.1, 0], [1.6, 0.4, 6]),
        ball('c', [1.6, 1.2, 0], [1.6, 0.9, 0.9], 6),
        box('x', [1,-0.1,6], [2.4,0.1,1.2]),
        ...[-1,1].map(side=>muzzle(rod('n',[2.2,0,side*3.4],[6,0,side*3.4],0.1,0.08,16),[6,0,side*3.4],[1,0,0],0.6,true)),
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
          ...propeller([4.8, -0.6, z], 1.8),
          ...propeller([4.8, -0.6, -z], 1.8),
        ]),
        box('T', [-9.4, 2, 0], [2.6, 3.4, 0.4]),
        box('T', [-9.4,0.3,0], [2.2,0.4,9]),
        ...[-1,1].map(side=>({...ball('n',[0,-1.7,side*2],[1,0.45,0.45],20),motion:{kind:'projectile' as const,pivot:[0,-1.7,side*2] as Vec3,direction:[0,-1,0] as Vec3,amount:6}})),
      ],
      [0, AIR_LIFT + 1, 0],
    ),
  // Unmanned aircraft: slim fuselage, long straight wings, V-tail, pusher propeller, sensor ball and two missiles
  drone: () =>
    moved(
      [
        rod('t', [-7, 0, 0], [5, 0, 0], 0.8, 1.1),
        ball('t', [5.6, 0.25, 0], [1.9, 1.35, 1.25], 10),
        ball('k', [3.4, -1.2, 0], [0.85, 0.85, 0.85], 10),
        ball('v', [4.05, -1.35, 0], [0.3, 0.35, 0.35], 8),
        box('t', [0.4, 0.55, 0], [2, 0.28, 20]),
        box('x', [0.4, 0.5, 9.4], [1.6, 0.1, 1]),
        box('x', [0.4, 0.5, -9.4], [1.6, 0.1, 1]),
        box('T', [-6.8, 1.3, 1.2], [1.6, 0.22, 3.4], [-35, 0, 0]),
        box('T', [-6.8, 1.3, -1.2], [1.6, 0.22, 3.4], [35, 0, 0]),
        rod('n', [-7, 0, 0], [-8, 0, 0], 0.6, 0.3),
        ...propeller([-8.2, 0, 0], 2),
        ...[-1, 1].flatMap((side) => [
          rod('n', [0.4, 0.2, side * 4], [0.4, -0.5, side * 4], 0.1, 0.1, 8),
          {...rod('M', [-1.2, -0.75, side * 4], [2.2, -0.75, side * 4], 0.28, 0.28, 12),
            motion: { kind: 'projectile' as const, pivot: [0.5, -0.75, side * 4] as Vec3, direction: [0.6, -0.8, 0] as Vec3, amount: 6 }},
        ]),
      ],
      [0, AIR_LIFT, 0],
    ),
};

/** Ground shadow per figure (figure units; 0 = none). */
function shadowOf(key: string): number {
  if (/galley|longship|work_boat|caravel|frigate|indiaman|ironclad|destroyer|transport|carrier/.test(key)) return 0;
  if (/horse|knight|gendarme|cavalry|chariot|elephant|merchant|tank|flak|catapult|trebuchet|cannon|artillery|fighter|bomber|drone|combat_robot/.test(key)) return 9;
  return 6;
}

const cache = new Map<string, Figure>();

/** Woven edges and repeated geometry are readable at map scale without turning costumes into national flags. */
function textile(c: UnitCulture, y = 10.2): Part[] {
  const seam = (height: number, radius = 0.055): Part[] => Array.from({ length: 10 }, (_, i) => {
    const point = (k: number): Vec3 => {
      const z = (k / 10 - 0.5) * 3.3;
      return [-0.08 + 1.4 * Math.sqrt(1 - (z / 1.96) ** 2), height, z];
    };
    return rod(c.trim, point(i), point(i + 1), radius, radius, 8);
  });
  const p: Part[] = seam(y);
  if (c.textile === 'checks' || c.textile === 'steps') {
    for (let row = 0; row < 2; row++) for (let col = 0; col < 5; col++) {
      const z = (col - 2) * 0.55;
      if ((row + col) % 2 === 0) p.push(box(c.textile === 'checks' ? 'h' : c.trim,
        [1.34 * Math.sqrt(1 - (z / 1.95) ** 2), y + 0.3 + row * 0.4, z], [0.12, 0.37, 0.5],
        [0, -Math.asin(z / 1.95) * 180 / Math.PI, 0]));
    }
  } else if (c.textile === 'knots') {
    for (const z of [-1.1, 0, 1.1]) p.push(box(c.trim, [1.32 * Math.sqrt(1 - (z / 1.95) ** 2), y + 0.4, z], [0.1, 0.4, 0.4], [45, 0, 0]));
  } else if (c.textile === 'bands') {
    p.push(rod(c.trim, [1.05, 16.4, -1.3], [1.12, 13.1, 1.1], 0.065, 0.065, 10));
  } else p.push(...seam(y + 0.5, 0.045));
  return p;
}

function costume(o: Outfit, long = false): Foot {
  return { ...o, cloth: o.body === 'bare' ? 's' : o.cloth, long };
}

function cloak(c: UnitCulture): Part[] {
  return attached([loft(c.medieval.cloth,[-2,0,0],[
    {y:8.8,x:-0.6,rx:0.18,rz:3.1},{y:10.2,x:-0.45,rx:0.24,rz:3.0},
    {y:12.0,x:-0.3,rx:0.26,rz:2.8},{y:14.5,rx:0.2,rz:2.5},{y:17.2,x:0.25,rx:0.12,rz:1.75},
  ],32,'cloth'),
    ...[-1.8, -0.6, 0.6, 1.8].map((z) => rod('T', [-2.4, 16, z], [-2.7, 9.5, z * 1.3], 0.1, 0.16, 8)),
    ball(c.trim, [0.6, 17.1, -2.3], [0.3, 0.3, 0.3], 10)],'cloth',[-1.75,17.3,0]);
}

function cultureShield(c: UnitCulture, medieval: boolean): Part[] {
  const kind = medieval && c.shield === 'scutum' ? 'round' : c.shield;
  const p = SHIELDS[kind]();
  if (kind === 'round' || kind === 'aspis') {
    for (const a of [0, 90, 180, 270]) {
      const angle = a * Math.PI / 180;
      p.push(rod(c.trim, [1.8 + Math.cos(angle) * 1.5, 12.4 + Math.sin(angle) * 1.5, SL - 0.62],
        [1.8 + Math.cos(angle) * 3.4, 12.4 + Math.sin(angle) * 3.4, SL - 0.62], 0.16, 0.16, 8));
    }
  } else if (kind === 'scutum') {
    for (const side of [-1, 1]) p.push(rod(c.trim, [2, 12.2, SL - 0.55], [2 + side * 2.1, 15.6, SL - 0.55], 0.17, 0.17, 8));
  } else if (kind === 'wicker') {
    for (const y of [8, 9.5, 11, 12.5, 14, 15.5, 17]) p.push(rod('W', [-0.5, y, SL - 0.4], [4.1, y, SL - 0.4], 0.1, 0.1, 8));
  }
  return p;
}

function fieldGear(modern: boolean): Part[] {
  const p: Part[] = [rod('q', [1, 16.8, -1.25], [0.95, 11.6, -1.2], 0.1, 0.1, 10),
    rod('q', [1, 16.8, 1.25], [0.95, 11.6, 1.2], 0.1, 0.1, 10),
    box('t', [0, 16.1, -2.9], [0.75, 0.4, 0.12]),
    box('q', [0.9, 11.8, -1.8], [0.5, 1.4, 0.9]),
    disc('G', [-1, 10.7, 2.1], 0.55, 1.5, UP, 16)];
  if (modern) p.push(box('v', [1.5, 15.5, -0.8], [0.2, 0.5, 0.55]),
    ...[-1.5, 1.5].map((z) => ball('G', [1, 5.7, z], [0.65, 0.9, 0.9], 12)));
  return p;
}

function assaultRifle(): Gear {
  const right:Vec3=[2.5,13.2,2.2];
  return { right, left: [5.4, 14.4, -0.5], attack:'firearm',aim:-0.15, parts: weaponParts(weaponDetails('rifle',[
    box('G', [3.4, 14, 0.8], [5.1, 0.85, 0.8], [0, 8, 10]),
    rod('n', [5.8, 14.4, 0.4], [9, 15, 0], 0.22, 0.18, 12),
    box('n', [3.2, 12.9, 0.8], [0.9, 1.6, 0.55], [0, 0, 12]),
    box('h', [0.7, 13.6, 1.2], [2, 0.85, 0.65], [0, 8, 10]),
    rod('n', [3.2, 15, 0.8], [4.3, 15.2, 0.65], 0.3, 0.3, 12),
  ],right),right) };
}

/** Faction-specific construction for shared troops. Unique units retain their defining equipment. */
function dressedFigure(key: string, c: UnitCulture, era: number): Part[] {
  const o = outfitFor(c, era);
  const clothes = costume(o);
  const decorated = (p: Part[]) => [...p, ...textile(c)];
  switch (key) {
    case 'warrior': return decorated(soldier(costume(c.ancient), WEAPONS.club(), cultureShield(c, false)));
    case 'spearman': return decorated(soldier(clothes, WEAPONS.spear(), cultureShield(c, era > 0)));
    case 'swordsman': return decorated(soldier({ ...clothes, body: c.medieval.body === 'lamellar' ? 'lamellar' : 'chain' },
      WEAPONS.sword(), cultureShield(c, era > 0)));
    case 'archer': case 'longbow': case 'crossbowman': {
      const w = key === 'crossbowman' ? WEAPONS.crossbow() : WEAPONS.bow(key === 'longbow');
      return decorated(soldier(clothes, w, SHIELDS.quiver()));
    }
    case 'pikeman': return decorated(soldier(clothes, WEAPONS.pike()));
    case 'musketeer': return decorated(soldier(clothes, WEAPONS.musket(), fieldGear(false)));
    case 'rifleman': return [...soldier(clothes, WEAPONS.rifle(), fieldGear(false)),
      rod('c', [1.7, 17, 2.4], [1.85, 11.8, -2.4], 0.2, 0.2, 10)];
    case 'infantry': return soldier(clothes, era >= 5 ? assaultRifle() : WEAPONS.carbine(), fieldGear(era >= 5));
    case 'worker': case 'scout': case 'settler': case 'missionary': {
      const civilian: Foot = { ...clothes, body: key === 'missionary' ? 'robe' : era >= 3 ? 'coat' : 'tunic',
        head: key === 'worker' && era >= 3 ? 'hardhat' : era >= 3 ? 'fieldcap'
          : /turban|fur|braid/.test(o.head) ? o.head : key === 'missionary' ? 'hood' : 'bare',
        legs: era >= 3 ? 'q' : o.legs, cloth: era >= 3 ? 'q' : o.cloth };
    const w = key === 'worker' ? WEAPONS.pick() : key === 'scout' && era >= 2 ? WEAPONS.spyglass()
      : { right: WEAPONS.staff().right, parts: [rod('W', [1.6, 0, R], [2, 24, R], 0.3, 0.24, 12)] };
      const p = soldier(civilian, w, key === 'worker' ? SHIELDS.basket() : SHIELDS.pack('C'));
      if (era < 3) p.push(...textile(c));
      if (key === 'scout' && era < 2) p.push(...cloak(c));
      if (key === 'settler') p.push(box('W', [-6, 4.1, 0], [5.2, 1.1, 5]),
        ...wheel('W', 'n', [-6, 2, 3], 2), ...wheel('W', 'n', [-6, 2, -3], 2),
        ball('C', [-6, 6, 0], [2.8, 1.8, 2.4], 14),
        rod('W', [-3.6, 4, 2.5], [0.6, 10.5, 2.5], 0.22, 0.22, 10));
      return p;
    }
    case 'horseman': case 'knight': case 'cavalry': {
      const w=key==='horseman'?WEAPONS.spear():WEAPONS.sword();
      return [...mountedSoldier(clothes,w,{caparison:key==='knight',armored:key==='knight'}),...moved(textile(c),[-0.6,3.6,0])];
    }
    default: return equipmentDetails(key, FIGURE_PARTS[key](), c, era);
  }
}

function equipmentDetails(key: string, base: Part[], c: UnitCulture, era: number): Part[] {
  const p = [...base];
  if (/^(tank|flak|artillery)$/.test(key)) {
    p.push(rod('n', [-4, 7.3, -2.2], [-4.3, 17, -2.2], 0.11, 0.06, 10),
      box('q', [-5, 7.3, 0], [2.6, 1.7, 3.5]),
      ...[-1, 1].map((side) => box('c', [5.4, 5.2, side * 4], [1, 0.7, 0.28])));
    if (key === 'tank' && era >= 5) p.push(box(c.field, [-4.8, 7.6, 0], [0.6, 1.2, 4.5]),
      ...[-1, 1].map((side) => box(c.field, [1.8, 9, side * 3.2], [5, 2, 0.6], [side * 18, 0, 0])),
      box('v', [1.6, 10.7, -1], [1.3, 0.45, 0.8]));
  } else if (/^(galley|war_galley|longship|caravel|frigate|east_indiaman|work_boat)$/.test(key)) {
    // Rigging, deck rails and carved prow details, kept inside the existing sprite footprint.
    if (key !== 'work_boat') for (const side of [-1, 1]) {
      p.push(rod('C', [0, 21, 0], [-9, 5, side * 3.4], 0.1, 0.1, 8),
        rod('C', [0, 21, 0], [9, 5, side * 3.4], 0.1, 0.1, 8));
    }
    if (c.textile === 'steps' || c === UNIT_CULTURES.Chinese) {
      for (const y of [11, 13.5, 16, 18.5]) p.push(rod('W', [1.1, y, -5.7], [1.1, y, 5.7], 0.13, 0.13, 8));
    }
    p.push(ball(c.trim, [12, 5, 0], [1.4, 0.6, 0.8], 12));
  } else if (key === 'merchant') {
    p.push(...moved(textile(c), [-1.5, 4.3, 0]), ball(c.trim, [0, 19, 0], [1.6, 0.4, 1.6], 12));
  } else if (!/^(fighter|bomber|drone|combat_robot|destroyer|carrier|transport|ironclad|catapult|trebuchet|cannon)$/.test(key)) {
    p.push(...textile(c));
  }
  return p;
}

/** Model and sprite identity include faction and equipment period, independently of player color. */
export function unitFigure(key: string, style: FigureStyle = DEFAULT_FIGURE_STYLE): Figure {
  const k = FIGURE_PARTS[key] ? key : 'warrior';
  const look = figureStyle(k, style);
  const id = `${k}:${look.people}:${look.era}`;
  let f = cache.get(id);
  if (!f) {
    const culture = UNIT_CULTURES[look.people];
    f = { key: id, parts: shipDetails(k,culture ? dressedFigure(k, culture, look.era) : FIGURE_PARTS[k]()), shadow: shadowOf(k) };
    cache.set(id, f);
  }
  return f;
}

/** Keys that have their own model. */
export const FIGURE_KEYS: readonly string[] = Object.keys(FIGURE_PARTS);
