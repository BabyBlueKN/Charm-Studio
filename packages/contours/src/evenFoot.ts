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

type P3 = [number, number, number];
export interface FootPoint { at: Vec2; flare: number }

/** Sag of the bands' arcs, the least step from level to level, and how far simplifying may move an outline (mm). */
const SAG = 0.003, STEP = 0.005, EPS = 0.0015;

/** Where walls close off a corner of a hole, a floor smaller than this (mm²) is filled at the height it is closed. */
const PIT = 0.5;

/** Outline of two discs and what lies between them. */
function capsule(a: Vec2, ra: number, b: Vec2, rb: number): Ring {
  const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy);
  const arc = (c: Vec2, r: number, from: number, to: number): Ring => {
    const n = Math.max(1, Math.ceil((to - from) / (2 * Math.acos(Math.max(0, 1 - SAG / r)))));
    return Array.from({ length: n + 1 }, (_, i): Vec2 => {
      const t = from + ((to - from) * i) / n;
      return [c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)];
    });
  };
  if (d <= Math.abs(ra - rb) + 1e-9) return arc(ra > rb ? a : b, Math.max(ra, rb), 0, 2 * Math.PI).slice(1);
  const t = Math.atan2(dy, dx), f = Math.acos((ra - rb) / d);
  return [...arc(a, ra, t + f, t + 2 * Math.PI - f), ...arc(b, rb, t - f, t + f)];
}

/** The artwork with a band around its edge, as wide at each point as `r` says. */
function grown(region: Region, loops: FootPoint[][], r: number[][], s: number): Region[] {
  if (r.every((l) => l.every((x) => x === s))) return offset([region], s, SAG);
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
      const c = capsule(a, q[i % n]!, b, q[(i + 1) % n]!);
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
  return union([region, ...bands], lines.length ? strokePolylines(lines, 2 * s, lines.map(() => false), 'round', 'round') : []);
}

/** Triangles between an outline and the ones inside it. Edges between two points of one height are turned to rise where they can. */
function strip(outer: P3[], inner: P3[][]): P3[][] | null {
  const pts = [outer, ...inner].flat(), holes: number[] = [];
  let at = outer.length;
  for (const h of inner) { holes.push(at); at += h.length; }
  const tri = earcut(pts.flatMap(([x, y]) => [x, y]), holes, 2), stride = 2 ** 26;
  putBack(tri, pts, [0, ...holes, pts.length]);
  if (tri.length !== 3 * (pts.length + 2 * inner.length - 2)) return null;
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
    const flat = A[2] === B[2], level = C[2] === D[2];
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

/**
 * `loops`: the points of the artwork's outer ring and holes with the largest flare at each. Null when
 * the outlines cannot be nested; the caller then takes the older way.
 */
export function evenFoot(region: Region, levels: { z: number; s: number }[], loops: FootPoint[][]): { walls: P3[][]; base: Region } | null {
  const walls: P3[][] = [];
  let r = loops.map((l) => l.map(() => 0)), last = region;
  for (let k = 1; k < levels.length; k++) {
    const { s, z } = levels[k]!, high = levels[k - 1]!.z;
    r = r.map((l, i) => l.map((was, j) => (loops[i]![j]!.flare >= s ? s : Math.max(loops[i]![j]!.flare, was + STEP))));
    let g: Region | undefined;
    for (const eps of [EPS, 0]) {
      const all = k > 1 ? union(grown(region, loops, r, s), [last]) : grown(region, loops, r, s), of = (eps ? simplify(all, eps) : all).filter((x) => regionArea(x) > 0);
      g = of.length === 1 ? of[0] : of.find((x) => inside(region.outer[0]!, x.outer));
      if (g && !difference([last], [g]).length) break;
    }
    if (!g) return null;
    // A hole that is filled or parts in two would leave the foot unmatched.
    const holes = last.holes.map((h) => g.holes.filter((x) => inside(x[0]!, h)).sort((a, b) => Math.abs(ringArea(b)) - Math.abs(ringArea(a))));
    if (holes.some((h) => !h.length || h.slice(1).some((x) => Math.abs(ringArea(x)) > PIT))) return null;
    const next: Region = { outer: g.outer, holes: holes.map((h) => h[0]!) };
    const low = (ring: Ring) => ring.map(([x, y]): P3 => [x, y, z]), up = (ring: Ring) => ring.map(([x, y]): P3 => [x, y, high]);
    const strips = [strip(low(next.outer), [up(last.outer)]), ...last.holes.map((h, i) => strip(up(h), [low(next.holes[i]!)]))];
    if (strips.some((x) => !x)) return null;
    for (const x of strips) for (const f of x!) walls.push(f);
    last = next;
  }
  return { walls, base: last };
}
