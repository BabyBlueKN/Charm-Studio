/**
 * One edge where the footprint and the lines on it have the same edge (W-64).
 *
 * The footprint of a picture and its lines are found one by one, so along the outer line there are
 * two edges a fraction of a pixel apart, crossing over and over. Joined (as the stamp's backing
 * joins them) they give a row of tiny steps on the wall. Here the footprint takes over the very
 * points of the lines wherever the two run together, and keeps its own edge elsewhere.
 */
import { closing, opening, simplify, union } from './clip';
import { EdgeIndex, fairBetween, type FairOptions } from './fair';
import type { Region, Ring, Vec2 } from './types';

const filled = (rs: Region[]): Region[] => union(rs.map((g) => ({ outer: g.outer, holes: [] })), []).map((g) => ({ outer: g.outer, holes: [] }));

/** Remove whiskers and cracks a few pixels wide from a traced footprint (the shadow or fringe around a picture). */
export function trimFringe(rs: Region[], grainMm: number): Region[] {
  // The curve that follows is far coarser than these tolerances.
  const r = 1.5 * grainMm, out = closing(opening(simplify(filled(rs), grainMm / 20), r, r / 8), r, r / 8);
  return out.length ? out : rs;
}

/** Vertices every `h` at most along a ring. */
function dense(r: Ring, h: number): Ring {
  const out: Ring = [];
  r.forEach((a, i) => {
    const b = r[(i + 1) % r.length]!, k = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / h));
    for (let j = 0; j < k; j++) out.push([a[0] + ((b[0] - a[0]) * j) / k, a[1] + ((b[1] - a[1]) * j) / k]);
  });
  return out;
}

/** The footprint, with the outer edge of `detail` for its own wherever the two are within `reachMm`; never smaller than `detail`. */
export function settleOutline(silhouette: Region[], detail: Region[], reachMm: number, o: FairOptions): Region[] {
  const lines = filled(detail);
  if (!lines.length || !silhouette.length) return silhouette;
  const index = new EdgeIndex(lines.map((g) => g.outer), reachMm);
  const step = o.grainMm / 2, blend = Math.round(8 / 0.5), least = Math.round(20 / 0.5);
  const settled = filled([...silhouette, ...lines]).map((g): Region => {
    const u = dense(g.outer, step), n = u.length;
    const hit = u.map((p) => index.nearest(p));
    const ringOf = (i: number) => (hit[i] ? index.edges[hit[i]!.edge]!.ring : -1);
    const whole = ringOf(0);
    if (whole >= 0 && hit.every((_, i) => ringOf(i) === whole)) return { outer: lines[whole]!.outer, holes: [] };
    // Runs along one line; short ones are not worth a change of edge.
    let s0 = 0;
    while (s0 < n && ringOf(s0) === ringOf((s0 + n - 1) % n)) s0++;
    if (s0 === n) return g;
    const pts: Vec2[] = [], kept: boolean[] = [];
    const own = (from: number, to: number) => { for (let k = from; k < to; k++) { pts.push(u[k % n]!); kept.push(false); } };
    for (let i = s0; i < s0 + n; ) {
      const ring = ringOf(i % n);
      let j = i + 1;
      while (j < s0 + n && ringOf(j % n) === ring) j++;
      let taken = false;
      if (ring >= 0 && j - i >= least) {
        const src = lines[ring]!.outer, a = index.edges[hit[i % n]!.edge]!.i, b = index.edges[hit[(j - 1) % n]!.edge]!.i, m = (b - a + src.length) % src.length;
        const take = Array.from({ length: m }, (_, k) => src[(a + 1 + k) % src.length]!);
        let len = 0;
        for (let k = 1; k < take.length; k++) len += Math.hypot(take[k]![0] - take[k - 1]![0], take[k]![1] - take[k - 1]![1]);
        if (m >= 3 && len < 1.3 * (j - i) * step) {
          for (const p of take) { pts.push(p); kept.push(true); }
          taken = true;
        }
      }
      // Beside a line's edge the first few points go, so the curve has room to come over.
      if (!taken) own(j - i > 3 * blend ? i + blend : i + Math.floor((j - i) / 3), j - i > 3 * blend ? j - blend : j - Math.floor((j - i) / 3));
      i = j;
    }
    return { outer: fairBetween(pts, kept, o), holes: [] };
  });
  return filled(settled);
}
