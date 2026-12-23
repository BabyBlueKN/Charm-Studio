/**
 * A figure whose arms, legs, head and tail have the colour of its body is printed as one piece (owner, 2026-12-22): parts are split to
 * take the other colours out, not to take limbs off. Then only what has a colour of its own comes off: eyes, a mouth, a belly, claws,
 * and the end of a limb such as the flame on a tail. A figure whose limbs come out of another colour, blue limbs out of a brown shell,
 * is split at its limbs as before.
 */
import { thinnest, type Limb } from './limbs';
import { labOf, neighboursOf } from './regions';
import { triangleArea } from './topology';
import type { Plane } from './cut';
import type { TriMesh, Vec3 } from './types';

export interface OneBodySizes {
  /** A colour is a shade of the body's own when its hue is within this of it, degrees, and it is at least this share as strong: light and shade painted into a picture. */
  shadeDeg: number;
  shadeShare: number;
  /** The colour of the limbs covers at least this much of the body without its limbs, or the figure is not one body. */
  trunkShare: number;
  /** A face is on the ground when it looks down to within this, degrees, no higher than this over the lowest point, mm. */
  soleDeg: number;
  soleMm: number;
  /** An area without claws is a sole, and stays on the body, with at least this share of its skin on the ground. */
  soleShare: number;
  /** What stands out of a sole comes off by itself when its skin is at least this much, mm2. */
  leastClawMm2: number;
  /** ...and at most this much, and its root stands at least so upright: 1 is a wall, 0 lies flat. */
  mostClawMm2: number;
  leastLevel: number;
  /** So much of the foot stays under it, mm. */
  shelfMm: number;
  /** A limb ends in a thing of its own when that is this many times as far around as the neck it sits on... */
  neckTimes: number;
  /** ...and a colour that is not the body's covers its tip and at least this share of it, and lies on it by `endMost`. */
  endShare: number;
  endMost: number;
  /** The tip is the skin within this of the point furthest out, mm. */
  tipMm: number;
  /** How closely the neck is looked for along the limb, mm. */
  neckStepMm: number;
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const pointOf = (p: Float32Array, v: number): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!];

/** For each colour, whether it is `main` or only `main` in light or shade: the same hue, not much paler. A grey body has no shades. */
export function shadesOf(colours: readonly (readonly [number, number, number])[], main: number, { shadeDeg, shadeShare }: Pick<OneBodySizes, 'shadeDeg' | 'shadeShare'>): boolean[] {
  const lab = labOf(Uint8Array.from(colours.flat())), hue = (i: number): number => Math.atan2(lab[3 * i + 2]!, lab[3 * i + 1]!), strong = (i: number): number => Math.hypot(lab[3 * i + 1]!, lab[3 * i + 2]!);
  return colours.map((_, i) => {
    if (i === main) return true;
    if (strong(main) < 15 || strong(i) < shadeShare * strong(main)) return false;
    const turn = Math.abs(hue(i) - hue(main));
    return Math.min(turn, 2 * Math.PI - turn) < (shadeDeg * Math.PI) / 180;
  });
}

/**
 * Whether the figure keeps its limbs: `stays`, for each limb, that most of its skin has the colour that most of the body without its
 * limbs has, and most of the whole figure too. That colour has to cover `trunkShare` of the body without its limbs: a turtle's does not,
 * as its shell and its belly do. `body`: that colour, or -1 when no limb stays on. A shade of a colour counts as it. `ends`: for each limb
 * that stays, the thing of another colour it ends in (`endOf`), which does not count for the limb: a flame can have more skin than its tail.
 */
export function oneBody(mesh: TriMesh, paint: Uint8Array, colours: readonly (readonly [number, number, number])[], limbs: readonly Pick<Limb, 'triangles' | 'tip'>[], sizes: OneBodySizes): { body: number; stays: boolean[]; ends: (LimbEnd | null)[]; paint: Uint8Array } {
  const n = mesh.indices.length / 3, area = Float64Array.from({ length: n }, (_, t) => triangleArea(mesh.positions, mesh.indices, t));
  const sums = (of: Uint8Array, on: (t: number) => boolean): Map<number, number> => {
    const sum = new Map<number, number>();
    for (let t = 0; t < n; t++) if (of[t] !== 255 && on(t)) sum.set(of[t]!, (sum.get(of[t]!) ?? 0) + area[t]!);
    return sum;
  };
  const most = (of: Uint8Array, on: (t: number) => boolean): number => [...sums(of, on)].sort((a, b) => b[1] - a[1])[0]?.[0] ?? -1;
  const none = { body: -1, stays: limbs.map(() => false), ends: limbs.map(() => null), paint }, main = most(paint, () => true);
  if (main < 0) return none;
  const shade = shadesOf(colours, main, sizes), one = Uint8Array.from(paint, (c) => (c !== 255 && shade[c] ? main : c));
  // A figure of one colour says nothing about where to split it.
  if (!one.some((c) => c !== 255 && c !== main)) return none;
  const trunk = sums(one, (t) => !limbs.some((l) => l.triangles[t]));
  if ((trunk.get(main) ?? 0) < sizes.trunkShare * [...trunk.values()].reduce((a, b) => a + b, 0)) return none;
  const near = neighboursOf(mesh.indices, mesh.positions.length / 3), ends = limbs.map((l) => {
    for (const [c] of [...sums(one, (t) => !!l.triangles[t])].sort((a, b) => b[1] - a[1])) {
      if (c === main) continue;
      const on = Uint8Array.from(one, (v, t) => (v === c && l.triangles[t] ? 1 : 0)), end = endOf(mesh, l, on, sizes);
      // Not the sole of a foot with its claws: that stays on.
      if (end && !offSole(mesh, on, sizes, near)) return end;
    }
    return null;
  });
  const stays = limbs.map((l, i) => most(one, (t) => !!l.triangles[t] && !ends[i]?.triangles[t]) === main);
  return stays.includes(true) ? { body: main, stays, ends: ends.map((e, i) => (stays[i] ? e : null)), paint: one } : none;
}

/** The plane that lies nearest to some points, its normal on the side of `toward`. */
function planeThrough(points: readonly Vec3[], toward: Vec3): Plane {
  const m = points.reduce((s, q) => s.map((v, k) => v + q[k]! / points.length) as Vec3, [0, 0, 0] as Vec3), c = [0, 0, 0, 0, 0, 0];
  for (const q of points) {
    const [x, y, z] = sub(q, m);
    [x * x, x * y, x * z, y * y, y * z, z * z].forEach((v, k) => { c[k]! += v; });
  }
  const w = thinnest(c), s = dot(w, sub(toward, m)) < 0 ? -1 : 1;
  return { normal: [s * w[0], s * w[1], s * w[2]], point: m };
}

/** How a thing that stands on the ground beside a sole comes off: straight out this way, level, and only what is above this height, mm. */
export interface Stand { way: Vec3; at: number }

/**
 * What stands out of a sole, one piece each: the claws in front of a foot whose underside has their colour (owner, 2026-12-22: "only cut
 * a portion of it out in the front, leaving everything else in place as support"). Each comes off level, forward, above a shelf that
 * stays on the foot under it. `on`: an area of colour, a sole with its claws or one of them. `sole`: what of it stays on the body. Null
 * when it does not touch the ground, or is something else: a shoe, a belly.
 */
export function offSole(mesh: TriMesh, on: Uint8Array, sizes: OneBodySizes, near = neighboursOf(mesh.indices, mesh.positions.length / 3)): { sole: Uint8Array; claws: { triangles: Uint8Array; stand: Stand; mid: Vec3 }[] } | null {
  const { positions: p, indices: x } = mesh, n = x.length / 3, down = -Math.cos((sizes.soleDeg * Math.PI) / 180);
  let ground = Infinity;
  for (let i = 2; i < p.length; i += 3) ground = Math.min(ground, p[i]!);
  const sole = new Uint8Array(n);
  let all = 0, low = 0, touches = false;
  for (let t = 0; t < n; t++) {
    if (!on[t]) continue;
    const [a, b, c] = [0, 1, 2].map((k) => pointOf(p, x[3 * t + k]!)) as [Vec3, Vec3, Vec3], u = sub(b, a), v = sub(c, a), area = triangleArea(p, x, t);
    all += area;
    touches ||= Math.min(a[2], b[2], c[2]) < ground + sizes.soleMm;
    if (Math.max(a[2], b[2], c[2]) < ground + sizes.soleMm && (u[0] * v[1] - u[1] * v[0]) / (2 * area || 1) < down) {
      sole[t] = 1;
      low += area;
    }
  }
  if (!touches) return null;
  // What rises above the shelf: claws that meet at their feet, or along the edge of the sole, are one each there.
  const shelf = ground + sizes.shelfMm, height = (t: number, of: (...z: number[]) => number): number => of(p[3 * x[3 * t]! + 2]!, p[3 * x[3 * t + 1]! + 2]!, p[3 * x[3 * t + 2]! + 2]!), middle = (...z: number[]): number => (z[0]! + z[1]! + z[2]!) / 3;
  const up = Uint8Array.from(on, (v, t) => (v && !sole[t] && height(t, middle) > shelf ? 1 : 0)), claws: { triangles: Uint8Array; stand: Stand; mid: Vec3 }[] = [];
  const seen = new Uint8Array(n);
  for (let t = 0; t < n; t++) {
    if (!up[t] || seen[t]) continue;
    const piece = [t], root: Vec3[] = [], sum: Vec3 = [0, 0, 0];
    let area = 0, top = -Infinity;
    seen[t] = 1;
    for (let i = 0; i < piece.length; i++) {
      const q = piece[i]!, w = triangleArea(p, x, q);
      area += w;
      top = Math.max(top, height(q, Math.max));
      for (let k = 0; k < 3; k++) {
        const v = pointOf(p, x[3 * q + k]!), o = near[3 * q + k]!;
        for (let j = 0; j < 3; j++) sum[j]! += (w * v[j]!) / 3;
        if (o < 0 || !on[o]) root.push(v);
        else if (up[o] && !seen[o]) {
          seen[o] = 1;
          piece.push(o);
        }
      }
    }
    // A strip along the edge of the sole, no higher than a shelf or two, is a part of the sole.
    if (area < sizes.leastClawMm2 || root.length < 6 || top < ground + 3 * sizes.shelfMm) continue;
    const mid = sum.map((v) => v / area) as Vec3, { normal: w } = planeThrough(root, mid), level = Math.hypot(w[0], w[1]);
    // A shoe, whose edge lies round an ankle, or a belly that touches the ground, is no claw: none of it comes off so.
    if (area > sizes.mostClawMm2 || level < sizes.leastLevel) return null;
    const triangles = new Uint8Array(n);
    for (const q of piece) {
      triangles[q] = 1;
      // Those the shelf goes through, too: they are cut there.
      for (let k = 0; k < 3; k++) { const o = near[3 * q + k]!; if (o >= 0 && on[o] && !sole[o] && height(o, Math.max) > shelf) triangles[o] = 1; }
    }
    claws.push({ triangles, stand: { way: [w[0] / level, w[1] / level, 0], at: shelf }, mid });
  }
  if (!claws.length && low < sizes.soleShare * all) return null;
  // All that is left of the area stays on the foot, in its colour.
  on.forEach((v, t) => { if (v && !claws.some((c) => c.triangles[t])) sole[t] = 1; });
  return { sole, claws };
}

/**
 * The same model with a line all round it at the height `at` (z): each triangle that goes through it is made two or three, so that what
 * lies above can be chosen with a straight edge. Still closed, as both sides of an edge get the same new corner. `from`: the triangle
 * of `mesh` that each one is of.
 */
export function scoredAt({ positions: p, indices: x }: TriMesh, at: number): { mesh: TriMesh; from: Int32Array } {
  const points: number[] = [], made = new Map<number, number>(), count = p.length / 3, tris: number[] = [], from: number[] = [], z = (v: number): number => (v < count ? p[3 * v + 2]! : at);
  // A corner this near to the line lies on it.
  const side = (v: number): number => (Math.abs(z(v) - at) < 1e-4 ? 0 : Math.sign(z(v) - at));
  const corner = (a: number, b: number): number => {
    const [i, j] = a < b ? [a, b] : [b, a], key = i * count + j, known = made.get(key);
    if (known !== undefined) return known;
    const f = (at - z(i)) / (z(j) - z(i)), v = count + points.length / 3;
    points.push(p[3 * i]! + f * (p[3 * j]! - p[3 * i]!), p[3 * i + 1]! + f * (p[3 * j + 1]! - p[3 * i + 1]!), at);
    made.set(key, v);
    return v;
  };
  for (let t = 0; t < x.length / 3; t++) {
    const v = [x[3 * t]!, x[3 * t + 1]!, x[3 * t + 2]!], s = v.map(side);
    // Round the corners, with the new ones between: what is above, and what is below, each a triangle or a four-sided piece.
    const above: number[] = [], below: number[] = [];
    if (!s.includes(1) || !s.includes(-1)) above.push(...v);
    else for (let k = 0; k < 3; k++) {
      const a = v[k]!, b = v[(k + 1) % 3]!;
      if (s[k]! >= 0) above.push(a);
      if (s[k]! <= 0) below.push(a);
      if (s[k]! * s[(k + 1) % 3]! < 0) { const c = corner(a, b); above.push(c); below.push(c); }
    }
    for (const ring of [above, below]) for (let k = 2; k < ring.length; k++) {
      tris.push(ring[0]!, ring[k - 1]!, ring[k]!);
      from.push(t);
    }
  }
  const positions = new Float32Array(p.length + points.length);
  positions.set(p);
  positions.set(points, p.length);
  return { mesh: { positions, indices: Uint32Array.from(tris) }, from: Int32Array.from(from) };
}

export interface LimbEnd { triangles: Uint8Array; plane: Plane; tip: Vec3; neckMm2: number; neckTimes: number }
/**
 * The thing a limb ends in, when it has a neck and a colour of its own: the flame on a tail. `on`: an area of colour. The skin out to
 * the neck, and the plane through the neck; null when the area does not lie at the end of the limb, or there is no neck behind it.
 */
export function endOf(mesh: TriMesh, limb: Pick<Limb, 'triangles' | 'tip'>, on: Uint8Array, sizes: OneBodySizes): LimbEnd | null {
  const { positions: p, indices: x } = mesh, n = x.length / 3, mine: number[] = [], points = new Map<number, number[]>();
  for (let t = 0; t < n; t++) if (limb.triangles[t]) {
    mine.push(t);
    for (let k = 0; k < 3; k++) {
      const a = x[3 * t + k]!, b = x[3 * t + ((k + 1) % 3)]!;
      points.set(a, [...(points.get(a) ?? []), b]);
      points.set(b, [...(points.get(b) ?? []), a]);
    }
  }
  if (!mine.length) return null;
  // How far each point lies from the tip, over the skin along the edges of the triangles: nearest first, from a heap.
  const long = (a: number, b: number): number => Math.hypot(p[3 * a]! - p[3 * b]!, p[3 * a + 1]! - p[3 * b + 1]!, p[3 * a + 2]! - p[3 * b + 2]!);
  let start = -1, least = Infinity;
  for (const v of points.keys()) {
    const d = Math.hypot(...sub(pointOf(p, v), limb.tip));
    if (d < least) [start, least] = [v, d];
  }
  const far = new Map<number, number>([[start, 0]]), heap: [number, number][] = [[0, start]];
  const pop = (): [number, number] => {
    const top = heap[0]!, end = heap.pop()!;
    if (heap.length) {
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1, m = r < heap.length && heap[r]![0] < heap[l]![0] ? r : l;
        if (m >= heap.length || heap[m]![0] >= end[0]) break;
        heap[i] = heap[m]!;
        i = m;
      }
      heap[i] = end;
    }
    return top;
  };
  const push = (e: [number, number]): void => {
    let i = heap.length;
    heap.push(e);
    while (i) {
      const up = (i - 1) >> 1;
      if (heap[up]![0] <= e[0]) break;
      heap[i] = heap[up]!;
      i = up;
    }
    heap[i] = e;
  };
  while (heap.length) {
    const [d, v] = pop();
    if (d > far.get(v)!) continue;
    for (const o of points.get(v)!) {
      const e = d + long(v, o);
      if (e < (far.get(o) ?? Infinity)) {
        far.set(o, e);
        push([e, o]);
      }
    }
  }
  // The tip itself has the colour: an eye on a head is no end of it.
  let tipArea = 0, tipOwn = 0;
  for (const t of mine) if (Math.min(...[0, 1, 2].map((k) => far.get(x[3 * t + k]!) ?? Infinity)) < sizes.tipMm) { const w = triangleArea(p, x, t); tipArea += w; if (on[t]) tipOwn += w; }
  const tipOn = tipOwn > tipArea / 2;
  // How far around the limb is at each distance: the lines at that distance over all its triangles.
  if (!tipOn) return null;
  const step = sizes.neckStepMm, round: number[] = [], corners = (t: number): { v: Vec3; d: number }[] => [0, 1, 2].map((k) => ({ v: pointOf(p, x[3 * t + k]!), d: far.get(x[3 * t + k]!) ?? Infinity })).sort((a, b) => a.d - b.d);
  const across = (c: { v: Vec3; d: number }[], at: number): [Vec3, Vec3] => {
    const on_ = (a: { v: Vec3; d: number }, b: { v: Vec3; d: number }): Vec3 => { const f = (at - a.d) / (b.d - a.d || 1); return a.v.map((q, k) => q + f * (b.v[k]! - q)) as Vec3; };
    return [on_(c[0]!, c[2]!), at < c[1]!.d ? on_(c[0]!, c[1]!) : on_(c[1]!, c[2]!)];
  };
  for (const t of mine) {
    const c = corners(t);
    for (let i = Math.floor(c[0]!.d / step) + 1; i * step < c[2]!.d && Number.isFinite(c[2]!.d); i++) {
      const [a, b] = across(c, i * step);
      round[i] = (round[i] ?? 0) + Math.hypot(...sub(a, b));
    }
  }
  // Only as far as the limb goes all round: at its joint it ends, sooner on one side.
  let ends = Infinity;
  const near = neighboursOf(x, p.length / 3);
  for (const t of mine) for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o < 0 || !limb.triangles[o]) ends = Math.min(ends, far.get(x[3 * t + k]!) ?? Infinity); }
  let widest = 0, best = { times: 0, at: -1 };
  for (let i = 1; i * step < Math.min(ends, round.length * step); i++) {
    const l = round[i] ?? 0;
    widest = Math.max(widest, l);
    if (l > 0 && widest / l > best.times) best = { times: widest / l, at: i };
  }
  if (best.at < 0 || best.times < sizes.neckTimes) return null;
  const at = best.at * step, triangles = new Uint8Array(n), loop: Vec3[] = [];
  let end = 0, own = 0, colour = 0;
  on.forEach((v, t) => { if (v) colour += triangleArea(p, x, t); });
  for (const t of mine) {
    const c = corners(t);
    if (c[0]!.d < at && c[2]!.d > at) loop.push(...across(c, at));
    if ((c[0]!.d + c[1]!.d + c[2]!.d) / 3 >= at) continue;
    triangles[t] = 1;
    const area = triangleArea(p, x, t);
    end += area;
    if (on[t]) own += area;
  }
  if (own < sizes.endShare * end || own < sizes.endMost * colour || loop.length < 6) return null;
  const around = round[best.at]!;
  return { triangles, plane: planeThrough(loop, limb.tip), tip: limb.tip, neckMm2: around ** 2 / (4 * Math.PI), neckTimes: best.times };
}
