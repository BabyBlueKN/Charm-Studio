/**
 * Path editing on polylines in millimetres: pick a position anywhere along a path (not only at
 * vertices), split there, delete the span between two picks, join and close. Pure functions; the
 * input is never modified. These are the geometry half of partial path deletion (cookie production
 * plan, P1 item 10); the document layer decides identity and which paths must stay closed.
 *
 * Positions are (segment, t): segment i runs from points[i] to points[i + 1] (for a closed path the
 * last segment returns to points[0]); t is 0..1 along it.
 */
import type { Vec2 } from './types';

export interface Path {
  points: Vec2[];
  closed: boolean;
}

export interface PathPos {
  seg: number;
  t: number;
}

/** Points closer than this (mm) are the same point. Far below print resolution, above float noise. */
export const PATH_EPS = 1e-6;

const dist = (a: Vec2, b: Vec2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const lerp = (a: Vec2, b: Vec2, t: number): Vec2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

export function segmentCount(p: Path): number {
  const n = p.points.length;
  return n < 2 ? 0 : p.closed ? n : n - 1;
}

function segEnds(p: Path, i: number): [Vec2, Vec2] {
  return [p.points[i]!, p.points[(i + 1) % p.points.length]!];
}

export function pathLength(p: Path): number {
  let L = 0;
  for (let i = 0; i < segmentCount(p); i++) L += dist(...segEnds(p, i));
  return L;
}

export function pointAt(p: Path, pos: PathPos): Vec2 {
  const [a, b] = segEnds(p, pos.seg);
  return lerp(a, b, pos.t);
}

/** Distance along the path from its first point to `pos`. */
export function arcLengthAt(p: Path, pos: PathPos): number {
  let L = 0;
  for (let i = 0; i < pos.seg; i++) L += dist(...segEnds(p, i));
  return L + dist(...segEnds(p, pos.seg)) * pos.t;
}

/** The position at arc length `s` (clamped to the path; wrapped for closed paths). */
export function posAtLength(p: Path, s: number): PathPos {
  const n = segmentCount(p);
  if (n === 0) throw new Error('path has no segments');
  const L = pathLength(p);
  if (p.closed && L > 0) s = ((s % L) + L) % L;
  else s = Math.min(Math.max(s, 0), L);
  for (let i = 0; i < n; i++) {
    const l = dist(...segEnds(p, i));
    if (s <= l || i === n - 1) return { seg: i, t: l > 0 ? Math.min(1, s / l) : 0 };
    s -= l;
  }
  return { seg: n - 1, t: 1 };
}

/** Nearest position on the path to `q` (what a click on a line picks). */
export function nearestOnPath(p: Path, q: Vec2): { pos: PathPos; point: Vec2; distance: number } {
  const n = segmentCount(p);
  if (n === 0) throw new Error('path has no segments');
  let best = { pos: { seg: 0, t: 0 }, point: p.points[0]!, distance: Infinity };
  for (let i = 0; i < n; i++) {
    const [a, b] = segEnds(p, i);
    const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.min(1, Math.max(0, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / l2)) : 0;
    const pt = lerp(a, b, t), d = dist(pt, q);
    if (d < best.distance) best = { pos: { seg: i, t }, point: pt, distance: d };
  }
  return best;
}

/** Append without creating near-duplicate consecutive points. */
function push(out: Vec2[], v: Vec2) {
  const last = out[out.length - 1];
  if (!last || dist(last, v) > PATH_EPS) out.push([v[0], v[1]]);
}

/**
 * The points of the path from arc length s0 forward to s1 (s0 <= s1 for open paths; for closed
 * paths the walk may wrap once, with s1 - s0 in [0, L]).
 */
function walk(p: Path, s0: number, s1: number): Vec2[] {
  const out: Vec2[] = [];
  const L = pathLength(p), n = segmentCount(p);
  push(out, pointAt(p, posAtLength(p, s0)));
  // Cumulative start length of each segment, unrolled twice for closed paths.
  let acc = 0;
  const rounds = p.closed ? 2 : 1;
  for (let r = 0; r < rounds; r++) {
    for (let i = 0; i < n; i++) {
      const end = acc + dist(...segEnds(p, i));
      if (end > s0 + PATH_EPS && end < s1 - PATH_EPS) push(out, segEnds(p, i)[1]);
      acc = end;
    }
    if (!p.closed || acc >= s1) break;
  }
  push(out, pointAt(p, posAtLength(p, p.closed && s1 > L ? s1 - L : s1)));
  return out;
}

const keep = (pts: Vec2[]): Path[] => (pts.length >= 2 && dist(pts[0]!, pts[pts.length - 1]!) > PATH_EPS) || pts.length > 2 ? [{ points: pts, closed: false }] : [];

/**
 * Split at `pos`. An open path becomes two open paths (one if `pos` is at an end); a closed path
 * becomes one open path that starts and ends at `pos`.
 */
export function splitAt(p: Path, pos: PathPos): Path[] {
  const s = arcLengthAt(p, pos), L = pathLength(p);
  if (p.closed) {
    const pts = walk(p, s, s + L);
    // The walk ends where it started: keep both ends as the open path's endpoints.
    const first = pts[0]!;
    if (dist(pts[pts.length - 1]!, first) > PATH_EPS) pts.push([first[0], first[1]]);
    return [{ points: pts, closed: false }];
  }
  return [...keep(walk(p, 0, s)), ...keep(walk(p, s, L))];
}

/** Which of the two arcs between picks a and b on a closed path: forward runs a → b in point order. */
export type ClosedSide = 'forward' | 'backward';

/**
 * The span between two picks, for previewing what removeSpan would delete. Open paths have one
 * span; closed paths take `side`.
 */
export function spanBetween(p: Path, a: PathPos, b: PathPos, side: ClosedSide = 'forward'): Vec2[] {
  let sa = arcLengthAt(p, a), sb = arcLengthAt(p, b);
  if (!p.closed) return walk(p, Math.min(sa, sb), Math.max(sa, sb));
  const L = pathLength(p);
  if (side === 'backward') [sa, sb] = [sb, sa];
  if (sb < sa) sb += L;
  return walk(p, sa, sb);
}

/**
 * Delete the part of the path between two picks and keep the rest. Open path: up to two open
 * pieces remain. Closed path: the remaining arc is one open path; `side` chooses which arc goes.
 * Picks need not be vertices: the path is cut at the exact picked positions.
 */
export function removeSpan(p: Path, a: PathPos, b: PathPos, side: ClosedSide = 'forward'): Path[] {
  let sa = arcLengthAt(p, a), sb = arcLengthAt(p, b);
  const L = pathLength(p);
  if (Math.abs(sa - sb) <= PATH_EPS && !p.closed) return [{ points: p.points.map((v) => [v[0], v[1]] as Vec2), closed: false }];
  if (!p.closed) {
    if (sa > sb) [sa, sb] = [sb, sa];
    return [...keep(walk(p, 0, sa)), ...keep(walk(p, sb, L))];
  }
  // Removing a → b forward keeps b → a forward.
  if (side === 'backward') [sa, sb] = [sb, sa];
  const from = sb;
  let to = sa;
  if (to < from) to += L;
  if (to - from <= PATH_EPS) return [];
  return keep(walk(p, from, to));
}

/**
 * Join two open paths whose ends lie within `tolerance` mm, reversing either as needed. Returns
 * null if no pair of ends is close enough.
 */
export function joinPaths(a: Path, b: Path, tolerance: number): Path | null {
  if (a.closed || b.closed) return null;
  const A = a.points, B = b.points;
  const options: [number, () => Vec2[]][] = [
    [dist(A[A.length - 1]!, B[0]!), () => [...A, ...B]],
    [dist(A[A.length - 1]!, B[B.length - 1]!), () => [...A, ...[...B].reverse()]],
    [dist(A[0]!, B[B.length - 1]!), () => [...B, ...A]],
    [dist(A[0]!, B[0]!), () => [...[...B].reverse(), ...A]],
  ];
  const best = options.reduce((x, y) => (y[0] < x[0] ? y : x));
  if (best[0] > tolerance) return null;
  const out: Vec2[] = [];
  for (const v of best[1]()) push(out, v);
  return { points: out, closed: false };
}

/**
 * Close an open path. If its ends lie within `tolerance` mm they merge; otherwise a straight
 * closing segment is implied (the end points stay where they are).
 */
export function closePath(p: Path, tolerance: number): Path {
  const pts = p.points.map((v) => [v[0], v[1]] as Vec2);
  if (pts.length > 2 && dist(pts[0]!, pts[pts.length - 1]!) <= tolerance) pts.pop();
  return { points: pts, closed: true };
}
