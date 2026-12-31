/**
 * A brim of our own for a part that has the smooth support below it (`lidSupport.ts`). The slicer's brim runs round all that is one object: round the part
 * and its support together, right beside the support. The two are then tied in the first layer and the support no longer just lifts off. So here the brim is
 * drawn as part of the shape, one layer thick: it touches the foot of the part, keeps its distance from the support, and only what is joined to the foot
 * is kept. Like the slicer's brim it lies below what the part itself hangs low over the plate: a part that curves up from a small foot would otherwise get
 * none. Sliced, NOT PRINTED: whether it comes off as cleanly as the slicer's brim is not known.
 */
import { boundsOf, farFrom, gridOf, sectionAt, sheetOf } from './hold';
import type { Mesh } from './writer';

export interface OwnBrimRules { /** The squares it is drawn in. */ cellMm: number; /** So far from the support. */ clearMm: number; /** Narrower than one line between the foot and that distance, there is none: the line would be printed up against the support. */ lineMm: number; /** Less than this is not worth a brim. */ leastMm2: number }
export interface OwnBrim { mesh: Mesh & { positions: number[]; indices: number[] }; areaMm2: number; /** How much of the edge of the foot it lies against, of 1. */ touches: number }

type Body = Pick<Mesh, 'positions' | 'indices'>;
/**
 * The brim round the foot of `part` as it lies, in its coordinates; null when it stands on nothing or no brim is left. `side`: round the foot, in its holes
 * only, or both, as the slicer's kinds of brim.
 */
export function ownBrim(part: Body, avoid: readonly Body[], widthMm: number, thickMm: number, r: OwnBrimRules, side: 'outside' | 'inside' | 'both' = 'outside'): OwnBrim | null {
  if (!part.indices.length || !(widthMm > 0)) return null;
  const { lo, hi } = boundsOf([part]), z0 = lo[2]!, g = gridOf(lo, hi, widthMm + 3 * r.cellMm, r.cellMm), { w, h, cell } = g, n = w * h, on = sectionAt([part], z0 + thickMm / 2, g);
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
  const out = farFrom((i) => !!on[i], g), into = farFrom((i) => !on[i], g), away = farFrom((i) => !!over[i] && !on[i], g);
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
