/** Plain arithmetic on points and triangles. */
import type { TriMesh, Vec3 } from './types';

export const plus = (a: Vec3, b: Vec3, f = 1): Vec3 => [a[0] + f * b[0], a[1] + f * b[1], a[2] + f * b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => plus(a, b, -1);
export const scale = (a: Vec3, f: number): Vec3 => [a[0] * f, a[1] * f, a[2] * f];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const at = (list: ArrayLike<number>, i: number): Vec3 => [list[3 * i]!, list[3 * i + 1]!, list[3 * i + 2]!];
export const normal = (a: Vec3, b: Vec3, c: Vec3) => cross(sub(b, a), sub(c, a));
export const length = (v: Vec3) => Math.hypot(v[0], v[1], v[2]);
export const middle = (a: Vec3, b: Vec3, c: Vec3) => scale(plus(plus(a, b), c), 1 / 3);
export type Corners = [Vec3, Vec3, Vec3];
export const corners = (m: TriMesh, t: number) => at(m.indices, t).map(v => at(m.positions, v)) as Corners;
export const face = (m: TriMesh, t: number) => normal(...corners(m, t));
/** The next corner of the same triangle. */
export const after = (i: number) => i % 3 === 2 ? i - 2 : i + 1;
