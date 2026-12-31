/**
 * A brim of our own where the slicer's will not do, for a part that has the smooth support below it (`lidSupport.ts`). The slicer's brim runs round all that
 * is one object: round the part and its support together, and it joins the two in the first layer. That is wanted where the part does not stand by its own
 * foot: part and support are then one wide foot. Where the part stands well by itself, the brim is drawn here as part of the shape, one layer thick: it
 * touches the foot it is for, keeps its distance from what it is not for, and only what is joined to the foot is kept. So the part's brim keeps clear of
 * the support, a support piece's brim keeps clear of the part, and the support still lifts off. Like the slicer's brim it lies below what the part itself
 * hangs low over the plate: a part that curves up from a small foot would otherwise get none. Sliced, NOT PRINTED: whether it comes off as cleanly as the
 * slicer's brim is not known.
 */
import { boundsOf, farFrom, gridOf, sectionAt, sheetOf, type Grid } from './hold';
import type { Mesh } from './writer';

export interface OwnBrimRules { /** The squares it is drawn in. */ cellMm: number; /** So far from the support. */ clearMm: number; /** Narrower than one line between the foot and that distance, there is none: the line would be printed up against the support. */ lineMm: number; /** Less than this is not worth a brim. */ leastMm2: number }
export interface OwnBrim { mesh: Mesh & { positions: number[]; indices: number[] }; areaMm2: number; /** How much of the edge of the foot it lies against, of 1. */ touches: number }

type Body = Pick<Mesh, 'positions' | 'indices'>;
/**
 * The brim round the foot of `part` as it lies, in its coordinates; null when it stands on nothing or no brim is left. `side`: round the foot, in its holes
 * only, or both, as the slicer's kinds of brim. `shy`: faces of the foot itself that the brim keeps as far from as from what it avoids, as the corners
 * (x, y) of triangles: a face that shows and lies on the plate. `back`: what is taken away from the foot in the first layer, where edges that fit are
 * set back (`firstLayer.ts`): the brim is drawn to the foot as it will be printed, so it reaches in as far as the edge goes back. In the file such a
 * brim has to come after the shape that is taken away, or that would take the brim's inner edge with it.
 */
export function ownBrim(part: Body, avoid: readonly Body[], widthMm: number, thickMm: number, r: OwnBrimRules, side: 'outside' | 'inside' | 'both' = 'outside', shy?: ArrayLike<number> | null, back?: Body | null): OwnBrim | null {
  if (!part.indices.length || !(widthMm > 0)) return null;
  const { lo, hi } = boundsOf([part]), z0 = lo[2]!, g = gridOf(lo, hi, widthMm + 3 * r.cellMm, r.cellMm), { w, h, cell } = g, n = w * h, on = sectionAt([part], z0 + thickMm / 2, g);
  if (back) { const gone = sectionAt([back], z0 + thickMm / 2, g); for (let i = 0; i < n; i++) if (gone[i]) on[i] = 0; }
  if (!on.some((v) => v)) return null;
  // Where the support stands, and where it leans out just above the brim.
  const over = new Uint8Array(n);
  if (avoid.length) for (const z of [z0 + thickMm / 2, z0 + thickMm, z0 + thickMm + r.clearMm]) { const at = sectionAt(avoid, z, g); for (let i = 0; i < n; i++) if (at[i]) over[i] = 1; }
  // Holes of the foot: what is free and cannot be reached from the edge of the squares.
  const outside = new Uint8Array(n), reach = (from: number[], into: Uint8Array, may: (i: number) => boolean): void => {
    for (const i of from) into[i] = 1;
    while (from.length) { const i = from.pop()!, x = i % w, y = (i - x) / w; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) { const u = x + dx, v = y + dy, j = v * w + u; if (u >= 0 && v >= 0 && u < w && v < h && !into[j] && may(j)) { into[j] = 1; from.push(j); } } }
  };
  reach(Array.from({ length: n }, (_, i) => i).filter((i) => !on[i] && (i % w === 0 || i % w === w - 1 || i < w || i >= n - w)), outside, (j) => !on[j]);
  const shown = shy?.length ? flatOn(shy, g) : null;
  const out = farFrom((i) => !!on[i], g), into = farFrom((i) => !on[i], g), away = farFrom((i) => (!!over[i] && !on[i]) || !!shown?.[i], g);
  // Above 0 where the brim lies, 0 on its edge: against the foot the edge is the edge of the foot.
  const f = Float64Array.from({ length: n }, (_, i) => {
    if (on[i]) return -into[i]!;
    if (side !== 'both' && (side === 'outside') !== !!outside[i]) return -cell;
    // From the middle of a square to the middle of the nearest one the support stands in: the support may reach half a square's corner further.
    const free = away[i]! >= 1e5 ? Infinity : away[i]! - r.clearMm - cell * Math.SQRT1_2;
    if (out[i]! + free < r.lineMm) return -cell;
    const v = Math.min(widthMm - out[i]!, free);
    return Math.abs(v) < 1e-6 ? 1e-6 : v;
  });
  // A piece that the support cuts off from the foot holds nothing and would lie loose on the plate.
  const joined = new Uint8Array(n);
  reach(Array.from({ length: n }, (_, i) => i).filter((i) => on[i]), joined, (j) => f[j]! > 0);
  let edge = 0, met = 0;
  for (let i = 0; i < n; i++) {
    if (!on[i] && f[i]! > 0 && !joined[i]) f[i] = -cell;
    if (on[i] && into[i]! <= 1.5 * cell) { edge++; const x = i % w, y = (i - x) / w; if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => { const j = (y + dy!) * w + x + dx!; return !on[j] && f[j]! > 0 && !!joined[j]; })) met++; }
  }
  const mesh = sheetOf(f, g, z0, thickMm);
  return mesh && mesh.areaMm2 >= r.leastMm2 ? { mesh, areaMm2: mesh.areaMm2, touches: edge ? met / edge : 0 } : null;
}

/**
 * How much of the edge of the foot of `part`, as it is printed, a brim lies against, of 1. Looked at within two squares: a brim that keeps clear of the
 * foot does not count.
 */
export function brimAgainst(part: Body, brim: Body, thickMm: number, r: Pick<OwnBrimRules, 'cellMm'>, back?: Body | null): number {
  if (!part.indices.length) return 0;
  const { lo, hi } = boundsOf([part]), z = lo[2]! + thickMm / 2, g = gridOf(lo, hi, 4 * r.cellMm, r.cellMm), { w, h } = g, on = sectionAt([part], z, g), sheet = sectionAt([brim], z, g);
  if (back) { const gone = sectionAt([back], z, g); for (let i = 0; i < on.length; i++) if (gone[i]) on[i] = 0; }
  let edge = 0, met = 0;
  for (let i = 0; i < on.length; i++) {
    if (!on[i]) continue;
    const x = i % w, y = (i - x) / w, near = (reach: number, what: (j: number) => boolean): boolean => { for (let v = -reach; v <= reach; v++) for (let u = -reach; u <= reach; u++) { const a = x + u, b = y + v; if (a >= 0 && b >= 0 && a < w && b < h && what(b * w + a)) return true; } return false; };
    if (!near(1, (j) => !on[j])) continue;
    edge++;
    if (near(2, (j) => !on[j] && !!sheet[j])) met++;
  }
  return edge ? met / edge : 0;
}

/** The squares that triangles lie on, given as their corners (x, y): the middle of the square inside, or a corner of the triangle in it. */
function flatOn(corners: ArrayLike<number>, { x0, y0, w, h, cell }: Grid): Uint8Array {
  const on = new Uint8Array(w * h), at = (v: number, from: number, most: number): number => Math.min(most - 1, Math.max(0, Math.floor((v - from) / cell)));
  for (let q = 0; q + 5 < corners.length; q += 6) {
    const [ax, ay, bx, by, cx, cy] = [corners[q]!, corners[q + 1]!, corners[q + 2]!, corners[q + 3]!, corners[q + 4]!, corners[q + 5]!], twice = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    for (const [x, y] of [[ax, ay], [bx, by], [cx, cy]] as const) on[at(y, y0, h) * w + at(x, x0, w)] = 1;
    if (!twice) continue;
    for (let v = at(Math.min(ay, by, cy), y0, h); v <= at(Math.max(ay, by, cy), y0, h); v++) for (let u = at(Math.min(ax, bx, cx), x0, w); u <= at(Math.max(ax, bx, cx), x0, w); u++) {
      const x = x0 + (u + 0.5) * cell, y = y0 + (v + 0.5) * cell, a = ((bx - x) * (cy - y) - (cx - x) * (by - y)) / twice, b = ((cx - x) * (ay - y) - (ax - x) * (cy - y)) / twice;
      if (a >= 0 && b >= 0 && a + b <= 1) on[v * w + u] = 1;
    }
  }
  return on;
}
/** The pieces of a body that touch each other nowhere: each by itself, in the same coordinates. Points at the same place count as one. */
export function bodiesIn(body: Body): (Body & { positions: Float64Array; indices: Uint32Array })[] {
  const P = body.positions, T = body.indices, n = P.length / 3, first = new Map<string, number>(), up = Int32Array.from({ length: n }, (_, i) => i), root = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]!]!; return i; };
  for (let i = 0; i < n; i++) { const key = `${P[3 * i]} ${P[3 * i + 1]} ${P[3 * i + 2]}`, was = first.get(key); if (was === undefined) first.set(key, i); else up[i] = was; }
  for (let q = 0; q < T.length; q += 3) { const a = root(T[q]!), b = root(T[q + 1]!), c = root(T[q + 2]!); up[b] = a; up[root(c)] = a; }
  const of = new Map<number, number[]>();
  for (let q = 0; q < T.length; q += 3) { const k = root(T[q]!), list = of.get(k); if (list) list.push(q); else of.set(k, [q]); }
  return [...of.values()].map((list) => {
    const to = new Map<number, number>(), positions: number[] = [], indices = new Uint32Array(3 * list.length);
    list.forEach((q, j) => { for (let e = 0; e < 3; e++) { const i = T[q + e]!; let k = to.get(i); if (k === undefined) { k = positions.length / 3; to.set(i, k); positions.push(P[3 * i]!, P[3 * i + 1]!, P[3 * i + 2]!); } indices[3 * j + e] = k; } });
    return { positions: Float64Array.from(positions), indices };
  });
}
