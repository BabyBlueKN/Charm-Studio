/** What a part near the foot of a figure takes along that a plan by its skin does not show: the underside of a skirt with its hem. */
import { triangleArea } from './topology';
import type { TriMesh } from './types';
import { pullWays, type PullSizes } from './pull';
import { withUnseen, type UnseenSizes } from './unseen';

/** `low`: only a part that reaches down this far, a share of the height. `share`: how much more it must be, of its own skin, to be worth a word. */
export interface UndersideSizes { low: number; share: number }

/**
 * How much skin that nobody sees comes off with what is chosen, mm2; 0 when it comes straight off without it. The cut tries that first (`cutPull`),
 * and only what is held between two sides of the rest is cut with the unseen skin (`withUnseen`).
 */
export function undersideWith(mesh: TriMesh, on: Uint8Array, pull: PullSizes, unseen: UnseenSizes, { low, share }: UndersideSizes): number {
  const { positions: p, indices: x } = mesh;
  let bottom = Infinity, top = -Infinity, its = Infinity;
  for (let i = 2; i < p.length; i += 3) { if (p[i]! < bottom) bottom = p[i]!; if (p[i]! > top) top = p[i]!; }
  for (let t = 0; t < on.length; t++) if (on[t]) for (let k = 0; k < 3; k++) its = Math.min(its, p[3 * x[3 * t + k]! + 2]!);
  if (!(its <= bottom + low * (top - bottom)) || pullWays(mesh, on, pull).length) return 0;
  const all = withUnseen(mesh, on, unseen);
  if (!all) return 0;
  let own = 0, more = 0;
  for (let t = 0; t < on.length; t++) if (all[t]) { const a = triangleArea(p, x, t); if (on[t]) own += a; else more += a; }
  return more >= share * own ? more : 0;
}
