/** What a cut through a figure leaves by itself (CX-67): where the seats of two parts meet inside, a corner of the inside can come loose that nobody asked for and nobody will see. */
import { triangleArea } from './topology';
import type { TriMesh } from './types';

export interface CutCrumbSizes {
  /** A piece with at most this share of finished skin on it lies inside the figure... */
  skinShare: number;
  /** ...and is left out up to this size, mm3: the room it had stays hollow. */
  insideMm3: number;
  /** Any piece no longer than this, mm, is left out: too small to be printed and put in its place. */
  longMm: number;
}

/** Which parts of a cut are left out as crumbs. Never what was chosen, nor the largest of the rest. Triangles with source -1 are faces of cuts. */
export function cutCrumbs(parts: readonly { mesh: TriMesh & { source: Int32Array }; volumeMm3: number; chosen: boolean }[], sizes: CutCrumbSizes): boolean[] {
  const rest = parts.filter((p) => !p.chosen), body = rest.reduce((a, b) => (b.volumeMm3 > a.volumeMm3 ? b : a), rest[0]!);
  return parts.map((p) => {
    if (p.chosen || p === body) return false;
    const { positions: q, indices: x, source } = p.mesh, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const v of x) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k]!, q[3 * v + k]!); hi[k] = Math.max(hi[k]!, q[3 * v + k]!); }
    if (Math.max(...hi.map((v, k) => v - lo[k]!)) <= sizes.longMm) return true;
    let skin = 0, all = 0;
    for (let t = 0; t < source.length; t++) { const a = triangleArea(q, x, t); all += a; if (source[t]! >= 0) skin += a; }
    return p.volumeMm3 <= sizes.insideMm3 && skin <= sizes.skinShare * all;
  });
}
