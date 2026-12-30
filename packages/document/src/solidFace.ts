/**
 * Where a hole begins on the finished shape (W-86). A design keeps the point where the hole was put. A part that is made taller later takes the hole
 * along to its new face (`onFace` in the engine), so that point can lie deep in the part or over it. The shape itself says where the hole is now.
 */
import { mat4, vec3, type Mat4, type Vec3 } from '@charm-studio/core';

/** Triangles, and how they stand in the design (without: they are in its coordinates). */
export interface Skin { positions: ArrayLike<number>; indices: ArrayLike<number>; stands?: Mat4 }
/** A hole: where it begins, the way out of the part, how wide and how deep it is (null: through everything), and how wide the ring round it. */
interface Bore { at: Vec3; n: Vec3; holeMm: number; wideMm: number; depthMm: number | null }

/** Two directions square to `n`. */
export function besides(n: Vec3): [Vec3, Vec3] {
  const x = vec3.normalize(vec3.cross(Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], n));
  return [x, vec3.cross(n, x)];
}
/** Heights over `at` at which lines along `n` go through the shape, lowest first, for each place beside it; only the triangles near it are looked at. */
export function crossings({ positions: p, indices: t }: Pick<Skin, 'positions' | 'indices'>, at: Vec3, n: Vec3, [x, y]: readonly [Vec3, Vec3], places: readonly (readonly [number, number])[]): number[][] {
  const out: number[][] = places.map(() => []), far = Math.max(...places.map(([a, b]) => Math.hypot(a, b)));
  const seen = (i: number): Vec3 => { const d: Vec3 = [p[3 * i]! - at[0], p[3 * i + 1]! - at[1], p[3 * i + 2]! - at[2]]; return [vec3.dot(d, x), vec3.dot(d, y), vec3.dot(d, n)]; };
  for (let k = 0; k < t.length; k += 3) {
    const a = seen(t[k]!), b = seen(t[k + 1]!), c = seen(t[k + 2]!);
    if (Math.min(a[0], b[0], c[0]) > far || Math.max(a[0], b[0], c[0]) < -far || Math.min(a[1], b[1], c[1]) > far || Math.max(a[1], b[1], c[1]) < -far) continue;
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(area) < 1e-12) continue;
    places.forEach(([u, v], i) => {
      const s = ((u - a[0]) * (c[1] - a[1]) - (v - a[1]) * (c[0] - a[0])) / area, w = ((b[0] - a[0]) * (v - a[1]) - (b[1] - a[1]) * (u - a[0])) / area;
      if (s >= 0 && w >= 0 && s + w < 1) out[i]!.push(a[2] + s * (b[2] - a[2]) + w * (c[2] - a[2]));
    });
  }
  for (const list of out) list.sort((q, r) => q - r);
  return out;
}
/** Whether there is plastic at a height of such a line. */
export const within = (line: readonly number[], h: number): boolean => line.filter((v) => v < h).length % 2 === 1;
/** The middle of a hole, not quite, so that no line runs along an edge; and eight places round it. */
export const MIDDLE = [0.0113, 0.0071] as const;
export const roundAt = (r: number): [number, number][] => Array.from({ length: 8 }, (_, i): [number, number] => { const a = 0.013 + (i * Math.PI) / 4; return [r * Math.cos(a), r * Math.sin(a)]; });

/** The hole with its beginning on the nearest face where the shape has it. It stays as it is where the shape does not say. */
export function onFace<Z extends Bore>(z: Z, skin: Skin): Z {
  const back = skin.stands && mat4.invertRigid(skin.stands), at = back ? mat4.transformPoint(back, z.at) : z.at, n = back ? vec3.normalize(mat4.transformDirection(back, z.n)) : z.n, hole = z.holeMm / 2;
  const [axis, ...round] = crossings(skin, at, n, besides(n), [MIDDLE, ...roundAt(hole + 0.2 * (z.wideMm / 2 - hole))]);
  const open = (h: number): boolean => !within(axis!, h) && round.filter((l) => within(l, h)).length >= 3, nearest = (list: readonly number[]): number | null => (list.length ? list.reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a)) : null);
  let up: number | null = null;
  if (z.depthMm !== null) {
    // The bottom of a hole is plastic that ends on the middle line, with a wall round what is over it.
    const deep = z.depthMm;
    up = nearest(axis!.filter((v, i) => i % 2 === 1 && open(v + deep / 2)).map((v) => v + deep));
  }
  // Deeper than the part is now: it comes out on the other side, so it is found as one that goes through.
  if (up === null && z.depthMm === null && axis!.some((v, i) => i % 2 === 0 && Math.abs(v) < 0.05)) up = 0; // What was joined on later begins right over the hole.
  else if (up === null) {
    const tops = round.flatMap((l) => nearest(l.filter((v, i) => i % 2 === 1 && open(v - 0.3))) ?? []).sort((a, b) => a - b);
    up = tops.length >= 3 ? tops[Math.floor(tops.length / 2)]! : null;
  }
  return up === null || Math.abs(up) < 0.01 ? z : { ...z, at: [z.at[0] + up * z.n[0], z.at[1] + up * z.n[1], z.at[2] + up * z.n[2]] };
}
