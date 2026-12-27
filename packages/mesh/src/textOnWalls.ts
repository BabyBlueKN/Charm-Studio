/**
 * What is left of a wall behind letters. Measured exactly from triangle to triangle, not at places some way apart, so that nothing lies
 * between two places that were looked at: the thinnest spot of a wall that tapers is at a corner or an edge of a letter.
 */
import type { TriTree } from './tree';
import type { Vec3 } from './types';
import { cross, dot, sub } from './textOnMap';

export type Tri = readonly [Vec3, Vec3, Vec3];

/** The nearest places of two triangles that do not pass through each other: how far apart, and the way from `a` to `b` (not of length 1). */
export function gapBetween(a: Tri, b: Tri): { mm: number; way: Vec3 } {
  let best = Infinity, way: Vec3 = [0, 0, 0];
  const take = (p: Vec3, q: Vec3): void => { const w = sub(q, p), d = dot(w, w); if (d < best) { best = d; way = w; } };
  for (const p of a) take(p, onTriangle(p, b));
  for (const p of b) take(onTriangle(p, a), p);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) take(...betweenLines(a[i]!, a[(i + 1) % 3]!, b[j]!, b[(j + 1) % 3]!));
  return { mm: Math.sqrt(best), way };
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
 * Least material between a surface `f` with outward normal `n` (length 1) and what faces the other way behind it, mm; `within` when there is
 * no less. `facing`: how much the other one must face away, as a cosine. `skip`: triangles that do not count.
 */
export function wallBehind(tree: TriTree, corner: (t: number) => Tri, f: Tri, n: Vec3, within: number, facing: number, skip: (t: number) => boolean): number {
  const lo = [0, 1, 2].map((d) => Math.min(f[0][d]!, f[1][d]!, f[2][d]!) - within), hi = [0, 1, 2].map((d) => Math.max(f[0][d]!, f[1][d]!, f[2][d]!) + within);
  let least = within;
  tree.query(lo[0]!, lo[1]!, lo[2]!, hi[0]!, hi[1]!, hi[2]!, (t) => {
    if (skip(t)) return;
    const o = corner(t);
    for (let d = 0; d < 3; d++) if (Math.min(o[0][d]!, o[1][d]!, o[2][d]!) > hi[d]! || Math.max(o[0][d]!, o[1][d]!, o[2][d]!) < lo[d]!) return;
    const m = cross(sub(o[1], o[0]), sub(o[2], o[0])), l = Math.hypot(...m);
    if (isSliver(o, l) || dot(m, n) > -facing * l) return;
    const { mm, way } = gapBetween(f, o);
    if (mm >= least) return;
    // Material lies between them only when the way there goes in at the one and comes out at the other. Where they touch there is no way.
    if (mm > TOUCH_MM && (dot(way, n) > -1e-3 * mm || dot(way, m) < 1e-3 * mm * l)) return;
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
