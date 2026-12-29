/** The other eye of a face, for "Same for the other eye". */
import type { Vec3 } from '@charm-studio/mesh';
import { jointKey } from './recipe';

interface Part { key: string; volumeMm3: number; min: Vec3; max: Vec3 }
interface Joint { between: [string, string] }
/** So much as large as the other one, at least, and no more than that much larger. */
const ALIKE = 0.6;
const longest = (p: Part): number => Math.max(...[0, 1, 2].map((k) => p.max[k]! - p.min[k]!));
const alike = (a: number, b: number): number => Math.min(a, b) / Math.max(a, b, 1e-9);
/**
 * The joint of the eye that goes with this one: another part in the same head that is nearly as large. `joints`: those of parts that were cut out as eyes are. The most alike when there
 * are several, and null when there is none.
 */
export function otherEye(joints: readonly Joint[], parts: readonly Part[], key: string): string | null {
  const of = new Map(parts.map((p) => [p.key, p])), split = ({ between: [a, b] }: Joint): { eye: Part; head: Part } | null => { const p = of.get(a), q = of.get(b); return !p || !q ? null : p.volumeMm3 < q.volumeMm3 ? { eye: p, head: q } : { eye: q, head: p }; };
  const mine = joints.find((j) => jointKey(...j.between) === key), one = mine && split(mine);
  if (!one) return null;
  let best = ALIKE, found: string | null = null;
  for (const j of joints) {
    const two = j !== mine ? split(j) : null;
    if (!two || two.head !== one.head) continue;
    const like = Math.min(alike(one.eye.volumeMm3, two.eye.volumeMm3), alike(longest(one.eye), longest(two.eye)));
    if (like >= best) [best, found] = [like, jointKey(...j.between)];
  }
  return found;
}
