/**
 * A seam drawn by hand, dot by dot, as in a drawing program: each dot is joined to the next along the skin of the part, the shortest way,
 * or along a groove of the model when that is near (a hem, a crease under a jaw), so that the cut hides in a line the model already has.
 * The line is then made smooth, staying on the skin, with the dots where they were put. A closed loop that lies near one plane is cut flat
 * along that plane; the part then stands on its cut face.
 */
import type { Plane } from './cut';
import { thinnest } from './limbs';
import { straightOver } from './straight';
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
  /**
   * Where the line turns by this much or more at a dot, degrees, the dot stays a corner; it is smooth between corners and through every
   * other dot. 0: the line as it was before 2026-12-22, for a cut kept then: it follows the edges of the triangles more nearly, so what
   * is left of a corner depends on how they lie.
   */
  cornerDeg: number;
  /** The way between two dots is looked for towards the second first, not all round: as short, and sooner found. Not for cuts that are kept and made again: of two ways as short it may be the other. */
  towards?: boolean;
}

export const SEAM_SIZES: SeamSizes = { stepMm: 1, rounds: 12, groove: 0.8, grooveDeg: 40, flatMm: 1.5, flatShare: 0.06, snapMm: 3, cornerDeg: 55 };

export interface Seam {
  /** The smooth line, on the skin, in order; a closed one does not repeat its first point. */
  points: Vec3[];
  closed: boolean;
  /** Which of `points` are corners: dots where the line turns by `cornerDeg` or more. */
  corners: number[];
  lengthMm: number;
  /** A closed loop: the plane it lies nearest to, through its middle, and how far it lies from it at most, mm. */
  plane: Plane | null;
  unevenMm: number;
  /** A closed loop that lies near enough to its plane to be cut flat along it. */
  flat: boolean;
}

/** Where a ray from the eye first meets the part, or null. `front`: only where it goes into the part, as the view shows it that begins inside of something: not where it comes out of that. */
export function hitOn(tree: TriTree, from: Vec3, way: Vec3, front = false): Vec3 | null {
  let near = Infinity;
  tree.ray(from, way, (_, s, out) => { if (s < near && !(front && out > 0)) near = s; });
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
  /** For each side of each triangle, the triangle beyond it, and for each point one triangle that has it (`SkinSides`). */
  beyond: Int32Array;
  has: Int32Array;
  tree: TriTree;
  /** For each triangle, the triangle of the part it is. */
  source: Int32Array;
}

export function seamSkin(mesh: TriMesh, sizes: SeamSizes = SEAM_SIZES): SeamSkin {
  const { positions: p, indices: x, source } = connect(mesh), count = p.length / 3, tris = x.length / 3;
  const normal = new Float64Array(3 * tris), mid = new Float64Array(3 * tris);
  for (let t = 0; t < tris; t++) {
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!;
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1;
    normal[3 * t] = nx / l; normal[3 * t + 1] = ny / l; normal[3 * t + 2] = nz / l;
    for (let k = 0; k < 3; k++) mid[3 * t + k] = (p[a + k]! + p[b + k]! + p[c + k]!) / 3;
  }
  // The two triangles at each edge: how much of a groove they make there. The edges are numbered as they are first met, and found again in `slots`.
  const bits = Math.ceil(Math.log2(Math.max(2, 6 * tris))), mask = 2 ** bits - 1, slots = new Int32Array(mask + 1).fill(-1), low = new Int32Array(3 * tris), high = new Int32Array(3 * tris), times = new Uint8Array(3 * tris), one = new Int32Array(3 * tris), two = new Int32Array(3 * tris);
  let edges = 0;
  for (let i = 0; i < 3 * tris; i++) {
    const v = x[i]!, o = x[i % 3 === 2 ? i - 2 : i + 1]!, a = v < o ? v : o, b = v < o ? o : v;
    let h = (Math.imul(a, 0x9e3779b1) ^ Math.imul(b, 0x85ebca6b)) >>> 0;
    for (h = (h ^ (h >>> 15)) & mask; slots[h]! >= 0 && (low[slots[h]!] !== a || high[slots[h]!] !== b);) h = (h + 1) & mask;
    let e = slots[h]!;
    if (e < 0) { slots[h] = e = edges++; low[e] = a; high[e] = b; one[e] = i; } else if (times[e] === 1) two[e] = i;
    if (times[e]! < 3) times[e]!++;
  }
  const next: number[][] = Array.from({ length: count }, () => []), cost: number[][] = Array.from({ length: count }, () => []), full = Math.cos((sizes.grooveDeg * Math.PI) / 180), deep = new Float32Array(count), beyond = new Int32Array(3 * tris).fill(-1), has = new Int32Array(count).fill(-1);
  for (let i = 0; i < 3 * tris; i++) has[x[i]!] = Math.floor(i / 3);
  for (let e = 0; e < edges; e++) {
    const a = low[e]!, b = high[e]!;
    let pull = 0;
    if (times[e] === 2) {
      const i = one[e]!, j = two[e]!, s = Math.floor(i / 3), t = Math.floor(j / 3);
      // Only where the two run opposite ways along it: beside a triangle that is turned over, a walk round a corner would never end.
      if (s !== t && x[i] !== x[j]) [beyond[i], beyond[j]] = [t, s];
      const bend = normal[3 * s]! * normal[3 * t]! + normal[3 * s + 1]! * normal[3 * t + 1]! + normal[3 * s + 2]! * normal[3 * t + 2]!;
      // In a groove the other triangle lies on the side the first one faces.
      const hollow = normal[3 * s]! * (mid[3 * t]! - mid[3 * s]!) + normal[3 * s + 1]! * (mid[3 * t + 1]! - mid[3 * s + 1]!) + normal[3 * s + 2]! * (mid[3 * t + 2]! - mid[3 * s + 2]!) > 0;
      if (hollow) pull = Math.min(1, (1 - bend) / (1 - full));
    }
    next[a]!.push(b); next[b]!.push(a);
    deep[a] = Math.max(deep[a]!, pull); deep[b] = Math.max(deep[b]!, pull);
    const f = 1 - sizes.groove * pull;
    cost[a]!.push(f); cost[b]!.push(f);
  }
  return { positions: p, indices: x, next, cost, deep, beyond, has, tree: new TriTree(p, x), source };
}

/** A dot near a groove moves into it: the corner within `mm` that lies deepest in one, the nearest of those. */
function intoGroove(skin: SeamSkin, dot: Placed, mm: number): Placed {
  const { positions: p, next, deep } = skin, far = (v: number): number => Math.hypot(p[3 * v]! - dot.at[0], p[3 * v + 1]! - dot.at[1], p[3 * v + 2]! - dot.at[2]);
  const seen = new Set([dot.corner]), list = [dot.corner];
  let best = -1, bestDeep = 0.5, bestFar = Infinity;
  for (let i = 0; i < list.length; i++) {
    const v = list[i]!, d = far(v);
    if (deep[v]! > bestDeep + 0.05 || (deep[v]! >= bestDeep - 0.05 && best >= 0 && d < bestFar)) [best, bestDeep, bestFar] = [v, Math.max(bestDeep, deep[v]!), d];
    for (const o of next[v]!) if (!seen.has(o) && far(o) <= mm) { seen.add(o); list.push(o); }
  }
  return best < 0 ? dot : { at: [p[3 * best]!, p[3 * best + 1]!, p[3 * best + 2]!], corner: best, triangle: skin.has[best]! };
}

/** A place on the skin: the triangle it lies on, and the corner of it that is nearest. */
interface Placed { at: Vec3; corner: number; triangle: number }

/** The point of the skin nearest to `q`, the triangle it lies on, and the corner of that triangle nearest to it. */
export function onSkin(skin: SeamSkin, q: Vec3): Placed {
  const t = skin.tree.nearestTriangle(q[0], q[1], q[2]), { positions: p, indices: x } = skin;
  if (t < 0) return { at: q, corner: 0, triangle: -1 };
  const at = nearestOnTriangle(p, 3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!, q);
  let corner = x[3 * t]!, least = Infinity;
  for (let k = 0; k < 3; k++) {
    const v = x[3 * t + k]!, d = (p[3 * v]! - at[0]) ** 2 + (p[3 * v + 1]! - at[1]) ** 2 + (p[3 * v + 2]! - at[2]) ** 2;
    if (d < least) [corner, least] = [v, d];
  }
  return { at, corner, triangle: t };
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
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const plus = (a: Vec3, f: number, b: Vec3): Vec3 => [a[0] + f * b[0], a[1] + f * b[1], a[2] + f * b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const apart = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** Of length 1; nothing stays nothing. */
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a); return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0]; };

/** What a walk over a skin writes down for its points; as new after each, without filling all of it again: on a dense model that took longer than a short walk. */
const walks = new WeakMap<SeamSkin, { spent: Float64Array; back: Int32Array; touched: number[] }>();
function walkOf(skin: SeamSkin): { spent: Float64Array; back: Int32Array; touched: number[] } {
  let w = walks.get(skin);
  if (!w) { const n = skin.positions.length / 3; walks.set(skin, (w = { spent: new Float64Array(n).fill(Infinity), back: new Int32Array(n).fill(-1), touched: [] })); }
  for (const v of w.touched) { w.spent[v] = Infinity; w.back[v] = -1; }
  w.touched.length = 0;
  return w;
}

/** What a way costs more for each mm it lies beside the straight line, as a share, and for how many mm at most: only between ways as long as each other it makes a difference. */
const ASIDE_COST = 1e-6, ASIDE_MM = 5;
/**
 * The cheapest way over the skin from one corner to another: the corners on the way, both ends included. With `ends` the way is between
 * two places instead: from any corner of the triangle of the one to any corner of the triangle of the other, whichever is shortest; without a corner where no way goes over the skin.
 */
function wayBetween(skin: SeamSkin, from: number, to: number, ends?: readonly [Placed, Placed], /** What a mm costs at least, to look towards the end first instead of all round; 0: as before, all round. */ towards = 0): number[] {
  const { positions: p, next, cost } = skin, { spent, back, touched } = walkOf(skin);
  const heap: [number, number][] = [[0, from]];
  const aim = ends?.[1].at, left = (v: number): number => (aim && towards > 0 ? towards * Math.hypot(p[3 * v]! - aim[0], p[3 * v + 1]! - aim[1], p[3 * v + 2]! - aim[2]) : 0);
  // Of many ways that are as good as equally long the one beside the straight line, so that it need not be pulled over all the skin between the two afterwards.
  const side: Vec3 = ends && towards > 0 ? unit(cross(sub(ends[1].at, ends[0].at), plus(faceOf(skin, ends[0].triangle), 1, faceOf(skin, ends[1].triangle)))) : [0, 0, 0], beside = side.some((c) => c) ? dot(side, ends![0].at) : null;
  const reach = (v: number, d: number): void => { if (spent[v] === Infinity) touched.push(v); spent[v] = d; };
  reach(from, 0);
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
  const last = new Map<number, number>();
  let least = Infinity;
  if (ends) {
    const cornersOf = ({ at, triangle: t }: Placed): [number, number][] => [0, 1, 2].map((k) => { const v = skin.indices[3 * t + k]!; return [v, Math.hypot(p[3 * v]! - at[0], p[3 * v + 1]! - at[1], p[3 * v + 2]! - at[2])]; });
    [heap.length, spent[from]] = [0, Infinity];
    for (const [v, d] of cornersOf(ends[0])) { reach(v, d); push([d + left(v), v]); }
    for (const [v, d] of cornersOf(ends[1])) last.set(v, d);
  }
  while (heap.length) {
    const [f, v] = pop(), rest = left(v), d = rest ? spent[v]! : f;
    if (f >= least) break;
    if (ends) { const l = last.get(v); if (l !== undefined && d + l < least) [least, to] = [d + l, v]; }
    else if (v === to) break;
    if (f > spent[v]! + rest) continue;
    const ns = next[v]!, cs = cost[v]!;
    for (let i = 0; i < ns.length; i++) {
      const o = ns[i]!, l = Math.hypot(p[3 * o]! - p[3 * v]!, p[3 * o + 1]! - p[3 * v + 1]!, p[3 * o + 2]! - p[3 * v + 2]!), e = d + (beside === null ? l * cs[i]! : l * cs[i]! * (1 + ASIDE_COST * Math.min(ASIDE_MM, Math.abs(p[3 * o]! * side[0] + p[3 * o + 1]! * side[1] + p[3 * o + 2]! * side[2] - beside))));
      if (e < spent[o]!) {
        reach(o, e);
        back[o] = v;
        push([e + left(o), o]);
      }
    }
  }
  if (ends && least === Infinity) return [];
  if (!ends && from !== to && back[to]! < 0) return [from, to];
  const way = [to];
  while (ends ? back[way[way.length - 1]!]! >= 0 : way[way.length - 1] !== from) way.push(back[way[way.length - 1]!]!);
  return way.reverse();
}

/** Which way the skin faces on a triangle. */
function faceOf({ positions: p, indices: x }: SeamSkin, t: number): Vec3 {
  if (t < 0) return [0, 0, 0];
  const at = (k: number): Vec3 => { const o = 3 * x[3 * t + k]!; return [p[o]!, p[o + 1]!, p[o + 2]!]; }, a = at(0);
  return unit(cross(sub(at(1), a), sub(at(2), a)));
}

const lengthOf = (line: readonly Vec3[]): number => line.reduce((s, q, i) => (i ? s + apart(q, line[i - 1]!) : 0), 0);

/** A line in `steps` even steps, both ends kept. */
function inSteps(line: readonly Vec3[], steps: number): Vec3[] {
  const at = [0];
  for (let i = 1; i < line.length; i++) at.push(at[i - 1]! + apart(line[i]!, line[i - 1]!));
  const all = at[at.length - 1]!, out: Vec3[] = [line[0]!];
  for (let k = 1, i = 1; k < steps; k++) {
    const s = (k * all) / steps;
    while (i < line.length - 1 && at[i]! < s) i++;
    out.push(plus(line[i - 1]!, (s - at[i - 1]!) / (at[i]! - at[i - 1]! || 1), sub(line[i]!, line[i - 1]!)));
  }
  out.push(line[line.length - 1]!);
  return out;
}

/** A step of the line cuts off no more than this of a rim or an edge it goes over, mm. */
const CUT_OFF_MM = 0.1;
/** A line in even steps, and with the points between two steps where it goes further from the straight way between them than `CUT_OFF_MM`: the top of a thin rim is not cut off. */
function overRims(line: readonly Vec3[], stepMm: number): Vec3[] {
  const at = [0];
  for (let i = 1; i < line.length; i++) at.push(at[i - 1]! + apart(line[i]!, line[i - 1]!));
  const all = at[at.length - 1]!, steps = Math.max(1, Math.round(all / stepMm)), even = inSteps(line, steps), out: Vec3[] = [even[0]!];
  /** The furthest of the points between, and those further than allowed on either side of it. */
  const add = (a: Vec3, b: Vec3, from: number, to: number): void => {
    const d = sub(b, a), dd = dot(d, d) || 1;
    let far = CUT_OFF_MM, best = -1;
    for (let i = from; i < to; i++) { const w = sub(line[i]!, a), f = Math.max(0, Math.min(1, dot(w, d) / dd)), l = apart(w, [f * d[0], f * d[1], f * d[2]]); if (l > far) [far, best] = [l, i]; }
    if (best < 0) return;
    add(a, line[best]!, from, best);
    out.push(line[best]!);
    add(line[best]!, b, best + 1, to);
  };
  for (let k = 1, i = 1; k <= steps; k++) {
    const from = i;
    while (i < line.length - 1 && at[i]! < (k * all) / steps) i++;
    add(even[k - 1]!, even[k]!, from, i);
    out.push(even[k]!);
  }
  return out;
}

/** An edge draws the path as a groove, and is kept to, when it is at least this much of one, 0 to 1; and only over `HELD_MM` or more, not where the line goes across a groove. */
const HELD = 0.25, HELD_MM = 3;
/** Which way a line leaves a dot is read over this far, mm. */
const AIM_MM = 2;

/** Dots nearer to each other than this lie at one place, mm. */
const SAME_MM = 1e-3;
interface Leg { line: Vec3[]; free: boolean }
/** The lines between two dots that were found before, by where the two lie: for one skin and one set of sizes. */
export type KnownLegs = Map<string, Leg>;
/** The line from one dot to the next: where it follows no groove, straight over the skin; along a groove, its corners in even steps. `free`: no part of it is held to a groove. */
function legOf(skin: SeamSkin, a: Placed, b: Placed, sizes: SeamSizes): Leg {
  const { positions: p, next, cost, has } = skin;
  /** The two dots and the corners between them; a dot that lies at a corner is that corner. `v`: which corner, or -1. */
  const nodes = wayBetween(skin, a.corner, b.corner, [a, b], sizes.towards ? 1 - sizes.groove : 0).map((v) => ({ at: [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!] as Vec3, v, triangle: has[v]! }));
  if (nodes.length && apart(nodes[0]!.at, a.at) <= SAME_MM) nodes[0] = { ...a, v: nodes[0]!.v };
  else nodes.unshift({ ...a, v: -1 });
  if (nodes.length > 1 && apart(nodes[nodes.length - 1]!.at, b.at) <= SAME_MM) nodes[nodes.length - 1] = { ...b, v: nodes[nodes.length - 1]!.v };
  else nodes.push({ ...b, v: -1 });
  const line: Vec3[] = [a.at], lastNode = nodes.length - 1;
  let free = true, from = 0;
  /** The stretch up to node `to`, kept to its groove or pulled straight. */
  const take = (to: number, groove: boolean): void => {
    if (to <= from) return;
    const part = nodes.slice(from, to + 1), tight = groove ? null : straightOver(skin, part[0]!, part[part.length - 1]!, part.filter((q) => q.v >= 0).map((q) => q.v)), along = tight ?? part.map((q) => q.at);
    if (!tight) free = false;
    line.push(...(tight ? overRims(along, sizes.stepMm) : inSteps(along, Math.max(1, Math.round(lengthOf(along) / sizes.stepMm)))).slice(1));
    from = to;
  };
  const most = 1 - sizes.groove * HELD, held = nodes.slice(1).map(({ v }, i) => { const u = nodes[i]!.v, k = u >= 0 && v >= 0 ? next[u]!.indexOf(v) : -1; return sizes.groove > 0 && k >= 0 && cost[u]![k]! <= most; });
  for (let i = 0; i < held.length;) {
    let j = i;
    while (j < held.length && held[j]) j++;
    if (j > i && lengthOf(nodes.slice(i, j + 1).map((q) => q.at)) >= HELD_MM) { take(i, false); take(j, true); }
    i = Math.max(j, i + 1);
  }
  take(lastNode, false);
  return { line, free };
}

/** Which way a line sets out, over the first `AIM_MM` of it, and which way the skin faces there. */
function setsOut(skin: SeamSkin, line: readonly Vec3[]): { way: Vec3; face: Vec3 } {
  let i = 1, far = apart(line[0]!, line[1]!);
  while (i < line.length - 1 && far < AIM_MM) { i++; far += apart(line[i]!, line[i - 1]!); }
  return { way: sub(line[i]!, line[0]!), face: faceOf(skin, onSkin(skin, line[1]!).triangle) };
}

/** A step of the finished curve may lie this much further off the skin than one of the straight line, mm: else the curve went through a thin part. */
const OFF_MM = 0.25;

/** The smooth line through placed dots, with its corners: straight over the skin or along grooves from dot to dot, then rounded through the dots that are no corners. */
function lineThrough(skin: SeamSkin, placed: readonly Placed[], shut: boolean, sizes: SeamSizes, known?: KnownLegs): { points: Vec3[]; corners: number[] } {
  const n = placed.length, legs = Array.from({ length: shut ? n : n - 1 }, (_, i) => {
    const a = placed[i]!, b = placed[(i + 1) % n]!, key = known && [...a.at, ...b.at].join();
    let leg = key && known.get(key);
    if (!leg) { leg = legOf(skin, a, b, sizes); if (key) known.set(key, leg); }
    return leg;
  });
  // At each dot: how the line comes in and goes out, flat against the skin there, and which way it goes through the dot when that is no corner.
  const least = Math.cos(((sizes.cornerDeg - 0.05) * Math.PI) / 180), corner = new Uint8Array(n), through: ({ in: Vec3; out: Vec3; to: Vec3 } | null)[] = placed.map(() => null);
  for (let i = shut ? 0 : 1; i < (shut ? n : n - 1); i++) {
    const before = legs[(i - 1 + legs.length) % legs.length]!, after = legs[i]!, b = setsOut(skin, [...before.line].reverse()), a = setsOut(skin, after.line);
    const up = unit(plus(b.face, 1, a.face)), flat = (w: Vec3): Vec3 => unit(plus(w, -dot(w, up), up)), out = flat(a.way), into = flat(b.way.map((c) => -c) as Vec3);
    if (!dot(out, out) || !dot(into, into)) continue;
    if (dot(into, out) <= least) corner[i] = 1;
    // Beside a leg along a groove the other one gives way.
    else if (before.free || after.free) through[i] = { in: into, out, to: !before.free ? into : !after.free ? out : unit(plus(into, 1, out)) };
  }
  const points: Vec3[] = [], corners: number[] = [];
  legs.forEach(({ line, free }, i) => {
    const m = line.length - 1, j = (i + 1) % n, start = through[i], end = through[j];
    if (corner[i]) corners.push(points.length);
    points.push(line[0]!);
    if (!free) {
      // Along a groove: smooth, then back onto the skin, each round.
      let now = line;
      for (let r = 0; r < sizes.rounds; r++) now = now.map((q, k) => (k && k < m ? onSkin(skin, plus(q, 0.5, sub(plus(now[k - 1]!, 0.5, sub(now[k + 1]!, now[k - 1]!)), q))).at : q));
      points.push(...now.slice(1, m));
      return;
    }
    // A curve that leaves and reaches each dot the way the line goes through it, told by how far it lies beside the straight line.
    const long = lengthOf(line);
    /** How far the way through a dot differs from the way the straight line has there: along it, and to its left as seen from outside. */
    const lean = (t: typeof start, from: Vec3 | undefined, near: Vec3): [number, number] => (t && from ? [dot(t.to, from) - 1, dot(cross(from, t.to), faceOf(skin, onSkin(skin, near).triangle))] : [0, 0]);
    const [a0, s0] = lean(start, start?.out, line[Math.min(1, m)]!), [a1, s1] = lean(end, end?.in, line[Math.max(0, m - 1)]!);
    const curve = [line[0]!];
    for (let k = 1, past = 0; k < m; k++) {
      past += apart(line[k]!, line[k - 1]!);
      if (!start && !end) { curve.push(line[k]!); continue; }
      const s = past / long, w0 = long * s * (1 - s) ** 2, w1 = -long * s * s * (1 - s), on = unit(sub(line[k + 1]!, line[k - 1]!)), side = cross(faceOf(skin, onSkin(skin, line[k]!).triangle), on);
      curve.push(onSkin(skin, plus(plus(line[k]!, w0 * a0 + w1 * a1, on), w0 * s0 + w1 * s1, side)).at);
    }
    curve.push(line[m]!);
    const off = (q: readonly Vec3[], k: number): number => { const mid = plus(q[k]!, 0.5, sub(q[k + 1]!, q[k]!)); return apart(mid, onSkin(skin, mid).at); };
    points.push(...((start || end) && curve.some((_, k) => k < m && off(curve, k) > off(line, k) + OFF_MM) ? line : curve).slice(1, m));
  });
  if (!shut) points.push(placed[n - 1]!.at);
  return { points, corners };
}

/**
 * The seam through the dots, in order: along the skin from each to the next (and from the last back to the first when `closed`), then
 * smooth, but for the corners. The dots stay where they are. `known`: kept from one call to the next, so that only what is new is looked for.
 */
export function seamThrough(skin: SeamSkin, dots: readonly Vec3[], closed: boolean, sizes: SeamSizes = SEAM_SIZES, known?: KnownLegs): Seam {
  const placed = dots.map((d) => (sizes.snapMm > 0 && sizes.groove > 0 ? intoGroove(skin, onSkin(skin, d), sizes.snapMm) : onSkin(skin, d))), p = skin.positions;
  if (placed.length < 2) return { points: placed.map((d) => d.at), closed: false, corners: [], lengthMm: 0, plane: null, unevenMm: 0, flat: false };
  if (sizes.cornerDeg > 0 && sizes.rounds > 0) {
    // Dots at one place count once: between them the line goes nowhere, and would have no direction there. A loop needs three places.
    const once = placed.filter((d, i) => (i + 1 < placed.length ? apart(d.at, placed[i + 1]!.at) > SAME_MM : !closed || apart(d.at, placed[0]!.at) > SAME_MM)), shut = closed && once.length > 2;
    if (once.length < 2) return { points: [placed[0]!.at], closed: false, corners: [], lengthMm: 0, plane: null, unevenMm: 0, flat: false };
    return seamOf(lineThrough(skin, once, shut, sizes, known), shut, sizes);
  }
  // As it was before 2026-12-22, to the last digit: cuts kept then are made again with it. The rough line: corners of the skin between the dots; each dot is fixed.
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
  return seamOf({ points, corners: [] }, shut, sizes);
}

/** A closed line that was found some other way, on the skin, with what is told about a seam. */
export const closedSeam = (points: Vec3[], sizes: SeamSizes = SEAM_SIZES): Seam => seamOf({ points, corners: [] }, true, sizes);

/** A line with what is told about it: its length and, of a closed one, whether it lies flat. */
function seamOf({ points, corners }: { points: Vec3[]; corners: number[] }, shut: boolean, sizes: SeamSizes): Seam {
  const m = points.length;
  let lengthMm = 0;
  for (let i = 0; i < (shut ? m : m - 1); i++) {
    const a = points[i]!, b = points[(i + 1) % m]!;
    lengthMm += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  }
  if (!shut) return { points, closed: false, corners, lengthMm, plane: null, unevenMm: 0, flat: false };
  const { plane, unevenMm, widthMm } = sizes.cornerDeg > 0 ? planeRound(points) : planeOf(points);
  return { points, closed: true, corners, lengthMm, plane, unevenMm, flat: unevenMm <= Math.max(sizes.flatMm, sizes.flatShare * widthMm) };
}

/** The plane of a loop that goes round next to nothing is told by where its points lie: less than this share of its width squared. */
const LEAST_ROUND = 0.01;
/**
 * The plane across what a loop goes round: the one it lies nearest to, unless that lies along it. A loop drawn like an arch over a thin
 * ear lies nearest to the plane of the ear itself, and a cut along that would slice the ear; it goes round the ear, across it.
 */
function planeRound(points: readonly Vec3[]): ReturnType<typeof planeOf> {
  const near = planeOf(points), c = near.plane.point;
  let area: Vec3 = [0, 0, 0];
  points.forEach((q, i) => { area = plus(area, 0.5, cross(sub(q, c), sub(points[(i + 1) % points.length]!, c))); });
  const way = unit(area);
  if (Math.hypot(...area) < LEAST_ROUND * near.widthMm ** 2 || Math.abs(dot(way, near.plane.normal)) >= Math.SQRT1_2) return near;
  return { plane: { normal: way, point: c }, unevenMm: Math.max(...points.map((q) => Math.abs(dot(sub(q, c), way)))), widthMm: near.widthMm };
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
