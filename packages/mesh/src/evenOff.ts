/**
 * The seams of a cut are made even after it (`trueSeams`), and that moves them by a fraction of a mm. A part that came off the rest with
 * nothing to spare can catch then, by a tooth of a few mm2. The seam is there to look good on a cut that comes off: so where the two are in
 * each other's way the seam gives way, and never the cut.
 */
import type { Vec3 } from './types';

export interface EvenOffSizes {
  /** Round a place where it catches, the seam stays as it was cut this far, mm. */
  reachMm: number;
  /** What still catches after that is held too, so often. */
  rounds: number;
  /** Then all of the seam goes this share of its way; and after that none of it. */
  share: number;
}
export interface EvenOffSteps<P> {
  /** The parts with their seams made even: all the way, or as cut round the places of `hold`, or all of it only a `share` of the way. */
  even: (hold?: readonly Vec3[], share?: number) => readonly P[];
  /** Whether the cut comes off with these parts. */
  comes: (parts: readonly P[]) => boolean;
  /** Where it catches with them, along the way it came off by as cut. */
  caught: (parts: readonly P[]) => Vec3[];
}

/**
 * The parts of a cut with their seams made even as far as the cut still comes off with them. A cut that comes off with its seams even all
 * the way keeps them so, and nothing more is asked or made. One that caught as cut already keeps them too: there the seam is not what is in
 * the way. One that came off as cut and catches with them gets its seam back, as little of it as does: round the places where it catches
 * (`back` 'places'), then all of it part of the way ('share'), then all of it ('all'), which is the cut as it was made and comes off.
 * `off`: whether it comes off with what is given back.
 */
export function evenOff<P>(asCut: readonly P[], { even, comes, caught }: EvenOffSteps<P>, { rounds, share }: EvenOffSizes): { parts: readonly P[]; off: boolean; back: 'none' | 'places' | 'share' | 'all' } {
  const full = even();
  if (comes(full)) return { parts: full, off: true, back: 'none' };
  if (full.every((p, i) => p === asCut[i]) || !comes(asCut)) return { parts: full, off: false, back: 'none' };
  const hold: Vec3[] = [];
  for (let k = 0, last = full; k < rounds; k++) {
    const more = caught(last);
    if (!more.length) break;
    hold.push(...more);
    last = even(hold);
    if (comes(last)) return { parts: last, off: true, back: 'places' };
  }
  const less = even(undefined, share);
  if (comes(less)) return { parts: less, off: true, back: 'share' };
  // Asked once more as it is given back: who asks is told the way it comes off by, and that is the way of these parts.
  return { parts: asCut, off: comes(asCut), back: 'all' };
}
