/** Measuring for tests of sizes: the room between two surfaces from many points, and how far a skin lies from another. Plain numbers, no cutting library. */
import type { TriMesh, Vec3 } from '../src/index';
import { TriTree } from '../src/tree';

export interface Room { least: number; usual: number; most: number; mm2: number }
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Points all over a surface, `step` apart at most, each with the way its triangle looks and the area it stands for. */
export function pointsOn({ positions: p, indices: x }: TriMesh, step: number, each: (at: Vec3, normal: Vec3, mm2: number, triangle: number) => void): void {
  for (let t = 0; t < x.length / 3; t++) {
    const [a, b, c] = [0, 1, 2].map((k): Vec3 => [p[3 * x[3 * t + k]!]!, p[3 * x[3 * t + k]! + 1]!, p[3 * x[3 * t + k]! + 2]!]) as [Vec3, Vec3, Vec3];
    const n = cross(sub(b, a), sub(c, a)), twice = Math.hypot(...n);
    if (!(twice > 0)) continue;
    const normal: Vec3 = [n[0] / twice, n[1] / twice, n[2] / twice], long = Math.max(Math.hypot(...sub(b, a)), Math.hypot(...sub(c, b)), Math.hypot(...sub(a, c))), N = Math.max(1, Math.min(200, Math.ceil(long / step)));
    const at = (u: number, v: number): Vec3 => [0, 1, 2].map((k) => a[k]! + (u * (b[k]! - a[k]!) + v * (c[k]! - a[k]!)) / N) as Vec3;
    for (let i = 0; i < N; i++) {
      for (let j = 0; i + j < N; j++) {
        each(at(i + 1 / 3, j + 1 / 3), normal, twice / 2 / (N * N), t);
        if (i + j < N - 1) each(at(i + 2 / 3, j + 2 / 3), normal, twice / 2 / (N * N), t);
      }
    }
  }
}

/**
 * The room from one surface to another, by the kind of place: `kind` names it for a point and the way its face looks, or null to leave the
 * point out. `least`, `most`: the nearest and the furthest any such point is from the other surface; `usual`: half of the area is nearer.
 * Further than `reach` counts as `reach`.
 */
export function roomsBetween(from: TriMesh, to: TriMesh, kind: (at: Vec3, normal: Vec3) => string | null, step = 0.2, reach = 5): Record<string, Room> {
  const tree = new TriTree(to.positions, to.indices), found = new Map<string, [number, number][]>();
  pointsOn(from, step, (at, normal, mm2) => {
    const k = kind(at, normal);
    if (k === null) return;
    const d = Math.min(reach, tree.nearest(at[0], at[1], at[2], reach)), list = found.get(k);
    if (list) list.push([d, mm2]);
    else found.set(k, [[d, mm2]]);
  });
  return Object.fromEntries([...found].map(([k, list]): [string, Room] => {
    list.sort((a, b) => a[0] - b[0]);
    const mm2 = list.reduce((s, q) => s + q[1], 0);
    let half = 0, usual = list[0]![0];
    for (const [d, a] of list) {
      half += a;
      usual = d;
      if (half >= mm2 / 2) break;
    }
    return [k, { least: list[0]![0], usual, most: list[list.length - 1]![0], mm2 }];
  }));
}

/** How far the skin of `part` lies from `whole` at most, over the points for which `where` holds (all without it). */
export function furthestFrom(part: TriMesh, whole: TriMesh, where?: (at: Vec3, triangle: number) => boolean, step = 0.5): number {
  const tree = new TriTree(whole.positions, whole.indices);
  let most = 0;
  pointsOn(part, step, (at, _n, _a, t) => {
    if (where && !where(at, t)) return;
    most = Math.max(most, tree.nearest(at[0], at[1], at[2], 50));
  });
  return most;
}

export const boundsOf = ({ positions: p }: TriMesh): { min: Vec3; max: Vec3; size: Vec3 } => {
  const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) {
    min[i % 3] = Math.min(min[i % 3]!, p[i]!);
    max[i % 3] = Math.max(max[i % 3]!, p[i]!);
  }
  return { min, max, size: sub(max, min) };
};

/** The same mesh turned: about z by `a`, then about x by `b`, radians. Sizes stay, nothing lies along an axis any more. */
export function turned<M extends TriMesh>(m: M, a: number, b: number): M {
  const out = new Float32Array(m.positions.length), [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)];
  for (let i = 0; i < out.length; i += 3) {
    const x = m.positions[i]!, y = m.positions[i + 1]!, z = m.positions[i + 2]!, x1 = ca * x - sa * y, y1 = sa * x + ca * y;
    out[i] = x1;
    out[i + 1] = cb * y1 - sb * z;
    out[i + 2] = sb * y1 + cb * z;
  }
  return { ...m, positions: out };
}
export const turnedWay = (v: Vec3, a: number, b: number): Vec3 => Array.from(turned({ positions: Float32Array.from(v), indices: new Uint32Array(0) }, a, b).positions) as Vec3;

/** The same mesh seen in a mirror (x the other way), its triangles still wound from outside. */
export function mirrored<M extends TriMesh>(m: M): M {
  const positions = m.positions.map((v, i) => (i % 3 === 0 ? -v : v)), indices = m.indices.slice();
  for (let i = 0; i < indices.length; i += 3) [indices[i + 1], indices[i + 2]] = [indices[i + 2]!, indices[i + 1]!];
  return { ...m, positions, indices };
}
