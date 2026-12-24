/**
 * The walls and root fillet of raised detail as nested outlines, one for each level (W-64).
 *
 * `draftRegion` moves every point of the artwork outwards by its own flare. Where the walls of an
 * inside corner or a tight inside curve run into each other, that has to be repaired point by point,
 * and the foot came out torn. Here the outline of a level is the artwork together with a band of the
 * allowed flare around its edge: walls that meet leave one crease, by themselves. Two outlines above
 * each other are joined by triangles between their own points only.
 */
import earcut from 'earcut';
import type { Region, Ring, Vec2 } from './types';
import { difference, offset, regionArea, ringArea, simplify, strokePolylines, union } from './clip';
import { EdgeIndex } from './fair';

type P3 = [number, number, number];
/** `curve`: radius of the inside curve the point is on; none = no such curve. */
export interface FootPoint { at: Vec2; flare: number; curve?: number }

/** The most one piece of the bands' arcs turns, their sag, the least step from level to level, and how far simplifying may move an outline (mm). */
const ARC_TURN = Math.PI / 12, SAG = 0.003, STEP = 0.005, EPS = 0.0015;

/** With a foot that fits the room: two details a few hundredths of a millimetre apart must not meet. */
const LEAST_STEP = 0.001;

/** Where walls close off a corner of a hole, a floor smaller than this (mm²) is filled at the height it is closed. */
const PIT = 0.5;

/** Arcs that no level shows are drawn in pieces that turn this much. */
const HIDDEN_TURN = Math.PI / 4;

/**
 * Outline of two discs and what lies between them. `turn`: the most one piece of their arcs turns.
 * `bends`: how far the edge turns outwards at a and at b. Only that much of the discs, to the right
 * of a → b, can come to lie on the outline of the band; the rest is drawn in fewer pieces.
 */
function capsule(a: Vec2, ra: number, b: Vec2, rb: number, turn: number, bends?: readonly [number, number]): Ring {
  const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy);
  const arc = (c: Vec2, r: number, from: number, to: number): Ring => {
    const n = Math.max(1, Math.ceil((to - from) / Math.min(turn, 2 * Math.acos(Math.max(0, 1 - SAG / r)))));
    return Array.from({ length: n + 1 }, (_, i): Vec2 => {
      const t = from + ((to - from) * i) / n;
      return [c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)];
    });
  };
  const partly = (c: Vec2, r: number, from: number, to: number, seen: number, first: boolean): Ring => {
    const w = Math.min(to - from, Math.max(0, seen) + HIDDEN_TURN / 2), m = first ? from + w : to - w;
    const rest = (f: number, t: number) => { const n = Math.ceil((t - f) / HIDDEN_TURN - 1e-9); return Array.from({ length: Math.max(0, n - 1) }, (_, i): Vec2 => { const u = f + ((t - f) * (i + 1)) / n; return [c[0] + r * Math.cos(u), c[1] + r * Math.sin(u)]; }); };
    const end: Vec2 = first ? [c[0] + r * Math.cos(to), c[1] + r * Math.sin(to)] : [c[0] + r * Math.cos(from), c[1] + r * Math.sin(from)];
    if (to - m < 1e-9 || m - from < 1e-9) return arc(c, r, from, to);
    return first ? [...arc(c, r, from, m), ...rest(m, to), end] : [end, ...rest(from, m), ...arc(c, r, m, to)];
  };
  if (d <= Math.abs(ra - rb) + 1e-9) return arc(ra > rb ? a : b, Math.max(ra, rb), 0, 2 * Math.PI).slice(1);
  const t = Math.atan2(dy, dx), f = Math.acos((ra - rb) / d);
  if (bends) return [...partly(a, ra, t + f, t + 2 * Math.PI - f, bends[0], false), ...partly(b, rb, t - f, t + f, bends[1], true)];
  return [...arc(a, ra, t + f, t + 2 * Math.PI - f), ...arc(b, rb, t - f, t + f)];
}

/** The artwork with a band around its edge, as wide at each point as `r` says. `within`: what the outline has to go round as well. */
function grown(region: Region, loops: FootPoint[][], r: number[][], s: number, turn: number, bends?: number[][], within?: Region[]): Region[] {
  if (r.every((l) => l.every((x) => x === s))) { const all = offset([region], s, SAG); return within ? union(all, within) : all; }
  const rings: Ring[] = [], lines: Ring[] = [];
  loops.forEach((loop, k) => {
    const n = loop.length, q = r[k]!, full = (i: number) => q[i % n] === s && q[(i + 1) % n] === s;
    // Stretches with the whole flare are one line; start behind one that has not.
    let start = 0;
    while (start < n && full(start)) start++;
    if (start === n) { lines.push([...loop.map((p) => p.at), loop[0]!.at]); return; }
    let line: Ring = [];
    for (let i = start; i < start + n; i++) {
      const a = loop[i % n]!.at, b = loop[(i + 1) % n]!.at;
      if (full(i)) {
        if (!line.length) line.push(a);
        line.push(b);
        continue;
      }
      if (line.length) { lines.push(line); line = []; }
      const c = capsule(a, q[i % n]!, b, q[(i + 1) % n]!, turn, bends && [bends[k]![i % n]!, bends[k]![(i + 1) % n]!]);
      rings.push(ringArea(c) < 0 ? c.reverse() : c);
    }
    if (line.length) lines.push(line);
  });
  // Neighbours first, a few at a time: joining them all at once takes many times longer.
  let bands: Region[] = rings.map((outer) => ({ outer, holes: [] }));
  for (const many of [12, 12]) {
    if (bands.length <= many) break;
    const next: Region[] = [];
    for (let i = 0; i < bands.length; i += many) next.push(...union(bands.slice(i, i + many), []));
    bands = next;
  }
  return union([...(within ?? [region]), ...bands], lines.length ? strokePolylines(lines, 2 * s, lines.map(() => false), 'round', 'round') : []);
}

/** Triangles between an outline and the ones inside it. Edges between two points of one height are turned to rise where they can. */
function strip(outer: P3[], inner: P3[][], again = false): P3[][] | null {
  const pts = [outer, ...inner].flat(), holes: number[] = [];
  let at = outer.length;
  for (const h of inner) { holes.push(at); at += h.length; }
  const stride = 2 ** 26, whole = 3 * (pts.length + 2 * inner.length - 2);
  const cut = (flat: number[]) => { const t = earcut(flat, holes, 2); putBack(t, pts, [0, ...holes, pts.length]); return t; };
  let tri = cut(pts.flatMap(([x, y]) => [x, y]));
  // Two points of a corner a thousandth of a millimetre apart may cost it a triangle; seen from another side it finds them all.
  for (const t of again ? [0.7, 1.9, 3.3] : []) if (tri.length !== whole) tri = cut(pts.flatMap(([x, y]) => [x * Math.cos(t) - y * Math.sin(t), x * Math.sin(t) + y * Math.cos(t)]));
  if (tri.length !== whole) return null;
  // Two points of one outline: with a foot that fits the room (`fitted`) its points are not all at one height.
  const one = (a: number, b: number) => a < outer.length === b < outer.length;
  const next = (i: number) => (i % 3 === 2 ? i - 2 : i + 1), key = (i: number) => stride * tri[i]! + tri[next(i)]!;
  const turn = (a: P3, b: P3, c: P3) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const far = (a: P3, b: P3) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
  const edges = new Map<number, number>(), todo: number[] = [];
  for (let i = 0; i < tri.length; i++) {
    if (edges.has(key(i))) return null;
    edges.set(key(i), i);
    todo.push(i);
  }
  for (let budget = tri.length * 60; todo.length && budget > 0; budget--) {
    const i = todo.pop()!, a = tri[i]!, b = tri[next(i)]!, j = edges.get(b * stride + a);
    if (j === undefined) continue;
    const c = tri[next(next(i))]!, d = tri[next(next(j))]!, A = pts[a]!, B = pts[b]!, C = pts[c]!, D = pts[d]!;
    const flat = one(a, b), level = one(c, d);
    if (level && !flat) continue;
    if (flat === level && far(C, D) >= far(A, B) - 1e-10) continue;
    if (turn(C, D, B) <= 1e-10 || turn(D, C, A) <= 1e-10) continue;
    const changed = [i, next(i), next(next(i)), j, next(j), next(next(j))];
    for (const k of changed) edges.delete(key(k));
    tri[i] = c; tri[changed[1]!] = d; tri[changed[2]!] = b;
    tri[j] = d; tri[changed[4]!] = c; tri[changed[5]!] = a;
    for (const k of changed) { edges.set(key(k), k); todo.push(k); }
  }
  const out: P3[][] = [];
  for (let i = 0; i < tri.length; i += 3) {
    const f = [pts[tri[i]!]!, pts[tri[i + 1]!]!, pts[tri[i + 2]!]!];
    out.push(turn(f[0]!, f[1]!, f[2]!) < 0 ? f.reverse() : f);
  }
  return out;
}

/** Earcut leaves out points on a straight line; the strip above or below still has them. */
function putBack(tri: number[], pts: P3[], rings: number[]): void {
  const used = new Uint8Array(pts.length);
  for (const i of tri) used[i] = 1;
  for (let r = 0; r + 1 < rings.length; r++) {
    const from = rings[r]!, n = rings[r + 1]! - from;
    for (let i = 0; i < n; i++) {
      if (used[from + i]) continue;
      let a = i, b = i;
      while (!used[from + ((a + n) % n)] && i - a < n) a--;
      while (!used[from + (b % n)] && b - i < n) b++;
      const [u, v] = [from + ((a + n) % n), from + (b % n)], p = from + i;
      for (let k = 0; k < tri.length; k++) {
        const x = tri[k]!, m = k % 3 === 2 ? k - 2 : k + 1, y = tri[m]!;
        if (!((x === u && y === v) || (x === v && y === u))) continue;
        const c = tri[m % 3 === 2 ? m - 2 : m + 1]!;
        tri[m] = p;
        tri.push(p, y, c);
        used[p] = 1;
        break;
      }
    }
  }
}

const inside = (p: Vec2, r: Ring) => {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i]!, b = r[j]!;
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
};

/** Heights along an outline are evened out over this length to each side (mm). */
const EVEN_OUT = 0.3;

/** An outline whose height changes on the way gets a point at least this often there (mm). */
const RISE_PIECE = 0.25;

/** An outline with its heights, and points between where they change. */
function lifted(ring: Ring, height: (p: Vec2) => P3): P3[] {
  const ends = ring.map(height);
  return evenHeights(ends.flatMap((a, i) => {
    const b = ends[(i + 1) % ends.length]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(l / RISE_PIECE);
    if (n < 2) return [a];
    const between = Array.from({ length: n - 1 }, (_, k): P3 => height([a[0] + ((b[0] - a[0]) * (k + 1)) / n, a[1] + ((b[1] - a[1]) * (k + 1)) / n]));
    return b[2] === a[2] && between.every((q) => q[2] === a[2]) ? [a] : [a, ...between];
  }));
}

/**
 * Walls that meet in an inside corner may have different room at the foot, and so another height at
 * the same level: along the outline the one then runs over into the other.
 */
function evenHeights(ring: P3[]): P3[] {
  const n = ring.length;
  if (ring.every((p) => p[2] === ring[0]![2])) return ring;
  const run = [0];
  ring.forEach((p, i) => { const q = ring[(i + 1) % n]!; run.push(run[i]! + Math.hypot(q[0] - p[0], q[1] - p[1])); });
  const all = run[n]!, w = Math.min(EVEN_OUT, all / 4), steps = 6;
  return ring.map((p, i) => {
    let sum = p[2] * steps, weight = steps;
    for (const dir of [1, -1]) {
      let j = i;
      for (let k = 1; k < steps; k++) {
        // The place `far` along the outline, and between which two points it is.
        const far = (run[i]! + (dir * w * k) / steps + all) % all;
        while (!(run[j]! <= far && far <= run[j + 1]!)) j = (j + dir + n) % n;
        const l = run[j + 1]! - run[j]!, a = ring[j]![2], b = ring[(j + 1) % n]![2];
        sum += (steps - k) * (l > 0 ? a + ((b - a) * (far - run[j]!)) / l : a);
        weight += steps - k;
      }
    }
    return [p[0], p[1], sum / weight];
  });
}

/** Least radius of the rounding at the foot, as a share of the room there. */
const LEAST_ROUND = 0.25;

/** The same on an inside curve hardly wider than the foot: a wall that comes to a point at its foot stands in folds. */
const CURVE_ROUND = 0.4;

/**
 * The levels of a wall that has only `flare` of room at its foot (the profile has more). The rounding
 * is made with a smaller radius, so that it still runs out level with the floor; cut off where the
 * room ends, it left a step there, which showed as a dark stroke. The wall keeps its slope as long
 * as a rounding of a quarter of the room fits below it, and is steeper where there is less, and a
 * little more so on a tight inside curve (of radius `curve`).
 */
export function fitted(levels: { z: number; s: number }[], flare: number, curve = Infinity): { z: number; s: number }[] {
  const H = levels[0]!.z, n = levels.length - 1, first = levels[1]!, whole = levels[n]!.s;
  if (n < 2 || flare >= whole) return levels;
  const slope = Math.atan2(first.s, H - first.z), f = Math.max(flare, 1e-6);
  let a = slope, r = ((f - H * Math.tan(slope)) * Math.cos(slope)) / (1 - Math.sin(slope));
  const least = f * (LEAST_ROUND + (CURVE_ROUND - LEAST_ROUND) * Math.max(0, Math.min(1, 2 - curve / whole)));
  if (r < least) {
    r = least;
    // The straight wall from the artwork's edge that touches a circle of radius r standing on the floor at the end of the room.
    a = Math.atan2(f, H - r) - Math.asin(r / Math.hypot(f, H - r));
  }
  return levels.map((l, k) => {
    if (!k) return l;
    const t = ((Math.PI / 2 - a) * (n - k)) / (n - 1);
    return { z: k === n ? 0 : r * (1 - Math.cos(t)), s: f - r * Math.sin(t) };
  });
}

/**
 * `loops`: the points of the artwork's outer ring and holes with the largest flare at each. Null when
 * the outlines cannot be nested; the caller then takes the older way. With `round` the rounding of the foot fits the room it has (`fitted`).
 */
export function evenFoot(region: Region, levels: { z: number; s: number }[], loops: FootPoint[][], round = false): { walls: P3[][]; base: Region } | null {
  const walls: P3[][] = [];
  let r = loops.map((l) => l.map(() => 0)), last = region;
  const whole = levels.at(-1)!.s, tight = round && loops.some((l) => l.some((p) => p.flare < whole));
  const own = tight ? loops.map((l) => l.map((p) => fitted(levels, p.flare, p.curve))) : null;
  const edge = tight ? new EdgeIndex(loops.map((l) => l.map((p) => p.at)), Math.max(1, 2 * whole)) : null;
  /** How far the outline turns at a point, outwards positive. */
  const bends = round ? loops.map((l) => l.map(({ at: p }, i) => {
    const o = l[(i + l.length - 1) % l.length]!.at, q = l[(i + 1) % l.length]!.at, ux = p[0] - o[0], uy = p[1] - o[1], vx = q[0] - p[0], vy = q[1] - p[1];
    return Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  })) : undefined;
  /** Height of a point of level k: that of the wall it belongs to. */
  const height = (k: number) => ([x, y]: Vec2): P3 => {
    const z = levels[k]!.z, h = own && k < levels.length - 1 ? edge!.nearest([x, y]) : null;
    if (!h) return [x, y, z];
    const { ring, i } = edge!.edges[h.edge]!, a = own![ring]![i]![k]!.z, b = own![ring]![(i + 1) % loops[ring]!.length]![k]!.z;
    return [x, y, a === b ? a : a + (b - a) * h.t];
  };
  let up = [region.outer, ...region.holes].map((ring) => ring.map(([x, y]): P3 => [x, y, levels[0]!.z]));
  for (let k = 1; k < levels.length; k++) {
    const { s } = levels[k]!;
    r = r.map((l, i) => l.map((was, j) => {
      const { flare } = loops[i]![j]!;
      if (own) return flare >= whole ? s : own[i]![j]![k]!.s;
      return flare >= s ? s : Math.max(flare, was + STEP);
    }));
    const band = grown(region, loops, r, s, round ? ARC_TURN : Math.PI, bends, own ? offset([last], LEAST_STEP) : undefined);
    const all = own ? band : k > 1 ? union(band, [last]) : band;
    const level = (eps: number) => {
      const of = (eps ? simplify(all, eps) : all).filter((x) => regionArea(x) > 0);
      const g = of.length === 1 ? of[0] : of.find((x) => inside(region.outer[0]!, x.outer));
      if (!g || (eps && difference([last], [g]).length)) return null;
      // A hole that is filled or parts in two would leave the foot unmatched.
      const holes = last.holes.map((h) => g.holes.filter((x) => inside(x[0]!, h)).sort((a, b) => Math.abs(ringArea(b)) - Math.abs(ringArea(a))));
      if (holes.some((h) => !h.length || h.slice(1).some((x) => Math.abs(ringArea(x)) > PIT))) return undefined;
      const next: Region = { outer: g.outer, holes: holes.map((h) => h[0]!) };
      const low = [next.outer, ...next.holes].map((ring) => (own && k < levels.length - 1 ? lifted(ring, height(k)) : ring.map(height(k))));
      const strips = low.map((ring, i) => (i ? strip(up[i]!, [ring], round) : strip(ring, [up[0]!], round)));
      if (!strips.some((x) => !x)) return { next, low, strips: strips as P3[][][] };
      // Simplified, two outlines a thousandth of a millimetre apart may touch.
      return round ? null : undefined;
    };
    let made: ReturnType<typeof level> = null;
    for (const eps of round ? [EPS, EPS / 4, 0] : [EPS, 0]) if ((made = level(eps)) !== null) break;
    if (!made) return null;
    for (const x of made.strips) for (const f of x) walls.push(f);
    last = made.next;
    up = made.low;
  }
  return { walls, base: last };
}
