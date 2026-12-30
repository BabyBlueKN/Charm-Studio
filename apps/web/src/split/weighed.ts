/**
 * Which cut of a whole part taken off by hand is kept (cleanup 30). Where the first way that passes leaves much skin on the wrong side, the next
 * ways that pass are cut too, and one that leaves clearly less such skin is taken: a near tie keeps the way found first, which the plan liked
 * better. Never one with a peg built in before one with a flat face. Then that
 * way is cut once more with the edge of every jump found on the skins themselves. That cut is kept when it passes the same checks and is no
 * worse: no more skin on the wrong side, no larger tooth of the seam, no less even a seam on either side of the cut, each within what the
 * measure is unsure of, and better in one of them. So no cut gets worse by being made again, and neither does one of its parts. It is kept
 * too when it leaves clearly less skin on the wrong side, by the margin a further way needs (`clearMm2`): such skin shows as a flap or a
 * patch of the wrong color on the printed figure, which counts for more than a seam a little less even (decided 2026-12-29).
 */

/** What a cut is asked for besides its sizes: one way only, any way but some, the edge of a jump found on the skins. */
export interface WayAsk { onlyWay?: number; notWays?: readonly number[]; jumpMm?: number }

/**
 * How a cut came out. `at`: which of the ways it took. `share`: the length of its seam over that of the same seam made smooth; `shares`: the
 * same for each side of the cut, what was chosen and the rest.
 */
export interface Weight { at: number; flat: boolean; wrongMm2: number; toothMm: number; share: number; shares: readonly number[] }

export interface WeighSizes {
  jumpMm: number;
  /** What each measure is unsure of: a cut made again may be this much worse in one, and must be more than this much better in another. */
  again: { mm2: number; toothMm: number; share: number; /** The same for the seam of one side alone. */ sideShare: number };
  /** With more skin than this on the wrong side, mm2, up to `most` further ways are cut too. One of them is taken when it leaves less by more than `clearMm2`, and so is the cut made once more. */
  others: { wrongMm2: number; most: number; clearMm2: number };
}

/** `cut`: makes a cut as asked and measures it; null when there is none, or it does not pass. */
export function weighed<T extends Weight>(first: T, cut: (ask: WayAsk) => T | null, sizes: WeighSizes): T {
  const { again, others, jumpMm } = sizes, not = [first.at];
  let best = first;
  if (best.wrongMm2 > others.wrongMm2) for (let k = 0; k < others.most; k++) {
    const next = cut({ notWays: [...not] });
    if (!next) break;
    not.push(next.at);
    if (next.flat === best.flat ? next.wrongMm2 < best.wrongMm2 - others.clearMm2 : next.flat) best = next;
  }
  const exact = cut({ onlyWay: best.at, jumpMm });
  if (!exact || exact.flat !== best.flat) return best;
  if (exact.wrongMm2 < best.wrongMm2 - others.clearMm2) return exact;
  const gain = [(best.wrongMm2 - exact.wrongMm2) / again.mm2, (best.toothMm - exact.toothMm) / again.toothMm, (best.share - exact.share) / again.share];
  // The seam of both sides together can stay as even while that of one side gets rougher: on one figure the hair's went from 1.13 to 1.19 as the body's got smoother.
  const sides = exact.shares.map((share, i) => ((best.shares[i] ?? share) - share) / again.sideShare);
  return [...gain, ...sides].every((g) => g >= -1) && gain.some((g) => g > 1) ? exact : best;
}
