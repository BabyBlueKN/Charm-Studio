/**
 * Whether a part can stand while it is printed, without counting on the slicer's support (owner, 2026-12-29: two hairs that stood on their tips failed on it). Three things are named:
 * it stands on a tip; a thin neck carries most of it; or its weight is not over what it stands on (hold.ts). What we build ourselves counts, as it is a body in the file;
 * the branches of the slicer do not: they sway with the part. The numbers lie round those two prints and are careful guesses. NOTHING HERE HAS BEEN PROVEN by a print.
 */
import type { Mesh } from './writer';
import { boundsOf, gridOf, holdOf, sectionAt, type Hold, type HoldRules } from './hold';

export interface SafeRules {
  /** So low a part is hardly pulled at, mm. */
  lowMm: number;
  /** What it stands on is measured on the plate and this high above it, the larger of both: a round tip gets wider at once. Less than `tipMm2` is a tip; with a joined foot less than `footedMm2`. */
  tipAtMm: number;
  tipMm2: number;
  footedMm2: number;
  /** Prints have failed on a tip that touches the plate on less than this. */
  failedMm2: number;
  /**
   * A neck: at least `share` of the part is above it, somewhere at least `wider` times as large as it, and the middle of that weight lies `slim` times as high above it as the neck is wide.
   * Looked at every `stepMm`, in squares of `cellMm`, at most `mostCells` to a side.
   */
  neck: { fromMm: number; share: number; wider: number; slim: number; stepMm: number; cellMm: number; mostCells: number };
}
export interface Risk {
  why: 'tip' | 'neck' | 'top';
  heightMm: number;
  /** What it stands on. */
  footMm2: number;
  /** Of a neck: how high it is, and how wide on its narrow side. */
  neck?: { atMm: number; wideMm: number };
  /** A brim and a joined foot would be enough. */
  footHelps?: true;
  /** It is a thin part on its edge or a column, and thin fins of ours beside it would hold it by the sums (`fin_hold`). Said by the file builder, for a part that has none. */
  finsHelp?: true;
  /** A tip as small as those that failed in print. */
  failed?: true;
}
type Shape = Pick<Mesh, 'positions' | 'indices'>;

/** Its cross-sections from the plate up: how high each is over the lowest point, how large, and how wide on its narrow side, mm. */
export function cutsUp(all: readonly Shape[], lo: readonly number[], hi: readonly number[], N: Pick<SafeRules['neck'], 'stepMm' | 'cellMm' | 'mostCells'>): { z: number; area: number; wide: number }[] {
  const high = hi[2]! - lo[2]!, cell = Math.max(N.cellMm, Math.max(hi[0]! - lo[0]!, hi[1]! - lo[1]!) / N.mostCells), g = gridOf(lo, hi, cell, cell), cuts: { z: number; area: number; wide: number }[] = [];
  // Only what crosses a height is looked at there.
  const count = Math.max(1, Math.floor(high / N.stepMm)), at = all.map(({ positions: p, indices: t }) => {
    const rows: number[][] = Array.from({ length: count }, () => []);
    for (let q = 0; q < t.length; q += 3) {
      const z = [p[3 * t[q]! + 2]! - lo[2]!, p[3 * t[q + 1]! + 2]! - lo[2]!, p[3 * t[q + 2]! + 2]! - lo[2]!];
      for (let k = Math.max(0, Math.floor(Math.min(...z) / N.stepMm - 0.5)); k < count && (k + 0.5) * N.stepMm <= Math.max(...z) + 1e-6; k++) rows[k]!.push(t[q]!, t[q + 1]!, t[q + 2]!);
    }
    return rows;
  });
  for (let k = 0; k < count; k++) {
    const z = (k + 0.5) * N.stepMm, on = sectionAt(all.map((m, i) => ({ positions: m.positions, indices: at[i]![k]! })), lo[2]! + z, g);
    let n = 0, x = 0, y = 0, xx = 0, xy = 0, yy = 0;
    for (let i = 0; i < on.length; i++) if (on[i]) { const u = i % g.w, v = Math.floor(i / g.w); n++; x += u; y += v; xx += u * u; xy += u * v; yy += v * v; }
    // The width of a bar that bends as easily to its weaker side.
    const a = n ? xx / n - (x / n) ** 2 : 0, b = n ? xy / n - (x * y) / n ** 2 : 0, c = n ? yy / n - (y / n) ** 2 : 0, least = (a + c) / 2 - Math.hypot((a - c) / 2, b) + 1 / 12;
    cuts.push({ z, area: n * cell * cell, wide: n ? Math.sqrt(12 * least) * cell : 0 });
  }
  return cuts;
}
/** The thinnest neck that carries most of the part. */
function neckOf(all: readonly Shape[], lo: readonly number[], hi: readonly number[], { neck: N }: SafeRules): Risk['neck'] | null {
  const cuts = cutsUp(all, lo, hi, N);
  const sum = cuts.reduce((s, c) => s + c.area, 0);
  let above = 0, moment = 0, widest = 0, worst: { atMm: number; wideMm: number; slim: number } | null = null;
  for (const { z, area, wide } of cuts.reverse()) {
    const slim = above && wide ? (moment / above - z) / wide : 0;
    if (z >= N.fromMm && above >= N.share * sum && widest >= N.wider * area && slim >= N.slim && slim > (worst?.slim ?? 0)) worst = { atMm: z, wideMm: wide, slim };
    above += area; moment += area * z; widest = Math.max(widest, area);
  }
  return worst && { atMm: worst.atMm, wideMm: worst.wideMm };
}

/** `all`: the part, and what we print with it as one. `hold`: of the same, WITHOUT counting the slicer's support. Null: nothing speaks against it. */
export function riskOf(all: readonly Shape[], hold: Hold, r: SafeRules): Risk | null {
  if (hold.heightMm <= r.lowMm) return null;
  const { lo, hi } = boundsOf(all), g = gridOf(lo, hi, 0.3, 0.3), footMm2 = Math.max(hold.areaMm2, sectionAt(all, lo[2]! + r.tipAtMm, g).reduce((n, v) => n + v, 0) * g.cell ** 2), said = { heightMm: hold.heightMm, footMm2 };
  // Without anything on the plate `holdOf` finds nothing that stands, so nothing that tips.
  if ((hold.need !== 'ok' || !hold.lever) && footMm2 < (hold.has.foot ? r.footedMm2 : r.tipMm2)) return { why: 'tip', ...said, ...(!hold.has.foot && hold.areaMm2 < r.failedMm2 && { failed: true as const }) };
  const neck = neckOf(all, lo, hi, r);
  if (neck) return { why: 'neck', ...said, neck };
  // Where a brim alone is enough, the check of the plate says so.
  return hold.fine || hold.need !== 'foot' ? null : { why: 'top', ...said };
}
/** The same from the shapes alone, and whether a joined foot would do. `has`: what it has already. */
export function safetyOf(all: readonly Shape[], has: Hold['has'], hold: HoldRules, r: SafeRules): Risk | null {
  const now = holdOf(all, has, hold), risk = riskOf(all, now, r);
  return risk && !has.foot && risk.why !== 'neck' && !riskOf(all, { ...now, has: { brimMm: has.brimMm || 1, foot: true }, fine: true }, r) ? { ...risk, footHelps: true } : risk;
}
