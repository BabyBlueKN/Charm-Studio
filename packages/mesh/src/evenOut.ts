import type { Local } from './cut';
import type { Engine } from './engine';
import { smoothArea, type RepairResult } from './repair';
import { toTriangle, TriTree } from './tree';
import type { TriMesh, Vec3 } from './types';

/** A rough place to be made smooth (`findRough`): its triangles, and how far its skin goes in and out, mm. */
export interface PlaceToEven { triangles: readonly number[]; roughMm: number }
/** The skin of a place may move by its roughness, `times` over, and `overMm` more, but never further than `mostMm`, mm. */
export interface EvenLimit { times: number; overMm: number; mostMm: number }
export interface Evened {
  /** Null when no place could be made smooth without moving more than its own roughness. */
  made: RepairResult | null;
  /** For each place whether it was made smooth, and how far its skin moved, or would have moved, at most, mm, and where that is. */
  places: { made: boolean; movedMm: number; at: Vec3 | null }[];
}

/**
 * Makes rough places smooth, but none that would lose or gain more than goes with its roughness: new skin is laid across a whole place, and where a place goes round
 * a knob, or lies in the crease beside one, that cut the corner and took the knob off (5 to 8 mm on a ball of 65 mm, found 2026-12-27). A place that would move by
 * more than the limit keeps its old skin. `stay`: a 1 for each protected triangle; none of them moves, and a place with nothing else in it stays. When all of them may go, the result is that of `smoothArea` for all of them at once.
 */
export function evenOut(engine: Engine, part: Local, places: readonly PlaceToEven[], { times, overMm, mostMm }: EvenLimit, colours?: Uint8Array | null, stay?: ArrayLike<number>): Evened {
  const out: Evened['places'] = places.map((q) => ({ made: q.triangles.some((t) => !stay?.[t]), movedMm: 0, at: null }));
  for (let todo = places.flatMap((_, i) => (out[i]!.made ? [i] : [])); todo.length; ) {
    const chosen = new Uint8Array(part.source.length);
    for (const i of todo) for (const t of places[i]!.triangles) if (!stay?.[t]) chosen[t] = 1;
    const made = smoothArea(engine, part, { chosen, keepColours: true, ...(stay && { stay }) }, colours), moved = movedAt(part, made.mesh, todo.map((i) => places[i]!.triangles));
    todo.forEach((i, k) => { out[i] = { made: moved[k]!.movedMm <= Math.min(mostMm, times * places[i]!.roughMm + overMm), ...moved[k]! }; });
    const left = todo.filter((i) => out[i]!.made);
    if (left.length === todo.length) return { made, places: out };
    todo = left;
  }
  return { made: null, places: out };
}

/** The places asked for on the skin lie at most this far apart, mm; on large triangles further, so that none is asked for at more than `MOST_ALONG` along a side. */
const APART_MM = 0.25, MOST_ALONG = 24;

/**
 * How far the skin moved at each of these places, at most, mm: asked for all over what is gone of the old skin and all over the new, each against the other, and only
 * against skin that looks the same way, so that the two sides of a thin petal are not taken for one another. What moved belongs to the place next to it.
 */
export function movedAt(before: TriMesh, after: TriMesh, places: readonly (readonly number[])[]): { movedMm: number; at: Vec3 | null }[] {
  const most = places.map((): { movedMm: number; at: Vec3 | null } => ({ movedMm: 0, at: null })), [gone, fresh] = others(before, after), was = new SkinNear(before, after, fresh), is = new SkinNear(after, before, gone);
  const corners = places.flatMap((l) => [...l].flatMap((t) => [before.indices[3 * t]!, before.indices[3 * t + 1]!, before.indices[3 * t + 2]!])), of = places.flatMap((l, i) => l.map(() => i)), beside = new TriTree(before.positions, Uint32Array.from(corners));
  const ask = (m: TriMesh, triangles: readonly number[], to: SkinNear): void => {
    for (const t of triangles) for (const { at, n } of spread(m, t)) {
      const far = to.sameWay(at, n);
      if (far <= 0) continue;
      const i = of[beside.nearestTriangle(...at)]!;
      if (far > most[i]!.movedMm) most[i] = { movedMm: far, at };
    }
  };
  ask(before, gone, is);
  ask(after, fresh, was);
  return most;
}
const cornerOf = ({ positions: p, indices: x }: TriMesh, t: number, k: number): Vec3 => { const v = 3 * x[3 * t + k]!; return [p[v]!, p[v + 1]!, p[v + 2]!]; };
const wayOf = (m: TriMesh, t: number): Vec3 => { const a = cornerOf(m, t, 0), b = cornerOf(m, t, 1), c = cornerOf(m, t, 2), u = b.map((v, k) => v - a[k]!) as Vec3, w = c.map((v, k) => v - a[k]!) as Vec3; return [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; };
/** Points all over a triangle, its corners too, with the way it looks. One without a size has none. */
function spread(m: TriMesh, t: number): { at: Vec3; n: Vec3 }[] {
  const [a, b, c] = [0, 1, 2].map((k) => cornerOf(m, t, k)) as [Vec3, Vec3, Vec3], n = wayOf(m, t), long = Math.max(...[[a, b], [b, c], [c, a]].map(([p, q]) => Math.hypot(...p!.map((v, k) => v - q![k]!)))), steps = Math.min(MOST_ALONG, Math.max(1, Math.ceil(long / APART_MM)));
  if (!(Math.hypot(...n) > 0)) return [];
  const out: { at: Vec3; n: Vec3 }[] = [];
  for (let i = 0; i <= steps; i++) for (let j = 0; i + j <= steps; j++) out.push({ at: a.map((v, k) => v + (i * (b[k]! - v) + j * (c[k]! - v)) / steps) as Vec3, n });
  return out;
}
/** How far the nearest skin of a mesh is that looks a given way, for places on some triangles of another: what lies near those is looked through first, all of it only where that is not enough. */
export class SkinNear {
  private readonly near: { mesh: TriMesh; tree: TriTree };
  private whole: TriTree | null = null;
  constructor(private readonly mesh: TriMesh, from: TriMesh, triangles: readonly number[]) {
    const indices = around(mesh, from, triangles);
    this.near = { mesh: { positions: mesh.positions, indices }, tree: new TriTree(mesh.positions, indices) };
  }
  sameWay(at: Vec3, n: Vec3): number {
    return sameWay(this.near.mesh, this.near.tree, at, n, NEAR_MM) ?? sameWay(this.mesh, (this.whole ??= new TriTree(this.mesh.positions, this.mesh.indices)), at, n)!;
  }
}
/** Skin up to this far away is looked through first, mm. */
const NEAR_MM = 2;
/** The triangles of a mesh that may lie within `NEAR_MM` of some of another: told by the cells of a coarse grid. */
function around(mesh: TriMesh, from: TriMesh, triangles: readonly number[]): Uint32Array {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], span = ({ positions: p, indices: x }: TriMesh, t: number, k: number): [number, number] => { const a = p[3 * x[3 * t]! + k]!, b = p[3 * x[3 * t + 1]! + k]!, c = p[3 * x[3 * t + 2]! + k]!; return [Math.min(a, b, c), Math.max(a, b, c)]; };
  for (const t of triangles) for (let k = 0; k < 3; k++) { const [a, b] = span(from, t, k); lo[k] = Math.min(lo[k]!, a); hi[k] = Math.max(hi[k]!, b); }
  if (!triangles.length) return new Uint32Array(0);
  // A hair more than asked for, so that rounding leaves nothing out.
  const more = NEAR_MM * 1.01, cell = [0, 1, 2].map((k) => Math.max(NEAR_MM, (hi[k]! - lo[k]! + 2 * more) / 60)), size = [0, 1, 2].map((k) => Math.floor((hi[k]! - lo[k]! + 2 * more) / cell[k]!) + 1), on = new Uint8Array(size[0]! * size[1]! * size[2]!);
  const at = (v: number, k: number): number => Math.floor((v - lo[k]! + more) / cell[k]!), a = [0, 0, 0], b = [0, 0, 0];
  for (const t of triangles) {
    for (let k = 0; k < 3; k++) { const [l, h] = span(from, t, k); a[k] = Math.max(0, at(l - more, k)); b[k] = Math.min(size[k]! - 1, at(h + more, k)); }
    for (let i = a[0]!; i <= b[0]!; i++) for (let j = a[1]!; j <= b[1]!; j++) on.fill(1, (i * size[1]! + j) * size[2]! + a[2]!, (i * size[1]! + j) * size[2]! + b[2]! + 1);
  }
  const { positions: p, indices: x } = mesh, out: number[] = [];
  for (let t = 0; t < x.length / 3; t++) {
    let far = false, met = false;
    for (let k = 0; k < 3 && !far; k++) {
      const u = p[3 * x[3 * t]! + k]!, v = p[3 * x[3 * t + 1]! + k]!, w = p[3 * x[3 * t + 2]! + k]!, l = Math.min(u, v, w), h = Math.max(u, v, w);
      far = h < lo[k]! - more || l > hi[k]! + more;
      if (!far) { a[k] = Math.max(0, at(l, k)); b[k] = Math.min(size[k]! - 1, at(h, k)); }
    }
    for (let i = a[0]!; !far && !met && i <= b[0]!; i++) for (let j = a[1]!; !met && j <= b[1]!; j++) for (let c = a[2]!; !met && c <= b[2]!; c++) met = on[(i * size[1]! + j) * size[2]! + c] === 1;
    if (met) out.push(x[3 * t]!, x[3 * t + 1]!, x[3 * t + 2]!);
  }
  return Uint32Array.from(out);
}
/** How far the nearest skin is that looks this way: looked for further and further out. Null when it would be further than `most`, up to where the mesh is known. */
function sameWay(m: TriMesh, tree: TriTree, at: Vec3, n: Vec3, most = Infinity): number | null {
  const [near, first] = tree.near(...at), looks = (t: number): boolean => { const w = wayOf(m, t); return w[0] * n[0] + w[1] * n[1] + w[2] * n[2] > 0; };
  if (near > most) return null;
  if (looks(first)) return near;
  for (let far = Math.max(2 * near, 0.05); ; far *= 2) {
    if (far > most) return null;
    let best = Infinity;
    tree.query(at[0] - far, at[1] - far, at[2] - far, at[0] + far, at[1] + far, at[2] + far, (t) => { if (looks(t)) best = Math.min(best, Math.sqrt(toTriangle(m.positions, 3 * m.indices[3 * t]!, 3 * m.indices[3 * t + 1]!, 3 * m.indices[3 * t + 2]!, ...at))); });
    if (best <= far) return best;
    // Nothing that looks this way anywhere near: it is gone.
    if (far > FAR_MM) return far;
  }
}
const FAR_MM = 20;
/** The triangles that only one of two meshes has: a corner of theirs is no corner of the other, or no triangle there joins the same three. */
export function others(a: TriMesh, b: TriMesh): [number[], number[]] {
  const [na, nb] = samePoints(a.positions, b.positions), ta = a.indices.length / 3, tb = b.indices.length / 3, size = tableFor(ta + tb), table = new Int32Array(size).fill(-1);
  // Each triangle from its lowest point on, those of `a` first; the first of its kind stands in the table, and `inA`, `inB` say which of the two have it.
  const c = new Int32Array(3 * (ta + tb)), kind = new Int32Array(ta + tb), inA = new Uint8Array(ta + tb), inB = new Uint8Array(ta + tb);
  for (let t = 0; t < ta + tb; t++) {
    const own = t < ta, x = own ? a.indices : b.indices, n = own ? na : nb, i = 3 * (own ? t : t - ta), p = n[x[i]!]!, q = n[x[i + 1]!]!, r = n[x[i + 2]!]!, k = p <= q && p <= r ? 0 : q <= r ? 1 : 2;
    const u = k === 0 ? p : k === 1 ? q : r, v = k === 0 ? q : k === 1 ? r : p, w = k === 0 ? r : k === 1 ? p : q;
    c[3 * t] = u; c[3 * t + 1] = v; c[3 * t + 2] = w;
    let at = mixed(u, v, w) & (size - 1), o: number;
    while ((o = table[at]!) >= 0 && (c[3 * o] !== u || c[3 * o + 1] !== v || c[3 * o + 2] !== w)) at = (at + 1) & (size - 1);
    if (o < 0) table[at] = o = t;
    kind[t] = o;
    (own ? inA : inB)[o] = 1;
  }
  const gone: number[] = [], fresh: number[] = [];
  for (let t = 0; t < ta; t++) if (!inB[kind[t]!]) gone.push(t);
  for (let t = 0; t < tb; t++) if (!inA[kind[ta + t]!]) fresh.push(t);
  return [gone, fresh];
}
/** The points of two meshes numbered together: the same number for the very same place. */
function samePoints(a: Float32Array, b: Float32Array): [Int32Array, Int32Array] {
  const na = a.length / 3, nb = b.length / 3, all = new Float32Array(a.length + b.length), size = tableFor(na + nb), table = new Int32Array(size).fill(-1), of = new Int32Array(na + nb);
  all.set(a);
  all.set(b, a.length);
  // A zero below nothing is a zero.
  for (let i = 0; i < all.length; i++) all[i]! += 0;
  const bits = new Int32Array(all.buffer);
  for (let v = 0; v < na + nb; v++) {
    const x = bits[3 * v]!, y = bits[3 * v + 1]!, z = bits[3 * v + 2]!;
    let at = mixed(x, y, z) & (size - 1), o: number;
    while ((o = table[at]!) >= 0 && (bits[3 * o] !== x || bits[3 * o + 1] !== y || bits[3 * o + 2] !== z)) at = (at + 1) & (size - 1);
    if (o < 0) table[at] = o = v;
    of[v] = o;
  }
  return [of.subarray(0, na), of.subarray(na)];
}
/** Room for `n` in a table, at most half full. */
const tableFor = (n: number): number => 2 ** Math.ceil(Math.log2(2 * n + 2));
function mixed(a: number, b: number, c: number): number {
  let h = Math.imul(a, 0x9e3779b1) ^ Math.imul(b, 0x85ebca6b) ^ Math.imul(c, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return h ^ (h >>> 13);
}
