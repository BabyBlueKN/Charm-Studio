/**
 * The order in which the objects of a plate are printed, where one is finished before the next begins (W-83 c): usually the lowest first and the tallest last; by hand any other, and then
 * it is told what the printer would run into.
 */
import type { HeadRoom } from './purge';

/** An object as it stands on its plate, with its brim, mm. */
export interface Stood {
  /** All of its plate go up together, layer by layer: nothing stands in the way of the print head. */
  together?: true; x0: number; y0: number; x1: number; y1: number; high: number }
/** The first one stands in the way while the second is printed, by their places in the order. */
export interface TurnClash { first: number; then: number; /** The rod that the head hangs on, or the lid of the printer. */ why: 'rod' | 'lid' }

/**
 * `turnOf`: the turn that was chosen for one, or null. Those that have one go in that order. One that has none, such as a part that came later, goes before the first of them that
 * usually comes after it.
 */
export function byTurns<T>(usual: readonly T[], turnOf: (one: T) => number | null): T[] {
  const chosen = usual.flatMap((one, at) => { const turn = turnOf(one); return turn === null ? [] : [{ one, at, turn }]; }).sort((a, b) => a.turn - b.turn || a.at - b.at), out = [...chosen];
  usual.forEach((one, at) => { if (turnOf(one) !== null) return; const k = out.findIndex((o) => o.at > at); out.splice(k < 0 ? out.length : k, 0, { one, at, turn: 0 }); });
  return out.map((o) => o.one);
}

/** The lowest first, the tallest last. Of those that are equally high, all of one filament follow each other, and the one that was in use, or that comes next, lies beside its own: no change too many. */
export function lowestFirst<T>(list: readonly T[], of: (one: T) => { high: number; filament: number }): T[] {
  const left = list.map((one) => ({ one, ...of(one) })).sort((a, b) => a.high - b.high), groups: (typeof left)[] = [];
  for (const o of left) { const g = groups.at(-1); if (g && o.high - g[0]!.high < E) g.push(o); else groups.push([o]); }
  let last = -1;
  return groups.flatMap((g, k) => {
    const all = [...new Set(g.map((o) => o.filament))], first = all.includes(last) ? last : undefined, next = new Set(groups[k + 1]?.map((o) => o.filament)), end = [...all].reverse().find((f) => f !== first && next.has(f));
    const order = [...(first === undefined ? [] : [first]), ...all.filter((f) => f !== first && f !== end), ...(end === undefined ? [] : [end])];
    last = order.at(-1)!;
    return order.flatMap((f) => g.filter((o) => o.filament === f).map((o) => o.one));
  });
}

/** A height adds up from many layers: what is higher by less than this is not higher, mm. */
const E = 1e-6;
/** What the printer would run into in this order: for each object that is in the way, the first one that it is in the way of. */
export function turnClashes(order: readonly Stood[], { aroundMm, underRodMm, underLidMm }: HeadRoom): TurnClash[] {
  if (order.some((o) => o.together)) return [];
  return order.flatMap((a, first): TurnClash[] => {
    const later = order.map((_, i) => i).slice(first + 1), inRow = (b: Stood): boolean => !(a.y1 + aroundMm <= b.y0 + E || b.y1 + aroundMm <= a.y0 + E);
    const rod = a.high > underRodMm + E ? later.find((i) => inRow(order[i]!)) : undefined;
    if (rod !== undefined) return [{ first, then: rod, why: 'rod' }];
    return a.high > underLidMm + E && later.length ? [{ first, then: later[0]!, why: 'lid' }] : [];
  });
}
