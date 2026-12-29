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
import { SCALE, difference, offset, regionArea, ringArea, simplify, strokePolylines, union } from './clip';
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
 */
function capsule(a: Vec2, ra: number, b: Vec2, rb: number, turn: number): Ring {
  const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy);
  const arc = (c: Vec2, r: number, from: number, to: number): Ring => {
    const n = Math.max(1, Math.ceil((to - from) / Math.min(turn, 2 * Math.acos(Math.max(0, 1 - SAG / r)))));
    return Array.from({ length: n + 1 }, (_, i): Vec2 => {
      const t = from + ((to - from) * i) / n;
      return [c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)];
    });
  };
  if (d <= Math.abs(ra - rb) + 1e-9) return arc(ra > rb ? a : b, Math.max(ra, rb), 0, 2 * Math.PI).slice(1);
  const t = Math.atan2(dy, dx), f = Math.acos((ra - rb) / d);
  return [...arc(a, ra, t + f, t + 2 * Math.PI - f), ...arc(b, rb, t - f, t + f)];
}

/**
 * The band along a line with a width at each point, as one outline that crosses itself: what the capsules
 * of all its pieces cover together, without joining them first. It is made of the strip along each side of
 * each piece and the wedge between two strips where the line bends away from them, and goes back to
 * the line where it bends towards them, so nothing in it counts less than nothing.
 * `closed`: the last point is joined to the first. `bends`: how far the edge turns outwards at the two ends of an open
 * line. Only that much of the round there can come to lie on the outline; the rest, and the left side, is drawn in fewer pieces.
 */
export function sweptBand(at: Vec2[], r: number[], turn: number, closed: boolean, bends: readonly [number, number]): Ring {
  const n = closed ? at.length : at.length - 1, to = (i: number) => at[(i + 1) % at.length]!, wide = (i: number) => r[i % r.length]!;
  const dir: number[] = [], open: number[] = [], out: Ring = [];
  for (let i = 0; i < n; i++) {
    const a = at[i]!, b = to(i), dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy);
    dir.push(d > 0 ? Math.atan2(dy, dx) : dir[i - 1] ?? 0);
    // Seen from the direction of the piece, where the straight line touches the disc at each end.
    open.push(Math.acos(Math.max(-1, Math.min(1, (wide(i) - wide(i + 1)) / Math.max(d, 1e-12)))));
  }
  const put = (c: Vec2, by: number, t: number) => { out.push([c[0] + by * Math.cos(t), c[1] + by * Math.sin(t)]); };
  const wedge = (c: Vec2, by: number, from: number, angle: number, most: number) => {
    const k = Math.ceil(angle / Math.min(most, 2 * Math.acos(Math.max(0, 1 - SAG / Math.max(by, 1e-9)))) - 1e-9);
    for (let i = 1; i < k; i++) put(c, by, from + (angle * i) / k);
  };
  const bend = (i: number, j: number) => { const t = dir[j]! - dir[i]!; return t > Math.PI ? t - 2 * Math.PI : t <= -Math.PI ? t + 2 * Math.PI : t; };
  // Along the right side, where the outside is.
  for (let i = 0; i < n; i++) {
    const right = dir[i]! - open[i]!;
    put(at[i]!, wide(i), right);
    put(to(i), wide(i + 1), right);
    if (i === n - 1 && !closed) break;
    const j = (i + 1) % n, angle = bend(i, j) + open[i]! - open[j]!;
    if (angle > 0) wedge(to(i), wide(i + 1), right, angle, turn);
    else out.push(to(i));
  }
  const last = n - 1;
  if (closed) { put(at[0]!, wide(0), dir[0]! - open[0]!); out.push(at[0]!); } else {
    const seen = Math.min(2 * open[last]!, Math.max(0, bends[1]) + HIDDEN_TURN / 2), from = dir[last]! - open[last]!;
    wedge(to(last), wide(last + 1), from, seen, turn);
    put(to(last), wide(last + 1), from + seen);
    wedge(to(last), wide(last + 1), from + seen, 2 * open[last]! - seen, HIDDEN_TURN);
  }
  // Back along the left side, inside the artwork.
  for (let i = last; i >= 0; i--) {
    const left = dir[i]! + open[i]!;
    put(to(i), wide(i + 1), left);
    put(at[i]!, wide(i), left);
    if (!i && !closed) break;
    const j = (i + n - 1) % n, angle = -bend(j, i) + open[j]! - open[i]!;
    if (angle > 0) wedge(at[i]!, wide(i), left, angle, HIDDEN_TURN);
    else out.push(at[i]!);
  }
  if (closed) { put(at[0]!, wide(0), dir[last]! + open[last]!); out.push(at[0]!); } else {
    const all = 2 * Math.PI - 2 * open[0]!, seen = Math.min(all, Math.max(0, bends[0]) + HIDDEN_TURN / 2), from = dir[0]! + open[0]!;
    wedge(at[0]!, wide(0), from, all - seen, HIDDEN_TURN);
    put(at[0]!, wide(0), from + all - seen);
    wedge(at[0]!, wide(0), from + all - seen, seen, turn);
  }
  return out;
}

/** An outline is straight, not a curve in short pieces, from this length on (mm). */
const LONG = 0.4;

/** Outlines are joined on a grid of 0.0001 mm: a point this near (mm) to where it belongs was moved by that. */
const ON_GRID = 3e-4;

/**
 * An outline with each point beside a long straight edge exactly where that edge and the band's width
 * put it. On the grid two triangles of one straight wall lean apart by a hair, and such a body cannot be cut in the kernel.
 */
function exactly(ring: Ring, edges: EdgeIndex, wide: (ring: number, i: number) => readonly [number, number]): Ring {
  const out: Ring = [];
  for (const q of ring) {
    const found: { x: number; y: number; c: number; off: number }[] = [];
    for (const k of edges.around(q, LONG)) {
      const { ring: g, i, a, b } = edges.edges[k]!, dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy), [ra, rb] = wide(g, i);
      if (Math.abs(ra - rb) >= l) continue;
      // The line that touches both discs on the outside, right of a → b.
      const sin = (ra - rb) / l, cos = Math.sqrt(1 - sin * sin), ux = dx / l, uy = dy / l, x = cos * uy + sin * ux, y = sin * uy - cos * ux;
      const c = x * a[0] + y * a[1] + ra, off = x * q[0] + y * q[1] - c;
      if (Math.abs(off) > ON_GRID) continue;
      const along = (q[0] - a[0] - ra * x) * -y + (q[1] - a[1] - ra * y) * x, whole = (b[0] - a[0] + (rb - ra) * x) * -y + (b[1] - a[1] + (rb - ra) * y) * x;
      if (along < -ON_GRID || along > whole + ON_GRID) continue;
      found.push({ x, y, c, off });
    }
    let to: Vec2 = q;
    if (found.length) {
      const line = found.reduce((m, f) => (Math.abs(f.off) < Math.abs(m.off) ? f : m)), lean = (f: typeof line) => Math.abs(line.x * f.y - line.y * f.x);
      const other = found.reduce((m, f) => (lean(f) > lean(m) ? f : m));
      to = [q[0] - line.off * line.x, q[1] - line.off * line.y];
      if (lean(other) > 1e-5) {
        const d = line.x * other.y - line.y * other.x, meet: Vec2 = [(line.c * other.y - other.c * line.y) / d, (line.x * other.c - other.x * line.c) / d];
        if (Math.hypot(meet[0] - q[0], meet[1] - q[1]) < 5 * ON_GRID) to = meet;
      }
    }
    // One point where two straight pieces go on almost alike: a second one would make a sliver between them.
    const was = out[out.length - 1];
    if (!was || Math.hypot(to[0] - was[0], to[1] - was[1]) > (found.length ? EPS : 1e-6)) out.push(to);
  }
  // Two points a hair apart may have changed places on their line: none may run back along it.
  for (let i = 0, still = 0; out.length > 3 && still < out.length; ) {
    const n = out.length, k = i % n, a = out[(k + n - 1) % n]!, b = out[k]!, c = out[(k + 1) % n]!, u = [b[0] - a[0], b[1] - a[1]] as const, v = [c[0] - b[0], c[1] - b[1]] as const;
    const back = u[0] * v[0] + u[1] * v[1] <= 0 && Math.min(Math.hypot(...u), Math.hypot(...v)) < 2 * ON_GRID;
    if (back) { out.splice(k, 1); i = Math.max(0, k - 1); still = 0; }
    else { i = k + 1; still++; }
  }
  return out;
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
    if (bends) {
      const at = (i: number) => loop[i % n]!.at, w = (i: number) => q[i % n]!, count = (from: number, is: boolean) => { let k = from; while (k < start + n && full(k) === is) k++; return k; };
      if (count(start, false) === start + n) { rings.push(sweptBand(loop.map((p) => p.at), q, turn, true, [0, 0])); return; }
      for (let i = start; i < start + n; ) {
        const narrow = !full(i), to = count(i, !narrow), run = Array.from({ length: to - i + 1 }, (_, k) => i + k);
        if (narrow) rings.push(sweptBand(run.map(at), run.map(w), turn, false, [bends[k]![i % n]!, bends[k]![to % n]!]));
        else lines.push(run.map(at));
        i = to;
      }
      return;
    }
    for (let i = start; i < start + n; i++) {
      const a = loop[i % n]!.at, b = loop[(i + 1) % n]!.at;
      if (full(i)) {
        if (!line.length) line.push(a);
        line.push(b);
        continue;
      }
      if (line.length) { lines.push(line); line = []; }
      const c = capsule(a, q[i % n]!, b, q[(i + 1) % n]!, turn);
      rings.push(ringArea(c) < 0 ? c.reverse() : c);
    }
    if (line.length) lines.push(line);
  });
  // Neighbours first, a few at a time: joining them all at once takes many times longer.
  let bands: Region[] = rings.map((outer) => ({ outer, holes: [] }));
  for (const many of bends ? [] : [12, 12]) {
    if (bands.length <= many) break;
    const next: Region[] = [];
    for (let i = 0; i < bands.length; i += many) next.push(...union(bands.slice(i, i + many), []));
    bands = next;
  }
  return union([...(within ?? [region]), ...bands], lines.length ? strokePolylines(lines, 2 * s, lines.map(() => false), 'round', 'round') : []);
}

/**
 * Simplified, but for the ends of long straight pieces: with the next point of the rounding in place of
 * such an end, the long wall would get a triangle that leans by a hair.
 */
function simpler(rs: Region[], eps: number): Region[] {
  const key = (p: Vec2) => Math.round(p[0] * SCALE) * 2 ** 27 + Math.round(p[1] * SCALE), kept = new Set(simplify(rs, eps).flatMap((g) => [g.outer, ...g.holes]).flatMap((x) => x.map(key)));
  const near = (p: Vec2, q: Vec2) => Math.hypot(q[0] - p[0], q[1] - p[1]);
  const thin = (x: Ring) => {
    const n = x.length, end = x.map((p, i) => near(p, x[(i + n - 1) % n]!) > LONG || near(p, x[(i + 1) % n]!) > LONG);
    // A point a hair from such an end would only make a sliver.
    return x.filter((p, i) => end[i] || (kept.has(key(p)) && ![i + n - 1, i + 1].some((k) => end[k % n] && near(p, x[k % n]!) < eps)));
  };
  return rs.map((g) => ({ outer: thin(g.outer), holes: g.holes.map(thin).filter((x) => x.length > 2) })).filter((g) => g.outer.length > 2);
}

/** Twice the area (mm²) of a triangle that is nothing but a line. */
const NO_HEIGHT = 1e-8;

/** Triangles between an outline and the ones inside it. Edges between two points of one height are turned to rise where they can. */
export function strip(outer: P3[], inner: P3[][], again = false, least = NO_HEIGHT): P3[][] | null {
  const pts = [outer, ...inner].flat(), holes: number[] = [];
  let at = outer.length;
  for (const h of inner) { holes.push(at); at += h.length; }
  const turn = (a: P3, b: P3, c: P3) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const whole = 3 * (pts.length + 2 * inner.length - 2);
  const cut = (flat: number[]) => { const t = earcut(flat, holes, 2); putBack(t, pts, [0, ...holes, pts.length]); return t; };
  let tri = cut(pts.flatMap(([x, y]) => [x, y]));
  // Where points of both outlines are on one straight line it leaves one out; seen from another side it finds them all.
  for (const t of again ? [0.7, 1.9, 3.3] : []) if (tri.length !== whole) tri = cut(pts.flatMap(([x, y]) => [x * Math.cos(t) - y * Math.sin(t), x * Math.sin(t) + y * Math.cos(t)]));
  if (again && tri.length === whole - 3) fillGaps(tri, [0, ...holes, pts.length]);
  if (tri.length !== whole) return null;
  // Two points of one outline: with a foot that fits the room (`fitted`) its points are not all at one height.
  const one = (a: number, b: number) => a < outer.length === b < outer.length;
  const next = (i: number) => (i % 3 === 2 ? i - 2 : i + 1);
  const far = (a: P3, b: P3) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
  // The other side of every edge, -1 at the rim; found by the edges that leave each point.
  const twin = new Int32Array(tri.length).fill(-1), leaving = new Int32Array(pts.length).fill(-1), after = new Int32Array(tri.length), todo: number[] = [];
  const from = (a: number, b: number) => { let i = leaving[a]!; while (i >= 0 && tri[next(i)] !== b) i = after[i]!; return i; };
  for (let i = 0; i < tri.length; i++) {
    const a = tri[i]!, b = tri[next(i)]!, j = from(b, a);
    if (from(a, b) >= 0) return null;
    after[i] = leaving[a]!;
    leaving[a] = i;
    if (j >= 0) { twin[i] = j; twin[j] = i; }
    todo.push(i);
  }
  const pair = (i: number, j: number) => { twin[i] = j; if (j >= 0) twin[j] = i; };
  for (let budget = tri.length * 60; todo.length && budget > 0; budget--) {
    const i = todo.pop()!, a = tri[i]!, b = tri[next(i)]!, j = twin[i]!;
    if (j < 0) continue;
    const c = tri[next(next(i))]!, d = tri[next(next(j))]!, A = pts[a]!, B = pts[b]!, C = pts[c]!, D = pts[d]!;
    const flat = one(a, b), level = one(c, d);
    // Seen so, there may be a triangle of no height on such a line. No body can be cut that has one.
    // One folded back by a hair is never wanted: the two triangles take the other way across, and lie flat.
    const thin = Math.min(turn(A, B, C), turn(B, A, D));
    if (thin >= 0 && (!again || thin > least)) {
      if (level && !flat) continue;
      if (flat === level && far(C, D) >= far(A, B) - 1e-10) continue;
    }
    const low = again ? Math.max(least, 1e-10) : 1e-10;
    if (turn(C, D, B) <= low || turn(D, C, A) <= low) continue;
    const i1 = next(i), i2 = next(i1), j1 = next(j), j2 = next(j1), bc = twin[i1]!, ca = twin[i2]!, ad = twin[j1]!, db = twin[j2]!;
    tri[i] = c; tri[i1] = d; tri[i2] = b;
    tri[j] = d; tri[j1] = c; tri[j2] = a;
    pair(i1, db); pair(i2, bc); pair(j1, ca); pair(j2, ad);
    todo.push(i, i1, i2, j, j1, j2);
  }
  if (again) for (let i = 0; i < tri.length; i += 3) if (turn(pts[tri[i]!]!, pts[tri[i + 1]!]!, pts[tri[i + 2]!]!) <= least) return null;
  const out: P3[][] = [], used = new Uint8Array(again ? tri.length : 0);
  // The two triangles of a straight piece of wall are one face.
  if (again) for (let i = 0; i < tri.length; i++) {
    const j = twin[i]!, t = i - (i % 3);
    if (j < 0 || used[t] || used[j - (j % 3)]) continue;
    const A = pts[tri[i]!]!, B = pts[tri[next(i)]!]!, C = pts[tri[next(next(i))]!]!, D = pts[tri[next(next(j))]!]!;
    if (far(B, C) < LONG * LONG && far(C, A) < LONG * LONG) continue;
    const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]] as const, v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]] as const;
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]] as const;
    if (Math.abs((D[0] - A[0]) * n[0] + (D[1] - A[1]) * n[1] + (D[2] - A[2]) * n[2]) > 1e-9 * Math.hypot(...n)) continue;
    // No corner of the face is hollow, or straight.
    if (turn(C, A, D) < NO_HEIGHT || turn(D, B, C) < NO_HEIGHT) continue;
    used[t] = used[j - (j % 3)] = 1;
    out.push([A, D, B, C]);
  }
  for (let i = 0; i < tri.length; i += 3) {
    if (used[i]) continue;
    // As it is, also a fold that stays: turned over by itself it would not go with the ones beside it.
    out.push([pts[tri[i]!]!, pts[tri[i + 1]!]!, pts[tri[i + 2]!]!]);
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

/** A thin triangle over a very short edge of an outline is left out now and then: the gap has its three corners. */
function fillGaps(tri: number[], rings: number[]): void {
  const edges = new Set<string>(), has = (a: number, b: number) => edges.has(`${a},${b}`);
  tri.forEach((a, i) => edges.add(`${a},${tri[i % 3 === 2 ? i - 2 : i + 1]}`));
  for (let r = 0; r + 1 < rings.length; r++) for (let i = rings[r]!; i < rings[r + 1]!; i++) {
    const n = i + 1 < rings[r + 1]! ? i + 1 : rings[r]!;
    if (has(i, n) || has(n, i)) continue;
    for (const [a, b] of [[i, n], [n, i]] as const) {
      const at = tri.findIndex((c, k) => { const q = tri[k % 3 === 2 ? k - 2 : k + 1]!; return q === a && !has(a, c) && has(b, c) && !has(c, b); });
      if (at >= 0) { tri.push(b, a, tri[at]!); break; }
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
  const edge = round ? new EdgeIndex(loops.map((l) => l.map((p) => p.at)), Math.max(1, 2 * whole)) : null;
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
    const level = (eps: number, exact = round) => {
      const of = (eps ? (exact ? simpler(all, eps) : simplify(all, eps)) : all).filter((x) => regionArea(x) > 0);
      const g = of.length === 1 ? of[0] : of.find((x) => inside(region.outer[0]!, x.outer));
      if (!g || (eps && difference([last], [g]).length)) return null;
      // A hole that is filled or parts in two would leave the foot unmatched.
      const holes = last.holes.map((h) => g.holes.filter((x) => inside(x[0]!, h)).sort((a, b) => Math.abs(ringArea(b)) - Math.abs(ringArea(a))));
      if (holes.some((h) => !h.length || h.slice(1).some((x) => Math.abs(ringArea(x)) > PIT))) return undefined;
      const rings = [g.outer, ...holes.map((h) => h[0]!)], wide = (l: number, i: number) => [r[l]![i]!, r[l]![(i + 1) % r[l]!.length]!] as const;
      const [outer, ...inner] = edge && exact ? rings.map((x) => exactly(x, edge, wide)) : rings, next: Region = { outer: outer!, holes: inner };
      const low = [next.outer, ...next.holes].map((ring) => (own && k < levels.length - 1 ? lifted(ring, height(k)) : ring.map(height(k))));
      const least = exact ? NO_HEIGHT : -Infinity;
      const strips = low.map((ring, i) => (i ? strip(up[i]!, [ring], round, least) : strip(ring, [up[0]!], round, least)));
      if (!strips.some((x) => !x)) return { next, low, strips: strips as P3[][][] };
      // Simplified, two outlines a thousandth of a millimetre apart may touch.
      return round ? null : undefined;
    };
    let made: ReturnType<typeof level> = null;
    for (const eps of round ? [EPS, EPS / 4, 0] : [EPS, 0]) if ((made = level(eps)) !== null) break;
    // Then as the grid leaves it: better a hair from flat than a step in the wall.
    if (round && !made) for (const eps of [EPS, EPS / 4, 0]) if ((made = level(eps, false))) break;
    if (!made) return null;
    for (const x of made.strips) for (const f of x) walls.push(f);
    last = made.next;
    up = made.low;
  }
  return { walls, base: last };
}
