/**
 * A seam drawn by hand, dot by dot, as in a drawing program: each dot is joined to the next along the skin of the part, the shortest way,
 * or along a groove of the model when that is near (a hem, a crease under a jaw), so that the cut hides in a line the model already has.
 * The line is then made smooth, staying on the skin, with the dots where they were put. A closed loop that lies near one plane is cut flat
 * along that plane; the part then stands on its cut face.
 */
import type { Plane } from './cut';
import { thinnest } from './limbs';
import { connect } from './topology';
import { TriTree } from './tree';
import type { TriMesh, Vec3 } from './types';

export interface SeamSizes {
  /** Points of the smooth line lie this far apart, mm. */
  stepMm: number;
  /** How often the line is made smoother; 0 keeps the path as found. */
  rounds: number;
  /** How strongly a groove draws the path: 0 not at all, 1 a deep groove costs next to nothing to follow. */
  groove: number;
  /** A groove this sharp, degrees between the two sides, draws fully. */
  grooveDeg: number;
  /** A closed loop is flat when it lies no farther than this from its plane, mm, or this share of its width, whichever is more. */
  flatMm: number;
  flatShare: number;
  /** A dot put down this near a groove, mm, moves into it; 0 leaves every dot where it was put. */
  snapMm: number;
}

export const SEAM_SIZES: SeamSizes = { stepMm: 1, rounds: 12, groove: 0.8, grooveDeg: 40, flatMm: 1.5, flatShare: 0.06, snapMm: 3 };

export interface Seam {
  /** The smooth line, on the skin, in order; a closed one does not repeat its first point. */
  points: Vec3[];
  closed: boolean;
  lengthMm: number;
  /** A closed loop: the plane it lies nearest to, through its middle, and how far it lies from it at most, mm. */
  plane: Plane | null;
  unevenMm: number;
  /** A closed loop that lies near enough to its plane to be cut flat along it. */
  flat: boolean;
}

/** Where a ray from the eye first meets the part, or null. */
export function hitOn(tree: TriTree, from: Vec3, way: Vec3): Vec3 | null {
  let near = Infinity;
  tree.ray(from, way, (_, s) => { if (s < near) near = s; });
  return near < Infinity ? [from[0] + near * way[0], from[1] + near * way[1], from[2] + near * way[2]] : null;
}

/** What is the same for every seam on one part: the welded skin, its edges with what each costs to follow, and a tree to find the skin. */
export interface SeamSkin {
  positions: Float32Array;
  indices: Uint32Array;
  /** For each point, its neighbours and the cost of the edge to each, per mm. */
  next: number[][];
  cost: number[][];
  /** For each point, how much of a groove it lies in, 0 to 1. */
  deep: Float32Array;
  tree: TriTree;
}

export function seamSkin(mesh: TriMesh, sizes: SeamSizes = SEAM_SIZES): SeamSkin {
  const { positions: p, indices: x } = connect(mesh), count = p.length / 3, tris = x.length / 3;
  const normal = new Float64Array(3 * tris), mid = new Float64Array(3 * tris);
  for (let t = 0; t < tris; t++) {
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!;
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1;
    normal.set([nx / l, ny / l, nz / l], 3 * t);
    for (let k = 0; k < 3; k++) mid[3 * t + k] = (p[a + k]! + p[b + k]! + p[c + k]!) / 3;
  }
  // The two triangles at each edge: how much of a groove they make there.
  const sides = new Map<number, number[]>(), key = (a: number, b: number): number => Math.min(a, b) * count + Math.max(a, b);
  for (let t = 0; t < tris; t++) for (let k = 0; k < 3; k++) {
    const e = key(x[3 * t + k]!, x[3 * t + ((k + 1) % 3)]!), s = sides.get(e);
    if (s) s.push(t);
    else sides.set(e, [t]);
  }
  const next: number[][] = Array.from({ length: count }, () => []), cost: number[][] = Array.from({ length: count }, () => []), full = Math.cos((sizes.grooveDeg * Math.PI) / 180), deep = new Float32Array(count);
  for (const [e, ts] of sides) {
    const a = Math.floor(e / count), b = e % count;
    let pull = 0;
    if (ts.length === 2) {
      const [s, t] = ts as [number, number], bend = normal[3 * s]! * normal[3 * t]! + normal[3 * s + 1]! * normal[3 * t + 1]! + normal[3 * s + 2]! * normal[3 * t + 2]!;
      // In a groove the other triangle lies on the side the first one faces.
      const hollow = normal[3 * s]! * (mid[3 * t]! - mid[3 * s]!) + normal[3 * s + 1]! * (mid[3 * t + 1]! - mid[3 * s + 1]!) + normal[3 * s + 2]! * (mid[3 * t + 2]! - mid[3 * s + 2]!) > 0;
      if (hollow) pull = Math.min(1, (1 - bend) / (1 - full));
    }
    next[a]!.push(b); next[b]!.push(a);
    deep[a] = Math.max(deep[a]!, pull); deep[b] = Math.max(deep[b]!, pull);
    const f = 1 - sizes.groove * pull;
    cost[a]!.push(f); cost[b]!.push(f);
  }
  return { positions: p, indices: x, next, cost, deep, tree: new TriTree(p, x) };
}

/** A dot near a groove moves into it: the corner within `mm` that lies deepest in one, the nearest of those. */
function intoGroove(skin: SeamSkin, dot: { at: Vec3; corner: number }, mm: number): { at: Vec3; corner: number } {
  const { positions: p, next, deep } = skin, far = (v: number): number => Math.hypot(p[3 * v]! - dot.at[0], p[3 * v + 1]! - dot.at[1], p[3 * v + 2]! - dot.at[2]);
  const seen = new Set([dot.corner]), list = [dot.corner];
  let best = -1, bestDeep = 0.5, bestFar = Infinity;
  for (let i = 0; i < list.length; i++) {
    const v = list[i]!, d = far(v);
    if (deep[v]! > bestDeep + 0.05 || (deep[v]! >= bestDeep - 0.05 && best >= 0 && d < bestFar)) [best, bestDeep, bestFar] = [v, Math.max(bestDeep, deep[v]!), d];
    for (const o of next[v]!) if (!seen.has(o) && far(o) <= mm) { seen.add(o); list.push(o); }
  }
  return best < 0 ? dot : { at: [p[3 * best]!, p[3 * best + 1]!, p[3 * best + 2]!], corner: best };
}

/** The point of the skin nearest to `q`, and the corner of that triangle nearest to it. */
function onSkin(skin: SeamSkin, q: Vec3): { at: Vec3; corner: number } {
  const t = skin.tree.nearestTriangle(q[0], q[1], q[2]), { positions: p, indices: x } = skin;
  if (t < 0) return { at: q, corner: 0 };
  const at = nearestOnTriangle(p, 3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!, q);
  let corner = x[3 * t]!, least = Infinity;
  for (let k = 0; k < 3; k++) {
    const v = x[3 * t + k]!, d = (p[3 * v]! - at[0]) ** 2 + (p[3 * v + 1]! - at[1]) ** 2 + (p[3 * v + 2]! - at[2]) ** 2;
    if (d < least) [corner, least] = [v, d];
  }
  return { at, corner };
}

function nearestOnTriangle(p: Float32Array, a: number, b: number, c: number, q: Vec3): Vec3 {
  // Projected onto the plane of the triangle, then held inside it.
  const A: Vec3 = [p[a]!, p[a + 1]!, p[a + 2]!], u: Vec3 = [p[b]! - A[0], p[b + 1]! - A[1], p[b + 2]! - A[2]], v: Vec3 = [p[c]! - A[0], p[c + 1]! - A[1], p[c + 2]! - A[2]], w: Vec3 = [q[0] - A[0], q[1] - A[1], q[2] - A[2]];
  const uu = dot(u, u), uv = dot(u, v), vv = dot(v, v), wu = dot(w, u), wv = dot(w, v), det = uu * vv - uv * uv;
  if (!(det > 0)) return A;
  const g = (vv * wu - uv * wv) / det, h = (uu * wv - uv * wu) / det;
  if (g >= 0 && h >= 0 && g + h <= 1) return [A[0] + g * u[0] + h * v[0], A[1] + g * u[1] + h * v[1], A[2] + g * u[2] + h * v[2]];
  // Outside: the nearest of the three sides.
  const sides: [Vec3, Vec3][] = [[A, [A[0] + u[0], A[1] + u[1], A[2] + u[2]]], [A, [A[0] + v[0], A[1] + v[1], A[2] + v[2]]], [[A[0] + u[0], A[1] + u[1], A[2] + u[2]], [A[0] + v[0], A[1] + v[1], A[2] + v[2]]]];
  let best: Vec3 = A, least = Infinity;
  for (const [s, e] of sides) {
    const d: Vec3 = [e[0] - s[0], e[1] - s[1], e[2] - s[2]], f = Math.max(0, Math.min(1, dot([q[0] - s[0], q[1] - s[1], q[2] - s[2]], d) / (dot(d, d) || 1)));
    const r: Vec3 = [s[0] + f * d[0], s[1] + f * d[1], s[2] + f * d[2]], l = (r[0] - q[0]) ** 2 + (r[1] - q[1]) ** 2 + (r[2] - q[2]) ** 2;
    if (l < least) [best, least] = [r, l];
  }
  return best;
}
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The cheapest way over the skin from one corner to another: the corners on the way, both ends included. */
function wayBetween(skin: SeamSkin, from: number, to: number): number[] {
  const { positions: p, next, cost } = skin, count = p.length / 3, spent = new Float64Array(count).fill(Infinity), back = new Int32Array(count).fill(-1);
  const heap: [number, number][] = [[0, from]];
  spent[from] = 0;
  const push = (e: [number, number]): void => {
    heap.push(e);
    for (let i = heap.length - 1; i > 0;) {
      const j = (i - 1) >> 1;
      if (heap[j]![0] <= heap[i]![0]) break;
      [heap[i], heap[j]] = [heap[j]!, heap[i]!];
      i = j;
    }
  };
  const pop = (): [number, number] => {
    const top = heap[0]!, last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < heap.length && heap[l]![0] < heap[m]![0]) m = l;
        if (r < heap.length && heap[r]![0] < heap[m]![0]) m = r;
        if (m === i) break;
        [heap[i], heap[m]] = [heap[m]!, heap[i]!];
        i = m;
      }
    }
    return top;
  };
  while (heap.length) {
    const [d, v] = pop();
    if (v === to) break;
    if (d > spent[v]!) continue;
    const ns = next[v]!, cs = cost[v]!;
    for (let i = 0; i < ns.length; i++) {
      const o = ns[i]!, l = Math.hypot(p[3 * o]! - p[3 * v]!, p[3 * o + 1]! - p[3 * v + 1]!, p[3 * o + 2]! - p[3 * v + 2]!), e = d + l * cs[i]!;
      if (e < spent[o]!) {
        spent[o] = e;
        back[o] = v;
        push([e, o]);
      }
    }
  }
  if (from !== to && back[to]! < 0) return [from, to];
  const way = [to];
  while (way[way.length - 1] !== from) way.push(back[way[way.length - 1]!]!);
  return way.reverse();
}

/**
 * The seam through the dots, in order: along the skin from each to the next (and from the last back to the first when `closed`), then
 * smooth. The dots stay where they are.
 */
export function seamThrough(skin: SeamSkin, dots: readonly Vec3[], closed: boolean, sizes: SeamSizes = SEAM_SIZES): Seam {
  const placed = dots.map((d) => (sizes.snapMm > 0 && sizes.groove > 0 ? intoGroove(skin, onSkin(skin, d), sizes.snapMm) : onSkin(skin, d))), p = skin.positions;
  if (placed.length < 2) return { points: placed.map((d) => d.at), closed: false, lengthMm: 0, plane: null, unevenMm: 0, flat: false };
  // The rough line: corners of the skin between the dots; each dot is fixed.
  const rough: Vec3[] = [], fixed: boolean[] = [], legs = closed && placed.length > 2 ? placed.length : placed.length - 1;
  for (let i = 0; i < legs; i++) {
    const a = placed[i]!, b = placed[(i + 1) % placed.length]!, way = wayBetween(skin, a.corner, b.corner);
    rough.push(a.at);
    fixed.push(true);
    for (const v of way.slice(1, -1)) { rough.push([p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!]); fixed.push(false); }
  }
  const shut = closed && placed.length > 2;
  if (!shut) { rough.push(placed[placed.length - 1]!.at); fixed.push(true); }
  // Even steps, the dots kept.
  const points: Vec3[] = [], keep: boolean[] = [], n = rough.length, spans = shut ? n : n - 1;
  for (let i = 0; i < spans; i++) {
    const a = rough[i]!, b = rough[(i + 1) % n]!, l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), steps = Math.max(1, Math.round(l / sizes.stepMm));
    for (let s = 0; s < steps; s++) {
      const f = s / steps;
      points.push([a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1]), a[2] + f * (b[2] - a[2])]);
      keep.push(s === 0 && fixed[i]!);
    }
  }
  if (!shut) { points.push(rough[n - 1]!); keep.push(true); }
  // Smooth, then back onto the skin, each round.
  const m = points.length;
  for (let r = 0; r < sizes.rounds; r++) {
    const was = points.map((q) => [...q] as Vec3);
    for (let i = 0; i < m; i++) {
      if (keep[i] || (!shut && (i === 0 || i === m - 1))) continue;
      const a = was[(i - 1 + m) % m]!, b = was[(i + 1) % m]!, q = was[i]!;
      points[i] = onSkin(skin, [q[0] + 0.5 * ((a[0] + b[0]) / 2 - q[0]), q[1] + 0.5 * ((a[1] + b[1]) / 2 - q[1]), q[2] + 0.5 * ((a[2] + b[2]) / 2 - q[2])]).at;
    }
  }
  let lengthMm = 0;
  for (let i = 0; i < (shut ? m : m - 1); i++) {
    const a = points[i]!, b = points[(i + 1) % m]!;
    lengthMm += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  }
  if (!shut) return { points, closed: false, lengthMm, plane: null, unevenMm: 0, flat: false };
  const { plane, unevenMm, widthMm } = planeOf(points);
  return { points, closed: true, lengthMm, plane, unevenMm, flat: unevenMm <= Math.max(sizes.flatMm, sizes.flatShare * widthMm) };
}

/** The plane a loop lies nearest to, through its middle; how far it lies from it at most, and how wide it is, mm. */
export function planeOf(points: readonly Vec3[]): { plane: Plane; unevenMm: number; widthMm: number } {
  const c: Vec3 = [0, 0, 0];
  for (const q of points) for (let k = 0; k < 3; k++) c[k]! += q[k]! / points.length;
  const s = [0, 0, 0, 0, 0, 0];
  for (const q of points) {
    const dx = q[0] - c[0], dy = q[1] - c[1], dz = q[2] - c[2];
    s[0]! += dx * dx; s[1]! += dx * dy; s[2]! += dx * dz; s[3]! += dy * dy; s[4]! += dy * dz; s[5]! += dz * dz;
  }
  const normal = thinnest(s);
  let unevenMm = 0, widthMm = 0;
  for (const q of points) {
    unevenMm = Math.max(unevenMm, Math.abs(dot([q[0] - c[0], q[1] - c[1], q[2] - c[2]], normal)));
    widthMm = Math.max(widthMm, 2 * Math.hypot(q[0] - c[0], q[1] - c[1], q[2] - c[2]));
  }
  return { plane: { normal, point: c }, unevenMm, widthMm };
}
