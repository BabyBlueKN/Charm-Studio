/**
 * A whole figure tilted back or forward, so that less of what one sees hangs (brief 70, point 9): what a chin leans out is what the figure leans back. It is only offered. Tilted it stands on the edge of its dress,
 * so it always comes with a wide foot of our own (`tiltFoot.ts`), and is offered only where it stands on that alone, from the first layer to the last.
 */
import { leansFrom, soleOf, tiltFootFor } from '@charm-studio/bambu3mf';
import { fineFromDefaults, holdDefaults, tiltDefaults as T } from '@charm-studio/defaults';
import { laid, layDown } from '@charm-studio/mesh';
import type { Shape, Vec3 } from './saferWay';

/** The layers it is printed in, mm. `fine`: thinner ones from so far above its bottom. `gapMm`: the empty layers over the foot. */
export interface TiltLayers { usualMm: number; nozzleMm: number; gapMm: number; fine?: { fromMm: number; mm: number } }
/** `nowMm2` and `thenMm2`: how much of what one sees hangs in those layers, upright and tilted. */
export interface TiltOffer { down: Vec3; deg: number; way: 'back' | 'forward'; nowMm2: number; thenMm2: number; /** So far the foot comes out from under the figure. */ reachMm: number; lever: number }

/** Which side is down when a figure whose front looks to -Y is tilted. Below 0: forward. */
export const tiltedDown = (deg: number): Vec3 => [0, Math.sin((deg * Math.PI) / 180), -Math.cos((deg * Math.PI) / 180)];
/** `down`: how it lies now. Null: it does not stand upright on a flat face, or no tilt that stands helps enough. */
export function tiltOf({ positions, indices, hidden }: Shape, down: Vec3, layers: TiltLayers): TiltOffer | null {
  if (down[2] > -0.999) return null;
  const sole = soleOf({ positions, indices }, T.sole);
  if (!sole || sole.deg >= T.sole.leastDeg) return null;
  const { usualMm, nozzleMm, fine } = layers, steep = (mm: number): number => Math.cos((leansFrom(mm, nozzleMm, fineFromDefaults.reach) * Math.PI) / 180), usual = steep(usualMm), thin = fine ? steep(fine.mm) : usual;
  // Of what one sees: which way it looks, its area and its middle.
  const seen: number[] = [];
  for (let q = 0; q < indices.length / 3; q++) {
    if (hidden?.[q] || sole.on[q]) continue;
    const [a, b, c] = [3 * indices[3 * q]!, 3 * indices[3 * q + 1]!, 3 * indices[3 * q + 2]!] as Vec3, u = [0, 1, 2].map((k) => positions[b + k]! - positions[a + k]!) as Vec3, v = [0, 1, 2].map((k) => positions[c + k]! - positions[a + k]!) as Vec3, ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0], l = Math.hypot(u[1] * v[2] - u[2] * v[1], ny, nz);
    if (l) seen.push(ny / l, nz / l, l / 2, (positions[a + 1]! + positions[b + 1]! + positions[c + 1]!) / 3, (positions[a + 2]! + positions[b + 2]! + positions[c + 2]!) / 3);
  }
  const hangs = ([, y, z]: Vec3): number => {
    let low = -Infinity, sum = 0;
    for (let i = 0; i < positions.length; i += 3) low = Math.max(low, positions[i + 1]! * y + positions[i + 2]! * z);
    for (let i = 0; i < seen.length; i += 5) if (seen[i]! * y + seen[i + 1]! * z > (fine && low - (seen[i + 3]! * y + seen[i + 4]! * z) > fine.fromMm ? thin : usual)) sum += seen[i + 2]!;
    return sum;
  };
  const nowMm2 = hangs(tiltedDown(0)), ways = Array.from({ length: T.mostDeg / T.stepDeg }, (_, k) => (k + 1) * T.stepDeg).flatMap((deg) => [deg, -deg]).map((deg) => ({ deg, down: tiltedDown(deg), mm2: hangs(tiltedDown(deg)) }));
  // Those that help most first, and of two that do as well the smaller tilt.
  for (const { deg, down: to, mm2 } of ways.filter((w) => nowMm2 - w.mm2 >= Math.max(T.gainMm2, T.gainShare * nowMm2)).sort((a, b) => Math.round(a.mm2) - Math.round(b.mm2) || Math.abs(a.deg) - Math.abs(b.deg))) {
    const foot = tiltFootFor({ positions: laid(positions, layDown(positions, to)), indices, filament: 1 }, layers.gapMm, T, holdDefaults);
    if (foot && foot.lever <= T.foot.lever) return { down: to, deg: Math.abs(deg), way: deg > 0 ? 'back' : 'forward', nowMm2, thenMm2: mm2, reachMm: foot.reachMm, lever: foot.lever };
  }
  return null;
}
