/**
 * The largest square peg for the small flat end of something thin, as a tail (peg layout 8). `pinsIn` looks for the round room of a pin, with
 * a wall round its corners in both parts. A square peg needs less: its hole keeps its wall along its own outline, and where the peg grows out
 * of its part there is no hole, so there it only needs a shoulder. Looked for in sections through both parts; the caller checks the solids.
 */
import type { Manifold } from 'manifold-3d';
import type { Own } from './cut';
import { SKIN_MM, unit } from './jointFace';
import type { Vec3 } from './types';

/** Widths to try, the widest first, and the shoulder that its own part keeps round its foot, mm. */
export interface SnugSizes { widthsMm: readonly number[]; footMm: number }
export interface SnugAsk {
  /** The part that carries the peg and the one with its hole, near the joint. */
  on: Manifold;
  into: Manifold;
  /** On the face of the part that carries it, near its middle, and the way out of that part. */
  at: Vec3;
  way: Vec3;
  apartMm: number;
  lengthsMm: readonly number[];
  rootMm: number;
  gapMm: number;
  endGapMm: number;
  wallMm: number;
  /** The cut corners of the peg, times its width. */
  edge: number;
}
export interface SnugPlace { at: Vec3; side: Vec3; widthMm: number; lengthMm: number }

type Flat = [number, number];
/** Places are tried this far apart, mm, turned by these angles; sections lie this far apart, mm. */
const STEP_MM = 0.25, TURNS_DEG = [0, 15, 30, 45, 60, 75], EVERY_MM = 0.4;
/** So many places of one size are given to the exact check. */
const TRIES = 4;

const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * Whether a point lies inside a section. Its edges are kept by height, so that only those are looked at which can cross the line through the
 * point: a section of a large model has thousands, and a point was compared with each. Each one looked at is asked the same as before.
 */
export function sectionOf(polys: readonly (readonly Flat[])[]): (x: number, y: number) => boolean {
  let low = Infinity, high = -Infinity, count = 0;
  for (const q of polys) for (const [, v] of q) { count++; if (v < low) low = v; if (v > high) high = v; }
  const bands = Math.max(1, Math.min(4096, count)), each = (high - low) / bands || 1, band = (v: number): number => Math.min(bands - 1, Math.floor((v - low) / each));
  const lists: number[][] = Array.from({ length: bands }, () => []);
  for (const q of polys) for (let i = 0, j = q.length - 1; i < q.length; j = i++) {
    const a = q[i]!, b = q[j]!;
    // One that lies level is crossed by no line.
    if (a[1] !== b[1]) for (let k = band(Math.min(a[1], b[1])), to = band(Math.max(a[1], b[1])); k <= to; k++) lists[k]!.push(a[0], a[1], b[0], b[1]);
  }
  const edges = lists.map((l) => Float64Array.from(l));
  return (x, y) => {
    if (!(y >= low && y <= high)) return false;
    const e = edges[band(y)]!;
    let odd = false;
    for (let i = 0; i < e.length; i += 4) {
      const ax = e[i]!, ay = e[i + 1]!, bx = e[i + 2]!, by = e[i + 3]!;
      if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd;
    }
    return odd;
  };
}
/** The outline of a square peg, `wider` on every side: its corners and points between them. */
function outline(widthMm: number, wider: number, edge: number, turn: number): Flat[] {
  const half = widthMm / 2 + wider, c = edge * widthMm + wider * 0.586, cos = Math.cos(turn), sin = Math.sin(turn);
  const ring: Flat[] = [[half, half - c], [half - c, half], [c - half, half], [-half, half - c], [-half, c - half], [c - half, -half], [half - c, -half], [half, c - half]];
  return ring.flatMap((a, i) => { const b = ring[(i + 1) % 8]!; return [0, 0.25, 0.5, 0.75].map((f): Flat => { const u = a[0] + f * (b[0] - a[0]), v = a[1] + f * (b[1] - a[1]); return [u * cos - v * sin, u * sin + v * cos]; }); });
}

/** `fits`: the exact check of a place. Null when none of the widths has room. */
export function snugPlace(own: Own, ask: SnugAsk, { widthsMm, footMm }: SnugSizes, fits: (p: SnugPlace) => boolean): SnugPlace | null {
  const { at, way, apartMm, rootMm, gapMm, endGapMm, wallMm, edge } = ask, x = unit(cross(way, Math.abs(way[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), y = cross(way, x);
  const seen = (m: Manifold): Manifold => own(m.transform([x[0], y[0], way[0], 0, x[1], y[1], way[1], 0, x[2], y[2], way[2], 0, -dot(x, at), -dot(y, at), -dot(way, at), 1]));
  type Section = { points: Flat[]; has: ReturnType<typeof sectionOf> };
  const sections = (m: Manifold, from: number, to: number): Section[] => {
    const n = Math.max(1, Math.ceil((to - from) / EVERY_MM));
    return Array.from({ length: n + 1 }, (_, i) => { const s = m.slice(from + (i * (to - from)) / n), p = s.toPolygons() as Flat[][]; s.delete(); return { points: p.flat(), has: sectionOf(p) }; });
  };
  const foot = sections(seen(ask.on), -SKIN_MM, -rootMm), other = seen(ask.into), deep = new Map<number, Section[]>();
  for (const widthMm of widthsMm) for (const lengthMm of ask.lengthsMm) {
    // The same for a peg of any width.
    const hole = deep.get(lengthMm) ?? sections(other, apartMm + SKIN_MM, apartMm + lengthMm + endGapMm + wallMm), { points } = hole[0]!;
    deep.set(lengthMm, hole);
    if (!points.length) return null;
    const [u0, u1, v0, v1] = points.reduce(([a, b, c, d], [u, v]) => [Math.min(a!, u), Math.max(b!, u), Math.min(c!, v), Math.max(d!, v)], [Infinity, -Infinity, Infinity, -Infinity]) as [number, number, number, number], half = widthMm / 2 + gapMm + wallMm;
    const found: { u: number; v: number; turn: number }[] = [];
    for (const deg of TURNS_DEG) {
      const turn = (deg * Math.PI) / 180, wide = outline(widthMm, gapMm + wallMm, edge, turn), narrow = outline(widthMm, footMm, edge, turn);
      const holds = (list: readonly Section[], ring: readonly Flat[], u: number, v: number): boolean => list.every((s) => ring.every((q) => s.has(q[0] + u, q[1] + v)));
      for (let u = u0 + half; u <= u1 - half + 1e-9; u += STEP_MM) for (let v = v0 + half; v <= v1 - half + 1e-9; v += STEP_MM) if (holds(hole, wide, u, v) && holds(foot, narrow, u, v)) found.push({ u, v, turn });
    }
    // The one in the middle of them all has the most room on every side.
    const mid = found.reduce((s, q) => [s[0]! + q.u / found.length, s[1]! + q.v / found.length], [0, 0]) as Flat, far = (q: { u: number; v: number }): number => Math.hypot(q.u - mid[0], q.v - mid[1]);
    for (const { u, v, turn } of found.sort((p, q) => far(p) - far(q)).slice(0, TRIES)) {
      const place: SnugPlace = { at: at.map((c, k) => c + u * x[k]! + v * y[k]!) as Vec3, side: x.map((c, k) => c * Math.cos(turn) + y[k]! * Math.sin(turn)) as Vec3, widthMm, lengthMm };
      if (fits(place)) return place;
    }
  }
  return null;
}
