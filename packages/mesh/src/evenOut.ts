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
  const most = places.map((): { movedMm: number; at: Vec3 | null } => ({ movedMm: 0, at: null })), was = new TriTree(before.positions, before.indices), is = new TriTree(after.positions, after.indices), [gone, fresh] = others(before, after);
  const corners = places.flatMap((l) => [...l].flatMap((t) => [before.indices[3 * t]!, before.indices[3 * t + 1]!, before.indices[3 * t + 2]!])), of = places.flatMap((l, i) => l.map(() => i)), beside = new TriTree(before.positions, Uint32Array.from(corners));
  const ask = (m: TriMesh, triangles: readonly number[], to: TriMesh, tree: TriTree): void => {
    for (const t of triangles) for (const { at, n } of spread(m, t)) {
      const far = sameWay(to, tree, at, n);
      if (far <= 0) continue;
      const i = of[beside.nearestTriangle(...at)]!;
      if (far > most[i]!.movedMm) most[i] = { movedMm: far, at };
    }
  };
  ask(before, gone, after, is);
  ask(after, fresh, before, was);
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
/** How far the nearest skin is that looks this way: looked for further and further out. */
function sameWay(m: TriMesh, tree: TriTree, at: Vec3, n: Vec3): number {
  const first = tree.nearestTriangle(...at), near = tree.nearest(...at), looks = (t: number): boolean => { const w = wayOf(m, t); return w[0] * n[0] + w[1] * n[1] + w[2] * n[2] > 0; };
  if (looks(first)) return near;
  for (let far = Math.max(2 * near, 0.05); ; far *= 2) {
    let best = Infinity;
    tree.query(at[0] - far, at[1] - far, at[2] - far, at[0] + far, at[1] + far, at[2] + far, (t) => { if (looks(t)) best = Math.min(best, Math.sqrt(toTriangle(m.positions, 3 * m.indices[3 * t]!, 3 * m.indices[3 * t + 1]!, 3 * m.indices[3 * t + 2]!, ...at))); });
    if (best <= far) return best;
    // Nothing that looks this way anywhere near: it is gone.
    if (far > FAR_MM) return far;
  }
}
const FAR_MM = 20;
/** The triangles that only one of two meshes has: a corner of theirs is no corner of the other, or no triangle there joins the same three. */
function others(a: TriMesh, b: TriMesh): [number[], number[]] {
  const ids = new Map<string, number>(), number = ({ positions: p }: TriMesh): Int32Array => Int32Array.from({ length: p.length / 3 }, (_, v) => { const key = `${p[3 * v]},${p[3 * v + 1]},${p[3 * v + 2]}`; let id = ids.get(key); if (id === undefined) ids.set(key, (id = ids.size)); return id; });
  const [na, nb] = [number(a), number(b)], key = (x: Uint32Array, n: Int32Array, t: number): string => { const c = [n[x[3 * t]!]!, n[x[3 * t + 1]!]!, n[x[3 * t + 2]!]!], k = c.indexOf(Math.min(...c)); return `${c[k]},${c[(k + 1) % 3]},${c[(k + 2) % 3]}`; };
  const keys = (m: TriMesh, n: Int32Array): string[] => Array.from({ length: m.indices.length / 3 }, (_, t) => key(m.indices, n, t)), [ka, kb] = [keys(a, na), keys(b, nb)], [sa, sb] = [new Set(ka), new Set(kb)];
  return [ka.flatMap((k, t) => (sb.has(k) ? [] : [t])), kb.flatMap((k, t) => (sa.has(k) ? [] : [t]))];
}
