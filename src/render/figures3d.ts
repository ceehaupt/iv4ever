/**
 * 3D figure toolkit – our own design, pure and without DOM. The unit models are in `unitFigures.ts`.
 * Every figure is a list of primitives (box, truncated cone, ellipsoid) in "figure units"
 * (≈ 1 world pixel). From it a low-poly mesh is built, which `figureBake.ts` pre-renders into images once.
 *
 * Coordinates: x = the figure's facing, y = up, z = the figure's right side. Feet/waterline at y = 0;
 * everything below y = 0 is clipped when rendering (ship hull under water).
 * Colors are letters from `FIGURE_PALETTE`; `t`/`T` = player color light/dark.
 */
import { FIGURE_PALETTE, TEAM_SHADE } from './figurePalette';

export type Vec3 = readonly [number, number, number];

export type Shape =
  | { readonly kind: 'box'; readonly size: Vec3 }
  /** Truncated cone along the local y axis, centered at the origin; r2 = 0 gives a cone. */
  | { readonly kind: 'frustum'; readonly r1: number; readonly r2: number; readonly h: number; readonly seg: number }
  | { readonly kind: 'ellipsoid'; readonly r: Vec3; readonly seg: number };

export interface Part {
  readonly shape: Shape;
  readonly color: string;
  readonly pos: Vec3;
  /** Rotation as columns = local x, y, z axis in figure coordinates (orthonormal). */
  readonly axes: readonly [Vec3, Vec3, Vec3];
}

export interface Figure {
  readonly key: string;
  readonly parts: readonly Part[];
  /** Radius of the ground shadow (0 = none, e.g. ships). */
  readonly shadow: number;
}

/** Mesh: per vertex x, y, z, r, g, b, player color brightness (0 = no player color). Not indexed. */
export interface FigureMesh {
  readonly data: Float32Array;
  readonly vertices: number;
}

export const VERTEX_FLOATS = 7;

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
export const box = (color: string, pos: Vec3, size: Vec3, rot?: Rot): Part => part(color, pos, { kind: 'box', size }, rot);
export const ball = (color: string, pos: Vec3, r: Vec3, seg = 8, rot?: Rot): Part =>
  part(color, pos, { kind: 'ellipsoid', r, seg }, rot);
export const disc = (color: string, pos: Vec3, r: number, h: number, rot: Rot, seg = 10): Part =>
  part(color, pos, { kind: 'frustum', r1: r, r2: r, h, seg }, rot);

/** Rod (or cone) from a to b, radius r1 at a, r2 at b. */
export function rod(color: string, a: Vec3, b: Vec3, r1: number, r2 = r1, seg = 6): Part {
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
  return parts.map((p) => ({ ...p, pos: [p.pos[0] + d[0], p.pos[1] + d[1], p.pos[2] + d[2]] }));
}

/** Scale parts around the origin and then move them (e.g. a smaller draft horse). */
export function scaled(parts: readonly Part[], k: number, d: Vec3 = [0, 0, 0]): Part[] {
  return parts.map((p) => {
    const s = p.shape;
    const shape: Shape =
      s.kind === 'box'
        ? { kind: 'box', size: [s.size[0] * k, s.size[1] * k, s.size[2] * k] }
        : s.kind === 'frustum'
          ? { ...s, r1: s.r1 * k, r2: s.r2 * k, h: s.h * k }
          : { ...s, r: [s.r[0] * k, s.r[1] * k, s.r[2] * k] };
    return { ...p, shape, pos: [p.pos[0] * k + d[0], p.pos[1] * k + d[1], p.pos[2] * k + d[2]] };
  });
}

// ---------------------------------------------------------------- Colors

const rgbCache = new Map<string, [number, number, number, number]>();

/** Color of a palette letter: r, g, b (0–1) and player color brightness (0 = none). */
function partColor(ch: string): [number, number, number, number] {
  let c = rgbCache.get(ch);
  if (!c) {
    const team = TEAM_SHADE[ch];
    const hex = FIGURE_PALETTE[ch] ?? '#ff00ff';
    const n = parseInt(hex.slice(1), 16);
    c = [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, team ?? 0];
    rgbCache.set(ch, c);
  }
  return c;
}

class MeshBuilder {
  private out: number[] = [];

  tri(a: Vec3, b: Vec3, c: Vec3, col: readonly number[]): void {
    for (const p of [a, b, c]) this.out.push(p[0], p[1], p[2], col[0], col[1], col[2], col[3]);
  }

  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, col: readonly number[]): void {
    this.tri(a, b, c, col);
    this.tri(a, c, d, col);
  }

  done(): FigureMesh {
    return { data: new Float32Array(this.out), vertices: this.out.length / VERTEX_FLOATS };
  }
}

// ---------------------------------------------------------------- Low-Poly

/** Flat facets: the normals are only computed in the shader (from the face), hence no normals in the mesh. */
export function lowPolyMesh(fig: Figure): FigureMesh {
  const mb = new MeshBuilder();
  for (const p of fig.parts) {
    const col = partColor(p.color);
    const w = (x: number, y: number, z: number): Vec3 => toWorld(p, [x, y, z]);
    const s = p.shape;
    if (s.kind === 'box') {
      const [hx, hy, hz] = [s.size[0] / 2, s.size[1] / 2, s.size[2] / 2];
      const v = [-1, 1].flatMap((i) => [-1, 1].flatMap((j) => [-1, 1].map((k) => w(i * hx, j * hy, k * hz))));
      // v-Index = i*4 + j*2 + k
      const faces = [
        [0, 1, 3, 2], [4, 6, 7, 5], // x
        [0, 4, 5, 1], [2, 3, 7, 6], // y
        [0, 2, 6, 4], [1, 5, 7, 3], // z
      ];
      for (const f of faces) mb.quad(v[f[0]], v[f[1]], v[f[2]], v[f[3]], col);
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
        mb.quad(lo[i], lo[j], hi[j], hi[i], col);
        if (s.r1 > 0 && i > 0 && j > 0) mb.tri(lo[0], lo[i], lo[j], col);
        if (s.r2 > 0 && i > 0 && j > 0) mb.tri(hi[0], hi[j], hi[i], col);
      }
    } else {
      const lat = Math.max(3, Math.round(s.seg * 0.6));
      const pt = (i: number, j: number): Vec3 => {
        const t = (j / lat) * Math.PI;
        const a = (i / s.seg) * Math.PI * 2;
        return w(Math.cos(a) * Math.sin(t) * s.r[0], -Math.cos(t) * s.r[1], Math.sin(a) * Math.sin(t) * s.r[2]);
      };
      for (let j = 0; j < lat; j++) {
        for (let i = 0; i < s.seg; i++) {
          const a = pt(i, j);
          const b = pt(i + 1, j);
          const c = pt(i + 1, j + 1);
          const d = pt(i, j + 1);
          if (j === 0) mb.tri(a, c, d, col);
          else if (j === lat - 1) mb.tri(a, b, c, col);
          else mb.quad(a, b, c, d, col);
        }
      }
    }
  }
  return mb.done();
}
