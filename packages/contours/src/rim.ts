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
  const edges = new Map<number, number>();
  const stride = 2 ** 26;
  const key = (i: number) => stride * tri[i]! + tri[next(i)]!;
  const turn = (a: P3, b: P3, c: P3) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const distance = (a: P3, b: P3) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
  const pending: number[] = [];
  for (let i = 0; i < tri.length; i++) {
    if (edges.has(key(i))) throw invalid();
    edges.set(key(i), i);
    pending.push(i);
  }
  function shorten(initial: boolean) {
    let budget = tri.length * 100;
    while (pending.length) {
      if (--budget < 0) throw invalid();
      const i = pending.pop()!;
      const a = tri[i]!, b = tri[next(i)]!;
      const j = edges.get(b * stride + a);
      if (j === undefined) continue;
      const c = tri[opposite(i)]!, d = tri[opposite(j)]!;
      const A = points[a]!, B = points[b]!, C = points[c]!, D = points[d]!;
      // A chord between vertices on the same level would create a shelf.
      // Prefer a rising diagonal wherever the projected quad permits one.
      if (C[2] === D[2] && A[2] !== B[2]) continue;
      if ((!initial || (A[2] === B[2]) === (C[2] === D[2])) && distance(C, D) >= distance(A, B) - 1e-10) continue;
      if (turn(C, D, B) <= 1e-10 || turn(D, C, A) <= 1e-10) continue;
      const changed = [i, next(i), opposite(i), j, next(j), opposite(j)];
      for (const k of changed) edges.delete(key(k));
      tri[i] = c; tri[next(i)] = d; tri[opposite(i)] = b;
      tri[j] = d; tri[next(j)] = c; tri[opposite(j)] = a;
      for (const k of changed) {
        edges.set(key(k), k);
        pending.push(k);
      }
    }
  }
  shorten(true);
  // Refine both incident faces together where a diagonal departs from
  // the distance field. Keep boundary edges intact for the neighbouring walls.
  const radial = (z: number) => wide - (wide - narrow) * (z - low) / (high - low);
  const checked = new Set<number>();
  for (let pass = 0; pass < 30; pass++) {
    const split: { a: number; b: number; error: number; point: P3 }[] = [];
    for (let i = 0; i < tri.length; i++) {
      const a = tri[i]!, b = tri[next(i)]!;
      if (a > b || checked.has(key(i)) || !edges.has(b * stride + a)) continue;
      checked.add(key(i));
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
      if (point) split.push({ a, b, error, point });
    }
    if (!split.length) break;
    // Bisect long neighbours as well to avoid an endless sequence of
    // progressively thinner triangles across a medial ridge.
    const scheduled = new Set(split.map(({a,b}) => a*stride+b));
    for (const {a,b} of [...split]) {
      for (const k of [a*stride+b,b*stride+a]) {
        const edge = edges.get(k)!;
        for (const h of [next(edge),opposite(edge)]) {
          const u = Math.min(tri[h]!,tri[next(h)]!), v = Math.max(tri[h]!,tri[next(h)]!);
          if (scheduled.has(u*stride+v) || !edges.has(v*stride+u) || !edges.has(u*stride+v)) continue;
          const U = points[u]!, V = points[v]!;
          if (distance(U,V) < distance(points[a]!,points[b]!)*0.9) continue;
          const x = (U[0]+V[0])/2, y = (U[1]+V[1])/2;
          const r = Math.max(narrow, bore.nearestOther([x,y], -1, wide));
          split.push({a:u,b:v,error:1,point:[x,y,low+(wide-r)*(high-low)/(wide-narrow)]});
          scheduled.add(u*stride+v);
        }
      }
    }
    if (pass === 29 || points.length + split.length > n + 50000) throw new Error('The slope exceeds the refinement limit. Check tight corners and spacing.');
    for (const {a, b, point} of split.sort((x,y) => y.error - x.error)) {
      const m = points.push(point) - 1;
      for (const k of [a * stride + b, b * stride + a]) {
        const i = edges.get(k)!;
        const v = tri[next(i)]!, w = tri[opposite(i)]!;
        edges.delete(k);
        tri[next(i)] = m;
        const j = tri.length;
        tri.push(m, v, w);
        for (const h of [i, next(i), j, j+1, j+2]) { edges.set(key(h), h); pending.push(h); }
      }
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
