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
/** How much hangs in those layers, mm2: at its face, and all together. */
export interface Hanging { face: number; all: number }
export interface TiltOffer { down: Vec3; deg: number; way: 'back' | 'forward'; now: Hanging; then: Hanging; /** So far the foot comes out from under the figure. */ reachMm: number; lever: number }

/** Which side is down when a figure whose front looks to -Y is tilted. Below 0: forward. */
export const tiltedDown = (deg: number): Vec3 => [0, Math.sin((deg * Math.PI) / 180), -Math.cos((deg * Math.PI) / 180)];
/** `down`: how it lies now. Null: it does not stand upright on a flat face, or no tilt that stands helps enough. */
export function tiltOf({ positions, indices, hidden }: Shape, down: Vec3, layers: TiltLayers): TiltOffer | null {
  if (down[2] > -0.999) return null;
  const sole = soleOf({ positions, indices }, T.sole);
  if (!sole || sole.deg >= T.sole.leastDeg) return null;
  const { usualMm, nozzleMm, fine } = layers, steep = (mm: number): number => Math.cos((leansFrom(mm, nozzleMm, fineFromDefaults.reach) * Math.PI) / 180), usual = steep(usualMm), thin = fine ? steep(fine.mm) : usual;
  let high = 0, x = 0, y = 0, area = 0;
  const low = positions.reduce((m, v, i) => (i % 3 === 2 ? Math.min(m, v) : m), Infinity), F = T.face;
  for (let i = 2; i < positions.length; i += 3) high = Math.max(high, positions[i]! - low);
  // Of what one sees: which way it looks, its area and its middle.
  const seen: number[] = [];
  for (let q = 0; q < indices.length / 3; q++) {
    if (hidden?.[q] || sole.on[q]) continue;
    const [a, b, c] = [3 * indices[3 * q]!, 3 * indices[3 * q + 1]!, 3 * indices[3 * q + 2]!] as Vec3, u = [0, 1, 2].map((k) => positions[b + k]! - positions[a + k]!) as Vec3, v = [0, 1, 2].map((k) => positions[c + k]! - positions[a + k]!) as Vec3, ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0], l = Math.hypot(u[1] * v[2] - u[2] * v[1], ny, nz);
    if (!l) continue;
    const mid = [0, 1, 2].map((k) => (positions[a + k]! + positions[b + k]! + positions[c + k]!) / 3) as Vec3;
    seen.push(ny / l, nz / l, l / 2, ...mid);
    if (mid[2] - low > F.upper * high) { x += (l / 2) * mid[0]; y += (l / 2) * mid[1]; area += l / 2; }
  }
  if (!area) return null;
  // Its face: in the middle of the front, high up.
  const [xm, ym] = [x / area, y / area], face = Uint8Array.from({ length: seen.length / 6 }, (_, k) => Number(seen[6 * k + 5]! - low > F.from * high && Math.abs(seen[6 * k + 3]! - xm) < F.side * high && seen[6 * k + 4]! < ym));
  const hangs = ([, dy, dz]: Vec3): Hanging => {
    let deep = -Infinity;
    const sum = { face: 0, all: 0 };
    for (let i = 0; i < positions.length; i += 3) deep = Math.max(deep, positions[i + 1]! * dy + positions[i + 2]! * dz);
    for (let i = 0; i < seen.length; i += 6) {
      if (seen[i]! * dy + seen[i + 1]! * dz <= (fine && deep - (seen[i + 4]! * dy + seen[i + 5]! * dz) > fine.fromMm ? thin : usual)) continue;
      sum.all += seen[i + 2]!;
      if (face[i / 6]) sum.face += seen[i + 2]!;
    }
    return sum;
  };
  const now = hangs(tiltedDown(0)), gains = (k: keyof Hanging, h: Hanging): boolean => now[k] - h[k] >= Math.max(T.gainMm2, T.gainShare * now[k]), worth = (h: Hanging): number => Math.round(h.all + F.counts * h.face);
  const ways = Array.from({ length: T.mostDeg / T.stepDeg }, (_, k) => (k + 1) * T.stepDeg).flatMap((deg) => [deg, -deg]).map((deg) => ({ deg, down: tiltedDown(deg), then: hangs(tiltedDown(deg)) }));
  // Those that help most first, and of two that do as well the smaller tilt.
  for (const { deg, down: to, then } of ways.filter(({ then: h }) => (gains('face', h) || gains('all', h)) && h.all - now.all <= F.rise * (now.face - h.face)).sort((a, b) => worth(a.then) - worth(b.then) || Math.abs(a.deg) - Math.abs(b.deg))) {
    const foot = tiltFootFor({ positions: laid(positions, layDown(positions, to)), indices, filament: 1 }, layers.gapMm, T, holdDefaults, { deg: Math.abs(deg), on: sole.on });
    if (foot && foot.lever <= T.foot.lever) return { down: to, deg: Math.abs(deg), way: deg > 0 ? 'back' : 'forward', now, then, reachMm: foot.reachMm, lever: foot.lever };
  }
  return null;
}
