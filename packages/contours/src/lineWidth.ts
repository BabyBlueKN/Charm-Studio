/** New area beside the pieces of a picture, handed out among them. */
import { apart, bounds, difference, intersection, offset, regionBounds } from './clip';
import type { Bounds2, Region } from './types';

/** Levels in which new area is handed to the nearest part. */
const LEVELS = 5;

/** Hand `added` to the part it is nearest to (within `reach`); `parts` do not overlap. */
export function shareByNearest(added: Region[], parts: readonly Region[][], reach: number): Region[][] {
  const got: Region[][] = parts.map(() => []);
  // Only what lies near a part is worked with: there are many parts, and most of the new area is far from each.
  let left = added.map((g) => ({ g, box: regionBounds(g) }));
  for (let n = 1; n <= LEVELS && left.length; n++) {
    // Level with each other, parts take turns, so a seam does not creep to one side.
    const order = parts.map((_, i) => i);
    if (n % 2) order.reverse();
    for (const i of order) {
      const b = bounds(parts[i]!);
      if (!b || !left.length) continue;
      const by = (reach * n) / LEVELS, reached: Bounds2 = { min: [b.min[0] - by - 0.01, b.min[1] - by - 0.01], max: [b.max[0] + by + 0.01, b.max[1] + by + 0.01] };
      const near = left.filter((x) => !apart(x.box, reached)).map((x) => x.g), rest = left.filter((x) => apart(x.box, reached)), aside = rest.map((x) => x.g);
      if (!near.length) continue;
      const take = intersection(near, offset(parts[i]!, by), aside);
      if (!take.length) continue;
      got[i]!.push(...take);
      left = [...rest, ...difference(near, take, aside).map((g) => ({ g, box: regionBounds(g) }))];
    }
  }
  return got;
}
