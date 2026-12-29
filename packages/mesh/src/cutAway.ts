import type { TriTree } from './tree';
import type { Vec3 } from './types';

/** A view cut open, in the part's own place, as [x, y, z, d]: what gives less than 0 with it is cut away and not seen. */
export type CutAway = readonly [number, number, number, number];

/**
 * Where to look from along a view line so that what is cut away is not met: the eye itself, or the place where the line comes through the cut. Null
 * where no skin that is left is seen first: the line stays on the side that is gone, goes over to it, or comes out within the part, on its cut.
 */
export function seenPast(tree: TriTree, eye: Vec3, way: Vec3, cut?: CutAway): Vec3 | null {
  if (!cut) return eye;
  const at = cut[0] * eye[0] + cut[1] * eye[1] + cut[2] * eye[2] + cut[3], along = cut[0] * way[0] + cut[1] * way[1] + cut[2] * way[2];
  if (at < 0 && !(along > 0)) return null;
  // A hair before the cut, so that a face that lies in it counts.
  const start = at < 0 ? Math.max(0, -at / along - 1e-4 / Math.hypot(...way)) : 0, from: Vec3 = [eye[0] + start * way[0], eye[1] + start * way[1], eye[2] + start * way[2]];
  let far = Infinity, enters = false;
  tree.ray(from, way, (_, d, side) => { if (d < far) [far, enters] = [d, side < 0]; });
  if (at >= 0) return along < 0 && far > -at / along ? null : from;
  return enters ? from : null;
}
