/** What a cut through a figure leaves by itself (CX-68): where the seats of two parts meet inside, a corner of the inside can come loose that nobody asked for and nobody will see. */
import { triangleArea } from './topology';
import type { TriMesh } from './types';

export interface CutCrumbSizes {
  /** A piece with at most this share of finished skin on it lies inside the figure... */
  skinShare: number;
  /** ...and is left out up to this size, mm3: the room it had stays hollow. */
  insideMm3: number;
  /** Any piece no longer than this, mm, is left out: too small to be printed and put in its place. */
  longMm: number;
  /** The same for a piece of what was chosen, beside a larger one: less, as the claws of a foot are chosen together and small. */
  chosenMm: number;
  /** A piece of what was chosen up to `longMm` that has at most this share of the size of the largest one: a splinter beside a head of hair; the claws of a foot are alike in size. Missing or 0, as before cleanup 25: none. */
  chosenShare?: number;
  /** When the last thing is taken off a piece, what stays is a crumb too if it lies inside and has at most this share of the size of what was taken. */
  leftShare: number;
  /** From cleanup 28: a piece of what was chosen, beside a larger one, with next to no skin on it is left out up to this size, mm3: a splinter between two seats. */
  hiddenMm3?: number;
  /** From cleanup 39: a piece with no more than this in it, mm3, is none, whatever its length and its skin: a flake or a thread. */
  nothingMm3?: number;
}

/** Which parts of a cut are left out as crumbs. Never the largest of what was chosen, nor of the rest unless nothing but a lump of the inside is left of it. Triangles with source -1 are faces of cuts. */
export function cutCrumbs(parts: readonly { mesh: TriMesh & { source: Int32Array }; volumeMm3: number; chosen: boolean }[], sizes: CutCrumbSizes): boolean[] {
  const most = (chosen: boolean) => { const all = parts.filter((p) => p.chosen === chosen); return all.reduce((a, b) => (b.volumeMm3 > a.volumeMm3 ? b : a), all[0]!); }, piece = most(true), body = most(false);
  return parts.map((p) => {
    if (p === piece || (p === body && !(piece && p.volumeMm3 <= sizes.leftShare * piece.volumeMm3))) return false;
    if (sizes.nothingMm3 && p.volumeMm3 <= sizes.nothingMm3) return true;
    const { positions: q, indices: x, source } = p.mesh, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const v of x) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k]!, q[3 * v + k]!); hi[k] = Math.max(hi[k]!, q[3 * v + k]!); }
    const splinter = p.chosen && p.volumeMm3 <= (sizes.chosenShare ?? 0) * piece.volumeMm3;
    if (p !== body && Math.max(...hi.map((v, k) => v - lo[k]!)) <= (p.chosen && !splinter ? sizes.chosenMm : sizes.longMm)) return true;
    if (p.chosen && !(sizes.hiddenMm3 && p.volumeMm3 <= sizes.hiddenMm3)) return false;
    let skin = 0, all = 0;
    for (let t = 0; t < source.length; t++) { const a = triangleArea(q, x, t); all += a; if (source[t]! >= 0) skin += a; }
    return (p === body || p.volumeMm3 <= sizes.insideMm3) && skin <= sizes.skinShare * all;
  });
}
