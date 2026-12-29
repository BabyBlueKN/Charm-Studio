/**
 * Just these triangles in another colour, and nothing beside them (review of CX-81): what is marked on the model is what changes. A mark names
 * each of them by its middle, so that it finds the same ones when the step is made again.
 */
import type { Local } from './cut';
import type { Healed, HealFailed, HealMark } from './heal';
import { triangleArea } from './topology';
import { TriTree } from './tree';
import { madeLike, type Vec3 } from './types';

/** A middle is kept to a ten-thousandth of a millimetre, and its triangle is looked for this near. */
const EXACT = 1e4, NEAR_MM = 0.01;
export const middleAt = ({ positions: p, indices: x }: Pick<Local, 'positions' | 'indices'>, t: number): Vec3 => [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as Vec3;

/** The triangle that each of these places lies on, -1 for none. Only the skin about them is gone through. */
export function trianglesAt(mesh: Local, places: readonly Vec3[]): Int32Array {
  const { positions: p, indices: x } = mesh, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], some: number[] = [];
  for (const q of places) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k]!, q[k]! - NEAR_MM); hi[k] = Math.max(hi[k]!, q[k]! + NEAR_MM); }
  for (let t = 0; t < x.length / 3; t++) {
    let meets = true;
    for (let k = 0; k < 3 && meets; k++) { const a = p[3 * x[3 * t]! + k]!, b = p[3 * x[3 * t + 1]! + k]!, c = p[3 * x[3 * t + 2]! + k]!; meets = Math.min(a, b, c) <= hi[k]! && Math.max(a, b, c) >= lo[k]!; }
    if (meets) some.push(t);
  }
  if (!some.length) return new Int32Array(places.length).fill(-1);
  const tree = new TriTree(p, Uint32Array.from(some.flatMap((t) => [x[3 * t]!, x[3 * t + 1]!, x[3 * t + 2]!])));
  return Int32Array.from(places, (q) => { const i = tree.nearestTriangle(q[0], q[1], q[2], NEAR_MM); return i < 0 ? -1 : some[i]!; });
}
/** The mark that gives these triangles the colour of `to`, a triangle of the original. */
export const onlyMark = (mesh: Local, triangles: readonly number[], to: number): HealMark => ({ lines: [triangles.map((t) => middleAt(mesh, t).map((v) => Math.round(EXACT * v) / EXACT) as Vec3)], to, only: true });
/** Makes such a mark. No triangle is divided, so the shape stays to the last point. */
export function paintOnly(mesh: Local, mark: HealMark): Healed | HealFailed {
  const like = madeLike(mark.to!), source = mesh.source.slice();
  let mm2 = 0, met = false;
  for (const t of trianglesAt(mesh, mark.lines.flat())) {
    if (t < 0 || source[t] === -1) continue;
    met = true;
    if (source[t] === like) continue;
    source[t] = like;
    mm2 += triangleArea(mesh.positions, mesh.indices, t);
  }
  return mm2 > 0 ? { ok: true, mesh: { ...mesh, source }, mm2 } : { ok: false, why: met ? 'same' : 'missed' };
}
