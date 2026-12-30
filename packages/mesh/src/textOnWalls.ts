/**
 * What is left of a wall behind letters. Measured exactly from triangle to triangle, not at places some way apart, so that nothing lies
 * between two places that were looked at: the thinnest spot of a wall that tapers is at a corner or an edge of a letter.
 */
import { TriTree } from './tree';
import type { Vec3 } from './types';
import { cross, dot, sub } from './textOnMap';
import { within as inside, type Ring2 } from './textOnCut';

export type Tri = readonly [Vec3, Vec3, Vec3];

/** The nearest places of two triangles that do not pass through each other: how far apart, the way from `a` to `b` (not of length 1), and the place on `b`. */
export function gapBetween(a: Tri, b: Tri): { mm: number; way: Vec3; to: Vec3 } {
  let best = Infinity, way: Vec3 = [0, 0, 0], to = b[0];
  const take = (p: Vec3, q: Vec3): void => { const w = sub(q, p), d = dot(w, w); if (d < best) { best = d; way = w; to = q; } };
  for (const p of a) take(p, onTriangle(p, b));
  for (const p of b) take(onTriangle(p, a), p);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) take(...betweenLines(a[i]!, a[(i + 1) % 3]!, b[j]!, b[(j + 1) % 3]!));
  return { mm: Math.sqrt(best), way, to };
}
const along = (p: Vec3, w: Vec3, k: number): Vec3 => [p[0] + k * w[0], p[1] + k * w[1], p[2] + k * w[2]];
const clamp = (v: number): number => Math.max(0, Math.min(1, v));

function onTriangle(p: Vec3, [a, b, c]: Tri): Vec3 {
  const u = sub(b, a), v = sub(c, a), w = sub(p, a), n = cross(u, v), nn = dot(n, n);
  if (nn > 0) {
    const g = dot(cross(w, v), n) / nn, h = dot(cross(u, w), n) / nn;
    if (g >= 0 && h >= 0 && g + h <= 1) return along(along(a, u, g), v, h);
  }
  let best = Infinity, at = a;
  for (const [s, e] of [[a, b], [b, c], [c, a]] as const) {
    const l = sub(e, s), ll = dot(l, l), q = along(s, l, ll > 0 ? clamp(dot(sub(p, s), l) / ll) : 0), d = sub(p, q);
    if (dot(d, d) < best) { best = dot(d, d); at = q; }
  }
  return at;
}
/** The nearest places of two straight lines with ends. */
function betweenLines(p: Vec3, p2: Vec3, q: Vec3, q2: Vec3): [Vec3, Vec3] {
  const u = sub(p2, p), v = sub(q2, q), w = sub(p, q), a = dot(u, u), e = dot(v, v), f = dot(v, w), c = dot(u, w), b = dot(u, v), all = a * e - b * b;
  let s = all > 1e-12 * a * e ? clamp((b * f - c * e) / all) : 0, t = e > 0 ? (b * s + f) / e : 0;
  if (t < 0) { t = 0; s = a > 0 ? clamp(-c / a) : 0; } else if (t > 1) { t = 1; s = a > 0 ? clamp((b - c) / a) : 0; }
  return [along(p, u, s), along(q, v, t)];
}

/** Closer than this two surfaces touch, mm: rounding must not turn a hole into "nothing there". */
export const TOUCH_MM = 1e-3;

/** Lower than this a triangle does not tell which way it looks: rounding turns it anywhere. Its sides belong to its neighbours too, so nothing further than this is missed without it. */
const SLIVER_MM = 1e-3;
/** `size`: twice its area. */
export const isSliver = ([a, b, c]: Tri, size: number): boolean => !(size > SLIVER_MM * Math.max(Math.hypot(...sub(b, a)), Math.hypot(...sub(c, b)), Math.hypot(...sub(a, c))));

/**
 * Which way the surface looks at a triangle, length 1; null where only its neighbours tell. A triangle may be too narrow to tell by itself, but
 * a whole side of a model can be made of such: then it is told by as many of them together as are wide enough.
 */
export function facings(positions: Float32Array, idx: Uint32Array, corner: (t: number) => Tri): (t: number) => Vec3 | null {
  const known = new Map<number, Vec3 | null>(), wide = positions.length / 3, square = ([a, b, c]: Tri): Vec3 => cross(sub(b, a), sub(c, a)), unit = (v: Vec3, l: number): Vec3 => [v[0] / l, v[1] / l, v[2] / l];
  let beside: Map<number, number> | null = null;
  /** For every side of the narrow ones, by its two ends: the triangle on the other side of it. */
  const sides = (): Map<number, number> => {
    const want = new Set<number>(), out = new Map<number, number>(), each = (t: number, f: (a: number, b: number) => void): void => { for (let k = 0; k < 3; k++) f(idx[3 * t + k]!, idx[3 * t + ((k + 1) % 3)]!); };
    for (let t = 0; t < idx.length / 3; t++) if (narrow(t)) each(t, (a, b) => want.add(b * wide + a));
    for (let t = 0; t < idx.length / 3; t++) each(t, (a, b) => { if (want.has(a * wide + b)) out.set(a * wide + b, t); });
    return out;
  };
  const narrow = (t: number): boolean => { const c = corner(t); return isSliver(c, Math.hypot(...square(c))); };
  /** The triangles over its long sides, the longest first. */
  const next = (t: number): number[] => {
    const c = corner(t), l = [0, 1, 2].map((k) => Math.hypot(...sub(c[(k + 1) % 3]!, c[k]!))), most = Math.max(...l);
    return [0, 1, 2].filter((k) => l[k]! > most / 2).sort((a, b) => l[b]! - l[a]!).flatMap((k) => beside!.get(idx[3 * t + ((k + 1) % 3)]! * wide + idx[3 * t + k]!) ?? []);
  };
  const patch = (t: number): Vec3 | null => {
    beside ??= sides();
    const first = next(t)[0];
    if (first === undefined || !narrow(first)) return null; // all of it is as good as on that one
    const seen = new Set([t]), sum: Vec3 = [0, 0, 0], lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const o of seen) {
      const c = corner(o), n = square(c);
      for (let d = 0; d < 3; d++) { sum[d]! += n[d]!; for (const p of c) { lo[d] = Math.min(lo[d]!, p[d]!); hi[d] = Math.max(hi[d]!, p[d]!); } }
      const size = Math.hypot(...sum);
      if (size > SLIVER_MM * Math.hypot(hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!)) return unit(sum, size);
      if (seen.size < TOGETHER) for (const q of next(o)) if (narrow(q)) seen.add(q);
    }
    return null;
  };
  return (t) => {
    let n = known.get(t);
    if (n === undefined) { const c = corner(t), v = square(c), size = Math.hypot(...v); known.set(t, n = isSliver(c, size) ? patch(t) : unit(v, size)); }
    return n;
  };
}
/** So many narrow triangles are looked at together at most. */
const TOGETHER = 256;

/** How far apart two boxes round triangles are at least. */
function boxGap([a, b, c]: Tri, [p, q, r]: Tri): number {
  let all = 0;
  for (let d = 0; d < 3; d++) {
    const g = Math.max(0, Math.min(a[d]!, b[d]!, c[d]!) - Math.max(p[d]!, q[d]!, r[d]!), Math.min(p[d]!, q[d]!, r[d]!) - Math.max(a[d]!, b[d]!, c[d]!));
    all += g * g;
  }
  return Math.sqrt(all);
}

/**
 * Whether anything lies against a surface `f` with outward normal `n` and faces it: no further away than `within`, which is no more than
 * rounding. Two faces that lie in one another meet nowhere and pass through nothing.
 */
export function touches(tree: TriTree, corner: (t: number) => Tri, facing: (t: number) => Vec3 | null, f: Tri, n: Vec3, within: number, skip: (t: number) => boolean): boolean {
  const lo = [0, 1, 2].map((d) => Math.min(f[0][d]!, f[1][d]!, f[2][d]!) - within), hi = [0, 1, 2].map((d) => Math.max(f[0][d]!, f[1][d]!, f[2][d]!) + within);
  let met = false;
  tree.query(lo[0]!, lo[1]!, lo[2]!, hi[0]!, hi[1]!, hi[2]!, (t) => {
    if (met || skip(t)) return;
    const m = facing(t);
    if (!m || dot(m, n) > -0.5) return;
    const o = corner(t);
    if (boxGap(f, o) <= within && gapBetween(f, o).mm <= within) met = true;
  });
  return met;
}

/**
 * Least material between a surface `f` with outward normal `n` (length 1) and what faces the other way behind it, mm; `within` when there is
 * no less. `facing`: how much the other one must face away, as a cosine. `skip`: triangles that do not count.
 */
export function wallBehind(tree: TriTree, corner: (t: number) => Tri, looks: (t: number) => Vec3 | null, f: Tri, n: Vec3, within: number, facing: number, skip: (t: number) => boolean): number {
  const lo = [0, 1, 2].map((d) => Math.min(f[0][d]!, f[1][d]!, f[2][d]!) - within), hi = [0, 1, 2].map((d) => Math.max(f[0][d]!, f[1][d]!, f[2][d]!) + within);
  let least = within;
  tree.query(lo[0]!, lo[1]!, lo[2]!, hi[0]!, hi[1]!, hi[2]!, (t) => {
    const m = looks(t);
    if (!m || dot(m, n) > -facing) return;
    const o = corner(t);
    if (boxGap(f, o) >= least || skip(t)) return;
    const { mm, way } = gapBetween(f, o);
    if (mm >= least) return;
    // Material lies between them only when the way there goes in at the one and comes out at the other. Where they touch there is no way.
    if (mm > TOUCH_MM && (dot(way, n) > -1e-3 * mm || dot(way, m) < 1e-3 * mm)) return;
    least = mm;
  });
  return least;
}

/** Whether anything of a tree is closer to a triangle than `within`. */
export function wallBetween(tree: TriTree, corner: (t: number) => Tri, f: Tri, within: number): boolean {
  const lo = [0, 1, 2].map((d) => Math.min(f[0][d]!, f[1][d]!, f[2][d]!) - within), hi = [0, 1, 2].map((d) => Math.max(f[0][d]!, f[1][d]!, f[2][d]!) + within);
  let near = false;
  tree.query(lo[0]!, lo[1]!, lo[2]!, hi[0]!, hi[1]!, hi[2]!, (t) => { if (!near && gapBetween(f, corner(t)).mm < within) near = true; });
  return near;
}

/** A piece of the side of a sunken letter: its corners at the rim and at the floor, and where on the outline it stands. */
export interface SidePiece { a: Vec3; b: Vec3; deepA: Vec3; deepB: Vec3; seat: { ring: number; edge: number; from: number; to: number } }
/** `round`: the length of a ring, mm; `edges`: how many corners it has; `island`: the skin is inside it. */
export interface SideRing { round: number; edges: number; island: boolean }

/** This far apart the places are from which the sides are measured, mm. What they are measured to is exact, so a wall between two of them is missed by no more than a few thousandths. */
const STEP_MM = 0.2;
/**
 * A tip of the skin gets thin in every letter, as inside a "v": that is not a wall. Between two places of one outline there is one only when
 * the way round along the outline is longer than so many times the gap. Round a square end it is 1 to 3 times, round a tip of 30 degrees 4.
 */
const WAY_ROUND = 4;

/**
 * Whether less than `within` of material is left somewhere between the sides of one sunken text: between two letters, between the arms of one, or
 * in a small island. Two sides of an outline that meet in a corner do not count.
 */
export function thinBetween(pieces: readonly SidePiece[], rings: readonly SideRing[], within: number): boolean {
  if (!pieces.length) return false;
  const pos = new Float32Array(12 * pieces.length), idx = new Uint32Array(6 * pieces.length), out = pieces.map(({ a, b, deepB }) => { const n = cross(sub(b, a), sub(deepB, a)), l = Math.hypot(...n) || 1; return n.map((v) => v / l) as Vec3; });
  pieces.forEach((p, i) => { [p.a, p.b, p.deepB, p.deepA].forEach((q, k) => pos.set(q, 12 * i + 3 * k)); idx.set([0, 1, 2, 0, 2, 3].map((k) => 4 * i + k), 6 * i); });
  const tree = new TriTree(pos, idx), wide = within + 1e-3;
  let thin = false;
  for (let i = 0; i < pieces.length && !thin; i++) {
    const p = pieces[i]!, ring = rings[p.seat.ring]!, steps = Math.max(1, Math.ceil(Math.hypot(...sub(p.b, p.a)) / STEP_MM));
    for (let k = 0; k <= steps && !thin; k++) {
      const top = along(p.a, sub(p.b, p.a), k / steps), low = along(p.deepA, sub(p.deepB, p.deepA), k / steps), post: Tri = [top, low, low], at = p.seat.from + ((p.seat.to - p.seat.from) * k) / steps;
      const lo = top.map((v, d) => Math.min(v, low[d]!) - wide), hi = top.map((v, d) => Math.max(v, low[d]!) + wide);
      tree.query(lo[0]!, lo[1]!, lo[2]!, hi[0]!, hi[1]!, hi[2]!, (t) => {
        const j = t >> 1, o = pieces[j]!, own = o.seat.ring === p.seat.ring, step = Math.abs(o.seat.edge - p.seat.edge);
        if (thin || j === i || (own && (step < 2 || step === ring.edges - 1))) return;
        const { mm, way, to } = gapBetween(post, t % 2 ? [o.a, o.deepB, o.deepA] : [o.a, o.b, o.deepB]);
        if (mm >= within || (mm > TOUCH_MM && (dot(way, out[i]!) > -1e-3 * mm || dot(way, out[j]!) < 1e-3 * mm))) return;
        if (own) {
          const l = sub(o.b, o.a), there = o.seat.from + (o.seat.to - o.seat.from) * clamp(dot(sub(to, o.a), l) / (dot(l, l) || 1)), d = Math.abs(there - at), round = Math.min(d, ring.round - d);
          if (round <= WAY_ROUND * mm && !(ring.island && ring.round < WAY_ROUND * within && dot(out[i]!, out[j]!) < -0.7)) return;
        }
        thin = true;
      });
    }
  }
  return thin;
}

/** The way through must come out of the other surface at least this steeply, as a sine: skin that goes on gently round a bend is no edge. */
const STEEP = 0.5;
/** So near to the plane of a triangle a place is level with it, mm. */
const LEVEL_MM = 0.01;

/**
 * Whether the side of a letter comes closer than `within` to a surface of the model it does not touch, through the material, however the two
 * face each other: a corner that points at an edge of the model leaves a thin rim as well as a side along it does.
 */
export function closeToEdge(pieces: readonly SidePiece[], tree: TriTree, corner: (t: number) => Tri, looks: (t: number) => Vec3 | null, within: number, skip: (t: number) => boolean): boolean {
  let close = false;
  for (const p of pieces) {
    if (close) break;
    const all = [p.a, p.b, p.deepA, p.deepB], lo = [0, 1, 2].map((d) => Math.min(...all.map((q) => q[d]!)) - within), hi = [0, 1, 2].map((d) => Math.max(...all.map((q) => q[d]!)) + within), n = cross(sub(p.b, p.a), sub(p.deepB, p.a)), long = Math.hypot(...n) || 1, side: Vec3 = [n[0] / long, n[1] / long, n[2] / long];
    tree.query(lo[0]!, lo[1]!, lo[2]!, hi[0]!, hi[1]!, hi[2]!, (t) => {
      if (close || skip(t)) return;
      const o = corner(t), m = looks(t);
      // The skin the letter was cut into square is no edge beside it. Without this a side made of thousands of narrow strips takes minutes.
      if (!m || (Math.abs(dot(m, side)) < 0.3 && Math.abs(dot(sub(p.a, o[0]), m)) < LEVEL_MM && Math.abs(dot(sub(p.b, o[0]), m)) < LEVEL_MM)) return;
      // Both halves of the piece: the lower one alone is further from skin that the piece touches.
      const one = gapBetween([p.a, p.b, p.deepB], o), two = gapBetween([p.a, p.deepB, p.deepA], o), { mm, way } = one.mm <= two.mm ? one : two;
      if (mm < within && mm > TOUCH_MM && dot(way, n) < 0 && dot(way, m) >= STEEP * mm) close = true;
    });
  }
  return close;
}

/** Whether a circle this wide fits into an outline, to within 0.003 mm. An island of the skin in which none does is thin, whatever its shape. */
export function circleFits(ring: Ring2, wide: number): boolean {
  const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]), [x0, y0, x1, y1] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], r = wide / 2;
  if (Math.min(x1 - x0, y1 - y0) < wide) return false;
  const free = (x: number, y: number): number => {
    let d = Infinity;
    ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length]!, u = b[0] - a[0], v = b[1] - a[1], k = clamp(((x - a[0]) * u + (y - a[1]) * v) / (u * u + v * v || 1)); d = Math.min(d, Math.hypot(x - a[0] - k * u, y - a[1] - k * v)); });
    return inside([x, y], ring) ? d : -d;
  };
  // Squares in which its middle could be, divided until one is found or none is left.
  const h = Math.min(x1 - x0, y1 - y0) / 2, todo: [number, number, number][] = [];
  for (let x = x0 + h; x < x1 + h; x += 2 * h) for (let y = y0 + h; y < y1 + h; y += 2 * h) todo.push([x, y, h]);
  while (todo.length) {
    const [x, y, half] = todo.pop()!, d = free(x, y);
    if (d >= r) return true;
    if (d + half * Math.SQRT2 < r) continue;
    if (half < 0.002) return true;
    const q = half / 2;
    todo.push([x - q, y - q, q], [x + q, y - q, q], [x - q, y + q, q], [x + q, y + q, q]);
  }
  return false;
}
