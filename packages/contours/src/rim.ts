import earcut from 'earcut';
import type { P3, PolyFace } from './stamp';
import type { BoundaryIndex } from './draft';
import type { Ring } from './types';

/**
 * Join independently offset outlines with planar B-rep facets. At a tight
 * concavity several root vertices may terminate at one outside vertex.
 * Only interior diagonals can flip. Prefer local, short connections between
 * contours over fans spanning the rim along its length.
 */
export function slopingRim(outside: Ring, roots: Ring[], low: number, high: number,
  bore: BoundaryIndex, wide: number, narrow: number, tolerance = 0.006): PolyFace[] {
  const points: P3[] = outside.map(([x, y]) => [x, y, low]);
  const holes: number[] = [];
  for (const ring of roots) {
    holes.push(points.length);
    for (const [x, y] of ring) points.push([x, y, high]);
  }
  const n = points.length;
  const tri = earcut(points.flatMap(([x, y]) => [x, y]), holes, 2);
  const invalid = () => new Error('The rim contours cannot be joined without losing a boundary. Check the wall and lip dimensions.');
  if (tri.length !== 3 * (n + 2 * roots.length - 2)) throw invalid();

  const next = (i: number) => i % 3 === 2 ? i - 2 : i + 1;
  const opposite = (i: number) => next(next(i));
  // The other side of every edge, -1 at a boundary.
  const twin: number[] = new Array<number>(tri.length).fill(-1);
  const pair = (i: number, j: number) => { twin[i] = j; if (j >= 0) twin[j] = i; };
  const turn = (a: P3, b: P3, c: P3) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const distance = (a: P3, b: P3) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
  const pending: number[] = [];
  const leaving = new Int32Array(n).fill(-1), after = new Int32Array(tri.length);
  const from = (a: number, b: number) => { let i = leaving[a]!; while (i >= 0 && tri[next(i)] !== b) i = after[i]!; return i; };
  for (let i = 0; i < tri.length; i++) {
    const a = tri[i]!, b = tri[next(i)]!;
    if (from(a, b) >= 0) throw invalid();
    after[i] = leaving[a]!;
    leaving[a] = i;
    pair(i, from(b, a));
    pending.push(i);
  }
  function shorten(initial: boolean) {
    let budget = tri.length * 100;
    while (pending.length) {
      if (--budget < 0) throw invalid();
      const i = pending.pop()!;
      const a = tri[i]!, b = tri[next(i)]!;
      const j = twin[i]!;
      if (j < 0) continue;
      const c = tri[opposite(i)]!, d = tri[opposite(j)]!;
      const A = points[a]!, B = points[b]!, C = points[c]!, D = points[d]!;
      // A chord between vertices on the same level would create a shelf.
      // Prefer a rising diagonal wherever the projected quad permits one.
      if (C[2] === D[2] && A[2] !== B[2]) continue;
      if ((!initial || (A[2] === B[2]) === (C[2] === D[2])) && distance(C, D) >= distance(A, B) - 1e-10) continue;
      if (turn(C, D, B) <= 1e-10 || turn(D, C, A) <= 1e-10) continue;
      const i1 = next(i), i2 = next(i1), j1 = next(j), j2 = next(j1), bc = twin[i1]!, ca = twin[i2]!, ad = twin[j1]!, db = twin[j2]!;
      tri[i] = c; tri[i1] = d; tri[i2] = b;
      tri[j] = d; tri[j1] = c; tri[j2] = a;
      pair(i1, db); pair(i2, bc); pair(j1, ca); pair(j2, ad);
      pending.push(i, i1, i2, j, j1, j2);
    }
  }
  shorten(true);
  // Refine both incident faces together where a diagonal departs from
  // the distance field. Keep boundary edges intact for the neighbouring walls.
  const radial = (z: number) => wide - (wide - narrow) * (z - low) / (high - low);
  // Edges that were looked at, by their points: for each lower number the higher ones.
  const checked: number[][] = [];
  for (let pass = 0; pass < 30; pass++) {
    /** `i`: the edge from a to b, a the lower number. */
    const split: { a: number; b: number; error: number; point: P3; i: number }[] = [];
    for (let i = 0; i < tri.length; i++) {
      const a = tri[i]!, b = tri[next(i)]!;
      if (a > b || twin[i]! < 0) continue;
      const seen = checked[a] ??= [];
      if (seen.includes(b)) continue;
      seen.push(b);
      const A = points[a]!, B = points[b]!;
      let error = tolerance, point: P3 | undefined;
      for (const t of [0.5, 0.25, 0.75]) {
        const x = A[0] + (B[0]-A[0])*t, y = A[1] + (B[1]-A[1])*t;
        const r = Math.max(narrow, bore.nearestOther([x,y], -1, wide));
        const diff = Math.abs(r - radial(A[2] + (B[2]-A[2])*t));
        if (diff <= error) continue;
        error = diff;
        point = [x, y, low + (wide-r) * (high-low) / (wide-narrow)];
      }
      if (point) split.push({ a, b, error, point, i });
    }
    if (!split.length) break;
    // Bisect long neighbours as well to avoid an endless sequence of
    // progressively thinner triangles across a medial ridge.
    const scheduled = new Map(split.map((x) => [x.i, x]));
    for (const {a,b,i} of [...split]) {
      for (const edge of [i, twin[i]!]) {
        for (const h of [next(edge),opposite(edge)]) {
          const u = Math.min(tri[h]!,tri[next(h)]!), v = Math.max(tri[h]!,tri[next(h)]!), rising = tri[h] === u ? h : twin[h]!;
          if (twin[h]! < 0 || scheduled.has(rising)) continue;
          const U = points[u]!, V = points[v]!;
          if (distance(U,V) < distance(points[a]!,points[b]!)*0.9) continue;
          const x = (U[0]+V[0])/2, y = (U[1]+V[1])/2;
          const r = Math.max(narrow, bore.nearestOther([x,y], -1, wide));
          const more = {a:u,b:v,error:1,point:[x,y,low+(wide-r)*(high-low)/(wide-narrow)] as P3,i:rising};
          split.push(more);
          scheduled.set(rising, more);
        }
      }
    }
    if (pass === 29 || points.length + split.length > n + 50000) throw new Error('The slope exceeds the refinement limit. Check tight corners and spacing.');
    for (const { i: there, point } of split.sort((x,y) => y.error - x.error)) {
      const m = points.push(point) - 1, back = twin[there]!, first = tri.length;
      for (const i of [there, back]) {
        const side = next(i), v = tri[side]!, w = tri[opposite(i)]!, beyond = twin[side]!;
        tri[side] = m;
        const j = tri.length;
        tri.push(m, v, w);
        twin.push(-1, -1, -1);
        pair(j + 1, beyond);
        pair(side, j + 2);
        // The edge from v to w has a new place; it may be one that is still to be split.
        const due = scheduled.get(side);
        if (due) { due.i = j + 1; scheduled.delete(side); scheduled.set(j + 1, due); }
        pending.push(i, side, j, j + 1, j + 2);
      }
      pair(there, first + 3);
      pair(back, first);
    }
    shorten(false);
  }
  const faces: PolyFace[] = [];
  for (let i = 0; i < tri.length; i += 3) {
    const a = points[tri[i]!]!, b = points[tri[i+1]!]!, c = points[tri[i+2]!]!;
    if (turn(a, b, c) <= 1e-10) throw invalid();
    faces.push({ outer: [a, b, c], holes: [] });
  }
  return faces;
}
