/**
 * Where an area of colour that goes on round a body is cut in two, a belly and the strip under the tail, the plan puts the cut where the
 * area turns most (`partPlan`): low between the legs, where it is seen from the front. This moves it on along the strip to the first
 * place where it is hidden (cleanup 12; owner, 2026-12-23: "I would cut the belly a little further down so it is not as easy to see the
 * seam"). The cut is then a plane straight across the strip, so the seam is one clean line however the triangles lie there.
 */
import { neighboursOf } from './regions';
import { triangleArea } from './topology';
import { TriTree } from './tree';
import type { TriMesh, Vec3 } from './types';

export interface HideSizes {
  /** The seam is hidden from the front, level and from below by up to this many degrees. */
  belowDeg: number;
  /** It counts as hidden when no more than this share of it is seen. */
  seenShare: number;
  /** It is moved on in steps of this, mm; what is within `bandMm` to both sides is looked at. */
  stepMm: number;
  bandMm: number;
  /** At least this share of the strip stays a part of its own. */
  leastLeft: number;
}
export interface HiddenSeam {
  /** The piece that is seen from the front, and the other, each with the skin it has now. */
  front: Uint8Array;
  behind: Uint8Array;
  /** Where the two part: its normal points from the front piece into the other. */
  plane: { normal: Vec3; point: Vec3 };
  /** How far the seam was moved along the skin, mm. */
  movedMm: number;
}

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** A ray starts this far off the skin, mm, and what it meets nearer than twice that is the skin it starts from. */
const OFF_MM = 0.02;

/**
 * Moves the seam between two pieces of one area out of sight from `front` (level, of length 1). Null when they do not touch, when it is
 * out of sight already, or when too little of the strip would be left before it is.
 */
export function hideSeam(mesh: TriMesh, a: Uint8Array, b: Uint8Array, front: Vec3, sizes: HideSizes, tree = new TriTree(mesh.positions, mesh.indices)): HiddenSeam | null {
  const { positions: p, indices: x } = mesh, n = x.length / 3, near = neighboursOf(x, p.length / 3);
  const corner = (v: number): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!], area = new Float64Array(n), normal: Vec3[] = [], middle: Vec3[] = [];
  let faceA = 0, faceB = 0, allA = 0, allB = 0;
  for (let t = 0; t < n; t++) {
    if (!a[t] && !b[t]) { normal.push([0, 0, 0]); middle.push([0, 0, 0]); continue; }
    const [u, v, w] = [corner(x[3 * t]!), corner(x[3 * t + 1]!), corner(x[3 * t + 2]!)], e: Vec3 = [v[0] - u[0], v[1] - u[1], v[2] - u[2]], g: Vec3 = [w[0] - u[0], w[1] - u[1], w[2] - u[2]];
    area[t] = triangleArea(p, x, t);
    normal.push(unit([e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]]));
    middle.push([(u[0] + v[0] + w[0]) / 3, (u[1] + v[1] + w[1]) / 3, (u[2] + v[2] + w[2]) / 3]);
    if (a[t]) { faceA += area[t]! * dot(normal[t]!, front); allA += area[t]!; } else { faceB += area[t]! * dot(normal[t]!, front); allB += area[t]!; }
  }
  if (!(allA > 0) || !(allB > 0)) return null;
  // The one that faces the front keeps it: the belly.
  const swap = faceB / allB > faceA / allA, belly = swap ? b : a, strip = swap ? a : b, stripMm2 = swap ? allA : allB;
  // How far each place lies from the middle of the belly, over the skin of both, from middle to middle. Not from where the two part now:
  // the belly can go on as a thin line down both sides of the strip.
  const both = Uint8Array.from(belly, (v, t) => v | strip[t]!), centre: Vec3 = [0, 0, 0], bellyMm2 = swap ? allB : allA;
  belly.forEach((v, t) => { if (v) for (let k = 0; k < 3; k++) centre[k]! += (area[t]! * middle[t]![k]!) / bellyMm2; });
  const apart = (q: Vec3, o: Vec3): number => Math.hypot(q[0] - o[0], q[1] - o[1], q[2] - o[2]);
  let core = -1;
  belly.forEach((v, t) => { if (v && (core < 0 || apart(middle[t]!, centre) < apart(middle[core]!, centre))) core = t; });
  const at = new Float64Array(n).fill(Infinity), queue: number[][] = [];
  const put = (t: number, d: number): void => { if (d < at[t]! - 1e-9) { at[t] = d; (queue[Math.floor(d)] ??= []).push(t); } };
  put(core, 0);
  for (let i = 0; i < queue.length; i++) for (let j = 0; j < (queue[i]?.length ?? 0); j++) {
    const t = queue[i]![j]!;
    for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && both[o]) put(o, at[t]! + apart(middle[t]!, middle[o]!)); }
  }
  // The strip begins where more of the skin that far out is its own than the belly's.
  const share: [number, number][] = [];
  for (let t = 0; t < n; t++) if (at[t]! < Infinity) (share[Math.floor(at[t]! / sizes.stepMm)] ??= [0, 0])[strip[t] ? 1 : 0] += area[t]!;
  const begins = share.findIndex((q) => q && q[1] > q[0]) * sizes.stepMm;
  if (begins < 0) return null;
  const left = unit([-front[1], front[0], 0]), order = [...at.keys()].filter((t) => at[t]! < Infinity).sort((s, t) => at[s]! - at[t]!);
  const band = (from: number, to: number): number[] => order.filter((t) => at[t]! >= from && at[t]! < to);
  const mean = (list: readonly number[]): Vec3 => { let sum = 0; const m: Vec3 = [0, 0, 0]; for (const t of list) { sum += area[t]!; for (let k = 0; k < 3; k++) m[k]! += area[t]! * middle[t]![k]!; } return m.map((v) => v / (sum || 1)) as Vec3; };
  const ways: Vec3[] = [];
  for (let deg = 0; deg <= sizes.belowDeg + 1e-9; deg += 5) { const c = Math.cos((deg * Math.PI) / 180), s = Math.sin((deg * Math.PI) / 180); ways.push([c * front[0], c * front[1], -s]); }
  /** How much of a stretch of skin is seen along the way it is seen best. */
  const seen = (list: readonly number[]): number => {
    const all = list.reduce((s, t) => s + area[t]!, 0);
    return Math.max(...ways.map((w) => {
      let shown = 0;
      for (const t of list) {
        const c = dot(normal[t]!, w);
        if (c <= 0) continue;
        let hidden = false;
        tree.ray(middle[t]!.map((v, k) => v + OFF_MM * normal[t]![k]!) as Vec3, w, (_, far) => { if (far > 2 * OFF_MM) hidden = true; });
        if (!hidden) shown += area[t]! * c;
      }
      return shown / (all || 1);
    }));
  };
  const last = at[order.at(-1)!]!;
  for (let s = begins; s + 2 * sizes.bandMm < last; s += sizes.stepMm) {
    const here = band(Math.max(0, s - sizes.bandMm), s + sizes.bandMm);
    if (!here.length || seen(here) > sizes.seenShare) continue;
    if (s === begins) return null;
    // Straight across the strip, as it runs there.
    const run = mean(band(s, s + 2 * sizes.bandMm)).map((v, k) => v - mean(band(Math.max(0, s - 2 * sizes.bandMm), s))[k]!) as Vec3, side = dot(run, left), way = unit(run.map((v, k) => v - side * left[k]!) as Vec3), point = mean(here);
    const over = (t: number): number => dot(middle[t]!, way) - dot(point, way);
    // The belly is what lies before the plane and hangs on its middle there.
    const front_ = new Uint8Array(n), behind = both.slice(), todo: number[] = [];
    const take = (t: number): void => { if (t >= 0 && behind[t] && over(t) < 0) { behind[t] = 0; front_[t] = 1; todo.push(t); } };
    take(core);
    for (let i = 0; i < todo.length; i++) for (let k = 0; k < 3; k++) take(near[3 * todo[i]! + k]!);
    if (behind.reduce((sum, v, t) => sum + (v ? area[t]! : 0), 0) < sizes.leastLeft * stripMm2) return null;
    return { front: front_, behind, plane: { normal: way, point }, movedMm: s - begins };
  }
  return null;
}
