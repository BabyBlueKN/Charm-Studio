/**
 * Finding what sticks out of a figure by its shape alone: arms, legs, head, tail, ears. No crease and no change of colour is needed, so a
 * thigh that runs smoothly into the body is found too. For every point of the skin the average way over the skin to the rest is measured:
 * it is short in the middle of the body and long at every tip. Going down from the tips, what sticks out grows until it meets something
 * else that sticks out: there it joins the body. The joint is a plane there, turned and moved a little into the groove where limb and body
 * meet when there is a clear one, so that the cut is flat (it can lie on the plate) and shows least.
 * The shape is read from a lighter copy; the result is given in triangles of the model itself, with the plane to cut along.
 */
import type { Plane } from './cut';
import { triangleArea } from './topology';
import type { TriMesh, Vec3 } from './types';

export type LimbKind = 'arm' | 'leg' | 'head' | 'tail' | 'ear' | 'other';

export interface Limb {
  /**
   * 1 for each triangle of the model on the limb's side of the joint: one piece with one edge, which follows the plane to within a
   * triangle. Whole triangles cannot do better; for a clean edge cut along `plane`, at the place nearest to its point.
   */
  triangles: Uint8Array;
  /** The joint: the normal (length 1) points out toward the tip, the point is the middle of the cut face. */
  plane: Plane;
  tip: Vec3;
  /** How far around the joint is, and the area of the cut face there: mm, mm2. */
  neckMm: number;
  neckMm2: number;
  /** Skin of the limb, mm2. */
  areaMm2: number;
  /** How clearly it stands out, 0 to 1: 0.5 when the model is twice as far around behind the joint as at it, 0.8 at five times. */
  clarity: number;
  /**
   * By where it sits on the figure, z up, in the figure's own frame (`front`): 'leg' low, 'arm' at the sides, 'head' on top, 'tail' at
   * the back, 'ear' on a head.
   */
  kind: LimbKind;
  /** Number of the limb this one is a part of (an ear of a head), or -1. */
  within: number;
  /** The way the figure faces (length 1, z = 0), as given or found; the same for every limb of one figure. Name sides with `sideOf`. */
  front: Vec3;
  /** The middle of the body: of the skin that no limb has. The same for every limb of one figure. */
  centre: Vec3;
}

/** What `findLimbs` takes besides the sizes. */
export interface LimbFrame {
  /**
   * The way the figure faces: any way in the ground plane (z is up; a z part is dropped, the rest made length 1). Without it the front is
   * found from the shape (see `frontOf`).
   */
  front?: Vec3;
}

/** The figure's own left, z up, for one that faces `front`: up × front. Facing -y it is +x. */
const leftOf = (front: Vec3): Vec3 => [-front[1], front[0], 0];

/** Which side of a figure that faces `front` (z up) `tip` is on, seen by the figure itself: facing -y, +x is its left. */
export function sideOf(tip: Vec3, centre: Vec3, front: Vec3): 'Left' | 'Right' {
  const l = leftOf(front);
  return (tip[0] - centre[0]) * l[0] + (tip[1] - centre[1]) * l[1] > 0 ? 'Left' : 'Right';
}

export interface LimbSizes {
  /** Points of the lighter copy the shape is read from. */
  points: number;
  /** Places the ways over the skin are measured from. */
  samples: number;
  /** A limb is at least this long, as a share of the size of the model (the root of its skin area). Less is a finger or a claw. */
  leastLength: number;
  /** A limb has at most this share of the skin. */
  mostShare: number;
  /** Behind the joint the model is at least this many times as far around as at the joint. */
  leastGrowth: number;
  /** What has limbs of its own (a head with ears) is a limb when they are at most this share of it, and it needs `moreGrowth` times that growth. */
  mostInner: number;
  moreGrowth: number;
  /**
   * A limb this many times as far around at its end as it usually is, with the model behind it less than `flareGrowth` times as far
   * around as that, has taken some of the body along: it ends where it is `flareTo` times its usual.
   */
  flare: number;
  flareGrowth: number;
  flareTo: number;
  /** Wider than long: the cut face is more than this share of the skin of the limb. Half a ball has 0.5. Such a thing is no limb. */
  stubby: number;
  /** How far past the joint the flat cut may take skin of the body, as a share of the limb. More means the plane does not divide them. */
  mostSpill: number;
  /** The plane is tried from a little behind the joint toward the tip, in steps of this share of the joint's radius, up to `tries` of them. */
  step: number;
  tries: number;
  /** Then it is turned by these angles (degrees) and moved by up to the radius in steps of `moves` of it, to follow a groove in the skin... */
  turns: readonly number[];
  moves: number;
  /** ...in small steps (`finer`, shares of those) around the best `starts`. The skin has to be this much more hollow there (times the radius)... */
  starts: number;
  finer: readonly number[];
  gain: number;
  /** ...and so much more again to make up for the largest turn or move... */
  stay: number;
  /** ...or for a plane that only grazes the skin along all of its line. */
  graze: number;
  /** Farther from the joint than this many radii, a limb that comes back through the plane goes on. */
  clear: number;
  /** There the limb and its cut may be at most this many times as large as before, the limb at least `leastLess` of it, and the cut face at least this round (1 is a circle). */
  mostMore: number;
  leastLess: number;
  round: number;
  /** How far behind the joint the model is looked at for being wider, as shares of the joint's radius. */
  behind: readonly number[];
  /**
   * A leg at least `around` of the figure's height around at the joint, which at some level, `levels` of them are looked at, stands in two: `side` of its skin there in pieces wholly
   * on the left and as much in pieces wholly on the right. That is both legs with the lower body, no limb. One thick stem is one.
   */
  bothLegs: { side: number; around: number; levels: number };
}

export const LIMB_SIZES: LimbSizes = { points: 30000, samples: 32, leastLength: 0.06, mostShare: 0.45, leastGrowth: 1.5, mostInner: 0.35, moreGrowth: 1.4, flare: 2, flareGrowth: 2.5, flareTo: 1.3, stubby: 0.45, mostSpill: 0.3, step: 0.2, tries: 8, turns: [15, 30, 45], moves: 0.2, starts: 3, finer: [0.35, 0.15], gain: 0.6, stay: 0.2, graze: 6, clear: 2, mostMore: 2, leastLess: 0.9, round: 0.5, behind: [0.5, 1, 1.5], bothLegs: { side: 0.3, around: 0.5, levels: 8 } };

/** The lighter copy: points near each other on the skin are one, joined to their neighbours. */
interface Copy {
  count: number;
  /** x, y, z and skin area of each point. */
  at: Float64Array;
  area: Float64Array;
  /** Neighbours of point i: `to` and `far` (mm) from start[i] to start[i + 1]. */
  start: Int32Array;
  to: Int32Array;
  far: Float32Array;
  /** Point of the copy for each point of the model, and a triangle of the model at each point of the copy. */
  of: Int32Array;
  triangle: Int32Array;
  /** Which way the skin faces at each point: x, y, z, length 1. */
  facing: Float64Array;
  /** Skin of the whole model, mm2. */
  skin: number;
}

function lighter({ positions: p, indices: x }: TriMesh, points: number): Copy {
  const n = p.length / 3, low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) {
    low[i % 3] = Math.min(low[i % 3]!, p[i]!);
    high[i % 3] = Math.max(high[i % 3]!, p[i]!);
  }
  const share = new Float64Array(n);
  let skin = 0;
  for (let t = 0; t < x.length; t += 3) {
    const a = 3 * x[t]!, b = 3 * x[t + 1]!, c = 3 * x[t + 2]!;
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    const s = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 6;
    skin += 3 * s;
    share[a / 3]! += s;
    share[b / 3]! += s;
    share[c / 3]! += s;
  }
  // Points in one box of a grid become one, but only when the skin joins them inside the box: two sides of a thin gap stay apart.
  const box = Math.max(Math.sqrt(skin / points), 1e-9), wide = Math.floor((high[0]! - low[0]!) / box) + 1, deep = Math.floor((high[1]! - low[1]!) / box) + 1;
  const cell = new Float64Array(n), group = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    cell[i] = Math.floor((p[3 * i]! - low[0]!) / box) + wide * (Math.floor((p[3 * i + 1]! - low[1]!) / box) + deep * Math.floor((p[3 * i + 2]! - low[2]!) / box));
    group[i] = i;
  }
  const root = (i: number): number => {
    while (group[i] !== i) i = group[i] = group[group[i]!]!;
    return i;
  };
  for (let h = 0; h < x.length; h++) {
    const a = x[h]!, b = x[h % 3 === 2 ? h - 2 : h + 1]!;
    if (a < b && cell[a] === cell[b]) group[root(a)] = root(b);
  }
  const of = new Int32Array(n).fill(-1);
  let count = 0;
  for (let i = 0; i < n; i++) {
    const r = root(i);
    if (of[r]! < 0) of[r] = count++;
    of[i] = of[r]!;
  }
  const at = new Float64Array(3 * count), area = new Float64Array(count), triangle = new Int32Array(count).fill(-1);
  for (let i = 0; i < n; i++) {
    const c = of[i]!, s = share[i]!;
    area[c]! += s;
    for (let k = 0; k < 3; k++) at[3 * c + k]! += s * p[3 * i + k]!;
  }
  for (let c = 0; c < count; c++) for (let k = 0; k < 3; k++) at[3 * c + k] = area[c]! > 0 ? at[3 * c + k]! / area[c]! : 0;
  // The edges between them, each once.
  let pairs = new Float64Array(x.length), m = 0;
  for (let h = 0; h < x.length; h++) {
    const a = of[x[h]!]!, b = of[x[h % 3 === 2 ? h - 2 : h + 1]!]!;
    triangle[a] = (h / 3) | 0;
    if (a !== b) pairs[m++] = Math.min(a, b) * count + Math.max(a, b);
  }
  pairs = pairs.subarray(0, m).sort();
  const start = new Int32Array(count + 1);
  let unique = 0;
  for (let i = 0; i < m; i++) {
    if (i && pairs[i] === pairs[i - 1]) continue;
    pairs[unique++] = pairs[i]!;
    const a = Math.floor(pairs[i]! / count), b = pairs[i]! - a * count;
    start[a + 1]!++;
    start[b + 1]!++;
  }
  for (let c = 0; c < count; c++) start[c + 1]! += start[c]!;
  const to = new Int32Array(2 * unique), far = new Float32Array(2 * unique), fill = start.slice(0, count);
  for (let i = 0; i < unique; i++) {
    const a = Math.floor(pairs[i]! / count), b = pairs[i]! - a * count, l = Math.hypot(at[3 * a]! - at[3 * b]!, at[3 * a + 1]! - at[3 * b + 1]!, at[3 * a + 2]! - at[3 * b + 2]!);
    to[fill[a]!] = b;
    far[fill[a]!++] = l;
    to[fill[b]!] = a;
    far[fill[b]!++] = l;
  }
  const facing = new Float64Array(3 * count);
  for (let t = 0; t < x.length; t += 3) {
    const a = 3 * x[t]!, b = 3 * x[t + 1]!, c = 3 * x[t + 2]!;
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    for (const v of [a, b, c]) {
      const o = 3 * of[v / 3]!;
      facing[o]! += uy * vz - uz * vy;
      facing[o + 1]! += uz * vx - ux * vz;
      facing[o + 2]! += ux * vy - uy * vx;
    }
  }
  for (let c = 0; c < count; c++) {
    const l = Math.hypot(facing[3 * c]!, facing[3 * c + 1]!, facing[3 * c + 2]!) || 1;
    for (let k = 0; k < 3; k++) facing[3 * c + k]! /= l;
  }
  return { count, at, area, start, to, far, of, triangle, facing, skin };
}

/** The way over the skin from one point to every other, mm; Infinity where there is none. */
function waysFrom({ count, start, to, far }: Copy, from: number, keys: Float64Array, values: Int32Array): Float64Array {
  const way = new Float64Array(count).fill(Infinity);
  let size = 0;
  const push = (k: number, v: number): void => {
    let i = size++;
    for (; i > 0; ) {
      const up = (i - 1) >> 1;
      if (keys[up]! <= k) break;
      keys[i] = keys[up]!;
      values[i] = values[up]!;
      i = up;
    }
    keys[i] = k;
    values[i] = v;
  };
  way[from] = 0;
  push(0, from);
  while (size) {
    const k = keys[0]!, v = values[0]!, lastKey = keys[--size]!, lastValue = values[size]!;
    let i = 0;
    for (;;) {
      let child = 2 * i + 1;
      if (child >= size) break;
      if (child + 1 < size && keys[child + 1]! < keys[child]!) child++;
      if (keys[child]! >= lastKey) break;
      keys[i] = keys[child]!;
      values[i] = values[child]!;
      i = child;
    }
    keys[i] = lastKey;
    values[i] = lastValue;
    if (k > way[v]!) continue;
    for (let e = start[v]!; e < start[v + 1]!; e++) {
      const o = to[e]!, d = k + far[e]!;
      if (d < way[o]!) {
        way[o] = d;
        push(d, o);
      }
    }
  }
  return way;
}

/** The triangle across each side of each triangle, -1 for none. As `neighboursOf`, but quick enough for a million triangles. */
function acrossOf(x: Uint32Array): Int32Array {
  let size = 16;
  while (size < x.length) size *= 2;
  const table = new Int32Array(size).fill(-1), out = new Int32Array(x.length).fill(-1);
  for (let h = 0; h < x.length; h++) {
    const a = x[h]!, b = x[h % 3 === 2 ? h - 2 : h + 1]!, lo = Math.min(a, b), hi = Math.max(a, b);
    let k = Math.imul(lo, 0x9e3779b1) ^ Math.imul(hi, 0x85ebca6b);
    k = (k ^ (k >>> 15)) & (size - 1);
    for (;;) {
      const g = table[k]!;
      if (g < 0) {
        table[k] = h;
        break;
      }
      const c = x[g]!, d = x[g % 3 === 2 ? g - 2 : g + 1]!;
      if (c === b && d === a && out[g]! < 0) {
        out[g] = (h / 3) | 0;
        out[h] = (g / 3) | 0;
        break;
      }
      k = (k + 1) & (size - 1);
    }
  }
  return out;
}

/** The direction a cloud of points is thinnest in. `sums`: xx, xy, xz, yy, yz, zz about its middle. */
export function thinnest([xx, xy, xz, yy, yz, zz]: number[]): Vec3 {
  // The largest direction of (trace - C) is the smallest of C.
  const t = xx! + yy! + zz!;
  let best: Vec3 = [0, 0, 1], most = -1;
  for (const first of [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as Vec3[]) {
    let v = first, l = 0;
    for (let i = 0; i < 80; i++) {
      const w: Vec3 = [(t - xx!) * v[0] - xy! * v[1] - xz! * v[2], -xy! * v[0] + (t - yy!) * v[1] - yz! * v[2], -xz! * v[0] - yz! * v[1] + (t - zz!) * v[2]];
      l = Math.hypot(...w);
      if (!(l > 0)) break;
      v = [w[0] / l, w[1] / l, w[2] / l];
    }
    if (l > most) [most, best] = [l, v];
  }
  return best;
}

/** The plane grazes the skin where it is closer than this to lying in it (cosine): a cut there leaves a thin, ragged edge. */
const GRAZE = 0.8;

/** Whether these triangles stand in two at some level: pieces wholly on the left and pieces wholly on the right of `middle`, each with `side` of the skin there. */
function standsInTwo({ positions: p, indices: x }: TriMesh, on: Uint8Array, left: Vec3, middle: number, { side, levels }: LimbSizes['bothLegs']): boolean {
  const list = Array.from(on.keys()).filter((t) => on[t]), at = (h: number): number => p[3 * x[h]! + 2]!, off = (h: number): number => p[3 * x[h]!]! * left[0] + p[3 * x[h]! + 1]! * left[1] - middle;
  const ends = list.map((t) => [Math.min(at(3 * t), at(3 * t + 1), at(3 * t + 2)), Math.max(at(3 * t), at(3 * t + 1), at(3 * t + 2))] as const);
  const low = ends.reduce((a, e) => Math.min(a, e[0]), Infinity), high = ends.reduce((a, e) => Math.max(a, e[1]), -Infinity), group = new Int32Array(p.length / 3);
  const root = (v: number): number => { while (group[v] !== v) v = group[v] = group[group[v]!]!; return v; };
  for (let l = 0; l < levels; l++) {
    // Whole triangles that reach into the level, so that a ring of long ones stays a ring.
    const from = low + (l * (high - low)) / levels, to = low + ((l + 1) * (high - low)) / levels, here = list.filter((_, i) => ends[i]![0] <= to && ends[i]![1] >= from);
    for (const t of here) for (let h = 3 * t; h < 3 * t + 3; h++) group[x[h]!] = x[h]!;
    for (const t of here) { group[root(x[3 * t + 1]!)] = root(x[3 * t]!); group[root(x[3 * t + 2]!)] = root(x[3 * t]!); }
    const pieces = new Map<number, { mm2: number; least: number; most: number }>();
    for (const t of here) {
      const key = root(x[3 * t]!), q = pieces.get(key) ?? { mm2: 0, least: Infinity, most: -Infinity };
      q.mm2 += triangleArea(p, x, t);
      for (let h = 3 * t; h < 3 * t + 3; h++) { q.least = Math.min(q.least, off(h)); q.most = Math.max(q.most, off(h)); }
      pieces.set(key, q);
    }
    let all = 0, one = 0, other = 0;
    for (const q of pieces.values()) { all += q.mm2; if (q.least > 0) one += q.mm2; else if (q.most < 0) other += q.mm2; }
    if (Math.min(one, other) >= side * all) return true;
  }
  return false;
}

interface Found { tip: number; level: number; points: Int32Array; /** Nothing in it was found before. */ leaf: boolean }

/** What a plane cuts off, on the lighter copy. */
interface Cut {
  normal: Vec3;
  point: Vec3;
  /** Skin beyond the plane, and how much of that the limb has by its height. */
  area: number;
  inside: number;
  /** The line it ends at: how long, how hollow the skin is along it (1/mm), and the share of it where the plane only grazes the skin. */
  ring: number;
  hollow: number;
  graze: number;
  /** The cut face, mm2, and its middle. */
  face: number;
  middle: Vec3;
}

/** A limb as the lighter copy sees it. */
interface Rough { tip: number; plane: Plane; growth: number; on: Uint8Array; /** Where it may come back through the plane. */ free: Uint8Array; area: number; middle: Vec3 }

/**
 * The limbs of a figure, clearest first. `mesh` has to be connected (`connect`). A plain ball or blob has none. Limbs can lie in one another
 * (an ear on a head, see `within`); otherwise they share no triangle. Kinds are judged with z up, in the figure's own frame: `front`
 * when given, or else the front found from the shape (`frontOf`).
 */
export function findLimbs(mesh: TriMesh, sizes: Partial<LimbSizes> & LimbFrame = {}): Limb[] {
  const s = { ...LIMB_SIZES, ...sizes }, { positions: p, indices: x } = mesh;
  if (x.length < 12) return [];
  const copy = lighter(mesh, s.points), { count, at, area, start, to, far } = copy;
  const keys = new Float64Array(to.length + count + 1), values = new Int32Array(to.length + count + 1);

  // The largest body: one point of it, then the points farthest from all taken so far.
  let first = 0;
  {
    const seen = new Uint8Array(count);
    let most = 0;
    for (let c = 0; c < count; c++) {
      if (seen[c]) continue;
      const todo = [c];
      let sum = 0;
      seen[c] = 1;
      for (let i = 0; i < todo.length; i++) {
        const v = todo[i]!;
        sum += area[v]!;
        for (let e = start[v]!; e < start[v + 1]!; e++) if (!seen[to[e]!]) { seen[to[e]!] = 1; todo.push(to[e]!); }
      }
      if (sum > most) [most, first] = [sum, c];
    }
  }
  const farthest = (way: Float64Array): number => {
    let best = -1;
    for (let c = 0; c < count; c++) if (Number.isFinite(way[c]!) && (best < 0 || way[c]! > way[best]!)) best = c;
    return best;
  };
  const near = waysFrom(copy, first, keys, values), body = Array.from({ length: count }, (_, c) => c).filter((c) => Number.isFinite(near[c]!));
  const f = new Float64Array(count);
  let next = farthest(near);
  near.fill(Infinity);
  for (let i = 0; i < s.samples; i++) {
    const way = waysFrom(copy, next, keys, values);
    for (const c of body) {
      f[c]! += way[c]! / s.samples;
      if (way[c]! < near[c]!) near[c] = way[c]!;
    }
    next = farthest(near);
  }
  // How fast that changes at each point, per mm: with it a band of skin gives the length of the line through it.
  const slope = new Float64Array(count);
  let whole = 0;
  for (const c of body) {
    whole += area[c]!;
    for (let e = start[c]!; e < start[c + 1]!; e++) if (far[e]! > 0) slope[c] = Math.max(slope[c]!, Math.abs(f[to[e]!]! - f[c]!) / far[e]!);
  }

  // From the tips down: what sticks out grows, and where two that are long enough meet, each of them is a limb that ends there.
  const least = s.leastLength * Math.sqrt(whole), found: Found[] = [];
  {
    const order = body.slice().sort((a, b) => f[b]! - f[a]!), group = new Int32Array(count).fill(-1), tip = new Int32Array(count), head = new Int32Array(count), last = new Int32Array(count), after = new Int32Array(count).fill(-1), had = new Uint8Array(count);
    const root = (i: number): number => {
      while (group[i] !== i) i = group[i] = group[group[i]!]!;
      return i;
    };
    for (const v of order) {
      const met: number[] = [];
      for (let e = start[v]!; e < start[v + 1]!; e++) {
        const o = to[e]!;
        if (group[o]! >= 0 && !met.includes(root(o))) met.push(root(o));
      }
      const long = met.filter((r) => f[tip[r]!]! - f[v]! >= least);
      if (long.length > 1) {
        for (const r of long) {
          const points: number[] = [];
          for (let i = head[r]!; i >= 0; i = after[i]!) points.push(i);
          found.push({ tip: tip[r]!, level: f[v]!, points: Int32Array.from(points), leaf: !had[r] });
          had[r] = 1;
        }
      }
      group[v] = tip[v] = head[v] = last[v] = v;
      for (const r of met) {
        group[r] = v;
        after[last[v]!] = head[r]!;
        last[v] = last[r]!;
        if (f[tip[r]!]! > f[tip[v]!]!) tip[v] = tip[r]!;
        if (had[r]) had[v] = 1;
      }
    }
  }

  // How hollow the skin is at each point, 1/mm: more than 0 in a groove, less on a bulge. Evened out a little.
  let hollow = new Float64Array(count);
  for (const c of body) {
    const d = [0, 0, 0];
    let square = 0;
    for (let e = start[c]!; e < start[c + 1]!; e++) {
      for (let k = 0; k < 3; k++) d[k]! += at[3 * to[e]! + k]! - at[3 * c + k]!;
      square += far[e]! * far[e]!;
    }
    if (square > 0) hollow[c] = (2 * (d[0]! * copy.facing[3 * c]! + d[1]! * copy.facing[3 * c + 1]! + d[2]! * copy.facing[3 * c + 2]!)) / square;
  }
  for (let round = 0; round < 3; round++) {
    const even = new Float64Array(count);
    for (const c of body) {
      let sum = 0;
      for (let e = start[c]!; e < start[c + 1]!; e++) sum += hollow[to[e]!]!;
      even[c] = start[c + 1]! > start[c]! ? (hollow[c]! + sum / (start[c + 1]! - start[c]!)) / 2 : hollow[c]!;
    }
    hollow = even;
  }

  const stamp = new Int32Array(count), reach = new Int32Array(count), other = new Int32Array(count), queue = new Int32Array(count), rim = new Int32Array(count), rimA = new Int32Array(count), rimB = new Int32Array(count);
  let mark = 0;
  // Of the limb at hand: its points have this stamp, and those above `open` are well clear of its joint. `other` has the stamp at the
  // tips of other limbs: a plane that takes one of them along does not divide.
  let mine = 0, open = Infinity;
  // What is clear of the joint is beyond every plane that is tried: it is not gone through each time. `clear` has the stamp there.
  const clear = new Int32Array(count);
  let edge: number[] = [], rest: number[] = [], given = 0;
  const across = (n: Vec3): [Vec3, Vec3] => {
    const a: Vec3 = Math.abs(n[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0], u: Vec3 = [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]], l = Math.hypot(...u);
    u[0] /= l; u[1] /= l; u[2] /= l;
    return [u, [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]]];
  };
  /**
   * What lies beyond a plane and is joined to the tip, and the line it ends at: for the plane through `base`, moved along its normal by
   * each of `fars` (mm, each less than the one before, so toward the body). What one step takes the next has too, so each goes on
   * from the one before. Ends when that is more than `most` mm2 of skin, or has the tip of another limb (`alone`). A bent limb can come
   * back through the plane farther out: there it goes on, as that is not where it is cut.
   */
  const sweep = (tip: number, normal: Vec3, base: Vec3, fars: readonly number[], most: number, alone: boolean, take: (c: Cut, taken: () => Int32Array) => void): void => {
    const [u, w] = across(normal), lift = normal[0] * base[0] + normal[1] * base[1] + normal[2] * base[2];
    const high = (c: number): number => at[3 * c]! * normal[0] + at[3 * c + 1]! * normal[1] + at[3 * c + 2]! * normal[2] - lift;
    mark++;
    let size = 0, done = 0, sum = 0, inside = 0, olds = 0, old = rimA, now = rimB, far = 0;
    // Takes the neighbours of a point that are beyond the plane. 1: some are not; 2: the tip of another limb is.
    const scan = (v: number): number => {
      let last = 0;
      for (let e = start[v]!; e < start[v + 1]!; e++) {
        const o = to[e]!;
        if (reach[o] === mark || clear[o] === mine) continue;
        const out = high(o) > far;
        if (out && alone && other[o] === mine) return 2;
        if (out || (stamp[o] === mine && f[o]! > open)) reach[queue[size++] = o] = mark;
        else last = 1;
      }
      return last;
    };
    for (far of fars) {
      if (!size) {
        if (high(tip) <= far) continue;
        if (clear[tip] === mine) {
          sum = inside = given;
          for (const c of edge) {
            reach[queue[size++] = c] = mark;
            sum -= area[c]!;
            inside -= area[c]!;
          }
        } else reach[queue[size++] = tip] = mark;
      }
      let edges = 0;
      for (let i = 0; i < olds; i++) {
        const r = scan(old[i]!);
        if (r > 1) return;
        if (r) now[edges++] = old[i]!;
      }
      for (; done < size; done++) {
        const v = queue[done]!;
        if ((sum += area[v]!) > most) return;
        if (stamp[v] === mine) inside += area[v]!;
        const r = scan(v);
        if (r > 1) return;
        if (r) now[edges++] = v;
      }
      [old, now, olds] = [now, old, edges];
      if (edges < 3) continue;
      // The line, laid flat: how long, how hollow the skin is along it, where the plane only grazes the skin, and how round the face is.
      const point: Vec3 = [base[0] + far * normal[0], base[1] + far * normal[1], base[2] + far * normal[2]], xs = new Float64Array(edges), ys = new Float64Array(edges);
      let ring = 0, deep = 0, graze = 0, cx = 0, cy = 0;
      for (let i = 0; i < edges; i++) {
        const v = old[i]!, d0 = at[3 * v]! - point[0], d1 = at[3 * v + 1]! - point[1], d2 = at[3 * v + 2]! - point[2], long = Math.sqrt(area[v]!);
        xs[i] = d0 * u[0] + d1 * u[1] + d2 * u[2];
        ys[i] = d0 * w[0] + d1 * w[1] + d2 * w[2];
        ring += long;
        deep += long * hollow[v]!;
        if (Math.abs(normal[0] * copy.facing[3 * v]! + normal[1] * copy.facing[3 * v + 1]! + normal[2] * copy.facing[3 * v + 2]!) > GRAZE) graze += long;
        cx += long * xs[i]!;
        cy += long * ys[i]!;
      }
      cx /= ring;
      cy /= ring;
      const turn = Float64Array.from(xs, (x0, i) => Math.atan2(ys[i]! - cy, x0 - cx)), order = Array.from(xs, (_, i) => i).sort((a, b) => turn[a]! - turn[b]!);
      let twice = 0;
      order.forEach((a, i) => {
        const b = order[(i + 1) % edges]!;
        twice += (xs[a]! - cx) * (ys[b]! - cy) - (ys[a]! - cy) * (xs[b]! - cx);
      });
      take({
        normal, point, area: sum, inside, ring, hollow: deep / ring, graze: graze / ring, face: Math.abs(twice) / 2,
        middle: [point[0] + cx * u[0] + cy * w[0], point[1] + cx * u[1] + cy * w[1], point[2] + cx * u[2] + cy * w[2]],
      }, () => Int32Array.from([...queue.subarray(0, size), ...(clear[tip] === mine ? rest : [])]));
    }
  };
  // How round a cut face is (1 for a circle), and how large against the skin of the limb: a limb is longer than it is wide.
  const round = (c: Cut): number => (4 * Math.PI * c.face) / (c.ring * c.ring), stubby = (c: Cut): boolean => c.face > s.stubby * c.area;

  const rough: Rough[] = [];
  for (const { tip, level, points, leaf } of found) {
    let all = 0;
    for (const c of points) all += area[c]!;
    if (all > s.mostShare * whole) continue;
    if (!leaf) {
      // Limbs with a body between them are no limb; a head with its ears is.
      mark++;
      for (const c of points) reach[c] = mark;
      let inner = 0;
      for (const r of rough) if (reach[r.tip] === mark) inner += r.area;
      if (inner > s.mostInner * all) continue;
    }
    // How far around it is at each height from where it ends to the tip, and how much skin is above.
    const span = f[tip]! - level, bins = Math.max(6, Math.min(40, Math.round(Math.sqrt(points.length) / 1.5))), width = span / bins;
    const bin = (c: number): number => Math.min(bins - 1, Math.max(0, Math.floor((f[c]! - level) / width)));
    const raw = new Float64Array(bins), above = new Float64Array(bins + 1);
    for (const c of points) {
      raw[bin(c)]! += (area[c]! * slope[c]!) / width;
      above[bin(c)]! += area[c]!;
    }
    for (let b = bins - 1; b >= 0; b--) above[b]! += above[b + 1]!;
    const around = raw.map((v, b) => (raw[Math.max(0, b - 1)]! + 2 * v + raw[Math.min(bins - 1, b + 1)]!) / 4);
    // And how far around the model is just behind it.
    let behind = 0;
    {
      mark++;
      const todo = Array.from(points);
      for (const c of todo) reach[c] = mark;
      for (let i = 0; i < todo.length; i++) {
        const v = todo[i]!;
        if (i >= points.length) behind += (area[v]! * slope[v]!) / (2 * width);
        for (let e = start[v]!; e < start[v + 1]!; e++) {
          const o = to[e]!;
          if (reach[o] !== mark && f[o]! < level && f[o]! >= level - 2 * width) { reach[o] = mark; todo.push(o); }
        }
      }
    }

    /** What is above a height and joined to the tip, and the plane that divides it off best. */
    const lay = (from: number): { first: Cut; radius: number } | null => {
      mine = ++mark;
      open = Infinity;
      for (const c of points) if (f[c]! > from || c === tip) stamp[c] = -mine; // may be taken
      const part = [tip];
      stamp[tip] = mine;
      for (let i = 0; i < part.length; i++) {
        const v = part[i]!;
        for (let e = start[v]!; e < start[v + 1]!; e++) if (stamp[to[e]!] === -mine) { stamp[to[e]!] = mine; part.push(to[e]!); }
      }
      for (const o of found) if (stamp[o.tip] !== mine) other[o.tip] = mine;
      // Its lowest points are the line of the joint: the middle of it, and the plane it lies in.
      let size = 0, line = 0, spread = 0, lows = 0;
      const m0 = [0, 0, 0], sums = [0, 0, 0, 0, 0, 0];
      for (const c of part) {
        size += area[c]!;
        let edge = false;
        for (let e = start[c]!; e < start[c + 1]!; e++) if (stamp[to[e]!] !== mine) edge = true;
        if (!edge) continue;
        rim[lows++] = c;
        line += area[c]!;
        for (let k = 0; k < 3; k++) m0[k]! += area[c]! * at[3 * c + k]!;
      }
      if (lows < 3) return null;
      for (let k = 0; k < 3; k++) m0[k]! /= line;
      for (let i = 0; i < lows; i++) {
        const c = rim[i]!, d = [at[3 * c]! - m0[0]!, at[3 * c + 1]! - m0[1]!, at[3 * c + 2]! - m0[2]!], w = area[c]! / line;
        sums[0]! += w * d[0]! * d[0]!; sums[1]! += w * d[0]! * d[1]!; sums[2]! += w * d[0]! * d[2]!;
        sums[3]! += w * d[1]! * d[1]!; sums[4]! += w * d[1]! * d[2]!; sums[5]! += w * d[2]! * d[2]!;
        spread += w * (d[0]! * d[0]! + d[1]! * d[1]! + d[2]! * d[2]!);
      }
      const radius = Math.sqrt(spread);
      open = from + s.clear * radius;
      edge = [];
      rest = [];
      given = 0;
      if (f[tip]! > open) {
        for (const c of part) if (f[c]! > open) clear[c] = mine;
        for (const c of part) {
          if (clear[c] !== mine) continue;
          given += area[c]!;
          let last = false;
          for (let e = start[c]!; e < start[c + 1]!; e++) if (clear[to[e]!] !== mine) last = true;
          (last ? edge : rest).push(c);
        }
      }
      // Which way the limb goes from there: to the middle of its first stretch.
      const m1 = [0, 0, 0];
      let band = 0;
      for (const c of part) {
        if (f[c]! > from + radius) continue;
        band += area[c]!;
        for (let k = 0; k < 3; k++) m1[k]! += area[c]! * at[3 * c + k]!;
      }
      const unit = (v: number[]): Vec3 | null => {
        const l = Math.hypot(...v);
        return l > 1e-9 ? [v[0]! / l, v[1]! / l, v[2]! / l] : null;
      };
      const along = unit(m1.map((v, k) => v / band - m0[k]!)) ?? unit([at[3 * tip]! - m0[0]!, at[3 * tip + 1]! - m0[1]!, at[3 * tip + 2]! - m0[2]!]);
      if (!along) return null;
      let flat = thinnest(sums);
      if (flat[0] * along[0] + flat[1] * along[1] + flat[2] * along[2] < 0) flat = [-flat[0], -flat[1], -flat[2]];
      const between = unit([flat[0] + along[0], flat[1] + along[1], flat[2] + along[2]]) ?? flat;
      // The plane that divides best: what lies beyond it and is joined to the tip is the limb, with the least missing or too much.
      let first = null as Cut | null, wrong = s.mostSpill * size;
      const fars = Array.from({ length: s.tries + 3 }, (_, i) => (s.tries - i) * s.step * radius);
      for (const normal of [between, flat, along]) {
        sweep(tip, normal, [m0[0]!, m0[1]!, m0[2]!], fars, (1 + s.mostSpill) * size, true, (c) => {
          if (c.area + size - 2 * c.inside < wrong) [wrong, first] = [c.area + size - 2 * c.inside, c];
        });
      }
      return first && { first, radius };
    };

    // A limb that was long in meeting another one took some of the body along: there it is far wider than it is itself, and the model
    // behind it is not much wider still. Then it ends where it has come down to its own width.
    let at0 = 0;
    const usual = Array.from(around).sort((a, b) => a - b)[bins >> 1]!;
    if (leaf && around[0]! > s.flare * usual && behind < s.flareGrowth * around[0]!) while (at0 < bins - 2 && around[at0]! > s.flareTo * usual) at0++;
    const laid = lay(level + (at0 ? (at0 + 0.5) * width : 0));
    if (!laid) continue;
    const { first, radius } = laid;

    // Turned and moved a little, the plane may follow the groove where the limb meets the body: there the cut shows least. First in
    // large steps, then in small ones around the best few. Only a clear groove is worth leaving the first plane for.
    const worth = (c: Cut): number => {
      const turn = Math.acos(Math.min(1, c.normal[0] * first.normal[0] + c.normal[1] * first.normal[1] + c.normal[2] * first.normal[2])) / ((s.turns[s.turns.length - 1]! * Math.PI) / 180);
      const move = Math.abs((c.middle[0] - first.middle[0]) * c.normal[0] + (c.middle[1] - first.middle[1]) * c.normal[1] + (c.middle[2] - first.middle[2]) * c.normal[2]) / radius;
      return c.hollow * radius - s.stay * (turn + move) - s.graze * c.graze;
    };
    const look = (here: Cut, fine: number, moves: number, take: (c: Cut) => void): void => {
      const [u, w] = across(here.normal), fars: number[] = [];
      for (let move = fine; move >= -fine * 1.001; move -= fine * moves) fars.push(move * radius);
      for (const turn of [0, ...s.turns]) {
        for (let way = 0; way < (turn ? 8 : 1); way++) {
          const sin = Math.sin((fine * turn * Math.PI) / 180), cos = Math.cos((fine * turn * Math.PI) / 180), a = Math.cos((way * Math.PI) / 4) * sin, b = Math.sin((way * Math.PI) / 4) * sin;
          const normal: Vec3 = [cos * here.normal[0] + a * u[0] + b * w[0], cos * here.normal[1] + a * u[1] + b * w[1], cos * here.normal[2] + a * u[2] + b * w[2]];
          sweep(tip, normal, here.middle, fars, s.mostMore * first.area, true, (c) => {
            if (c.area >= s.leastLess * first.area && round(c) >= Math.min(s.round, round(first)) && c.ring <= s.mostMore * first.ring && !stubby(c)) take(c);
          });
        }
      }
    };
    let cut = first;
    {
      const wide: { c: Cut; value: number }[] = [];
      look(first, 1, s.moves, (c) => wide.push({ c, value: worth(c) }));
      wide.sort((a, b) => b.value - a.value);
      const starts = wide.filter(({ c }, i) => !wide.slice(0, i).some((o) => o.c.normal === c.normal)).slice(0, s.starts);
      let best = worth(first) + s.gain;
      for (const from of starts) {
        let here = from.c, value = from.value;
        for (const fine of s.finer) {
          let better = here;
          look(here, fine, 0.5, (c) => { if (worth(c) > value) [value, better] = [worth(c), c]; });
          here = better;
        }
        if (value > best) [best, cut] = [value, here];
      }
    }

    // Behind the joint the model has to get wider: how far around it is a little farther in, against how far around the joint is.
    let growth = behind / Math.max(around[at0]!, 1e-9);
    sweep(tip, cut.normal, cut.middle, s.behind.map((far) => -far * radius), Infinity, false, (back) => { growth = Math.max(growth, back.ring / cut.ring); });
    if (growth < s.leastGrowth * (leaf ? 1 : s.moreGrowth) || stubby(cut)) continue;
    let taken: Int32Array = new Int32Array(0);
    sweep(tip, cut.normal, cut.point, [0], Infinity, false, (_, all) => { taken = all(); });
    const on = new Uint8Array(count), free = new Uint8Array(count), middle: Vec3 = [0, 0, 0];
    for (const c of points) if (stamp[c] === mine && f[c]! > open) free[c] = 1;
    for (const c of taken) {
      on[c] = 1;
      for (let k = 0; k < 3; k++) middle[k]! += (area[c]! * at[3 * c + k]!) / cut.area;
    }
    rough.push({ tip, plane: { normal: cut.normal, point: cut.middle }, growth, on, free, area: cut.area, middle });
  }

  // The same limb found twice: the clearer one stays.
  rough.sort((a, b) => b.growth - a.growth);
  const kept = rough.filter((r, i) => !rough.slice(0, i).some((q) => {
    let both = 0;
    for (let c = 0; c < count; c++) if (r.on[c] && q.on[c]) both += area[c]!;
    return both > 0.6 * Math.min(r.area, q.area) && both > 0.4 * Math.max(r.area, q.area);
  }));
  if (!kept.length) return [];

  // Each one in triangles of the model itself.
  const beside = acrossOf(x), low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) {
    low[i % 3] = Math.min(low[i % 3]!, p[i]!);
    high[i % 3] = Math.max(high[i % 3]!, p[i]!);
  }
  // The middle of the body: of the skin that no limb has.
  const centre = [0, 0, 0];
  {
    let sum = 0;
    for (const c of body) {
      if (kept.some((r) => r.on[c])) continue;
      sum += area[c]!;
      for (let k = 0; k < 3; k++) centre[k]! += area[c]! * at[3 * c + k]!;
    }
    for (let k = 0; k < 3; k++) centre[k] = sum > 0 ? centre[k]! / sum : (low[k]! + high[k]!) / 2;
  }
  const limbs: (Limb & { on: Uint8Array; top: number; way: Vec3 })[] = [];
  for (const r of kept) {
    // Two rings wider than what the copy took, so that the plane decides the edge and not the copy.
    const allowed = Uint8Array.from(r.on);
    for (let ring = 0; ring < 2; ring++) {
      const edge: number[] = [];
      for (let c = 0; c < count; c++) if (allowed[c]) for (let e = start[c]!; e < start[c + 1]!; e++) if (!allowed[to[e]!]) edge.push(to[e]!);
      for (const c of edge) allowed[c] = 1;
    }
    const skin = skinOf(mesh, beside, copy, allowed, r.free, r.plane, copy.triangle[r.tip]!);
    if (!skin) continue;
    const { normal } = r.plane, c = skin.middle;
    const way: Vec3 = [r.middle[0] - c[0], r.middle[1] - c[1], r.middle[2] - c[2]];
    const tip: Vec3 = [at[3 * r.tip]!, at[3 * r.tip + 1]!, at[3 * r.tip + 2]!];
    limbs.push({ triangles: skin.triangles, plane: { normal, point: c }, tip, neckMm: skin.around, neckMm2: skin.face, areaMm2: skin.area, clarity: Math.max(0, 1 - 1 / r.growth), kind: 'other', within: -1, front: [0, -1, 0], centre: [centre[0]!, centre[1]!, centre[2]!], on: r.on, top: r.tip, way });
  }
  // What lies in another one: an ear on a head.
  limbs.forEach((limb, i) => {
    let best = -1;
    limbs.forEach((o, k) => {
      if (k !== i && o.areaMm2 > limb.areaMm2 && o.on[limb.top] && (best < 0 || o.areaMm2 < limbs[best]!.areaMm2)) best = k;
    });
    limb.within = best;
  });
  // The figure's own frame: the front as given, or found from the shape.
  const asked = sizes.front, flat = asked ? Math.hypot(asked[0], asked[1]) : 0;
  const front: Vec3 = asked && flat > 1e-9 ? [asked[0] / flat, asked[1] / flat, 0] : frontOf(limbs, centre as Vec3, p, low[2]!, high[2]! - low[2]! || 1, copy, body);
  const left = leftOf(front), along = (q: ArrayLike<number>, w: Vec3): number => q[0]! * w[0] + q[1]! * w[1] + q[2]! * w[2];
  let leftLow = Infinity, leftHigh = -Infinity;
  for (let i = 0; i < p.length; i += 3) {
    const d = p[i]! * left[0] + p[i + 1]! * left[1];
    leftLow = Math.min(leftLow, d);
    leftHigh = Math.max(leftHigh, d);
  }
  const back: Vec3 = [-front[0], -front[1], 0], height = high[2]! - low[2]! || 1, wide = leftHigh - leftLow || 1;
  for (const limb of limbs) {
    const { way, tip } = limb, c = limb.plane.point, l = Math.hypot(...way) || 1, off: Vec3 = [c[0] - centre[0]!, c[1] - centre[1]!, c[2] - centre[2]!];
    const side = Math.abs(along(off, left)) / wide, up = (c[2] - low[2]!) / height;
    limb.kind = way[2] / l > 0.5 && side < 0.2 && up > 0.4 ? 'head'
      : along(way, back) / l > 0.4 && side < 0.2 && along(off, back) > 0 ? 'tail'
      : (tip[2] - low[2]!) / height < 0.15 && way[2] / l < 0.2 ? 'leg'
      : side > 0.12 && up > 0.25 ? 'arm' : 'other';
    limb.front = [...front];
  }
  limbs.forEach((limb) => {
    if (limb.within >= 0 && limbs[limb.within]!.kind === 'head') limb.kind = 'ear';
  });
  // Both legs at once, cut through the waist, are no leg.
  const stays = limbs.map((limb) => limb.kind !== 'leg' || limb.neckMm < s.bothLegs.around * height || !standsInTwo(mesh, limb.triangles, left, along(centre, left), s.bothLegs)), place = limbs.map((_, i) => (stays[i] ? stays.slice(0, i).filter(Boolean).length : -1));
  // What lay in it lies in what that lay in.
  const holds = (i: number): number => { while (i >= 0 && !stays[i]) i = limbs[i]!.within; return i < 0 ? -1 : place[i]!; };
  return limbs.filter((_, i) => stays[i]).map(({ on: _, top: __, way: ___, ...limb }) => ({ ...limb, within: holds(limb.within) }));
}

/**
 * The way a figure faces (z up), from its shape alone, for when it is not given. Two steps:
 * 1. Its sides: most figures are the same on their left as on their right. Of the two main ways of the skin in the ground plane (its
 *    principal axes, and every 15 degrees besides), the one across which the joints and tips of the limbs best mirror each other is taken as
 *    left to right. When the two main ways mirror the limbs about as well, the one along which the joints lie farther apart is (arms
 *    stand out at the sides of a standing figure).
 * 2. Which end is the front: limbs vote. A foot points forward (a leg's tip ahead of its joint); a head on top leans forward and sits ahead
 *    of the middle; a limb in the middle that goes out level, lower than a head on top or thinner than the thickest limb when there is no
 *    head on top, is a tail and points back; with no head on top, the thickest such one is a head and points forward.
 * With no vote either way the front nearest -y is taken (the way figures have been faced so far).
 * Limits: a figure that is not the same on both sides, a figure lying down, or one whose limbs all lie in the middle with no foot, head
 * or tail to tell its ends apart can be read the wrong way round; give `front` then.
 */
function frontOf(limbs: readonly (Limb & { way: Vec3 })[], centre: Vec3, p: Float32Array, low: number, height: number, copy: Copy, body: readonly number[]): Vec3 {
  if (!limbs.length) return [0, -1, 0];
  // The main ways of the skin in the ground plane.
  let xx = 0, xy = 0, yy = 0, all = 0;
  for (const c of body) {
    const a = copy.area[c]!, dx = copy.at[3 * c]! - centre[0], dy = copy.at[3 * c + 1]! - centre[1];
    xx += a * dx * dx;
    xy += a * dx * dy;
    yy += a * dy * dy;
    all += a;
  }
  const main = 0.5 * Math.atan2(2 * xy, xx - yy), size = Math.sqrt(all) || 1;
  const unit = (angle: number): Vec3 => [Math.cos(angle), Math.sin(angle), 0];
  const mirror = (q: Vec3, l: Vec3): Vec3 => {
    const d = 2 * ((q[0] - centre[0]) * l[0] + (q[1] - centre[1]) * l[1]);
    return [q[0] - d * l[0], q[1] - d * l[1], q[2]];
  };
  const apart = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const miss = (l: Vec3): number => limbs.reduce((sum, limb) => {
    const c = mirror(limb.plane.point, l), t = mirror(limb.tip, l);
    return sum + Math.min(...limbs.map((o) => apart(c, o.plane.point) + apart(t, o.tip)));
  }, 0);
  const spread = (l: Vec3): number => limbs.reduce((sum, limb) => sum + Math.abs((limb.plane.point[0] - centre[0]) * l[0] + (limb.plane.point[1] - centre[1]) * l[1]), 0);
  const close = 0.02 * size * limbs.length;
  const a = unit(main), b = unit(main + Math.PI / 2), ma = miss(a), mb = miss(b);
  let left = Math.abs(ma - mb) < close ? (spread(a) >= spread(b) ? a : b) : ma < mb ? a : b, least = Math.min(ma, mb);
  for (let k = 0; k < 12; k++) {
    const l = unit((k * Math.PI) / 12), m = miss(l);
    if (m < least - close) [left, least] = [l, m];
  }
  // left = up × front, so front = left × up.
  const ahead: Vec3 = [left[1], -left[0], 0];
  let wide = 0;
  for (let i = 0; i < p.length; i += 3) wide = Math.max(wide, Math.abs((p[i]! - centre[0]) * left[0] + (p[i + 1]! - centre[1]) * left[1]));
  const fore = (q: Vec3): number => q[0] * ahead[0] + q[1] * ahead[1];
  const length = (q: Vec3): number => Math.hypot(...q) || 1;
  const info = limbs.map((limb) => {
    const c = limb.plane.point, way = limb.way, l = length(way), off: Vec3 = [c[0] - centre[0], c[1] - centre[1], c[2] - centre[2]];
    const middle = Math.abs(off[0] * left[0] + off[1] * left[1]) / (2 * wide || 1) < 0.2, toTip: Vec3 = [limb.tip[0] - c[0], limb.tip[1] - c[1], limb.tip[2] - c[2]];
    const head = way[2] / l > 0.5 && middle && (c[2] - low) / height > 0.4, leg = (limb.tip[2] - low) / height < 0.15 && way[2] / l < 0.2;
    const level = !head && !leg && middle && limb.within < 0 && Math.abs(way[2]) / l < 0.6;
    return { limb, off, toTip, head, leg, level, way, l };
  });
  const top = info.find((i) => i.head), thickest = Math.max(...limbs.map((l) => l.neckMm2));
  const levels = info.filter((i) => i.level), fattest = levels.reduce<(typeof info)[number] | undefined>((f, i) => (!f || i.limb.neckMm2 > f.limb.neckMm2 ? i : f), undefined);
  let vote = 0;
  for (const i of info) {
    if (i.leg) vote += fore(i.toTip) / length(i.toTip);
    else if (i.head) vote += fore(i.toTip) / length(i.toTip) + fore(i.off) / length(i.off);
    else if (i.level) {
      const tail = top ? i.limb.plane.point[2] < top.limb.plane.point[2] : i !== fattest || (levels.length < 2 && i.limb.neckMm2 < thickest);
      vote += ((tail ? -1 : 1) * fore(i.way)) / i.l;
    }
  }
  const sign = Math.abs(vote) > 0.1 ? Math.sign(vote) : -ahead[1] > 1e-9 || (Math.abs(ahead[1]) <= 1e-9 && ahead[0] > 0) ? 1 : -1;
  return [sign * ahead[0] + 0, sign * ahead[1] + 0, 0];
}

/**
 * The triangles on the far side of the plane that are joined to `seed`, and nothing else: no holes, no loose triangles, one edge that
 * follows the plane. Null when the plane does not cut it off cleanly.
 */
function skinOf({ positions: p, indices: x }: TriMesh, across: Int32Array, copy: Copy, allowed: Uint8Array, free: Uint8Array, { normal: n, point: o }: Plane, seed: number): { triangles: Uint8Array; around: number; face: number; area: number; middle: Vec3 } | null {
  const count = x.length / 3, on = new Uint8Array(count), base = n[0] * o[0] + n[1] * o[1] + n[2] * o[2];
  const high = (v: number): number => n[0] * p[3 * v]! + n[1] * p[3 * v + 1]! + n[2] * p[3 * v + 2]! - base;
  const far = (t: number): boolean => high(x[3 * t]!) + high(x[3 * t + 1]!) + high(x[3 * t + 2]!) > 0 || !!(free[copy.of[x[3 * t]!]!] && free[copy.of[x[3 * t + 1]!]!] && free[copy.of[x[3 * t + 2]!]!]);
  const may = (t: number): boolean => !!(allowed[copy.of[x[3 * t]!]!] && allowed[copy.of[x[3 * t + 1]!]!] && allowed[copy.of[x[3 * t + 2]!]!]);
  if (seed < 0 || !far(seed)) return null;
  const todo = [seed];
  on[seed] = 1;
  for (let i = 0; i < todo.length; i++) {
    const t = todo[i]!;
    for (let k = 0; k < 3; k++) {
      const u = across[3 * t + k]!;
      if (u >= 0 && !on[u] && far(u) && may(u)) { on[u] = 1; todo.push(u); }
    }
  }
  const areaOf = (t: number): number => {
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!;
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
  };
  let area = 0;
  for (const t of todo) area += areaOf(t);

  // Its edge, as loops. Where the limb comes back through the plane there is more than one: what lies beyond such a loop and is closed off
  // by it belongs to the limb too. Only one loop may lead on to the rest of the model.
  const loopsOf = (list: number[]): number[][] => {
    const group = new Map<number, number>(), root = (v: number): number => {
      let r = v;
      while (group.get(r) !== r) r = group.get(r)!;
      group.set(v, r);
      return r;
    };
    const sides: number[] = [];
    for (const t of list) {
      if (!on[t]) continue;
      for (let k = 0; k < 3; k++) {
        const u = across[3 * t + k]!;
        if (u < 0 || on[u]) continue;
        const a = x[3 * t + k]!, b = x[3 * t + ((k + 1) % 3)]!;
        if (!group.has(a)) group.set(a, a);
        if (!group.has(b)) group.set(b, b);
        group.set(root(a), root(b));
        sides.push(3 * t + k);
      }
    }
    const loops = new Map<number, number[]>();
    for (const h of sides) {
      const r = root(x[h]!);
      if (!loops.has(r)) loops.set(r, []);
      loops.get(r)!.push(h);
    }
    return [...loops.values()];
  };
  let loops = loopsOf(todo);
  if (!loops.length) return null;
  if (loops.length > 1) {
    let open = 0;
    for (const loop of loops) {
      const more: number[] = [];
      let sum = 0;
      for (const h of loop) {
        const u = across[h]!;
        if (!on[u]) { on[u] = 2; more.push(u); }
      }
      for (let i = 0; i < more.length && sum <= area; i++) {
        const t = more[i]!;
        sum += areaOf(t);
        for (let k = 0; k < 3; k++) {
          const u = across[3 * t + k]!;
          if (u >= 0 && !on[u]) { on[u] = 2; more.push(u); }
        }
      }
      const closed = sum <= area;
      if (!closed && ++open > 1) return null;
      for (const t of more) {
        on[t] = closed ? 1 : 0;
        if (closed) todo.push(t);
      }
      if (closed) area += sum;
    }
  }
  // A triangle that sticks out of the edge goes, one that the edge goes around comes in: the edge gets short and even.
  for (let round = 0; round < 3; round++) {
    const edge = new Set<number>();
    for (const loop of loopsOf(todo)) for (const h of loop) edge.add((h / 3) | 0).add(across[h]!);
    for (const t of edge) {
      let same = 0;
      for (let k = 0; k < 3; k++) if (across[3 * t + k]! >= 0 && on[across[3 * t + k]!] === on[t]) same++;
      if (same > 1) continue;
      on[t] = on[t] ? 0 : 1;
      if (on[t]) todo.push(t);
    }
  }
  loops = loopsOf(todo);
  if (loops.length !== 1) return null;

  // The edge has to lie at the plane: no farther from it than the triangles beside it are long.
  let stray = 0, length = 0;
  const longest = (t: number): number => Math.max(...[0, 1, 2].map((k) => {
    const a = 3 * x[3 * t + k]!, b = 3 * x[3 * t + ((k + 1) % 3)]!;
    return Math.hypot(p[a]! - p[b]!, p[a + 1]! - p[b + 1]!, p[a + 2]! - p[b + 2]!);
  }));
  for (const h of loops[0]!) {
    const t = (h / 3) | 0, a = x[h]!, b = x[3 * t + ((h + 1) % 3)]!, l = Math.hypot(p[3 * a]! - p[3 * b]!, p[3 * a + 1]! - p[3 * b + 1]!, p[3 * a + 2]! - p[3 * b + 2]!);
    length += l;
    if (Math.max(Math.abs(high(a)), Math.abs(high(b))) > 1.5 * Math.max(longest(t), longest(across[h]!))) stray += l;
  }
  if (stray > 0.02 * length) return null;

  // The cut itself: where the plane goes through the triangles at the edge, all the way around.
  const seen = new Set<number>(), cut: number[] = [];
  const crossed = (t: number): boolean => {
    const a = high(x[3 * t]!) > 0, b = high(x[3 * t + 1]!) > 0, c = high(x[3 * t + 2]!) > 0;
    return a !== b || b !== c;
  };
  for (const h of loops[0]!) for (const t of [(h / 3) | 0, across[h]!]) if (!seen.has(t) && crossed(t)) { seen.add(t); cut.push(t); }
  let around = 0;
  const twice = [0, 0, 0], middle = [0, 0, 0];
  for (let i = 0; i < cut.length; i++) {
    const t = cut[i]!, ends: number[][] = [];
    for (let k = 0; k < 3; k++) {
      const a = x[3 * t + k]!, b = x[3 * t + ((k + 1) % 3)]!, ha = high(a), hb = high(b);
      if (ha > 0 === hb > 0) continue;
      const w = ha / (ha - hb);
      // From the side where the skin goes down through the plane to the side where it comes up: the same way around for every triangle.
      ends[ha > 0 ? 0 : 1] = [0, 1, 2].map((j) => p[3 * a + j]! + w * (p[3 * b + j]! - p[3 * a + j]!));
      const u = across[3 * t + k]!;
      if (u >= 0 && !seen.has(u) && crossed(u)) { seen.add(u); cut.push(u); }
    }
    const [q, r] = ends;
    if (!q || !r) continue;
    const l = Math.hypot(r[0]! - q[0]!, r[1]! - q[1]!, r[2]! - q[2]!);
    around += l;
    for (let j = 0; j < 3; j++) middle[j]! += (l * (q[j]! + r[j]!)) / 2;
    twice[0]! += q[1]! * r[2]! - q[2]! * r[1]!;
    twice[1]! += q[2]! * r[0]! - q[0]! * r[2]!;
    twice[2]! += q[0]! * r[1]! - q[1]! * r[0]!;
  }
  if (!(around > 0)) return null;
  return { triangles: on, around, face: Math.abs(twice[0]! * n[0] + twice[1]! * n[1] + twice[2]! * n[2]) / 2, area, middle: [middle[0]! / around, middle[1]! / around, middle[2]! / around] };
}
