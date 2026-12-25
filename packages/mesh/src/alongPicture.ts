/**
 * Triangles divided along the picture that is painted on them (CX-62). A picture is much finer than the triangles under it: the round edge
 * of an iris runs right through triangles two millimetres long. One colour for each of them makes corners of that edge, and shards of the white
 * beside it. So, before the colours of a model are fixed, a triangle on which the picture shows several filament colours is divided until its
 * pieces are about as small as `stepMm`; only there, and in the triangles beside it as far as they have to follow. The shape stays as it is.
 */
import type { Local } from './cut';
import { neighboursOf } from './regions';
import type { TriMesh, Vec3 } from './types';

/** The picture of a model, `data` with four bytes for each dot, and where in it each point of the model as it was opened (`on`) lies. */
export interface PaintedPicture { width: number; height: number; data: Uint8Array | Uint8ClampedArray; uv: Float32Array; on: TriMesh }
export interface AlongPicture {
  /** Each piece has the `source` of the triangle it is a piece of. */
  mesh: Local;
  /** Red, green and blue of each triangle: as the picture has it there for a piece, as it came in for the rest. */
  rgb: Uint8Array;
  /** 1 for a piece of a triangle with several filament colours on it. */
  piece: Uint8Array;
  /** Which triangle of the mesh that came in each one is, or is a piece of. */
  from: Int32Array;
}

/** A way across a triangle is looked at in so many places at most. */
const MOST_PLACES = 12;
/** Halvings at most: a triangle of 100 mm gets down to 0.05 mm. */
const MOST_ROUNDS = 26;
/**
 * Places are read this many dots inside the triangle of the model, as the dots beyond its edge may be of something else, and never further than
 * this share of it. A share alone, 0.05, put the edge 0.2 mm off on large triangles, with a step from each to the next.
 */
const INSIDE_DOTS = 0.75, INSIDE = 0.05;
/** Two filament colours less apart than this, in red, green or blue, are light and shade that goes from one to the other: no edge to divide along. */
const STEP = 24;

/**
 * The triangles that may have an edge of the picture on them: each at a point where a mixed one lies, or ones of two kinds. `mixed` alone is not
 * enough, as it comes from a few places well inside: an edge that only cuts off a corner is not seen there.
 */
function besideAnEdge({ positions, indices: x, source }: Local, rgb: Uint8Array, mixed: Uint8Array, kind: (r: number, g: number, b: number) => number): Uint8Array {
  const at = new Int32Array(positions.length / 3).fill(-1), edge = new Uint8Array(at.length);
  source.forEach((s, t) => {
    if (s < 0) return;
    const is = kind(rgb[3 * t]!, rgb[3 * t + 1]!, rgb[3 * t + 2]!);
    for (let i = 3 * t; i < 3 * t + 3; i++) { const v = x[i]!; if (mixed[s] || (at[v]! >= 0 && at[v] !== is)) edge[v] = 1; at[v] = is; }
  });
  return Uint8Array.from(source, (s, t) => (s >= 0 && (edge[x[3 * t]!] || edge[x[3 * t + 1]!] || edge[x[3 * t + 2]!]) ? 1 : 0));
}

/** The longest side of a triangle: its place in the list of corners, and how long it is. */
export function longestSide(p: ArrayLike<number>, x: ArrayLike<number>, t: number): { at: number; mm: number } {
  const side = (i: number, j: number): number => { const a = 3 * x[i]!, b = 3 * x[j]!; return Math.hypot(p[a]! - p[b]!, p[a + 1]! - p[b + 1]!, p[a + 2]! - p[b + 2]!); }, i = 3 * t, u = side(i, i + 1), v = side(i + 1, i + 2), w = side(i + 2, i);
  return u >= v && u >= w ? { at: 3 * t, mm: u } : v >= w ? { at: 3 * t + 1, mm: v } : { at: 3 * t + 2, mm: w };
}
/**
 * These triangles in two, always across the longest side, and so the triangle beyond it: none gets much thinner than it was. New points are
 * added to `p`, and `divide` is used up. `of`: which triangle each one is a piece of.
 */
export function halved(p: number[], x: Uint32Array, divide: number[]): { indices: number[]; of: number[] } {
  const near = neighboursOf(x, p.length / 3), middle = new Map<number, number>(), longest = (t: number): number => longestSide(p, x, t).at;
  while (divide.length) {
    const i = longest(divide.pop()!);
    if (middle.has(i)) continue;
    const a = x[i]!, b = x[i % 3 === 2 ? i - 2 : i + 1]!, o = near[i]!;
    middle.set(i, p.length / 3);
    if (o >= 0) { middle.set([3 * o, 3 * o + 1, 3 * o + 2].find((j) => x[j] === b && x[j % 3 === 2 ? j - 2 : j + 1] === a)!, p.length / 3); divide.push(o); }
    for (let k = 0; k < 3; k++) p.push(Math.fround((p[3 * a + k]! + p[3 * b + k]!) / 2));
  }
  const indices: number[] = [], of: number[] = [];
  for (let t = 0; t < x.length / 3; t++) {
    const add = (a: number, b: number, c: number): void => { indices.push(a, b, c); of.push(t); };
    const i = longest(t), m = middle.get(i), [a, b, c] = [0, 1, 2].map((k) => x[3 * t + ((i + k) % 3)]!) as Vec3;
    if (m === undefined) { add(a, b, c); continue; }
    const r = middle.get(3 * t + ((i + 1) % 3)), l = middle.get(3 * t + ((i + 2) % 3));
    if (l === undefined) add(a, m, c); else { add(a, m, l); add(l, m, c); }
    if (r === undefined) add(m, b, c); else { add(m, b, r); add(m, r, c); }
  }
  return { indices, of };
}

/**
 * `rgb`: of each triangle of `mesh`. `mixed`: 1 where the picture is not of one colour. `kind`: the filament colour that a colour counts to.
 * `only`: other than 0 for the triangles to look at; missing: those with several colours and those beside another colour.
 * With it finer steps between colours count: the fading edge of a smudge.
 */
export function alongPicture(mesh: Local, rgb: Uint8Array, mixed: Uint8Array, kind: (r: number, g: number, b: number) => number, { width: w, height: h, data, uv, on }: PaintedPicture, stepMm: number, only?: Uint8Array): AlongPicture {
  const { positions: q, indices: y } = on, p = Array.from(mesh.positions);
  let x: number[] | Uint32Array = mesh.indices, source: number[] | Int32Array = mesh.source, from: number[] | Int32Array = Int32Array.from(source, (_, t) => t), piece: number[] | Uint8Array = new Uint8Array(source.length), look: number[] | Uint8Array = only ? Uint8Array.from(only, (v, t) => (v && mesh.source[t]! >= 0 ? 1 : 0)) : besideAnEdge(mesh, rgb, mixed, kind);
  /** Where a point lies on a triangle of the model as it was opened, as shares of its second and third corner. */
  const shares = (v: number, s: number): [number, number] => {
    const a = 3 * y[3 * s]!, b = 3 * y[3 * s + 1]!, c = 3 * y[3 * s + 2]!;
    let uu = 0, uv = 0, vv = 0, ud = 0, vd = 0;
    for (let k = 0; k < 3; k++) { const e = q[b + k]! - q[a + k]!, f = q[c + k]! - q[a + k]!, d = p[3 * v + k]! - q[a + k]!; uu += e * e; uv += e * f; vv += f * f; ud += e * d; vd += f * d; }
    const det = uu * vv - uv * uv || 1;
    return [(vv * ud - uv * vd) / det, (uu * vd - uv * ud) / det];
  };
  const insides = new Float32Array(y.length / 3);
  /** How far inside a triangle is read, as a share of it. */
  const insideOf = (s: number): number => {
    if (insides[s]) return insides[s]!;
    const [a, b, c] = [0, 1, 2].map((k) => { const i = 2 * y[3 * s + k]!; return [w * uv[i]!, h * uv[i + 1]!]; }) as [number, number][], twice = Math.abs((b![0]! - a![0]!) * (c![1]! - a![1]!) - (b![1]! - a![1]!) * (c![0]! - a![0]!)), long = Math.max(Math.hypot(b![0]! - a![0]!, b![1]! - a![1]!), Math.hypot(c![0]! - b![0]!, c![1]! - b![1]!), Math.hypot(a![0]! - c![0]!, a![1]! - c![1]!));
    return (insides[s] = Math.min(INSIDE, (INSIDE_DOTS * long) / (twice || 1e-9)));
  };
  /** The dot of the picture there, as the place of its first byte. */
  const dotAt = (s: number, f: number, g: number): number => {
    const e0 = Math.max(0, 1 - f - g), f0 = Math.max(0, f), g0 = Math.max(0, g), all = e0 + f0 + g0, inside = insideOf(s), [e1, f1, g1] = [e0, f0, g0].map((c) => inside + ((1 - 3 * inside) * c) / all) as Vec3, a = 2 * y[3 * s]!, b = 2 * y[3 * s + 1]!, c = 2 * y[3 * s + 2]!;
    const u = e1 * uv[a]! + f1 * uv[b]! + g1 * uv[c]!, v = e1 * uv[a + 1]! + f1 * uv[b + 1]! + g1 * uv[c + 1]!;
    return 4 * (Math.min(h - 1, Math.floor((v - Math.floor(v)) * h)) * w + Math.min(w - 1, Math.floor((u - Math.floor(u)) * w)));
  };
  const step = only ? STEP / 3 : STEP, several = (t: number, long: number): boolean => {
    const s = source[t]!, [a, b, c] = [0, 1, 2].map((k) => shares(x[3 * t + k]!, s)) as [[number, number], [number, number], [number, number]], m = Math.min(MOST_PLACES, Math.max(2, Math.ceil(long / stepMm)));
    let first = -1, was = 0;
    for (let i = 0; i <= m; i++) for (let j = 0; i + j <= m; j++) {
      const o = dotAt(s, (i * a[0] + j * b[0] + (m - i - j) * c[0]) / m, (i * a[1] + j * b[1] + (m - i - j) * c[1]) / m), is = kind(data[o]!, data[o + 1]!, data[o + 2]!);
      if (first < 0) { first = is; was = o; }
      else if (is !== first && (Math.abs(data[o]! - data[was]!) > step || Math.abs(data[o + 1]! - data[was + 1]!) > step || Math.abs(data[o + 2]! - data[was + 2]!) > step)) return true;
    }
    return false;
  };

  for (let round = 0; round < MOST_ROUNDS; round++) {
    const divide: number[] = [];
    for (let t = 0; t < source.length; t++) {
      if (!look[t]) continue;
      const long = longestSide(p, x, t).mm;
      // One that shows several and is small enough already is a piece too: it has no colour of its own.
      if (!several(t, long)) look[t] = 0;
      else { piece[t] = 1; if (long > stepMm) divide.push(t); else look[t] = 0; }
    }
    if (!divide.length) break;
    const parts = halved(p, Uint32Array.from(x), divide), each = (l: ArrayLike<number>): number[] => parts.of.map((t) => l[t]!);
    x = parts.indices;
    [source, from, piece, look] = [each(source), each(from), each(piece), each(look)];
  }

  const out = new Uint8Array(3 * source.length);
  for (let t = 0; t < source.length; t++) {
    if (!piece[t]) { out.set(rgb.subarray(3 * from[t]!, 3 * from[t]! + 3), 3 * t); continue; }
    // The middle, and halfway from there to each corner, as the triangles of the model are read.
    const s = source[t]!, c = [0, 1, 2].map((k) => shares(x[3 * t + k]!, s)), sum = [0, 0, 0];
    for (const at of [[1 / 3, 1 / 3, 1 / 3], [2 / 3, 1 / 6, 1 / 6], [1 / 6, 2 / 3, 1 / 6], [1 / 6, 1 / 6, 2 / 3]]) {
      const o = dotAt(s, at.reduce((r, e, k) => r + e * c[k]![0], 0), at.reduce((r, e, k) => r + e * c[k]![1], 0));
      for (let k = 0; k < 3; k++) sum[k]! += data[o + k]! / 4;
    }
    out.set(sum, 3 * t);
  }
  return { mesh: { positions: Float32Array.from(p), indices: Uint32Array.from(x), source: Int32Array.from(source) }, rgb: out, piece: Uint8Array.from(piece), from: Int32Array.from(from) };
}
