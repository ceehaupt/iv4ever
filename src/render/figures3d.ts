/**
 * 3D figure toolkit – our own design, pure and without DOM. The unit models are in `unitFigures.ts`.
 * Every figure combines lofted surfaces, bevelled boxes, truncated cones and ellipsoids in "figure units"
 * (≈ 1 world pixel). From it a low-poly mesh is built, which `figureBake.ts` pre-renders into images once.
 *
 * Coordinates: x = the figure's facing, y = up, z = the figure's right side. Feet/waterline at y = 0;
 * everything below y = 0 is clipped when rendering (ship hull under water).
 * Colors are letters from `FIGURE_PALETTE`; `t`/`T` = player color light/dark.
 */
import { FIGURE_PALETTE, TEAM_SHADE } from './figurePalette';

export type Vec3 = readonly [number, number, number];
export interface FigureRing { y: number; rx: number; rz: number; x?: number; z?: number }

export type Shape =
  | { readonly kind: 'box'; readonly size: Vec3; readonly bevel?: number }
  /** Truncated cone along the local y axis, centered at the origin; r2 = 0 gives a cone. */
  | { readonly kind: 'frustum'; readonly r1: number; readonly r2: number; readonly h: number; readonly seg: number }
  | { readonly kind: 'ellipsoid'; readonly r: Vec3; readonly seg: number }
  | { readonly kind: 'panel'; readonly size: Vec3; readonly bend: number }
  | { readonly kind: 'loft'; readonly rings: readonly FigureRing[]; readonly seg: number; readonly sculpt?: 'face' | 'cloth' | 'torso' };

export interface Part {
  /** Authored muzzle attachment; the rig keeps it on the moving weapon bone. */
  readonly muzzle?: { tip: Vec3; direction: Vec3; size: number; burst?: boolean };
  readonly projectile?: {origin:Vec3;direction:Vec3;length:number};
  /** The loaded arrow/bolt disappears on release; its flying counterpart uses a frozen firing transform. */
  readonly ammunition?: boolean;
  readonly motion?: { kind:'recoil'|'lever'|'oar'|'sail'|'projectile'; pivot:Vec3; direction?:Vec3; amount:number; axis?:'x'|'y'|'z' };
  readonly material?: 'cloth' | 'skin' | 'leather' | 'wood' | 'steel' | 'bronze' | 'glass' | 'mail' | 'fur' | 'hide' | 'bone';
  /** Optional articulation, used only while generating movement frames. */
  readonly joint?: { kind: 'leg' | 'arm' | 'wheel' | 'propeller'; side: number; pivot: Vec3;
    knee?: Vec3; ankle?: Vec3; elbow?: Vec3; hand?: Vec3; grip?: Vec3; held?: boolean; gaitOffset?: number;
    partner?: {pivot:Vec3;elbow:Vec3;hand:Vec3};
    segment?: 'upper' | 'lower' | 'foot' | 'hand'; attack?:'slash'|'thrust'|'throw'|'firearm'|'crossbow'|'bowDraw'|'bowHold'|'guard'; aim?:number; tool?:'hoe' };
  readonly secondary?: { kind: 'cloth' | 'gear' | 'head' | 'ear' | 'tail' | 'trunk'; pivot: Vec3 };
  readonly shape: Shape;
  readonly color: string;
  readonly pos: Vec3;
  /** Rotation as columns = local x, y, z axis in figure coordinates (orthonormal). */
  readonly axes: readonly [Vec3, Vec3, Vec3];
}

export interface Figure {
  readonly classic?: boolean;
  readonly key: string;
  readonly parts: readonly Part[];
  /** Radius of the ground shadow (0 = none, e.g. ships). */
  readonly shadow: number;
}

/** Mesh: position, RGB, team brightness, outward normal, metallic highlight. Not indexed. */
export interface FigureMesh {
  readonly classic?: boolean;
  readonly data: Float32Array;
  readonly vertices: number;
}

export const VERTEX_FLOATS = 11;

// ---------------------------------------------------------------- Vectors / rotations

const ID_AXES: readonly [Vec3, Vec3, Vec3] = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];

function sub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function len(a: Vec3): number {
  return Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
}
function norm(a: Vec3): Vec3 {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}

/** Rotation from angles in degrees: first around x, then y, then z. */
function eulerAxes(rx: number, ry: number, rz: number): readonly [Vec3, Vec3, Vec3] {
  const d = Math.PI / 180;
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(rx * d), Math.sin(rx * d), Math.cos(ry * d), Math.sin(ry * d), Math.cos(rz * d), Math.sin(rz * d)];
  // R = Rz · Ry · Rx, columns
  const m = [
    [cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx],
    [sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx],
    [-sy, cy * sx, cy * cx],
  ];
  return [
    [m[0][0], m[1][0], m[2][0]],
    [m[0][1], m[1][1], m[2][1]],
    [m[0][2], m[1][2], m[2][2]],
  ];
}

/** Axes whose y axis points in direction `dir`. */
function alongAxes(dir: Vec3): readonly [Vec3, Vec3, Vec3] {
  const y = norm(dir);
  const ref: Vec3 = Math.abs(y[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const x = norm(cross(y, ref));
  const z = cross(x, y);
  return [x, y, z];
}

function toWorld(p: Part, l: Vec3): Vec3 {
  const [ax, ay, az] = p.axes;
  return [
    p.pos[0] + ax[0] * l[0] + ay[0] * l[1] + az[0] * l[2],
    p.pos[1] + ax[1] * l[0] + ay[1] * l[1] + az[1] * l[2],
    p.pos[2] + ax[2] * l[0] + ay[2] * l[1] + az[2] * l[2],
  ];
}

// ---------------------------------------------------------------- Toolkit

export type Rot = readonly [number, number, number];

function part(color: string, pos: Vec3, shape: Shape, rot?: Rot): Part {
  return { shape, color, pos, axes: rot ? eulerAxes(rot[0], rot[1], rot[2]) : ID_AXES };
}
export const box = (color: string, pos: Vec3, size: Vec3, rot?: Rot): Part =>
  part(color, pos, { kind: 'box', size, bevel: Math.min(...size) * 0.16 }, rot);
export const ball = (color: string, pos: Vec3, r: Vec3, seg = 12, rot?: Rot): Part =>
  part(color, pos, { kind: 'ellipsoid', r, seg }, rot);
export const disc = (color: string, pos: Vec3, r: number, h: number, rot: Rot, seg = 10): Part =>
  part(color, pos, { kind: 'frustum', r1: r, r2: r, h, seg }, rot);
/** Continuous, fitted surfaces: anatomy and cloth are shaped ring by ring rather than stacked primitives. */
export const loft = (color: string, pos: Vec3, rings: readonly FigureRing[], seg = 20, sculpt?: 'face' | 'cloth' | 'torso'): Part =>
  part(color, pos, { kind: 'loft', rings, seg, sculpt });
/** Thin curved shell, used for shields instead of a solid rectangular block. */
export const panel = (color: string, pos: Vec3, size: Vec3, bend: number): Part =>
  part(color, pos, { kind: 'panel', size, bend });

/** A tapered limb with a soft muscle/sleeve contour and narrow joint ends. */
export function limb(color: string, a: Vec3, b: Vec3, r1: number, r2: number): Part {
  const h = len(sub(b, a));
  const body = loft(color, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], [
    { y: -h / 2, rx: r1 * 0.85, rz: r1 * 0.85 },
    { y: -h * 0.38, rx: r1 * 0.97, rz: r1 * 0.9 },
    { y: -h * 0.23, x: -r1 * 0.05, rx: r1 * 1.04, rz: r1 * 0.98 },
    { y: -h * 0.1, x: -r1 * 0.03, rx: r1, rz: r1 * 0.95 },
    { y: h * 0.05, rx: (r1 + r2) * 0.51, rz: (r1 + r2) * 0.48 },
    { y: h * 0.23, rx: r2 * 1.16, rz: r2 * 1.08 },
    { y: h * 0.38, rx: r2 * 1.02, rz: r2 * 0.94 },
    { y: h / 2, rx: r2 * 0.9, rz: r2 * 0.85 },
  ], 20, 'sSmMnyY'.includes(color) ? undefined : 'cloth');
  return { ...body, axes: alongAxes(sub(b, a)) };
}

/** Rod (or cone) from a to b, radius r1 at a, r2 at b. */
export function rod(color: string, a: Vec3, b: Vec3, r1: number, r2 = r1, seg = 10): Part {
  const d = sub(b, a);
  return {
    shape: { kind: 'frustum', r1, r2, h: len(d), seg },
    color,
    pos: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2],
    axes: alongAxes(d),
  };
}

/** Move parts. */
export function moved(parts: readonly Part[], d: Vec3): Part[] {
  const shift = (v: Vec3): Vec3 => [v[0] + d[0], v[1] + d[1], v[2] + d[2]];
  return parts.map((p) => ({ ...p, pos: shift(p.pos),
    ...(p.muzzle?{muzzle:{...p.muzzle,tip:shift(p.muzzle.tip)}}:{}),
    ...(p.projectile?{projectile:{...p.projectile,origin:shift(p.projectile.origin)}}:{}),
    ...(p.motion?{motion:{...p.motion,pivot:shift(p.motion.pivot)}}:{}),
    ...(p.joint ? { joint: { ...p.joint, pivot: shift(p.joint.pivot),
    knee: p.joint.knee && shift(p.joint.knee), ankle: p.joint.ankle && shift(p.joint.ankle),
    elbow: p.joint.elbow && shift(p.joint.elbow), hand: p.joint.hand && shift(p.joint.hand), grip: p.joint.grip && shift(p.joint.grip),
      partner:p.joint.partner&&{pivot:shift(p.joint.partner.pivot),elbow:shift(p.joint.partner.elbow),hand:shift(p.joint.partner.hand)} } } : {}),
    ...(p.secondary ? { secondary: { ...p.secondary, pivot: shift(p.secondary.pivot) } } : {}) }));
}

export function jointed(parts: readonly Part[], kind: NonNullable<Part['joint']>['kind'], side: number, pivot: Vec3): Part[] {
  return parts.map((p) => ({ ...p, joint: { ...p.joint, kind, side, pivot } }));
}

/** Scale parts around the origin and then move them (e.g. a smaller draft horse). */
export function scaled(parts: readonly Part[], k: number, d: Vec3 = [0, 0, 0]): Part[] {
  return parts.map((p) => {
    const s = p.shape;
    const shape: Shape =
      s.kind === 'panel' ? { ...s, size: [s.size[0] * k, s.size[1] * k, s.size[2] * k], bend: s.bend * k }
      : s.kind === 'box'
        ? { ...s, size: [s.size[0] * k, s.size[1] * k, s.size[2] * k], bevel: (s.bevel ?? 0) * k }
        : s.kind === 'frustum'
          ? { ...s, r1: s.r1 * k, r2: s.r2 * k, h: s.h * k }
          : s.kind === 'ellipsoid' ? { ...s, r: [s.r[0] * k, s.r[1] * k, s.r[2] * k] }
            : { ...s, rings: s.rings.map((ring) => ({ y: ring.y * k, x: (ring.x ?? 0) * k,
              z: (ring.z ?? 0) * k, rx: ring.rx * k, rz: ring.rz * k })) };
    const scalePoint = (v: Vec3): Vec3 => [v[0] * k + d[0], v[1] * k + d[1], v[2] * k + d[2]];
    return { ...p, shape, pos: scalePoint(p.pos),
      ...(p.muzzle?{muzzle:{...p.muzzle,tip:scalePoint(p.muzzle.tip),size:p.muzzle.size*k}}:{}),
      ...(p.projectile?{projectile:{...p.projectile,origin:scalePoint(p.projectile.origin),length:p.projectile.length*k}}:{}),
      ...(p.motion?{motion:{...p.motion,pivot:scalePoint(p.motion.pivot),amount:p.motion.kind==='recoil'||p.motion.kind==='projectile'?p.motion.amount*k:p.motion.amount}}:{}),
      ...(p.joint ? { joint: { ...p.joint, pivot: scalePoint(p.joint.pivot),
      knee: p.joint.knee && scalePoint(p.joint.knee), ankle: p.joint.ankle && scalePoint(p.joint.ankle),
      elbow: p.joint.elbow && scalePoint(p.joint.elbow), hand: p.joint.hand && scalePoint(p.joint.hand), grip: p.joint.grip && scalePoint(p.joint.grip),
      partner:p.joint.partner&&{pivot:scalePoint(p.joint.partner.pivot),elbow:scalePoint(p.joint.partner.elbow),hand:scalePoint(p.joint.partner.hand)} } } : {}),
      ...(p.secondary ? { secondary: { ...p.secondary, pivot: scalePoint(p.secondary.pivot) } } : {}) };
  });
}

// ---------------------------------------------------------------- Colors

const rgbCache = new Map<string, [number, number, number, number]>();

/** Color of a palette letter: r, g, b (0–1) and player color brightness (0 = none). */
function partColor(ch: string, classic = false): [number, number, number, number] {
  const key = `${classic ? 'classic:' : ''}${ch}`;
  let c = rgbCache.get(key);
  if (!c) {
    const team = TEAM_SHADE[ch];
    const original: Record<string, string> = { m: '#dfe4ec', M: '#9aa4b2', n: '#5c6470', y: '#e9c04c', Y: '#a9822a' };
    const hex = (classic ? original[ch] : undefined) ?? FIGURE_PALETTE[ch] ?? '#ff00ff';
    const n = parseInt(hex.slice(1), 16);
    c = [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, team ?? 0];
    rgbCache.set(key, c);
  }
  return c;
}

class MeshBuilder {
  private out: number[] = [];
  center: Vec3 = [0, 0, 0];
  metal = 0;

  tri(a: Vec3, b: Vec3, c: Vec3, col: readonly number[], normals?: readonly Vec3[]): void {
    let n: Vec3 = normals?.[0] ?? [0, 1, 0];
    if (!normals) {
      n = norm(cross(sub(b, a), sub(c, a)));
      const outward = sub([(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3], this.center);
      if (n[0] * outward[0] + n[1] * outward[1] + n[2] * outward[2] < 0) n = [-n[0], -n[1], -n[2]];
    }
    [a, b, c].forEach((p, i) => {
      const normal = normals?.[i] ?? n;
      this.out.push(...p, col[0], col[1], col[2], col[3], ...normal, this.metal);
    });
  }

  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, col: readonly number[], normals?: readonly Vec3[]): void {
    this.tri(a, b, c, col, normals && [normals[0], normals[1], normals[2]]);
    this.tri(a, c, d, col, normals && [normals[0], normals[2], normals[3]]);
  }

  done(): FigureMesh {
    return { data: new Float32Array(this.out), vertices: this.out.length / VERTEX_FLOATS };
  }
}

// ---------------------------------------------------------------- Low-Poly

/** Smooth organic surfaces, softly bevelled equipment, and material-aware lighting, baked once into sprites.
 * The existing name is retained for consumers of the original figure toolkit. */
export function lowPolyMesh(fig: Figure): FigureMesh {
  const mb = new MeshBuilder();
  for (const p of fig.parts) {
    const col = partColor(p.color, fig.classic);
    mb.center = p.pos;
    const material = p.material ?? ('sS'.includes(p.color) ? 'skin' : 'mMn'.includes(p.color) ? 'steel'
      : 'yY'.includes(p.color) ? 'bronze' : 'wW'.includes(p.color) ? 'wood' : 'hlB'.includes(p.color) ? 'leather'
        : p.color === 'v' ? 'glass' : 'cloth');
    mb.metal = ['cloth', 'skin', 'leather', 'wood', 'steel', 'bronze', 'glass', 'mail', 'fur', 'hide', 'bone'].indexOf(material);
    const w = (x: number, y: number, z: number): Vec3 => toWorld(p, [x, y, z]);
    const normal = (v: Vec3): Vec3 => norm([
      p.axes[0][0] * v[0] + p.axes[1][0] * v[1] + p.axes[2][0] * v[2],
      p.axes[0][1] * v[0] + p.axes[1][1] * v[1] + p.axes[2][1] * v[2],
      p.axes[0][2] * v[0] + p.axes[1][2] * v[1] + p.axes[2][2] * v[2],
    ]);
    const s = p.shape;
    if (s.kind === 'box') {
      const [hx, hy, hz] = [s.size[0] / 2, s.size[1] / 2, s.size[2] / 2];
      const b = Math.min(s.bevel ?? 0, hx * 0.8, hy * 0.8, hz * 0.8);
      // Three inset face vertices per corner: six face panels, twelve bevels, eight corner triangles.
      const corner = (x: number, y: number, z: number, axis: number): Vec3 =>
        w(x * (hx - (axis === 0 ? 0 : b)), y * (hy - (axis === 1 ? 0 : b)), z * (hz - (axis === 2 ? 0 : b)));
      for (const sign of [-1, 1]) {
        mb.quad(corner(sign, -1, -1, 0), corner(sign, 1, -1, 0), corner(sign, 1, 1, 0), corner(sign, -1, 1, 0), col);
        mb.quad(corner(-1, sign, -1, 1), corner(1, sign, -1, 1), corner(1, sign, 1, 1), corner(-1, sign, 1, 1), col);
        mb.quad(corner(-1, -1, sign, 2), corner(1, -1, sign, 2), corner(1, 1, sign, 2), corner(-1, 1, sign, 2), col);
      }
      if (b > 0) for (const x of [-1, 1]) for (const y of [-1, 1]) {
        mb.quad(corner(x, y, -1, 0), corner(x, y, 1, 0), corner(x, y, 1, 1), corner(x, y, -1, 1), col);
        mb.quad(corner(x, -1, y, 0), corner(x, 1, y, 0), corner(x, 1, y, 2), corner(x, -1, y, 2), col);
        mb.quad(corner(-1, x, y, 1), corner(1, x, y, 1), corner(1, x, y, 2), corner(-1, x, y, 2), col);
        for (const z of [-1, 1]) mb.tri(corner(x, y, z, 0), corner(x, y, z, 1), corner(x, y, z, 2), col);
      }
    } else if (s.kind === 'frustum') {
      const h = s.h / 2;
      const ring = (r: number, y: number): Vec3[] =>
        Array.from({ length: s.seg }, (_, i) => {
          const a = (i / s.seg) * Math.PI * 2;
          return w(Math.cos(a) * r, y, Math.sin(a) * r);
        });
      const lo = ring(s.r1, -h);
      const hi = ring(s.r2, h);
      for (let i = 0; i < s.seg; i++) {
        const j = (i + 1) % s.seg;
        const sideNormal = (k: number) => normal([Math.cos(k / s.seg * Math.PI * 2), (s.r1 - s.r2) / s.h, Math.sin(k / s.seg * Math.PI * 2)]);
        mb.quad(lo[i], lo[j], hi[j], hi[i], col, [sideNormal(i), sideNormal(j), sideNormal(j), sideNormal(i)]);
        if (s.r1 > 0 && i > 0 && j > 0) mb.tri(lo[0], lo[i], lo[j], col);
        if (s.r2 > 0 && i > 0 && j > 0) mb.tri(hi[0], hi[j], hi[i], col);
      }
    } else if (s.kind === 'ellipsoid') {
      const lat = Math.max(3, Math.round(s.seg * 0.6));
      const pt = (i: number, j: number): Vec3 => {
        const t = (j / lat) * Math.PI;
        const a = (i / s.seg) * Math.PI * 2;
        return w(Math.cos(a) * Math.sin(t) * s.r[0], -Math.cos(t) * s.r[1], Math.sin(a) * Math.sin(t) * s.r[2]);
      };
      const sn = (i: number, j: number): Vec3 => {
        const t = j / lat * Math.PI, a = i / s.seg * Math.PI * 2;
        return normal([Math.cos(a) * Math.sin(t) / s.r[0], -Math.cos(t) / s.r[1], Math.sin(a) * Math.sin(t) / s.r[2]]);
      };
      for (let j = 0; j < lat; j++) {
        for (let i = 0; i < s.seg; i++) {
          const a = pt(i, j);
          const b = pt(i + 1, j);
          const c = pt(i + 1, j + 1);
          const d = pt(i, j + 1);
          if (j === 0) mb.tri(a, c, d, col, [sn(i, j), sn(i + 1, j + 1), sn(i, j + 1)]);
          else if (j === lat - 1) mb.tri(a, b, c, col, [sn(i, j), sn(i + 1, j), sn(i + 1, j + 1)]);
          else mb.quad(a, b, c, d, col, [sn(i, j), sn(i + 1, j), sn(i + 1, j + 1), sn(i, j + 1)]);
        }
      }
    } else if (s.kind === 'panel') {
      const seg = 16;
      const point = (i: number, top: boolean, back: boolean): Vec3 => {
        const u = i / seg - 0.5;
        return w(u * s.size[0], (top ? 1 : -1) * s.size[1] / 2,
          -s.bend * (1 - 4 * u * u) + (back ? 1 : -1) * s.size[2] / 2);
      };
      for (let i = 0; i < seg; i++) {
        for (const back of [false, true]) {
          const n = (j: number) => normal([(back ? -1 : 1) * 8 * s.bend * (j / seg - 0.5) / s.size[0], 0, back ? 1 : -1]);
          mb.quad(point(i, false, back), point(i + 1, false, back), point(i + 1, true, back), point(i, true, back), col,
            [n(i), n(i + 1), n(i + 1), n(i)]);
        }
        for (const top of [false, true]) mb.quad(point(i, top, false), point(i + 1, top, false),
          point(i + 1, top, true), point(i, top, true), col);
      }
      for (const i of [0, seg]) mb.quad(point(i, false, false), point(i, true, false), point(i, true, true), point(i, false, true), col);
    } else {
      const localPoint = (ring: FigureRing, a: number): Vec3 => {
        const c = Math.cos(a), sin = Math.sin(a), y = ring.y;
        let x = (ring.x ?? 0) + c * ring.rx, z = (ring.z ?? 0) + sin * ring.rz;
        if (s.sculpt === 'cloth') {
          const fold = (Math.sin(a * 9 + y * 1.7) * 0.045 + Math.sin(a * 15 - y * 2.4) * 0.025) * Math.min(1, ring.rx);
          x += c * fold; z += sin * fold;
        } else if (s.sculpt === 'face') {
          const gauss = (cy: number, cz: number, sy: number, sz: number) => Math.exp(-(((y - cy) / sy) ** 2 + ((Math.abs(z) - cz) / sz) ** 2));
          x += Math.max(0, c) ** 4 * (0.13 * gauss(0.43, 0.52, 0.23, 0.35)
            - 0.13 * gauss(0.17, 0.58, 0.18, 0.24) + 0.13 * gauss(-0.3, 0.65, 0.3, 0.35)
            + 0.1 * gauss(-0.84, 0, 0.25, 0.35));
        } else if (s.sculpt === 'torso') {
          const chest = Math.exp(-(((y - 15.4) / 1.3) ** 2 + ((Math.abs(z) - 0.9) / 0.65) ** 2));
          x += Math.max(0, c) ** 3 * chest * 0.18;
        }
        return [x, y, z];
      };
      const points = s.rings.map((ring) => Array.from({ length: s.seg }, (_, i) => {
        const p = localPoint(ring, i / s.seg * Math.PI * 2);
        return w(...p);
      }));
      const normals = s.rings.map((ring, j) => Array.from({ length: s.seg }, (_, i) => {
        const a = i / s.seg * Math.PI * 2;
        const prev = s.rings[Math.max(0, j - 1)], next = s.rings[Math.min(s.rings.length - 1, j + 1)];
        const tangent = sub(localPoint(next, a), localPoint(prev, a));
        const around = sub(localPoint(ring, a + 0.01), localPoint(ring, a - 0.01));
        return normal(cross(tangent, around));
      }));
      for (let j = 0; j < points.length - 1; j++) for (let i = 0; i < s.seg; i++) {
        const n = (i + 1) % s.seg;
        mb.quad(points[j][i], points[j][n], points[j + 1][n], points[j + 1][i], col,
          [normals[j][i], normals[j][n], normals[j + 1][n], normals[j + 1][i]]);
      }
      for (const j of [0, points.length - 1]) for (let i = 1; i < s.seg - 1; i++) {
        const n = normal([0, j === 0 ? -1 : 1, 0]);
        mb.tri(points[j][0], points[j][i], points[j][i + 1], col, [n, n, n]);
      }
    }
  }
  return { ...mb.done(), classic: fig.classic };
}
