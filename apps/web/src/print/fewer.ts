/**
 * What it would save to print two or three alike filaments as one (W-65), worked out from the sliced plates: the filaments of every layer are gone
 * through again with fewer of them, and what the changes that fall away flushed, took and put on the tower or the purge piece is added up. The
 * slicer may choose another order then, so every number is said with "about". Nothing here changes a choice.
 */
import { chromaOf, colourDistance } from '@charm-studio/catalog';
import { splitterDefaults } from '@charm-studio/defaults';
import type { ShownPlate } from '../printing/shownLayers';

export interface Saved { grams: number; seconds: number; changes: number }
export interface Fewer extends Saved { /** The filaments that would go, and the one that takes their place: their numbers in the file, from 0. */ from: number[]; into: number }

export const wasteOf = ({ thrown: t }: ShownPlate): number => t.flushed + t.tower + t.piece + t.support + t.brim;
/** More goes into the bin than into the parts. */
export const wasteful = (p: ShownPlate): boolean => p.changes > 0 && wasteOf(p) > p.grams - wasteOf(p);

/** Changes and grams flushed when every filament `f` is `as[f]`. */
function changesOf({ order, flushes }: ShownPlate['changing'], as: readonly number[]): { changes: number; grams: number } {
  const all = flushes.reduce((s, f) => ({ n: s.n + f.count, g: s.g + f.count * f.grams }), { n: 0, g: 0 }), usual = all.n ? all.g / all.n : 0, by = new Map(flushes.map((f) => [f.from * 64 + f.to, f.grams]));
  let now = -1, changes = 0, grams = 0;
  for (const layer of order) {
    const here = [...new Set(layer.map((f) => as[f] ?? f))];
    // A layer goes on with the filament that is in the nozzle, if it needs it.
    for (const f of [...here.filter((h) => h === now), ...here.filter((h) => h !== now)]) {
      if (f === now) continue;
      if (now >= 0) { changes++; grams += by.get(now * 64 + f) ?? usual; }
      now = f;
    }
  }
  return { changes, grams };
}
export function savedBy(plate: ShownPlate, from: readonly number[], into: number): Saved {
  const { changing: c, thrown, changes } = plate, most = Math.max(into, ...c.order.flat(), 0), as = Array.from({ length: most + 1 }, (_, f) => (from.includes(f) ? into : f));
  const was = changesOf(c, as.map((_, f) => f)), then = changesOf(c, as);
  if (!was.changes || !changes) return { grams: 0, seconds: 0, changes: 0 };
  const less = 1 - then.changes / was.changes, gone = changes * less;
  return { changes: Math.round(gone), grams: thrown.flushed * (was.grams ? 1 - then.grams / was.grams : 0) + (thrown.tower + thrown.piece) * less, seconds: gone * c.changeSeconds + c.binSeconds * less };
}

/** What it would save on this plate to print each of its parts on one of its own: nothing is flushed there for the others. */
export function savedApart({ changing: c, thrown, changes }: ShownPlate): Saved {
  const same = Array.from({ length: Math.max(0, ...c.order.flat()) + 1 }, (_, f) => f), was = changesOf(c, same);
  if (c.parts.length < 2 || !was.changes || !changes) return { grams: 0, seconds: 0, changes: 0 };
  const then = c.parts.map((order) => changesOf({ ...c, order }, same)).reduce((s, p) => ({ changes: s.changes + p.changes, grams: s.grams + p.grams }), { changes: 0, grams: 0 }), less = Math.max(0, 1 - then.changes / was.changes), gone = changes * less;
  return { changes: Math.round(gone), grams: thrown.flushed * Math.max(0, was.grams ? 1 - then.grams / was.grams : 0) + (thrown.tower + thrown.piece) * less, seconds: gone * c.changeSeconds + c.binSeconds * less };
}

/** The best to put together for one plate, with what that saves on all of them. `spools`: by their numbers in the file. `share`: how much of the model each covers; the larger one stays. */
export function fewerFilaments(plate: ShownPlate, all: readonly ShownPlate[], spools: readonly { hex: string }[], share: readonly number[]): Fewer | null {
  const { join, joinGrams, grey } = splitterDefaults.filaments, here = [...new Set(plate.changing.order.flat())].filter((f) => spools[f]);
  let best: { from: number[]; into: number; grams: number } | null = null;
  for (const into of here) {
    const near = here.flatMap((f) => { const d = colourDistance(spools[f]!.hex, spools[into]!.hex), a = share[f] ?? 0, b = share[into] ?? 0; return f !== into && d <= join && chromaOf(spools[f]!.hex) < grey === chromaOf(spools[into]!.hex) < grey && (a < b || (a === b && f > into)) ? [{ f, d }] : []; }).sort((a, b) => a.d - b.d).slice(0, 3);
    let from: number[] = [], grams = 0;
    // A further colour is given up only when that is worth it by itself.
    for (const { f } of near) {
      const more = savedBy(plate, [...from, f], into).grams;
      if (more - grams >= joinGrams) { from = [...from, f]; grams = more; }
    }
    if (from.length && grams > (best?.grams ?? 0)) best = { from, into, grams };
  }
  if (!best) return null;
  const { from, into } = best, sum = all.map((p) => savedBy(p, from, into)).reduce((s, p) => ({ grams: s.grams + p.grams, seconds: s.seconds + p.seconds, changes: s.changes + p.changes }), { grams: 0, seconds: 0, changes: 0 });
  return { from, into, ...sum };
}

const listed = (l: readonly string[]): string => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)!}` : l[0] ?? '');
/** "about 90 g and 6 hours": no more exact than it is. */
export function aboutWords({ grams, seconds }: Pick<Saved, 'grams' | 'seconds'>): string {
  const g = grams >= 100 ? 10 * Math.round(grams / 10) : grams >= 20 ? 5 * Math.round(grams / 5) : Math.max(1, Math.round(grams)), min = seconds / 60, h = min >= 600 ? Math.round(min / 60) : Math.round(min / 30) / 2;
  return `about ${g} g and ${min >= 105 ? `${h} hours` : `${Math.max(10, 10 * Math.round(min / 10))} minutes`}`;
}
export const fewerWords = (f: Fewer, names: readonly string[], plates: number): string => `Print ${listed(f.from.map((i) => names[i]!))} in ${names[f.into]!} too: saves ${aboutWords(f)}${plates > 1 ? ' on all plates together' : ''}.`;
export const joinedWords = (f: Fewer, names: readonly string[]): string => `${listed(f.from.map((i) => names[i]!))} ${f.from.length > 1 ? 'are' : 'is'} now printed in ${names[f.into]!}.`;
/** Colour names, with the kind of filament where two have the same. */
export const spoolNames = (spools: readonly { product: string; colour: string }[]): string[] => spools.map((s) => (spools.filter((o) => o.colour === s.colour).length > 1 ? `${s.product.replace(/^Bambu /, '')} ${s.colour}` : s.colour));
