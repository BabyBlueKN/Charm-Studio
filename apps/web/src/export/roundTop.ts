/** Where thin layers are worth it on a rounded top, such as a head: there the steps of the usual layers are wide, and they show. */
import { roundTopDefaults as D } from '@charm-studio/defaults';
import type { Mesh } from '@charm-studio/bambu3mf';

/** The part as it lies on the plate. In mm above its bottom; null: its top is flat, steep or small, or does not show. */
export function roundTop({ positions: p, indices, hidden }: Pick<Mesh, 'positions' | 'indices'> & { hidden?: ArrayLike<number> | undefined }): number | null {
  let low = Infinity, top = -Infinity;
  for (let i = 2; i < p.length; i += 3) { low = Math.min(low, p[i]!); top = Math.max(top, p[i]!); }
  const area = new Float64Array(Math.max(1, Math.ceil((top - low) / D.slabMm)));
  for (let t = 0; t < indices.length / 3; t++) {
    if (hidden?.[t]) continue;
    const a = 3 * indices[3 * t]!, b = 3 * indices[3 * t + 1]!, c = 3 * indices[3 * t + 2]!, ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    const w = ux * vy - uy * vx, l = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, w);
    // Looks up, so gently that a usual layer leaves a wide step, and is not one flat layer.
    if (!l || w / l < D.gentleNz || w / l > D.flatNz) continue;
    area[Math.min(area.length - 1, Math.floor(((p[a + 2]! + p[b + 2]! + p[c + 2]!) / 3 - low) / D.slabMm))]! += l / 2;
  }
  // Down from the top, as far as it goes on with hardly a break: a ledge further down is not the top.
  let from = area.length, sum = 0;
  for (let k = area.length - 1, gap = 0; k >= 0 && gap <= D.breakMm / D.slabMm && k * D.slabMm >= (1 - D.upper) * (top - low); k--) { if (area[k]! >= D.slabMm2) { from = k; gap = 0; sum += area[k]!; } else gap++; }
  const at = Math.floor((from * D.slabMm - D.belowMm) / D.stepMm) * D.stepMm;
  return sum >= D.leastMm2 && at >= D.stepMm ? at : null;
}
