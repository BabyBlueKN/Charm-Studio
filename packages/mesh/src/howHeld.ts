/**
 * How a part is held on another: glued on flat, or with a connector (cleanup 27, peg layout 12; owner, 2026-12-27: "those parts are typically
 * between 10 to 15mm on a small figure. If that figure is 150cm tall, that part is no longer a small part, so software must understand the
 * context and size of the model"). It goes by the size the part is printed at, never by what kind of part it is. Up to `smallMm` across it is
 * glued on flat. From there to `betweenMm` it still is when it is light, low, and lies on the other with enough of what it covers. All else gets a connector.
 *
 * A part that needs a connector at one size needs one at every larger size: the shares stay as they are when a model is made larger, the
 * lengths and the weight only grow, and `lowShare` is `mostHighMm` / `smallMm` at most, so that nothing turned down as too high below
 * `smallMm` comes back above it. So the choice changes once at most, however the size is changed (a test goes through all sizes).
 */
import type { TriMesh, Vec3 } from './types';

export interface HoldSizes {
  /** Up to so wide across a part is small, mm, when it is no higher than `mostHighMm`. */
  smallMm: number; mostHighMm: number;
  /** It is at most this many times as high as what it covers is wide: an arm is not, however thin. */
  mostSlender: number;
  /** From `smallMm` to this, mm, it goes by its weight, g, by how far it stands out, as a share of its width, and by the face it is glued on, as a share of what it covers. */
  betweenMm: number; lightG: number; lowShare: number; faceShare: number;
  /** Its share of the volume of the model, at most: half of a tiny model is no small part of it. */
  mostShare: number;
  /** Weight of the plastic, printed solid, g per mm3. */
  gPerMm3: number;
  /** Connectors of a part wider than this grow with it, mm. */
  growMm: number;
}
/** A part as it comes off along a way: what it covers, how wide it is at the widest and how far it stands out. `faceMm2`: where it touches the other, when that is known. */
export interface PartSize { footMm2: number; acrossMm: number; highMm: number; mm3: number; share: number; faceMm2?: number }
/** `small`, `light`: glued on flat. The others say what asks for a connector. */
export type HoldWhy = 'small' | 'light' | 'large' | 'heavy' | 'stands-out' | 'little-face' | 'much';
export interface Held { flat: boolean; why: HoldWhy; acrossMm: number; grams: number }

export function howHeld({ footMm2, acrossMm, highMm, mm3, share, faceMm2 }: PartSize, s: HoldSizes): Held {
  const grams = mm3 * s.gPerMm3, as = (why: HoldWhy): Held => ({ flat: why === 'small' || why === 'light', why, acrossMm, grams });
  if (acrossMm > s.betweenMm) return as('large');
  if (share > s.mostShare) return as('much');
  if (!(footMm2 > 0) || highMm > s.mostSlender * Math.sqrt(footMm2)) return as('stands-out');
  if (acrossMm <= s.smallMm) return as(highMm <= s.mostHighMm ? 'small' : 'stands-out');
  if (grams > s.lightG) return as('heavy');
  if (highMm > s.lowShare * acrossMm) return as('stands-out');
  return as(faceMm2 !== undefined && faceMm2 < s.faceShare * footMm2 ? 'little-face' : 'light');
}
/** The same part of a model made `k` times as large. */
export const sizedBy = (p: PartSize, k: number): PartSize => ({ footMm2: p.footMm2 * k * k, acrossMm: p.acrossMm * k, highMm: p.highMm * k, mm3: p.mm3 * k ** 3, share: p.share, ...(p.faceMm2 !== undefined && { faceMm2: p.faceMm2 * k * k }) });
/** How many times as large as usual the connectors of a part this wide may be. */
export const growth = (acrossMm: number, s: Pick<HoldSizes, 'growMm'>): number => Math.max(1, acrossMm / s.growMm);

/** How wide points are at the widest, looked at from so many sides. */
const SIDES = 16;
export function widest(points: Iterable<readonly [number, number]>): number {
  const low = new Float64Array(SIDES).fill(Infinity), high = new Float64Array(SIDES).fill(-Infinity);
  for (const [x, y] of points) for (let i = 0; i < SIDES; i++) {
    const a = (Math.PI * i) / SIDES, d = x * Math.cos(a) + y * Math.sin(a);
    if (d < low[i]!) low[i] = d;
    if (d > high[i]!) high[i] = d;
  }
  return high.reduce((m, h, i) => Math.max(m, h - low[i]!), 0);
}
/** The size of a whole part as it comes off along `way`. Its volume and share are the caller's. `foot`: what faces the way, so of a part with folds a little more than it covers. */
export function sizeAlong({ positions: p, indices: x }: TriMesh, way: Vec3, mm3: number, share: number): PartSize {
  const [a, b, c] = way, u: Vec3 = Math.abs(c) < 0.9 ? [b, -a, 0] : [0, c, -b], l = Math.hypot(...u) || 1, [d, e, f] = [u[0] / l, u[1] / l, u[2] / l], v: Vec3 = [b * f - c * e, c * d - a * f, a * e - b * d];
  const flat: [number, number][] = [];
  let low = Infinity, high = -Infinity, footMm2 = 0;
  for (let i = 0; i < p.length; i += 3) {
    const h = p[i]! * a + p[i + 1]! * b + p[i + 2]! * c;
    low = Math.min(low, h);
    high = Math.max(high, h);
    flat.push([p[i]! * d + p[i + 1]! * e + p[i + 2]! * f, p[i]! * v[0] + p[i + 1]! * v[1] + p[i + 2]! * v[2]]);
  }
  for (let t = 0; t < x.length; t += 3) {
    const [q, r, s] = [flat[x[t]!]!, flat[x[t + 1]!]!, flat[x[t + 2]!]!];
    footMm2 += Math.abs((r[0] - q[0]) * (s[1] - q[1]) - (r[1] - q[1]) * (s[0] - q[0])) / 4;
  }
  return { footMm2, acrossMm: widest(flat), highMm: high - low, mm3, share };
}
