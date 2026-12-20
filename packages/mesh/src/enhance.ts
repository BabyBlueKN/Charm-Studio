/**
 * Enhance: finer triangles and a smooth surface for a model that shows its facets.
 *
 * Every triangle becomes four (Loop's rule), as often as it takes. Three things stay as they are:
 * - sharp edges: an edge with a steep angle is a crease, which is smoothed only along itself, and where creases meet is a corner;
 * - faces made by a cut, with their edges: so parts that fitted each other still do;
 * - where the points of the model are: the finer surface is laid through them, not inside them, so a ball keeps its size and small
 *   details keep their height. (Plain smoothing shrinks both.)
 * A triangle's four pieces keep what it was (`source`), and with that its colour.
 */
import type { Local } from './cut';

export interface EnhanceSizes {
  /** An edge between faces that meet at more than this stays sharp, degrees. */
  creaseDeg: number;
  /** Fine enough: when most edges are flatter than this, degrees. */
  smoothDeg: number;
  /** At most this many times four triangles for one. */
  maxLevels: number;
  /** The most triangles a part may have afterwards. */
  maxTriangles: number;
  /** How often the surface is pulled back to the points of the model. More follows fine noise too. */
  fits: number;
}
export interface Enhanced {
  /** Null when it was refused: even one step would pass `maxTriangles`. */
  mesh: Local | null;
  before: number;
  /** With `mesh` null: what one step would have made. */
  after: number;
  levels: number;
  /** How far the surface ends up from a point of the model at most, mm. */
  offMm: number;
}

interface Level {
  points: number;
  indices: Uint32Array;
  source: Int32Array;
  /** Where each point of the finer mesh comes from: points `from[start[i]..start[i + 1]]` of the coarser one, by `weight`. */
  start: Uint32Array;
  from: Uint32Array;
  weight: Float64Array;
  /** For the next level: the sharp edges as pairs of points, and the corners. */
  sharp: Uint32Array;
  corner: Uint8Array;
}

export function enhance(mesh: Local, sizes: EnhanceSizes): Enhanced {
  const before = mesh.source.length, n = mesh.positions.length / 3;
  // Refused at once when even one step is too many: the creases of a large part take a while to find.
  if (4 * before > sizes.maxTriangles) return { mesh: null, before, after: 4 * before, levels: 0, offMm: 0 };
  const first = creases(mesh, sizes.creaseDeg);
  let levels = Math.min(Math.max(1, Math.ceil(Math.log2(Math.max(first.usualDeg, 1e-9) / sizes.smoothDeg))), sizes.maxLevels);
  while (levels > 0 && before * 4 ** levels > sizes.maxTriangles) levels--;
  if (!levels) return { mesh: null, before, after: 4 * before, levels: 0, offMm: 0 };

  const steps: Level[] = [];
  for (let l = 0; l < levels; l++) {
    const last = steps.at(-1);
    steps.push(refine(last ? last.points : n, last ? last.indices : mesh.indices, last ? last.source : mesh.source, last ? last.sharp : first.sharp, last ? last.corner : first.corner));
  }
  const run = (p: Float64Array): Float64Array => steps.reduce((q, s) => apply(s, q), p);
  // The surface through the points of the model: move the points that shape it until it passes where they were.
  const model = Float64Array.from(mesh.positions), shape = model.slice();
  for (let i = 0; i < sizes.fits; i++) {
    const now = run(shape);
    for (let k = 0; k < 3 * n; k++) shape[k]! += model[k]! - now[k]!;
  }
  const fine = run(shape), end = steps.at(-1)!;
  let off = 0;
  for (let i = 0; i < n; i++) off = Math.max(off, Math.hypot(fine[3 * i]! - model[3 * i]!, fine[3 * i + 1]! - model[3 * i + 1]!, fine[3 * i + 2]! - model[3 * i + 2]!));
  return { mesh: { positions: Float32Array.from(fine), indices: end.indices, source: end.source }, before, after: end.source.length, levels, offMm: off };
}

const keyOf = (a: number, b: number, n: number): number => (a < b ? a * n + b : b * n + a);

/** The sharp edges and corners of a model as it comes, and the angle that nine in ten of its other edges are flatter than. */
function creases({ positions: p, indices: x, source }: Local, creaseDeg: number): { sharp: Uint32Array; corner: Uint8Array; usualDeg: number } {
  const n = p.length / 3, T = source.length, normal = new Float64Array(3 * T);
  for (let t = 0; t < T; t++) {
    const [a, b, c] = [3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!], u = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!], v = [p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!];
    const m = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!], l = Math.hypot(...m);
    if (l > 0) for (let k = 0; k < 3; k++) normal[3 * t + k] = m[k]! / l;
  }
  // Each edge with the first triangle on it; with the second, the angle between the two.
  const seen = new Map<number, number>(), steep = Math.cos((creaseDeg * Math.PI) / 180), sharp: number[] = [], angles: number[] = [];
  for (let t = 0; t < T; t++) for (let k = 0; k < 3; k++) {
    const a = x[3 * t + k]!, b = x[3 * t + ((k + 1) % 3)]!, key = keyOf(a, b, n), o = seen.get(key);
    if (o === undefined) { seen.set(key, t); continue; }
    const dot = normal[3 * t]! * normal[3 * o]! + normal[3 * t + 1]! * normal[3 * o + 1]! + normal[3 * t + 2]! * normal[3 * o + 2]!;
    const flat = !(normal[3 * t] || normal[3 * t + 1] || normal[3 * t + 2]) || !(normal[3 * o] || normal[3 * o + 1] || normal[3 * o + 2]);
    if (!flat && dot < steep) sharp.push(a, b);
    else if (!flat && source[t]! >= 0 && source[o]! >= 0) angles.push((Math.acos(Math.min(1, Math.max(-1, dot))) * 180) / Math.PI);
  }
  // Where exactly two sharp edges meet at a point, and they turn there as steeply, it is a corner too.
  const count = new Uint8Array(n), one = new Int32Array(n).fill(-1), other = new Int32Array(n).fill(-1), corner = new Uint8Array(n);
  for (let i = 0; i < sharp.length; i += 2) for (const [a, b] of [[sharp[i]!, sharp[i + 1]!], [sharp[i + 1]!, sharp[i]!]] as const) {
    if (count[a]! < 255) count[a]!++;
    if (one[a]! < 0) one[a] = b;
    else other[a] = b;
  }
  for (let i = 0; i < n; i++) {
    if (count[i] !== 2) continue;
    const a = [0, 1, 2].map((k) => p[3 * i + k]! - p[3 * one[i]! + k]!), b = [0, 1, 2].map((k) => p[3 * other[i]! + k]! - p[3 * i + k]!), l = Math.hypot(...a) * Math.hypot(...b);
    if (!l || (a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!) / l < steep) corner[i] = 1;
  }
  angles.sort((a, b) => a - b);
  return { sharp: Uint32Array.from(sharp), corner, usualDeg: angles.length ? angles[Math.floor(0.9 * (angles.length - 1))]! : 0 };
}

/** Four triangles for each one. `sharp`: edges to keep, as pairs of points. `corner`: points that stay where they are. */
function refine(n: number, x: Uint32Array, source: Int32Array, sharp: Uint32Array, corner: Uint8Array): Level {
  const T = source.length, id = new Map<number, number>(), of = new Uint32Array(3 * T);
  const ends: number[] = [], across: number[] = [], faces: number[] = [];
  for (let t = 0; t < T; t++) for (let k = 0; k < 3; k++) {
    const a = x[3 * t + k]!, b = x[3 * t + ((k + 1) % 3)]!, c = x[3 * t + ((k + 2) % 3)]!, key = keyOf(a, b, n);
    let e = id.get(key);
    if (e === undefined) {
      e = faces.length;
      id.set(key, e);
      ends.push(a, b);
      across.push(c, c);
      faces.push(0);
    } else across[2 * e + 1] = c;
    faces[e]!++;
    of[3 * t + k] = e;
  }
  const E = faces.length, kept = new Uint8Array(E), still = Uint8Array.from({ length: n }, (_, i) => corner[i] ?? 0);
  for (let i = 0; i < sharp.length; i += 2) {
    const e = id.get(keyOf(sharp[i]!, sharp[i + 1]!, n));
    if (e !== undefined) kept[e] = 1;
  }
  for (let e = 0; e < E; e++) if (faces[e] !== 2) kept[e] = 1; // an open edge, or one that more than two faces share
  // A face made by a cut stays exactly as it is: its edges and its points.
  for (let t = 0; t < T; t++) if (source[t]! < 0) for (let k = 0; k < 3; k++) {
    kept[of[3 * t + k]!] = 1;
    still[x[3 * t + k]!] = 1;
  }
  // Around each point: how many edges, how many of them kept, and the two kept ones.
  const around = new Uint32Array(n), keptAt = new Uint8Array(n), one = new Int32Array(n).fill(-1), other = new Int32Array(n).fill(-1);
  for (let e = 0; e < E; e++) for (const [a, b] of [[ends[2 * e]!, ends[2 * e + 1]!], [ends[2 * e + 1]!, ends[2 * e]!]] as const) {
    around[a]!++;
    if (!kept[e]) continue;
    if (keptAt[a]! < 255) keptAt[a]!++;
    if (one[a]! < 0) one[a] = b;
    else other[a] = b;
  }
  const fixed = (i: number): boolean => still[i] === 1 || keptAt[i]! > 2, along = (i: number): boolean => !fixed(i) && keptAt[i] === 2;
  const start = new Uint32Array(n + E + 1);
  for (let i = 0; i < n; i++) start[i + 1] = start[i]! + (fixed(i) ? 1 : along(i) ? 3 : 1 + around[i]!);
  for (let e = 0; e < E; e++) start[n + e + 1] = start[n + e]! + (kept[e] ? 2 : 4);
  const from = new Uint32Array(start[n + E]!), weight = new Float64Array(start[n + E]!), at = start.slice(0, n);
  const put = (row: number, i: number, w: number): void => {
    from[row] = i;
    weight[row] = w;
  };
  const share = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    if (fixed(i)) put(at[i]!++, i, 1);
    else if (along(i)) {
      put(at[i]!++, i, 0.75);
      put(at[i]!++, one[i]!, 0.125);
      put(at[i]!++, other[i]!, 0.125);
    } else {
      const k = around[i]!, b = (0.625 - (0.375 + 0.25 * Math.cos((2 * Math.PI) / k)) ** 2) / k;
      share[i] = b;
      put(at[i]!++, i, 1 - k * b);
    }
  }
  for (let e = 0; e < E; e++) {
    const a = ends[2 * e]!, b = ends[2 * e + 1]!, row = start[n + e]!;
    if (share[a]) put(at[a]!++, b, share[a]!);
    if (share[b]) put(at[b]!++, a, share[b]!);
    put(row, a, kept[e] ? 0.5 : 0.375);
    put(row + 1, b, kept[e] ? 0.5 : 0.375);
    if (kept[e]) continue;
    put(row + 2, across[2 * e]!, 0.125);
    put(row + 3, across[2 * e + 1]!, 0.125);
  }
  const indices = new Uint32Array(12 * T), parts = new Int32Array(4 * T);
  for (let t = 0; t < T; t++) {
    const [a, b, c] = [x[3 * t]!, x[3 * t + 1]!, x[3 * t + 2]!], [ab, bc, ca] = [n + of[3 * t]!, n + of[3 * t + 1]!, n + of[3 * t + 2]!];
    indices.set([a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca], 12 * t);
    parts.fill(source[t]!, 4 * t, 4 * t + 4);
  }
  const next: number[] = [];
  for (let e = 0; e < E; e++) if (kept[e]) next.push(ends[2 * e]!, n + e, n + e, ends[2 * e + 1]!);
  const corners = new Uint8Array(n + E);
  for (let i = 0; i < n; i++) corners[i] = Number(still[i] === 1 || keptAt[i]! > 2);
  return { points: n + E, indices, source: parts, start, from, weight, sharp: Uint32Array.from(next), corner: corners };
}

function apply({ points, start, from, weight }: Level, p: Float64Array): Float64Array {
  const q = new Float64Array(3 * points);
  for (let i = 0; i < points; i++) {
    let x = 0, y = 0, z = 0;
    for (let r = start[i]!; r < start[i + 1]!; r++) {
      const w = weight[r]!, o = 3 * from[r]!;
      x += w * p[o]!;
      y += w * p[o + 1]!;
      z += w * p[o + 2]!;
    }
    q[3 * i] = x;
    q[3 * i + 1] = y;
    q[3 * i + 2] = z;
  }
  return q;
}
