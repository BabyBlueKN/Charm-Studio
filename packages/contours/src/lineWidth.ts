/** New area beside the pieces of a picture, handed out among them. */
import { bounds, difference, intersection, offset } from './clip';
import type { Region } from './types';

/** Levels in which new area is handed to the nearest part. */
const LEVELS = 5;

/** Hand `added` to the part it is nearest to (within `reach`); `parts` do not overlap. */
export function shareByNearest(added: Region[], parts: readonly Region[][], reach: number): Region[][] {
  const got: Region[][] = parts.map(() => []);
  let left = added;
  for (let n = 1; n <= LEVELS && left.length; n++) {
    // Level with each other, parts take turns, so a seam does not creep to one side.
    const order = parts.map((_, i) => i);
    if (n % 2) order.reverse();
    for (const i of order) {
      const b = bounds(parts[i]!);
      if (!b || !left.length) continue;
      const take = intersection(left, offset(parts[i]!, (reach * n) / LEVELS));
      if (!take.length) continue;
      got[i]!.push(...take);
      left = difference(left, take);
    }
  }
  return got;
}
