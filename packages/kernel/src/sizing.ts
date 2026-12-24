/** Solve only at creation. Each trial regenerates the art at physical scale so fixed-width
 * borders, thickening, draft and hardware are never scaled with a finished solid. */
export interface FinishedSize {
  stamp: number;
  bore: number;
  outer: number;
}

/** Near enough for a finished size (mm). */
const ENOUGH = 0.0049;
/** From there a few more trials, which only move finished lines, go for the size itself: one step of the grid that outlines lie on (mm). */
const EXACT = 1.5e-4, MORE = 3;

export async function solveSize<T extends { size: FinishedSize }>(
  basis: 'stamp' | 'bore', target: number, generate: (mm: number) => Promise<T | null>,
): Promise<T | null> {
  let mm = target;
  let low = 0, high = Infinity;
  let previous: { mm: number; error: number } | undefined;
  let best: { trial: T; off: number } | undefined, more = 0;
  for (let i = 0; i < 12 && mm > 0; i++) {
    const trial = await generate(mm);
    if (!trial) return null; // superseded
    const error = trial.size[basis] - target, off = Math.abs(error);
    if (off < ENOUGH && (!best || off < best.off)) best = { trial, off };
    if (best && (best.off <= EXACT || more++ >= MORE)) return best.trial;
    if (error > 0) high = mm;
    else low = mm;
    // Plain offsets usually need just one correction. Estimate the slope for fitted
    // backings, bisecting instead if a pad or a topology change flattens the response.
    const slope = previous ? (error - previous.error) / (mm - previous.mm) : 1;
    previous = { mm, error };
    const next = mm - error / (slope > 0 ? slope : 1);
    mm = next > low && next < high ? next : (low + high) / 2;
  }
  if (best) return best.trial;
  throw new Error('Cannot fit this size with the current artwork and backing. Try a larger size or change the artwork.');
}
