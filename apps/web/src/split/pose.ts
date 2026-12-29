/**
 * What the 3D Editor did to a whole model: turned it, or made it larger along some sides. Kept with the steps of the 3D Splitter as nine
 * numbers, so the file and its picture stay as they are and no triangle is copied to keep it (docs/design/SHARED_3D_SPACE.md).
 */
import type { Vec3 } from '@charm-studio/core';

/** Three rows of three: what x, y and z of a point become, in the directions of the file. */
export type Pose = readonly number[];

export const times = (a: Pose, b: Pose): Pose => Array.from({ length: 9 }, (_, i) => [0, 1, 2].reduce((n, k) => n + a[3 * Math.floor(i / 3) + k]! * b[3 * k + (i % 3)]!, 0));
const flipped = (a: Pose): Pose => Array.from({ length: 9 }, (_, i) => a[3 * (i % 3) + Math.floor(i / 3)]!);
const volumeOf = (a: Pose): number => a[0]! * (a[4]! * a[8]! - a[5]! * a[7]!) - a[1]! * (a[3]! * a[8]! - a[5]! * a[6]!) + a[2]! * (a[3]! * a[7]! - a[4]! * a[6]!);
/** Damaged, or one that makes the model flat or turns it inside out: not one of ours. */
export const isPose = (v: unknown): v is Pose => Array.isArray(v) && v.length === 9 && v.every((n) => Number.isFinite(n)) && volumeOf(v) > 1e-9;

/** A change seen upright, as a pose in the directions of the file, after the one it had. `turns`: quarter turns about x that stand the file up (`place`). */
export function poseInFile(change: Pose, turns: number, before?: Pose): Pose {
  const [c, s] = [[1, 0], [0, 1], [-1, 0], [0, -1]][((turns % 4) + 4) % 4] as [number, number], up: Pose = [1, 0, 0, 0, c, -s, 0, s, c];
  const p = times(times(flipped(up), change), up);
  return before ? times(p, before) : p;
}
export function posed(positions: Float32Array, p: Pose): Float32Array {
  const out = new Float32Array(positions.length);
  for (let i = 0; i < out.length; i += 3) for (let k = 0; k < 3; k++) out[i + k] = p[3 * k]! * positions[i]! + p[3 * k + 1]! * positions[i + 1]! + p[3 * k + 2]! * positions[i + 2]!;
  return out;
}
/** How large the points are with it, without making them. */
export function posedSize(positions: Float32Array, p: Pose): Vec3 {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) for (let k = 0; k < 3; k++) {
    const v = p[3 * k]! * positions[i]! + p[3 * k + 1]! * positions[i + 1]! + p[3 * k + 2]! * positions[i + 2]!;
    if (v < lo[k]!) lo[k] = v;
    if (v > hi[k]!) hi[k] = v;
  }
  return hi.map((v, k) => v - lo[k]!) as Vec3;
}
