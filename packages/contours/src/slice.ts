/**
 * Cutting and erasing filled shapes by hand: a straight cut that separates a shape into parts, and
 * an eraser that takes away everything under its stroke.
 */
import { difference, intersection, strokePolylines, totalArea, union } from './clip';
import { PATH_EPS, pathLength, posAtLength, segmentCount, spanBetween, splitAt, type Path } from './paths';
import type { Region, Ring, Vec2 } from './types';

/** Parts smaller than this (mm²) are rounding left over from a cut, not something anyone drew. */
const CRUMB_MM2 = 1e-3;
/** How far beside a cut to look for the part on that side; the booleans round to 1e-4 mm. */
const BESIDE_MM = 1e-3;
/** Two lines this close along their whole length are one straight line, drawn in two strokes. */
const SAME_LINE_MM = 5e-4;

export type CutLine = readonly [Vec2, Vec2];

const cross = (a: Vec2, u: Vec2, p: Vec2) => u[0] * (p[1] - a[1]) - u[1] * (p[0] - a[0]);

function inRing(r: Ring, p: Vec2): boolean {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i]!, b = r[j]!;
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
const inRegion = (g: Region, p: Vec2) => inRing(g.outer, p) && !g.holes.some((h) => inRing(h, p));

export interface SliceResult {
  parts: Region[];
  /** A line met the shape at all. */
  touched: boolean;
  /** A line passes all the way through it somewhere, even if nothing came apart: one side of a loop. */
  across: boolean;
}

/**
 * Cut a region along straight lines. Only where a line passes all the way through does it cut: where
 * it starts or ends inside the shape, the shape stays whole there. One cut through a loop leaves it
 * in one part; a second one, in the same call, frees the part between them.
 */
export function sliceRegion(r: Region, lines: readonly CutLine[]): SliceResult {
  const cuts = lines.flatMap(([a, b]) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return len < PATH_EPS ? [] : [{ a, len, u: [(b[0] - a[0]) / len, (b[1] - a[1]) / len] as Vec2 }];
  });
  let bits: Region[] = [r];
  let touched = false, across = false;
  // Stretches of the endless lines inside the shape that are not cut: what is beside them belongs together.
  const joins: { p: Vec2; n: Vec2 }[] = [];
  for (const c of cuts) {
    const { a, len, u } = c;
    // Where the endless line enters and leaves the shape, as distances along it from `a`.
    const at: number[] = [];
    for (const ring of [r.outer, ...r.holes]) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const p = ring[j]!, q = ring[i]!, sp = cross(a, u, p), sq = cross(a, u, q);
        if (sp >= 0 === sq >= 0) continue;
        const t = sp / (sp - sq);
        at.push((p[0] + (q[0] - p[0]) * t - a[0]) * u[0] + (p[1] + (q[1] - p[1]) * t - a[1]) * u[1]);
      }
    }
    at.sort((x, y) => x - y);
    let through = false;
    const open: [number, number][] = [];
    for (let i = 0; i + 1 < at.length; i += 2) {
      const s = at[i]!, e = at[i + 1]!;
      if (e > 0 && s < len) touched = true;
      if (s >= 0 && e <= len) through = true;
      else open.push([s, e]);
    }
    if (!through) continue;
    across = true;
    // The other lines divide an uncut stretch, and each piece of it joins its own two sides.
    const marks = cuts.flatMap((o) => {
      const d = o.u[0] * u[1] - o.u[1] * u[0];
      return o === c || Math.abs(d) < 1e-9 ? [] : [-cross(o.a, o.u, a) / d];
    });
    for (const [s, e] of open) {
      // Another line that runs on the same straight line may cut the stretch this one leaves.
      if (cuts.some((o) => {
        if (o === c || Math.abs(cross(a, u, o.a)) > SAME_LINE_MM || Math.abs(cross(a, u, [o.a[0] + o.u[0] * o.len, o.a[1] + o.u[1] * o.len])) > SAME_LINE_MM) return false;
        const f = (o.a[0] - a[0]) * u[0] + (o.a[1] - a[1]) * u[1], t = f + (o.u[0] * u[0] + o.u[1] * u[1]) * o.len;
        return Math.min(f, t) <= s + BESIDE_MM && Math.max(f, t) >= e - BESIDE_MM;
      })) continue;
      const stops = [s, ...marks.filter((m) => m > s && m < e).sort((x, y) => x - y), e];
      for (let i = 0; i + 1 < stops.length; i++) {
        const m = (stops[i]! + stops[i + 1]!) / 2;
        joins.push({ p: [a[0] + u[0] * m, a[1] + u[1] * m], n: [-u[1], u[0]] });
      }
    }
    const far = 10 + Math.max(len, ...r.outer.map((p) => Math.hypot(p[0] - a[0], p[1] - a[1])));
    const P = (s: number, t: number): Vec2 => [a[0] + u[0] * s - u[1] * t, a[1] + u[1] * s + u[0] * t];
    const half: Region = { outer: [P(-far, 0), P(far, 0), P(far, far), P(-far, far)], holes: [] };
    bits = bits.flatMap((g) => [...intersection([g], [half]), ...difference([g], [half])]);
  }
  const whole = { parts: [r], touched, across };
  if (bits.length < 2) return whole;
  const root = bits.map((_, i) => i);
  const find = (i: number): number => (root[i] === i ? i : (root[i] = find(root[i]!)));
  for (const { p, n } of joins) {
    const side = (k: number) => bits.findIndex((g) => inRegion(g, [p[0] + n[0] * k, p[1] + n[1] * k]));
    const l = side(BESIDE_MM), q = side(-BESIDE_MM);
    if (l >= 0 && q >= 0) root[find(l)] = find(q);
  }
  const sets = new Map<number, Region[]>();
  bits.forEach((g, i) => sets.set(find(i), [...(sets.get(find(i)) ?? []), g]));
  if (sets.size < 2) return whole;
  const parts = [...sets.values()].flatMap((s) => (s.length > 1 ? union(s, []) : s)).filter((g) => totalArea([g]) > CRUMB_MM2);
  return parts.length > 1 ? { parts, touched, across } : whole;
}

/** Cut a line at every place the straight line from `a` to `b` crosses it. A closed line crossed once opens there. */
export function slicePath(p: Path, a: Vec2, b: Vec2): Path[] {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (len < PATH_EPS) return [p];
  const u: Vec2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  const L = pathLength(p);
  const at: number[] = [];
  let run = 0;
  for (let i = 0; i < segmentCount(p); i++) {
    const s = p.points[i]!, e = p.points[(i + 1) % p.points.length]!, l = Math.hypot(e[0] - s[0], e[1] - s[1]);
    const ss = cross(a, u, s), se = cross(a, u, e);
    if (ss >= 0 !== se >= 0) {
      const t = ss / (ss - se);
      const along = (s[0] + (e[0] - s[0]) * t - a[0]) * u[0] + (s[1] + (e[1] - s[1]) * t - a[1]) * u[1];
      if (along >= 0 && along <= len) at.push(run + l * t);
    }
    run += l;
  }
  // A cut right at the end of an open line takes nothing off it.
  const cuts = (p.closed ? at : at.filter((s) => s > PATH_EPS && s < L - PATH_EPS)).sort((x, y) => x - y);
  if (!cuts.length) return [p];
  const pos = (s: number) => posAtLength(p, s);
  if (p.closed && cuts.length === 1) return splitAt(p, pos(cuts[0]!));
  const ends = p.closed ? [...cuts, cuts[0]!] : [0, ...cuts, L];
  const out: Path[] = [];
  for (let i = 0; i + 1 < ends.length; i++) {
    const points = spanBetween(p, pos(ends[i]!), pos(ends[i + 1]!));
    if (points.length > 1) out.push({ points, closed: false });
  }
  return out;
}

/** The area an eraser `widthMm` wide covers when it is dragged through `pts` (one point: a dot). */
export function eraserArea(pts: readonly Vec2[], widthMm: number): Region[] {
  if (!pts.length) return [];
  const line: Ring = pts.length > 1 ? pts.map((p) => [p[0], p[1]]) : [pts[0]!, [pts[0]![0] + 1e-3, pts[0]![1]]];
  return strokePolylines([line], widthMm, [false], 'round', 'round');
}
