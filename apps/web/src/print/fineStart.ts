/** Where fine layers from a height up begin by themselves (`fine_from`): a little below the lowest place in the upper part of a figure that hangs with its usual layers and no longer does with fine ones, such as a chin. */
import { leansFrom } from '@charm-studio/bambu3mf';
import { fineFromDefaults as D } from '@charm-studio/defaults';

/** The fine layers of this nozzle, mm. */
export const fineMm = (nozzleMm: number, leastMm: number): number => Math.round(Math.max(leastMm, D.thin * nozzleMm) * 100) / 100;
/** The part as it lies on the plate. In mm above its bottom, in the middle where nothing hangs that fine layers would help. */
export function fineStart({ positions: p, indices, hidden }: { positions: ArrayLike<number>; indices: ArrayLike<number>; hidden?: ArrayLike<number> }, usualMm: number, fine: number, nozzleMm: number): number {
  let low = Infinity, top = -Infinity;
  for (let i = 2; i < p.length; i += 3) { low = Math.min(low, p[i]!); top = Math.max(top, p[i]!); }
  const high = top - low, area = new Float64Array(Math.max(1, Math.ceil(high) + 1)), [from, to] = [usualMm, fine].map((mm) => Math.cos((leansFrom(mm, nozzleMm, D.reach) * Math.PI) / 180)) as [number, number];
  for (let t = 0; t < indices.length / 3; t++) {
    if (hidden?.[t]) continue;
    const [a, b, c] = [3 * indices[3 * t]!, 3 * indices[3 * t + 1]!, 3 * indices[3 * t + 2]!] as const, z = Math.min(p[a + 2]!, p[b + 2]!, p[c + 2]!) - low;
    if (z < D.upper * high) continue;
    const u = [0, 1, 2].map((k) => p[b + k]! - p[a + k]!) as [number, number, number], v = [0, 1, 2].map((k) => p[c + k]! - p[a + k]!) as [number, number, number], w = u[0] * v[1] - u[1] * v[0], l = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], w);
    // Looks down, flatter than the usual layers can do, and not flatter than the fine ones can.
    if (l > 0 && -w / l > from && -w / l <= to) area[Math.floor(z)]! += l / 2;
  }
  const at = area.findIndex((mm2) => mm2 >= D.leastMm2);
  return Math.max(D.leastMm, Math.floor((at < 0 ? high / 2 : at - D.belowMm) / D.stepMm) * D.stepMm);
}
