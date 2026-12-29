/**
 * A brim by itself for a part with a small foot (W-81): small parts came off a real plate (2026-12-27) because the brim kept its usual gap and the first layer was drawn in, so
 * that the two never touched. How small is worked out from the grip of the plate on the foot, against a nozzle that runs into the part: it must not slide, and not tip over at
 * its top, through the middle of its weight (`Hold.lever`). The brim is the narrowest that makes up for it. NOTHING HERE HAS BEEN PROVEN by a print.
 */
import { boundsOf, farFrom, gridOf, outsideOf, sectionAt, type Hold, type HoldRules } from './hold';
import type { Mesh } from './writer';

export interface SmallBrimRules {
  /** What the plate holds, N for each mm²; what the nozzle pushes with, N; how many times over it has to hold against sliding, and against tipping. */
  gripMPa: number;
  knockN: number;
  slide: number;
  tip: number;
  /** The narrowest and the widest brim, in whole steps of 1 mm. */
  leastMm: number;
  mostMm: number;
  /** A side counts as hidden with less than this share of its edge under skin that shows. */
  seenShare: number;
}
/** `inside`: in its holes only, as the outside shows and the holes do not. */
export interface SmallBrim { mm: number; side: 'outside' | 'inside' }

/** What a foot of this area holds as a share of what it has to: against sliding, or against tipping over the nearer side, `wideMm / 2` away, whichever is less. 1 is just enough. */
export const sureOf = (areaMm2: number, wideMm: number, heightMm: number, { gripMPa, knockN, slide, tip }: SmallBrimRules): number => ((gripMPa * areaMm2) / knockN) * Math.min(1 / slide, wideMm / (3 * heightMm * tip));
/** Whether what a part stands on is too small to hold it by itself. */
export const smallFoot = ({ areaMm2, heightMm, lever }: Pick<Hold, 'areaMm2' | 'heightMm' | 'lever'>, r: SmallBrimRules): boolean => areaMm2 > 0 && sureOf(areaMm2, heightMm / lever, heightMm, r) < 1;

/** The brim a part needs as it lies, or null. `hidden`: 1 for each triangle that is not seen once the parts are together. One in a hole makes nothing wider, so a part that may tip over gets it round the outside. */
export function smallBrim(part: Pick<Mesh, 'positions' | 'indices'>, hidden: ArrayLike<number> | undefined, h: Pick<Hold, 'areaMm2' | 'heightMm' | 'lever' | 'need'>, r: SmallBrimRules, hold: Pick<HoldRules, 'atMm' | 'cellMm'>): SmallBrim | null {
  if (!smallFoot(h, r)) return null;
  const { lo, hi } = boundsOf([part]), at = lo[2]! + Math.min(hold.atMm, h.heightMm / 2), g = gridOf(lo, hi, r.mostMm + 2 * hold.cellMm, hold.cellMm), on = sectionAt([part], at, g), far = farFrom((i) => !!on[i], g);
  const outside = outsideOf(on, g), wide = h.heightMm / h.lever, holds = (mm: number, out: boolean): boolean => {
    let n = 0;
    for (let i = 0; i < on.length; i++) if (!on[i] && !!outside[i] === out && far[i]! <= mm) n++;
    return sureOf(h.areaMm2 + n * g.cell ** 2, wide + (out ? 2 * mm : 0), h.heightMm, r) >= 1;
  };
  const steps = Array.from({ length: r.mostMm - r.leastMm + 1 }, (_, k) => r.leastMm + k), seen = hidden && h.need === 'ok' && seenEdges(part, hidden, at, (x, y) => { const i = Math.floor((x - g.x0) / g.cell), j = Math.floor((y - g.y0) / g.cell); return outside[j * g.w + i] === 1; });
  if (seen && seen.out > r.seenShare && seen.in < r.seenShare) { const mm = steps.find((s) => holds(s, false)); if (mm) return { mm, side: 'inside' }; }
  return { mm: steps.find((s) => holds(s, true)) ?? r.mostMm, side: 'outside' };
}

/** Of the edge of the foot, outside and round its holes, the share under skin that shows. Without holes `in` is 1: there is nothing to put a brim into. */
function seenEdges({ positions: p, indices: t }: Pick<Mesh, 'positions' | 'indices'>, hidden: ArrayLike<number>, z: number, isOut: (x: number, y: number) => boolean): { out: number; in: number } {
  const all = { out: 0, in: 0 }, seen = { out: 0, in: 0 };
  for (let q = 0; q < t.length; q += 3) {
    const v = [3 * t[q]!, 3 * t[q + 1]!, 3 * t[q + 2]!], ends: [number, number][] = [];
    for (let k = 0; k < 3; k++) {
      const a = v[k]!, b = v[(k + 1) % 3]!, za = p[a + 2]!, zb = p[b + 2]!;
      if (za > z !== zb > z) { const s = (z - za) / (zb - za); ends.push([p[a]! + s * (p[b]! - p[a]!), p[a + 1]! + s * (p[b + 1]! - p[a + 1]!)]); }
    }
    const [a, b] = ends, long = a && b ? Math.hypot(b[0] - a[0], b[1] - a[1]) : 0;
    if (!a || !b || !long) continue;
    // Half a millimetre away from it, to the side its face looks to.
    const [i, j, k] = v as [number, number, number], ux = p[j]! - p[i]!, uy = p[j + 1]! - p[i + 1]!, uz = p[j + 2]! - p[i + 2]!, wx = p[k]! - p[i]!, wy = p[k + 1]! - p[i + 1]!, wz = p[k + 2]! - p[i + 2]!, nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, l = Math.hypot(nx, ny);
    const side = !l || isOut((a[0] + b[0]) / 2 + (0.5 * nx) / l, (a[1] + b[1]) / 2 + (0.5 * ny) / l) ? 'out' : 'in';
    all[side] += long;
    if (!hidden[q / 3]) seen[side] += long;
  }
  return { out: all.out ? seen.out / all.out : 1, in: all.in ? seen.in / all.in : 1 };
}

/**
 * Whether a part prints by itself as it lies: no skin nearer than `hangDeg` to flat looks down, and nothing starts in the air. The slicer sets support round a tiny foot all the
 * same, and leaves the brim out where that stands (seen in Bambu Studio's files, tools/bambu/brim-check.ts), so such a part goes without.
 */
export function nothingHangs({ positions: p, indices: t }: Pick<Mesh, 'positions' | 'indices'>, hangDeg: number): boolean {
  const at = new Map<string, number>(), of = Array.from({ length: p.length / 3 }, (_, v) => { const key = [0, 1, 2].map((k) => Math.round(p[3 * v + k]! * 1e4)).join(), known = at.get(key); if (known !== undefined) return known; at.set(key, v); return v; });
  const low = boundsOf([{ positions: p }]).lo[2]! + 0.05, deep = -Math.cos((hangDeg * Math.PI) / 180), lower = new Uint8Array(of.length), higher = new Uint8Array(of.length), down = new Float64Array(of.length);
  for (let q = 0; q < t.length; q += 3) {
    const v = [of[t[q]!]!, of[t[q + 1]!]!, of[t[q + 2]!]!] as [number, number, number], [a, b, c] = v.map((i) => 3 * i) as [number, number, number];
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, wx = p[c]! - p[a]!, wy = p[c + 1]! - p[a + 1]!, wz = p[c + 2]! - p[a + 2]!, nz = ux * wy - uy * wx, l = Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, nz);
    if (l > 1e-9 && nz / l < deep && Math.max(p[a + 2]!, p[b + 2]!, p[c + 2]!) > low) return false;
    for (const i of v) { down[i]! += nz; for (const j of v) { const d = p[3 * j + 2]! - p[3 * i + 2]!; if (d < -1e-4) lower[i] = 1; else if (d > 1e-4) higher[i] = 1; } }
  }
  // A lowest point of its own above the plate: a tip that starts in the air, unless it is the bottom of a dent.
  return !lower.some((v, i) => !v && higher[i] && down[i]! < 0 && p[3 * i + 2]! > low);
}
