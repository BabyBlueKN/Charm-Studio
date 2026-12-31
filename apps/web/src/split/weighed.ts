/**
 * Which cut of a whole part taken off by hand is kept (cleanup 30). Where the first way that passes leaves much skin on the wrong side, the next
 * ways that pass are cut too, and one that leaves clearly less such skin is taken: a near tie keeps the way found first, which the plan liked
 * better. Never one with a peg built in before one with a flat face. Then that
 * way is cut once more with the edge of every jump found on the skins themselves. That cut is kept when it passes the same checks and is no
 * worse: no more skin on the wrong side, no larger tooth of the seam, no less even a seam on either side of the cut, each within what the
 * measure is unsure of, and better in one of them. So no cut gets worse by being made again, and neither does one of its parts. It is kept
 * too when it leaves clearly less skin on the wrong side, by the margin a further way needs (`clearMm2`): such skin shows as a flap or a
 * patch of the wrong color on the printed figure, which counts for more than a seam a little less even (decided 2026-12-29).
 * Before any of these measures comes what a cut is good for (`comes`): one that comes off the rest along its way is taken for one that
 * catches, however much skin it leaves on the wrong side and whatever its joint, and one that catches is never taken for one that comes off.
 * A way the measures like and that catches is cut once more with the exact edge before it is given up: so cut, it may come off. Where only
 * a flat face is of use to who asked (`flatOnly`: no connector was chosen, and a cut with a peg built in is thrown away), a cut with a peg is
 * good for nothing and never takes the place of a flat one, also not of one that catches: a cut that was kept before is kept still.
 * A seam that could not be measured is not kept for being even (`seamOf`).
 */

/** What a cut is asked for besides its sizes: one way only, any way but some, the edge of a jump found on the skins. */
export interface WayAsk { onlyWay?: number; notWays?: readonly number[]; jumpMm?: number }

/**
 * How a cut came out. `at`: which of the ways it took. `share`: the length of its seam over that of the same seam made smooth; `shares`: the
 * same for each side of the cut, what was chosen and the rest. Both, and `toothMm`, without end where nothing could be measured (`seamOf`).
 */
export interface Weight { at: number; flat: boolean; wrongMm2: number; toothMm: number; share: number; shares: readonly number[] }

export interface WeighSizes {
  jumpMm: number;
  /** What each measure is unsure of: a cut made again may be this much worse in one, and must be more than this much better in another. */
  again: { mm2: number; toothMm: number; share: number; /** The same for the seam of one side alone. */ sideShare: number };
  /** With more skin than this on the wrong side, mm2, up to `most` further ways are cut too. One of them is taken when it leaves less by more than `clearMm2`, and so is the cut made once more. */
  others: { wrongMm2: number; most: number; clearMm2: number };
}

/**
 * A seam as measured on each part of a cut (`seamRough`), put together: its length over that of the same seam made smooth, and its largest
 * tooth. Where nothing of it could be measured, every piece of it being shorter than the measure looks at, both are without end: such a seam
 * is not known to be even, and it is no better than any that was measured.
 */
export function seamOf(seams: readonly { longMm: number; smoothMm: number; toothMm: number }[]): { share: number; toothMm: number } {
  const long = seams.reduce((sum, q) => sum + q.longMm, 0), smooth = seams.reduce((sum, q) => sum + q.smoothMm, 0);
  return smooth > 0 ? { share: long / smooth, toothMm: Math.max(0, ...seams.map((q) => q.toothMm)) } : { share: Infinity, toothMm: Infinity };
}

/**
 * `cut`: makes a cut as asked and measures it; null when there is none, or it does not pass. `comes`: whether a cut, as it is in the end,
 * comes off the rest along its way; asked once of each cut that is weighed, and of the one that is kept. `flatOnly`: a cut with a peg built
 * in is of no use to who asked.
 */
export function weighed<T extends Weight>(first: T, cut: (ask: WayAsk) => T | null, sizes: WeighSizes, comes?: (cut: T) => boolean, flatOnly = false): T {
  const { again, others, jumpMm } = sizes, not = [first.at], known = new Map<T, boolean>();
  const off = (one: T): boolean => { let yes = known.get(one); if (yes === undefined) known.set(one, (yes = !comes || comes(one))); return yes; };
  // What a cut is good for, before any measure: 2, it comes off; 1, it catches; 0, a peg built in where only a flat face is of use.
  const good = (one: T): number => (flatOnly && !one.flat ? 0 : off(one) ? 2 : 1);
  // By the measures: a flat face before a peg built in, and else clearly less skin on the wrong side.
  const clearer = (now: T, than: T): boolean => (now.flat === than.flat ? now.wrongMm2 < than.wrongMm2 - others.clearMm2 : now.flat);
  let best = first, sharp = false;
  if (best.wrongMm2 > others.wrongMm2) for (let k = 0; k < others.most; k++) {
    // Flat, coming off and with so little on the wrong side: no further way can be taken for it, so none is cut.
    if (best.flat && best.wrongMm2 <= others.clearMm2 && good(best) === 2) break;
    const next = cut({ notWays: [...not] });
    if (!next) break;
    not.push(next.at);
    const liked = clearer(next, best);
    if (good(next) !== good(best) ? good(next) > good(best) : liked) { best = next; sharp = false; continue; }
    if (!liked || good(next) !== 1) continue;
    // The measures like it and it catches, where what is there comes off: cut with the exact edge it may come off too, so that is tried before its way is given up.
    const once = cut({ onlyWay: next.at, jumpMm });
    if (once && good(once) === good(best) && clearer(once, best)) { best = once; sharp = true; }
  }
  // Cut with the exact edge already.
  if (sharp) return best;
  const exact = cut({ onlyWay: best.at, jumpMm });
  // Asked of the one that is kept in any case: the way it comes off in the end is told with it.
  if (!exact) { good(best); return best; }
  if (good(exact) !== good(best)) return good(exact) > good(best) ? exact : best;
  if (exact.flat !== best.flat) return best;
  if (exact.wrongMm2 < best.wrongMm2 - others.clearMm2) return exact;
  const gain = [(best.wrongMm2 - exact.wrongMm2) / again.mm2, (best.toothMm - exact.toothMm) / again.toothMm, (best.share - exact.share) / again.share];
  // The seam of both sides together can stay as even while that of one side gets rougher: on one figure the hair's went from 1.13 to 1.19 as the body's got smoother.
  const sides = exact.shares.map((share, i) => ((best.shares[i] ?? share) - share) / again.sideShare);
  // A seam that could not be measured is without end (`seamOf`): against one that was measured it is worse, and two such say nothing, so the first stays.
  return [...gain, ...sides].every((g) => g >= -1) && gain.some((g) => g > 1) ? exact : best;
}
