/** Skin that a cut left on none of the parts. What is taken away between two parts lies inside; where their skin has a gap, it shows. */
import { triangleArea } from './topology';
import type { TriMesh } from './types';

type Sourced = TriMesh & { source: Int32Array };

/**
 * How much skin of `mesh` is missing on `parts`, mm2: told by the triangles of the file they all come from (`source`). Only of what `seen` has,
 * when it is given: of a triangle that an earlier line divided, what is missing is taken to be what shows. One that is there twice makes up for no other.
 */
export function lostSkin(mesh: Sourced, parts: readonly { mesh: Sourced }[], seen?: Uint8Array | null, missing?: (source: number, mm2: number) => void): number {
  // Original face IDs are normally dense. Keep the sparse path for a small piece of a large model.
  if (!seen && missing && mesh.source.every((s) => s < 2 * mesh.source.length)) {
    const left = new Float64Array(2 * mesh.source.length);
    for (let t = 0; t < mesh.source.length; t++) {
      const s = mesh.source[t]!;
      if (s >= 0) left[s]! += triangleArea(mesh.positions, mesh.indices, t);
    }
    for (const { mesh: m } of parts) for (let t = 0; t < m.source.length; t++) {
      const s = m.source[t]!;
      if (s >= 0 && s < left.length) left[s]! -= triangleArea(m.positions, m.indices, t);
    }
    let total = 0;
    for (let s = 0; s < left.length; s++) if (left[s]! > 0) { total += left[s]!; missing(s, left[s]!); }
    return total;
  }
  const had = new Map<number, number>(), shows = new Map<number, number>();
  mesh.source.forEach((s, t) => { if (s < 0) return; const mm2 = triangleArea(mesh.positions, mesh.indices, t); had.set(s, (had.get(s) ?? 0) + mm2); if (!seen || seen[t]) shows.set(s, (shows.get(s) ?? 0) + mm2); });
  for (const { mesh: { positions, indices, source } } of parts) source.forEach((s, t) => { const was = s < 0 ? undefined : had.get(s); if (was !== undefined) had.set(s, was - triangleArea(positions, indices, t)); });
  let mm2 = 0;
  for (const [s, left] of had) if (left > 0) {
    const area = Math.min(left, shows.get(s) ?? 0);
    mm2 += area;
    if (area) missing?.(s, area);
  }
  return mm2;
}

/**
 * How much skin of `mesh` a cut put on the wrong side, mm2: of what was chosen (`on`), what is not on a chosen part, and of the rest, what is
 * not on a part of the rest. So skin that lies on the other part counts, and skin that is on none. Told by the triangles of the file, as above.
 * Only of what `seen` has, when it is given: skin that nobody sees is on the wrong side for nobody, and a cut may be asked to take all of it along.
 * `along`: triangles of the file on pieces that went with another part as asked (`along` of a `PullCut`), which is no fault either.
 * Of a triangle that an earlier line divided, a part says only which one of the file its skin is of: what is missing of it on its side is
 * taken to be what shows, as in `lostSkin`, so that a piece nobody sees never stands in for one that shows and lies on the other part.
 * `byPlace` (cleanup 32): such a triangle is measured where its skin lies instead. Added up, a piece of it that went to the wrong side and
 * another that came from there cancel, and both show. Every other triangle counts the same either way.
 */
export function wrongSkin(mesh: Sourced, on: Uint8Array, parts: readonly { chosen: boolean; mesh: Sourced }[], seen?: Uint8Array | null, along?: readonly number[], byPlace = false): number {
  const mine = new Map<number, number>(), other = new Map<number, number>(), shows = [new Map<number, number>(), new Map<number, number>()], gone = new Set(along);
  const apart = byPlace ? dividedSkin(mesh, on, parts, seen, gone) : 0;
  mesh.source.forEach((s, t) => {
    if (s < 0 || gone.has(s)) return;
    const had = on[t] ? mine : other, mm2 = triangleArea(mesh.positions, mesh.indices, t);
    had.set(s, (had.get(s) ?? 0) + mm2);
    if (!seen || seen[t]) { const shown = shows[on[t] ? 0 : 1]!; shown.set(s, (shown.get(s) ?? 0) + mm2); }
  });
  for (const { chosen, mesh: { positions, indices, source } } of parts) {
    const had = chosen ? mine : other;
    source.forEach((s, t) => { const was = s < 0 ? undefined : had.get(s); if (was !== undefined) had.set(s, was - triangleArea(positions, indices, t)); });
  }
  let mm2 = apart;
  [mine, other].forEach((had, k) => { for (const [s, left] of had) if (left > 0) mm2 += Math.min(left, shows[k]!.get(s) ?? 0); });
  return mm2;
}

/**
 * The same of the triangles of the file that `mesh` has in pieces, each piece by itself: how much of it no part of its side covers, by where
 * the skin of the parts lies. They are put in `gone`, since nothing is left to count of them.
 */
function dividedSkin(mesh: Sourced, on: Uint8Array, parts: readonly { chosen: boolean; mesh: Sourced }[], seen: Uint8Array | null | undefined, gone: Set<number>): number {
  const pieces = new Map<number, number[]>();
  mesh.source.forEach((s, t) => { if (s < 0 || gone.has(s)) return; const its = pieces.get(s); if (its) its.push(t); else pieces.set(s, [t]); });
  for (const [s, its] of pieces) if (its.length < 2) pieces.delete(s); else gone.add(s);
  const covered = new Map<number, number>();
  for (const { chosen, mesh: m } of parts) m.source.forEach((s, t) => {
    for (const piece of pieces.get(s) ?? []) if (!!on[piece] === chosen && (!seen || seen[piece])) covered.set(piece, (covered.get(piece) ?? 0) + overlapArea(mesh, piece, m, t));
  });
  let mm2 = 0;
  for (const its of pieces.values()) for (const t of its) if (!seen || seen[t]) mm2 += Math.max(0, triangleArea(mesh.positions, mesh.indices, t) - (covered.get(t) ?? 0));
  return mm2;
}

/** How much of triangle `t` of `mesh` triangle `o` of `other` covers, mm2, looked at straight along the axis that `t` faces most. Both lie in about one plane. */
function overlapArea(mesh: TriMesh, t: number, other: TriMesh, o: number): number {
  const corner = (m: TriMesh, tri: number, k: number): number[] => { const i = 3 * m.indices[3 * tri + k]!; return [m.positions[i]!, m.positions[i + 1]!, m.positions[i + 2]!]; };
  const [a, b, c] = [0, 1, 2].map((k) => corner(mesh, t, k)) as [number[], number[], number[]], u = b.map((v, k) => v - a[k]!), w = c.map((v, k) => v - a[k]!);
  const n = [0, 1, 2].map((k) => u[(k + 1) % 3]! * w[(k + 2) % 3]! - u[(k + 2) % 3]! * w[(k + 1) % 3]!), size = Math.hypot(...n), axis = [0, 1, 2].reduce((best, k) => (Math.abs(n[k]!) > Math.abs(n[best]!) ? k : best), 0);
  if (!size) return 0;
  // Flat, from the first corner of `t`, so that nothing is lost to rounding far from the middle.
  const flat = (p: number[]): [number, number] => [p[(axis + 1) % 3]! - a[(axis + 1) % 3]!, p[(axis + 2) % 3]! - a[(axis + 2) % 3]!], clip = [a, b, c].map(flat), turn = Math.sign(n[axis]!);
  let left = [0, 1, 2].map((k) => flat(corner(other, o, k)));
  for (let k = 0; k < 3 && left.length; k++) {
    const [px, py] = clip[k]!, [qx, qy] = clip[(k + 1) % 3]!, inside = ([x, y]: [number, number]): number => turn * ((qx - px) * (y - py) - (qy - py) * (x - px));
    left = left.flatMap((p, i) => { const next = left[(i + 1) % left.length]!, d = inside(p), e = inside(next), cross: [number, number][] = d * e < 0 ? [[p[0] + (next[0] - p[0]) * d / (d - e), p[1] + (next[1] - p[1]) * d / (d - e)]] : []; return d >= 0 ? [p, ...cross] : cross; });
  }
  const twice = left.reduce((sum, [x, y], i) => { const [nx, ny] = left[(i + 1) % left.length]!; return sum + x * ny - nx * y; }, 0);
  return Math.abs(twice) / 2 * size / Math.abs(n[axis]!);
}

/**
 * Skin of the rest that went with the chosen parts as a whole: every island of it, bounded by what was chosen, of which the chosen parts have
 * at least `share`. A bow or a band on hair hangs on the hair alone and goes with it, which is no fault of the seam (`along` of `wrongSkin`).
 * Given as triangles of the file. A triangle that the line divides is of both sides and counts for neither.
 */
export function wentWhole(mesh: Sourced, on: Uint8Array, parts: readonly { chosen: boolean; mesh: Sourced }[], share: number): number[] {
  const { positions: p, indices: x, source } = mesh, n = on.length;
  // Points by where they are: a mesh may have the same point twice.
  const ids = new Map<string, number>(), at = new Int32Array(x.length);
  for (let i = 0; i < x.length; i++) { const a = 3 * x[i]!, key = `${p[a]},${p[a + 1]},${p[a + 2]}`; let id = ids.get(key); if (id === undefined) ids.set(key, id = ids.size); at[i] = id; }
  const root = Int32Array.from({ length: n }, (_, t) => t), find = (t: number): number => { while (root[t] !== t) t = root[t] = root[root[t]!]!; return t; };
  const sides = new Map<number, number>(), many = ids.size, side = new Map<number, number>();
  for (let t = 0; t < n; t++) {
    const s = source[t]!;
    if (s < 0) continue;
    side.set(s, (side.get(s) ?? 0) | (on[t] ? 1 : 2));
    if (!on[t]) for (let k = 0; k < 3; k++) { const a = at[3 * t + k]!, b = at[3 * t + (k + 1) % 3]!, key = Math.min(a, b) * many + Math.max(a, b), o = sides.get(key); if (o === undefined) sides.set(key, t); else root[find(t)] = find(o); }
  }
  const all = new Map<number, number>(), got = new Map<number, number>(), of = new Map<number, number>();
  for (let t = 0; t < n; t++) { const s = source[t]!; if (s < 0 || side.get(s) !== 2) continue; const i = find(t); all.set(i, (all.get(i) ?? 0) + triangleArea(p, x, t)); of.set(s, i); }
  for (const { chosen, mesh: m } of parts) if (chosen) m.source.forEach((s, t) => { const i = s < 0 ? undefined : of.get(s); if (i !== undefined) got.set(i, (got.get(i) ?? 0) + triangleArea(m.positions, m.indices, t)); });
  return [...of].flatMap(([s, i]) => ((got.get(i) ?? 0) >= share * all.get(i)! ? [s] : []));
}

/**
 * How much skin may be lost on a model of this size, when `mm2` may be lost on one whose longest side is `usualMm`: skin grows with the square
 * of the size, so on a model twice as tall four times as much is as little of it.
 */
export function lostSkinMost(positions: ArrayLike<number>, mm2: number, usualMm: number): number {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) { const k = i % 3, v = positions[i]!; if (v < lo[k]!) lo[k] = v; if (v > hi[k]!) hi[k] = v; }
  return mm2 * (Math.max(hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!) / usualMm) ** 2;
}
