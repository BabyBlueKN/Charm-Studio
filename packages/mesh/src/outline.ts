/**
 * Where a plane passes through a model, straight from its triangles: quick enough to follow a slider on a million triangles. Only for
 * showing; the cut itself works out its places exactly (`Cutter`), and may find others where something begins or ends level with the plane.
 */
import earcut from 'earcut';
import type { TriMesh, Vec3 } from './types';

/** `rim`: how many of the first points of `face` go round it, in order; the rest go round its holes. */
export interface Outline { areaMm2: number; centre: Vec3; face: TriMesh; rim: number }

interface Ring { points: Vec3[]; flat: number[]; area: number; holes: Ring[] }

/** `mesh` has to be closed and connected (`connect`), and `normal` of length 1. Largest first. */
export function outlines({ positions: p, indices: x }: TriMesh, normal: Vec3, offset: number): Outline[] {
  const height = new Float64Array(p.length / 3);
  for (let v = 0; v < height.length; v++) height[v] = normal[0] * p[3 * v]! + normal[1] * p[3 * v + 1]! + normal[2] * p[3 * v + 2]! - offset;
  // Every triangle with corners on both sides gives one step from the edge where it is entered to the edge where it is left.
  const points = height.length, next = new Map<number, number[]>(), name = (a: number, b: number): number => Math.min(a, b) * points + Math.max(a, b);
  for (let t = 0; t < x.length; t += 3) {
    const a = x[t]!, b = x[t + 1]!, c = x[t + 2]!, ua = height[a]! >= 0, ub = height[b]! >= 0, uc = height[c]! >= 0;
    if (ua === ub && ub === uc) continue;
    let down = 0, up = 0;
    for (const [i, j, hi, hj] of [[a, b, ua, ub], [b, c, ub, uc], [c, a, uc, ua]] as const) {
      if (hi && !hj) down = name(i, j);
      if (!hi && hj) up = name(i, j);
    }
    const l = next.get(down);
    if (l) l.push(up);
    else next.set(down, [up]);
  }
  const e1 = across(normal), e2: Vec3 = [normal[1] * e1[2] - normal[2] * e1[1], normal[2] * e1[0] - normal[0] * e1[2], normal[0] * e1[1] - normal[1] * e1[0]];
  const rings: Ring[] = [];
  for (const from of next.keys()) {
    const ring: Ring = { points: [], flat: [], area: 0, holes: [] };
    for (let at: number | undefined = from; at !== undefined; at = next.get(at)?.pop()) {
      const i = Math.floor(at / points), j = at % points, s = height[i]! / (height[i]! - height[j]!);
      const q = [0, 1, 2].map((k) => p[3 * i + k]! + s * (p[3 * j + k]! - p[3 * i + k]!)) as Vec3;
      ring.points.push(q);
      ring.flat.push(dot(q, e1), dot(q, e2));
    }
    ring.points.pop(); // the last one is the first again
    ring.flat.length -= 2;
    ring.area = areaOf(ring.flat);
    if (Math.abs(ring.area) > 1e-6) rings.push(ring);
  }
  // Material lies to one side of its outline, so the sign tells outlines from holes. A hole belongs to the smallest outline around it.
  const outer = rings.filter((r) => r.area > 0).sort((a, b) => a.area - b.area);
  for (const hole of rings) if (hole.area < 0) outer.find((r) => r.area > -hole.area && inside(hole.flat[0]!, hole.flat[1]!, r.flat))?.holes.push(hole);
  return outer.map(faceOf).sort((a, b) => b.areaMm2 - a.areaMm2 || a.centre[0] - b.centre[0] || a.centre[1] - b.centre[1] || a.centre[2] - b.centre[2]);
}

function faceOf(r: Ring): Outline {
  const all = [r, ...r.holes], flat = all.flatMap((q) => q.flat), points = all.flatMap((q) => q.points), starts: number[] = [];
  for (let i = 0, n = 0; i < all.length - 1; i++) starts.push((n += all[i]!.points.length));
  const list = earcut(flat, starts), centre: Vec3 = [0, 0, 0];
  let sum = 0;
  for (let t = 0; t < list.length; t += 3) {
    const a = list[t]!, b = list[t + 1]!, c = list[t + 2]!;
    const area = Math.abs((flat[2 * b]! - flat[2 * a]!) * (flat[2 * c + 1]! - flat[2 * a + 1]!) - (flat[2 * c]! - flat[2 * a]!) * (flat[2 * b + 1]! - flat[2 * a + 1]!)) / 2;
    sum += area;
    for (let k = 0; k < 3; k++) centre[k]! += (area * (points[a]![k]! + points[b]![k]! + points[c]![k]!)) / 3;
  }
  return { areaMm2: sum, centre: sum ? (centre.map((v) => v / sum) as Vec3) : points[0]!, face: { positions: Float32Array.from(points.flat()), indices: Uint32Array.from(list) }, rim: r.points.length };
}

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Some direction in the plane. */
function across(n: Vec3): Vec3 {
  const [x, y, z] = n, v: Vec3 = Math.abs(x) < 0.6 ? [0, z, -y] : [-z, 0, x], l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
}
function areaOf(f: readonly number[]): number {
  let a = 0;
  for (let i = 0, j = f.length - 2; i < f.length; j = i, i += 2) a += f[j]! * f[i + 1]! - f[i]! * f[j + 1]!;
  return a / 2;
}
function inside(x: number, y: number, f: readonly number[]): boolean {
  let is = false;
  for (let i = 0, j = f.length - 2; i < f.length; j = i, i += 2) if (f[i + 1]! > y !== f[j + 1]! > y && x < ((f[j]! - f[i]!) * (y - f[i + 1]!)) / (f[j + 1]! - f[i + 1]!) + f[i]!) is = !is;
  return is;
}
