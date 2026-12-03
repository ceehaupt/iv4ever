/** Original primitive defaults for the frozen classic unit models. */
import { ball as smoothBall, box as bevelBox, disc, moved, rod as smoothRod, scaled, type Part, type Rot, type Vec3 } from './figures3d';
export type { Figure, Part, Vec3 } from './figures3d';
export { disc, moved, scaled };
export const box = (color: string, pos: Vec3, size: Vec3, rot?: Rot): Part => {
  const p = bevelBox(color, pos, size, rot);
  return { ...p, shape: { kind: 'box', size, bevel: 0 } };
};
export const ball = (color: string, pos: Vec3, r: Vec3, seg = 8, rot?: Rot): Part => smoothBall(color, pos, r, seg, rot);
export const rod = (color: string, a: Vec3, b: Vec3, r1: number, r2 = r1, seg = 6): Part => smoothRod(color, a, b, r1, r2, seg);
