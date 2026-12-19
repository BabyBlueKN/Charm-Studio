/**
 * Finding a chosen place again among the places of another look at the same cut. The middle alone is not enough: a post in a cup and the
 * wall around it have the same one. So a place is known by its middle, its area and how far it reaches from its middle.
 */
import type { TriMesh, Vec3 } from './types';

export interface Spot { centre: Vec3; areaMm2: number; reachMm: number }

export function spotOf({ centre, areaMm2, face: { positions: p } }: { centre: Vec3; areaMm2: number; face: TriMesh }): Spot {
  let far = 0;
  for (let v = 0; v < p.length; v += 3) far = Math.max(far, Math.hypot(p[v]! - centre[0], p[v + 1]! - centre[1], p[v + 2]! - centre[2]));
  return { centre, areaMm2, reachMm: far };
}

const unlike = (a: Spot, b: Spot): number => Math.hypot(...a.centre.map((v, k) => v - b.centre[k]!)) + Math.abs(Math.sqrt(a.areaMm2) - Math.sqrt(b.areaMm2)) + Math.abs(a.reachMm - b.reachMm);

/** The index of each wanted place, or null as soon as one is missing or could be two of them: never a guess. The cut may move by up to 0.1 mm between two looks. */
export function findSpots(wanted: readonly Spot[], places: readonly Spot[]): number[] | null {
  const found = wanted.map((w) => {
    const far = places.map((p) => unlike(w, p)), best = Math.min(...far), at = far.indexOf(best);
    return best < 1 && far.every((f, i) => i === at || f > 2 * best + 0.01) ? at : -1;
  });
  return found.includes(-1) || new Set(found).size !== found.length ? null : found;
}
