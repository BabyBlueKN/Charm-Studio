/**
 * What the changes of color of a whole print cost, and what most of that is for (W-70d): from the estimate of its plates, which counts every change once.
 */
import type { ChangeCause, PlateEstimate } from './estimate';

export interface Waste {
  /** Of all time and all filament, 0 to 1. */
  time: number;
  weight: number;
  /** The parts that need changes, the one with most time first. `share`: of the time that all changes take. */
  parts: { part: number; changes: number; share: number }[];
  /** The lowest and highest place, above the plate, between which most changes of the first part lie, mm: only where that is a small piece of its height. */
  band: { from: number; to: number } | null;
}
/** `bandShare`: so much of the time has to lie in the band, which is at most `bandOfHeight` as high as its part, and that is at least `leastMm` high. */
export interface WasteRules { bandShare: number; bandOfHeight: number; leastMm: number }

/** Null: nothing changes. */
export function wasteOf(plates: readonly Pick<PlateEstimate, 'seconds' | 'grams' | 'changes' | 'waste' | 'causes'>[], r: WasteRules): Waste | null {
  const sum = (of: (p: (typeof plates)[number]) => number): number => plates.reduce((n, p) => n + of(p), 0), causes = plates.flatMap((p) => p.causes), all = causes.reduce((n, c) => n + c.seconds, 0);
  if (!sum((p) => p.changes) || !(all > 0)) return null;
  const by = new Map<number, ChangeCause[]>();
  for (const c of causes) by.set(c.object, [...(by.get(c.object) ?? []), c]);
  const parts = [...by].map(([part, list]) => ({ part, changes: list.reduce((n, c) => n + c.changes, 0), share: list.reduce((n, c) => n + c.seconds, 0) / all })).sort((a, b) => b.share - a.share || a.part - b.part);
  return { time: sum((p) => p.waste.seconds) / sum((p) => p.seconds), weight: sum((p) => p.waste.grams) / sum((p) => p.grams), parts, band: bandOf(by.get(parts[0]!.part)!, r) };
}
/** The lowest of the shortest pieces of its height that hold enough of it. */
function bandOf(causes: readonly ChangeCause[], r: WasteRules): Waste['band'] {
  const at = new Map<number, number>();
  for (const { mm, seconds } of causes) at.set(mm, (at.get(mm) ?? 0) + seconds);
  const list = [...at].sort((a, b) => a[0] - b[0]), high = Math.max(...causes.map((c) => c.ofMm)), enough = r.bandShare * list.reduce((n, [, s]) => n + s, 0);
  if (high < r.leastMm) return null;
  let best: { from: number; to: number } | null = null, sum = 0, first = 0;
  for (const [mm, s] of list) {
    sum += s;
    while (sum - list[first]![1] >= enough) sum -= list[first++]![1];
    if (sum >= enough && (!best || mm + 1 - list[first]![0] < best.to - best.from)) best = { from: list[first]![0], to: mm + 1 };
  }
  return best && best.to - best.from <= r.bandOfHeight * high ? best : null;
}
