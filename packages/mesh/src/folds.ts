/**
 * Lines on a model that a repair must not run over (owner, 2026-12-26, of a skirt: "You actually made her dress look worse where the 2 seams
 * fused together"): folds, grooves and edges, and the lines where two colours meet.
 *
 *  1. How the surface turns at each point is added up from its edges, each with its way, its length and the angle there (Cohen-Steiner and
 *     Morvan 2003), once closely and once over a wider place. What stands out and what sinks in cancel each other, so noise adds up to little.
 *  2. A fold turns much, one way only, and far more closely than widely: a finger or a strand of hair is as round nearby as further off.
 *  3. Points of folds that hang together are a line when that is long enough. A short one is a bump or a wrinkle, and may be smoothed.
 *
 * Only sums, products and roots are used, so that it comes out the same in every browser: a saved step is made again by it.
 */
import type { TriMesh } from './types';

export interface FoldSizes {
  /** Looked at so closely, mm, and so many times as widely. */
  closeMm: number;
  wideTimes: number;
  /** A line begins where the surface turns by this much for each mm, about in radians, and goes on down to `weak` of it. */
  turn: number;
  weak: number;
  /** The other way it turns at most this share of that. */
  round: number;
  /** ...and it turns this many times as much closely as widely. */
  times: number;
  /** A line is at least so long, mm; one where two colours meet too. */
  longMm: number;
  /** A fold shorter than so many times the radius of a spot is a dent or a wrinkle in it, and is made smooth with it. */
  wrinkle: number;
}
/** For each point: not held, on a fold, on a line between two colours. */
export const FREE = 0, FOLD = 1, COLOUR = 2;
export interface Folds {
  held: Uint8Array;
  /** How much of a fold is at each point and right beside it, 0 to 1 and more. */
  strong: Float32Array;
}

/** The points beside each point, one after the other: those of `v` from `first[v]` to `first[v + 1]`; and the corners of the triangles there, alike. */
export interface Net { first: Uint32Array; to: Uint32Array; start: Uint32Array; at: Uint32Array }
export function netOf({ positions, indices: x }: TriMesh): Net {
  const n = positions.length / 3, start = new Uint32Array(n + 1), at = new Uint32Array(x.length);
  for (let i = 0; i < x.length; i++) start[x[i]! + 1]!++;
  for (let v = 0; v < n; v++) start[v + 1]! += start[v]!;
  const put = start.slice(0, n);
  for (let i = 0; i < x.length; i++) at[put[x[i]!]!++] = i;
  // On a closed surface each triangle at a point gives the one beside it that comes next; on an open one the last is missing, so both are looked at.
  const first = new Uint32Array(n + 1), to = new Uint32Array(2 * x.length), seen = new Int32Array(n).fill(-1);
  let m = 0;
  for (let v = 0; v < n; v++) {
    first[v] = m;
    for (let j = start[v]!; j < start[v + 1]!; j++) {
      const i = at[j]!, t = i - (i % 3), a = x[t + ((i + 1) % 3)]!, b = x[t + ((i + 2) % 3)]!;
      if (seen[a] !== v) { seen[a] = v; to[m++] = a; }
      if (seen[b] !== v) { seen[b] = v; to[m++] = b; }
    }
  }
  first[n] = m;
  return { first, to: to.slice(0, m), start, at };
}

/** `colour`: a number for each triangle, the same for triangles of one colour; null: only the shape counts. */
export function foldsOf(mesh: TriMesh, net: Net, sizes: FoldSizes, colour: ArrayLike<number> | null = null): Folds {
  const { positions: p, indices: x } = mesh, n = p.length / 3, tris = x.length / 3, { first, to } = net;
  const normal = new Float32Array(3 * tris), area = new Float32Array(n), sums = new Float32Array(6 * n), out = new Float32Array(3 * n);
  for (let t = 0; t < tris; t++) {
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!;
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    for (const v of [a, b, c]) { area[v / 3]! += l / 6; out[v]! += nx; out[v + 1]! += ny; out[v + 2]! += nz; }
    if (l > 0) { normal[3 * t] = nx / l; normal[3 * t + 1] = ny / l; normal[3 * t + 2] = nz / l; }
  }
  // Each edge once: from the triangle where it runs from its lower point to its higher one.
  let long = 0, edges = 0;
  for (let i = 0; i < x.length; i++) {
    const a = x[i]!, b = x[i % 3 === 2 ? i - 2 : i + 1]!;
    if (a > b) continue;
    const o = across(net, x, a, b);
    if (o < 0) continue;
    const t = (i / 3) | 0, ex = p[3 * b]! - p[3 * a]!, ey = p[3 * b + 1]! - p[3 * a + 1]!, ez = p[3 * b + 2]! - p[3 * a + 2]!, l = Math.sqrt(ex * ex + ey * ey + ez * ez);
    if (!(l > 0)) continue;
    long += l;
    edges++;
    const ax = normal[3 * t]!, ay = normal[3 * t + 1]!, az = normal[3 * t + 2]!, bx = normal[3 * o]!, by = normal[3 * o + 1]!, bz = normal[3 * o + 2]!;
    // Twice the sine of half the angle; more than nothing where it stands out.
    const angle = Math.sqrt((ax - bx) ** 2 + (ay - by) ** 2 + (az - bz) ** 2), side = (ay * bz - az * by) * ex + (az * bx - ax * bz) * ey + (ax * by - ay * bx) * ez, w = (side < 0 ? -angle : angle) / l / 2;
    for (const v of [a, b]) {
      const s = 6 * v;
      sums[s]! += w * ex * ex; sums[s + 1]! += w * ey * ey; sums[s + 2]! += w * ez * ez;
      sums[s + 3]! += w * ex * ey; sums[s + 4]! += w * ey * ez; sums[s + 5]! += w * ez * ex;
    }
  }
  // The usual length of an edge, without the few long ones of a flat base.
  const mean = long / (edges || 1);
  let some = 0, many = 0;
  for (let i = 0; i < x.length; i++) {
    const a = 3 * x[i]!, b = 3 * x[i % 3 === 2 ? i - 2 : i + 1]!, l = Math.sqrt((p[a]! - p[b]!) ** 2 + (p[a + 1]! - p[b + 1]!) ** 2 + (p[a + 2]! - p[b + 2]!) ** 2);
    if (l <= 2 * mean) { some += l; many++; }
  }
  const edge = some / (many || 1) || 1, roundsFor = (mm: number): number => Math.min(24, Math.max(1, Math.round((mm / edge) ** 2)));
  const closely = roundsFor(sizes.closeMm), widely = Math.max(closely + 2, roundsFor(sizes.closeMm * sizes.wideTimes));
  const most = new Float32Array(n), other = new Float32Array(n), wide = new Float32Array(n);
  let now: Float32Array = sums, size: Float32Array = area;
  for (let round = 1; round <= widely; round++) {
    [now, size] = around(now, size, first, to, n);
    if (round === closely) turns(now, size, out, n, most, other);
  }
  turns(now, size, out, n, wide, null);

  const held = new Uint8Array(n), weak = new Uint8Array(n), strong = new Float32Array(n);
  for (let v = 0; v < n; v++) {
    const k = Math.abs(most[v]!);
    if (Math.abs(other[v]!) > sizes.round * k || k < sizes.times * Math.abs(wide[v]!)) continue;
    strong[v] = k / sizes.turn;
    if (k >= sizes.weak * sizes.turn) weak[v] = 1;
  }
  keepLines(p, first, to, weak, (v) => strong[v]! >= 1, sizes.longMm, held, FOLD);
  if (colour) {
    const edgeAt = new Uint8Array(n), is = new Int32Array(n).fill(-1);
    for (let i = 0; i < x.length; i++) { const v = x[i]!, c = colour[(i / 3) | 0]!; if (is[v]! >= 0 && is[v] !== c) edgeAt[v] = 1; is[v] = c; }
    keepLines(p, first, to, edgeAt, () => true, sizes.longMm, held, COLOUR);
  }
  return { held, strong: beside(strong, first, to, n, Math.max(2, Math.round((2 * sizes.closeMm) / edge))) };
}

/** The triangle in which the edge runs from `b` to `a`, or -1. */
function across({ start, at }: Net, x: Uint32Array, a: number, b: number): number {
  for (let j = start[b]!; j < start[b + 1]!; j++) { const i = at[j]!; if (x[i % 3 === 2 ? i - 2 : i + 1] === a) return (i / 3) | 0; }
  return -1;
}
/** Each point as itself and those beside it together. */
function around(sums: Float32Array, size: Float32Array, first: Uint32Array, to: Uint32Array, n: number): [Float32Array, Float32Array] {
  const all = new Float32Array(6 * n), much = new Float32Array(n);
  for (let v = 0; v < n; v++) {
    const from = first[v]!, end = first[v + 1]!, share = 1 / (end - from + 1);
    let a = sums[6 * v]!, b = sums[6 * v + 1]!, c = sums[6 * v + 2]!, d = sums[6 * v + 3]!, e = sums[6 * v + 4]!, f = sums[6 * v + 5]!, m = size[v]!;
    for (let i = from; i < end; i++) { const o = 6 * to[i]!; a += sums[o]!; b += sums[o + 1]!; c += sums[o + 2]!; d += sums[o + 3]!; e += sums[o + 4]!; f += sums[o + 5]!; m += size[o / 6]!; }
    const s = 6 * v;
    all[s] = share * a; all[s + 1] = share * b; all[s + 2] = share * c; all[s + 3] = share * d; all[s + 4] = share * e; all[s + 5] = share * f; much[v] = share * m;
  }
  return [all, much];
}
/** How much the surface turns at each point the way it turns most, and the other way, for each mm. */
function turns(sums: Float32Array, size: Float32Array, normal: Float32Array, n: number, most: Float32Array, other: Float32Array | null): void {
  for (let v = 0; v < n; v++) {
    const nx = normal[3 * v]!, ny = normal[3 * v + 1]!, nz = normal[3 * v + 2]!, l = Math.sqrt(nx * nx + ny * ny + nz * nz), m = size[v]!;
    if (!(l > 0) || !(m > 0)) continue;
    // Two ways along the surface, square to each other.
    let ux = 0, uy = -nz / l, uz = ny / l;
    if (Math.abs(nx) > 0.6 * l) { ux = -ny / l; uy = nx / l; uz = 0; }
    const ul = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1;
    ux /= ul; uy /= ul; uz /= ul;
    const wx = (ny * uz - nz * uy) / l, wy = (nz * ux - nx * uz) / l, wz = (nx * uy - ny * ux) / l, s = 6 * v;
    const xx = sums[s]!, yy = sums[s + 1]!, zz = sums[s + 2]!, xy = sums[s + 3]!, yz = sums[s + 4]!, zx = sums[s + 5]!;
    const by = (ax: number, ay: number, az: number, bx: number, bY: number, bz: number): number => ax * (xx * bx + xy * bY + zx * bz) + ay * (xy * bx + yy * bY + yz * bz) + az * (zx * bx + yz * bY + zz * bz);
    const a = by(ux, uy, uz, ux, uy, uz), b = by(ux, uy, uz, wx, wy, wz), c = by(wx, wy, wz, wx, wy, wz), mid = (a + c) / 2, off = Math.sqrt(((a - c) / 2) ** 2 + b * b);
    const one = (mid + off) / m, two = (mid - off) / m, first = Math.abs(one) >= Math.abs(two);
    most[v] = first ? one : two;
    if (other) other[v] = first ? two : one;
  }
}
/** Marks the points of `on` that hang together over at least so many mm, with one among them that counts. */
function keepLines(p: Float32Array, first: Uint32Array, to: Uint32Array, on: Uint8Array, counts: (v: number) => boolean, longMm: number, held: Uint8Array, mark: number): void {
  const seen = new Uint8Array(on.length);
  for (let s = 0; s < on.length; s++) {
    if (!on[s] || seen[s]) continue;
    const list = [s], lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    let any = false;
    seen[s] = 1;
    for (let i = 0; i < list.length; i++) {
      const v = list[i]!;
      any ||= counts(v);
      for (let k = 0; k < 3; k++) { const q = p[3 * v + k]!; if (q < lo[k]!) lo[k] = q; if (q > hi[k]!) hi[k] = q; }
      for (let j = first[v]!; j < first[v + 1]!; j++) { const o = to[j]!; if (on[o] && !seen[o]) { seen[o] = 1; list.push(o); } }
    }
    if (any && Math.sqrt((hi[0]! - lo[0]!) ** 2 + (hi[1]! - lo[1]!) ** 2 + (hi[2]! - lo[2]!) ** 2) >= longMm) for (const v of list) if (!held[v]) held[v] = mark;
  }
}
/** The most of each point and those within so many steps, less with each step. */
function beside(from: Float32Array, first: Uint32Array, to: Uint32Array, n: number, rounds: number): Float32Array {
  let now = from;
  for (let round = 0; round < Math.min(8, rounds); round++) {
    const then = now.slice();
    for (let v = 0; v < n; v++) for (let j = first[v]!; j < first[v + 1]!; j++) { const q = 0.93 * now[to[j]!]!; if (q > then[v]!) then[v] = q; }
    now = then;
  }
  return now;
}

/**
 * The panel a triangle lies in: what can be reached from it within `reach` mm without crossing a held line. A triangle on a line begins from the
 * nearest one beside it.
 */
export function panelOf({ positions: p, indices: x }: TriMesh, near: Int32Array, held: Uint8Array, triangle: number, reach: number): Uint8Array {
  const on = new Uint8Array(x.length / 3), middle = (t: number, k: number): number => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3, cx = middle(triangle, 0), cy = middle(triangle, 1), cz = middle(triangle, 2);
  const inside = (t: number): boolean => (middle(t, 0) - cx) ** 2 + (middle(t, 1) - cy) ** 2 + (middle(t, 2) - cz) ** 2 <= reach * reach, open = (t: number): boolean => !(held[x[3 * t]!] && held[x[3 * t + 1]!] && held[x[3 * t + 2]!]);
  let seed = triangle;
  if (!open(seed)) {
    const list = [triangle], seen = new Set(list);
    for (const t of list) { if (open(t)) { seed = t; break; } for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && !seen.has(o) && inside(o)) { seen.add(o); list.push(o); } } }
  }
  const list = [seed];
  on[seed] = 1;
  for (const t of list) for (let k = 0; k < 3; k++) {
    const o = near[3 * t + k]!;
    if (o < 0 || on[o] || (held[x[3 * t + k]!] && held[x[3 * t + ((k + 1) % 3)]!]) || !inside(o)) continue;
    on[o] = 1;
    list.push(o);
  }
  return on;
}

/** How long each fold is: across the box round it. A wrinkle no longer than the brush is wide is brushed over, a seam is not. */
export function foldLengths(p: Float32Array, { first, to }: Net, { held }: Pick<Folds, 'held'>): Float32Array {
  const long = new Float32Array(held.length);
  for (let s = 0; s < held.length; s++) {
    if (!held[s] || long[s]) continue;
    if (held[s] !== FOLD) { long[s] = Infinity; continue; }
    const list = [s], lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    long[s] = 1;
    for (const v of list) {
      for (let k = 0; k < 3; k++) { const q = p[3 * v + k]!; if (q < lo[k]!) lo[k] = q; if (q > hi[k]!) hi[k] = q; }
      for (let j = first[v]!; j < first[v + 1]!; j++) { const o = to[j]!; if (held[o] === FOLD && !long[o]) { long[o] = 1; list.push(o); } }
    }
    const l = Math.sqrt((hi[0]! - lo[0]!) ** 2 + (hi[1]! - lo[1]!) ** 2 + (hi[2]! - lo[2]!) ** 2) || 1e-6;
    for (const v of list) long[v] = l;
  }
  return long;
}
/**
 * What a smoothing leaves as it is, a 1 for each triangle: for spots all but the panels they lie in; without spots, as under a loop drawn round
 * more than one panel, only what lies on the lines, with a triangle on each side.
 */
export function staysOf(mesh: TriMesh, near: Int32Array, { held }: Folds, spots: readonly { triangle: number; radiusMm: number }[] | null, long?: { long: Float32Array; wrinkle: number }): Uint8Array {
  const { indices: x } = mesh, stay = new Uint8Array(x.length / 3);
  if (!spots) return stay.map((_, t) => ((held[x[3 * t]!] ? 1 : 0) + (held[x[3 * t + 1]!] ? 1 : 0) + (held[x[3 * t + 2]!] ? 1 : 0) >= 2 ? 1 : 0));
  stay.fill(1);
  for (const { triangle, radiusMm } of spots) panelOf(mesh, near, long ? held.map((h, v) => (long.long[v]! > long.wrinkle * radiusMm ? h : 0)) : held, triangle, 2 * radiusMm).forEach((on, t) => { if (on) stay[t] = 0; });
  return stay;
}
