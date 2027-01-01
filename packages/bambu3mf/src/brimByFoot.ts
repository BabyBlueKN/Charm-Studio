/**
 * A brim round some parts of an object only. An object of Bambu Studio has one brim, which goes round all that stands on the plate; all parts of one color are one object, so a wide
 * dress got a brim because a small hand of its color needs one, and that has to be cut off again (owner, 2026-12-31: none on a wide flat base). Its brim "by points" goes only where
 * there are points: each gives a round patch, and patches close together make the same brim as a ring round that foot, with none round the parts beside it. Each part keeps the
 * width of its own. Measured in sliced files, NOT PROVEN by a print.
 */
import { boundsOf, farFrom, gridOf, outsideOf, sectionAt } from './hold';
import type { Mesh } from './writer';

export interface BrimByFootRules {
  /** From one patch to the next, mm, and never more than this share of how wide the brim is. */
  stepMm: number;
  share: number;
  /** So far the patches reach under the edge of the foot, so that brim and foot meet. */
  underMm: number;
  /** Where the foot is measured, mm above the plate. */
  atMm: number;
  /** The squares it is worked out in, and at most so many to a side. */
  cellMm: number;
  mostCells: number;
}
/** x, y, z and how far it reaches, mm. */
export type BrimPoint = readonly [number, number, number, number];

/**
 * Patches that together are a brim `mm` wide round the outer edge of what stands on the plate, or in its holes. They lie half a brim away from the edge and reach half a brim, so none
 * reaches through a thin wall to its other side, as patches on the edge itself did. Where a hole is narrower than the brim they lie along its middle and fill it.
 */
export function brimPoints(foot: readonly Pick<Mesh, 'positions' | 'indices'>[], mm: number, r: BrimByFootRules, side: 'outside' | 'inside' = 'outside'): BrimPoint[] {
  if (!(mm > 0) || !foot.some((m) => m.indices.length)) return [];
  const { lo, hi } = boundsOf(foot), low = lo[2]!, cell = Math.max(r.cellMm, (Math.max(hi[0]! - lo[0]!, hi[1]! - lo[1]!) + 2 * mm) / r.mostCells), g = gridOf(lo, hi, mm + 3 * cell, cell), on = sectionAt(foot, low + r.atMm, g), outside = outsideOf(on, g), far = farFrom((i) => !!on[i], g);
  const mine = (i: number): boolean => !on[i] && (side === 'outside') === !!outside[i], half = mm / 2 - r.underMm / 2, step = Math.min(r.stepMm, r.share * mm), out: BrimPoint[] = [];
  // From the middle of a square to the edge itself, not to the middle of the nearest square of the foot.
  const gap = (i: number): number => far[i]! - g.cell / 2, near = new Map<string, [number, number][]>();
  const add = (i: number, reach: number): void => {
    const x = g.x0 + ((i % g.w) + 0.5) * g.cell, y = g.y0 + (Math.floor(i / g.w) + 0.5) * g.cell, a = Math.floor(x / step), b = Math.floor(y / step);
    for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const [p, q] of near.get(`${a + u},${b + v}`) ?? []) if (Math.hypot(p - x, q - y) < step * 0.75) return;
    const key = `${a},${b}`, had = near.get(key);
    if (had) had.push([x, y]); else near.set(key, [[x, y]]);
    out.push([x, y, low, reach + r.underMm]);
  };
  for (let i = 0; i < on.length; i++) {
    if (!mine(i)) continue;
    const d = gap(i);
    if (Math.abs(d - half) <= g.cell / 2) add(i, d);
    // The middle of a narrow hole: nowhere beside it is further from the edge.
    else if (d < half && d > 0 && [1, -1, g.w, -g.w, g.w + 1, g.w - 1, 1 - g.w, -1 - g.w].every((k) => far[i + k]! <= far[i]! + 1e-9)) add(i, d);
  }
  return out;
}
