import earcut from 'earcut';
import { cutterSlopeLimitMm } from '@charm-studio/defaults';
import type { P3, PolyFace } from './stamp';
import type { BoundaryIndex } from './draft';
import type { Ring } from './types';

/** Twice the area (mm²) under which a triangle counts as a line. */
const sliver = 1e-8;

const next = (i: number) => i % 3 === 2 ? i - 2 : i + 1;
const opposite = (i: number) => next(next(i));
const turn = (a: P3, b: P3, c: P3) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const distance = (a: P3, b: P3) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;

/** How the triangles of `n` points lie together; null when two of them run along an edge in the same direction. */
export function edgesOf(tri: number[], n: number) {
  // The other side of every edge, -1 at a boundary.
  const twin: number[] = new Array<number>(tri.length).fill(-1);
  const pair = (i: number, j: number) => { twin[i] = j; if (j >= 0) twin[j] = i; };
  const leaving = new Int32Array(n).fill(-1), after = new Int32Array(tri.length);
  const from = (a: number, b: number) => { let i = leaving[a]!; while (i >= 0 && tri[next(i)] !== b) i = after[i]!; return i; };
  for (let i = 0; i < tri.length; i++) {
    const a = tri[i]!, b = tri[next(i)]!;
    if (from(a, b) >= 0) return null;
    after[i] = leaving[a]!;
    leaving[a] = i;
    pair(i, from(b, a));
  }
  /** Turn the edge between two triangles: from the corners it joined to the two across from it. */
  function flip(i: number, j: number) {
    const a = tri[i]!, b = tri[next(i)]!, c = tri[opposite(i)]!, d = tri[opposite(j)]!;
    const i1 = next(i), i2 = next(i1), j1 = next(j), j2 = next(j1), bc = twin[i1]!, ca = twin[i2]!, ad = twin[j1]!, db = twin[j2]!;
    tri[i] = c; tri[i1] = d; tri[i2] = b;
    tri[j] = d; tri[j1] = c; tri[j2] = a;
    pair(i1, db); pair(i2, bc); pair(j1, ca); pair(j2, ad);
  }
  return { twin, pair, flip };
}

/**
 * Midpoints of midpoints can lie on one line but for rounding. Such a triangle has no height: its longest edge is turned, so that
 * the point on it becomes a corner of the triangle behind. The outline and every point stay where they are.
 */
export function raiseFlat(points: P3[], tri: number[], { twin, flip }: NonNullable<ReturnType<typeof edgesOf>>) {
  const areaOf = (i: number) => turn(points[tri[i]!]!, points[tri[next(i)]!]!, points[tri[opposite(i)]!]!);
  for (let round = 0, turned = true; turned && round < 20; round++) {
    turned = false;
    for (let t = 0; t < tri.length; t += 3) {
      const area = areaOf(t);
      if (area > sliver) continue;
      const long = (i: number) => distance(points[tri[i]!]!, points[tri[next(i)]!]!);
      const i = [t, t + 1, t + 2].reduce((a, b) => (long(b) > long(a) ? b : a)), j = twin[i]!;
      if (j < 0) continue;
      const A = points[tri[i]!]!, B = points[tri[next(i)]!]!, C = points[tri[opposite(i)]!]!, D = points[tri[opposite(j)]!]!;
      if (Math.min(turn(C, D, B), turn(D, C, A)) <= Math.max(area, 1e-10)) continue;
      flip(i, j);
      turned = true;
    }
  }
}

/**
 * Join independently offset outlines with planar B-rep facets. At a tight
 * concavity several root vertices may terminate at one outside vertex.
 * Only interior diagonals can flip. Prefer local, short connections between
 * contours over fans spanning the rim along its length.
 * `retry`: how often the refinement of this outline did not end so far. From the first time on see shorten(). From the second on the
 * rim may also lie three times as far beside the slope each time, up to `cutterSlopeLimitMm`: along the bent middle of a long slot, where two slopes meet and
 * no edge follows, tracing it more closely takes tens of thousands of points.
 */
export function slopingRim(outside: Ring, roots: Ring[], low: number, high: number,
  bore: Pick<BoundaryIndex, 'nearestOther'>, wide: number, narrow: number, tolerance = 0.006, filledPocket = false, retry = 0): PolyFace[] {
  const points: P3[] = outside.map(([x, y]) => [x, y, low]);
  const holes: number[] = [];
  for (const ring of roots) {
    holes.push(points.length);
    for (const [x, y] of ring) points.push([x, y, high]);
  }
  const n = points.length;
  const tri = earcut(points.flatMap(([x, y]) => [x, y]), holes, 2);
  const invalid = () => new Error('The rim cannot follow this outline. Widen or fill narrow gaps in the picture, or increase the cookie size.');
  if (tri.length !== 3 * (n + 2 * roots.length - 2)) throw invalid();

  const edges = edgesOf(tri, n);
  if (!edges) throw invalid();
  const { twin, pair, flip } = edges, pending = tri.map((_, i) => i);
  const radial = (z: number) => wide - (wide - narrow) * (z - low) / (high - low);
  /** Where the straight line from A to B is farthest from the slope, if that is more than the tolerance. */
  function farthest(A: P3, B: P3) {
    let error = tolerance, point: P3 | undefined;
    for (const t of [0.5, 0.25, 0.75]) {
      const x = A[0] + (B[0]-A[0])*t, y = A[1] + (B[1]-A[1])*t;
      const r = Math.max(narrow, bore.nearestOther([x,y], -1, wide));
      const diff = Math.abs(r - radial(A[2] + (B[2]-A[2])*t));
      if (diff <= error) continue;
      error = diff;
      point = [x, y, low + (wide-r) * (high-low) / (wide-narrow)];
    }
    return point && { error, point };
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
      // Inside a filled pocket the distance field bottoms out at low. Forcing
      // rising diagonals there leaves ever thinner slivers along that plateau.
      // Once sampled, let a shorter flat diagonal join two points on its floor.
      const floor = filledPocket && !initial && C[2] === low;
      if (!floor && C[2] === D[2] && A[2] !== B[2]) continue;
      if ((!initial || (A[2] === B[2]) === (C[2] === D[2])) && distance(C, D) >= distance(A, B) - 1e-10) continue;
      if (turn(C, D, B) <= 1e-10 || turn(D, C, A) <= 1e-10) continue;
      // Trading an edge that follows the slope for a shorter one that does not calls for another split, which disturbs the next edge:
      // along a wide round rim that crept on by one step a pass, round the whole cookie, until the passes ran out.
      if (retry && !initial && !farthest(A, B) && farthest(C, D)) continue;
      flip(i, j);
      for (const t of [i, j]) pending.push(t, next(t), opposite(t));
    }
  }
  shorten(true);
  // Refine both incident faces together where a diagonal departs from
  // the distance field. Keep boundary edges intact for the neighbouring walls.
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
      const far = farthest(points[a]!, points[b]!);
      if (far) split.push({ a, b, ...far, i });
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
    const endless = pass === 29 || points.length + split.length > n + 50000;
    // Only then: an outline that settles by itself keeps the faces it always had.
    const looser = retry ? Math.min(3 * tolerance, cutterSlopeLimitMm) : tolerance;
    if (endless && (!retry || looser > tolerance)) return slopingRim(outside, roots, low, high, bore, wide, narrow, looser, filledPocket, retry + 1);
    if (endless) throw new Error('The rim slope is too complex. Round sharp inside corners or widen narrow gaps in the picture.');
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
  raiseFlat(points, tri, edges);
  const faces: PolyFace[] = [];
  for (let i = 0; i < tri.length; i += 3) {
    const a = points[tri[i]!]!, b = points[tri[i+1]!]!, c = points[tri[i+2]!]!;
    if (turn(a, b, c) <= 1e-10) throw invalid();
    faces.push({ outer: [a, b, c], holes: [] });
  }
  return faces;
}
