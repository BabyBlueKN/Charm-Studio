/**
 * Two shades that look alike as one filament, offered while the plates are planned: before anything is sliced, with what it is about to save. Never for
 * two that meet on the figure, as only their colour tells those apart. How alike: as in the list of filaments ("close").
 */
import { colourDistance, type Spool } from '@charm-studio/catalog';
import { splitterDefaults } from '@charm-studio/defaults';
import type { PrintCost } from '../export/shownPart';

/** What meets on the figure: colours by their hex, parts by their keys. */
export interface Meets { colours: readonly (readonly [string, string])[]; parts: readonly (readonly [string, string])[] }
export interface AlikeOffer { /** Numbers in the file, from 1. */ from: number; into: number; /** The colours of the model that change. */ hexes: string[] }
export interface AlikeInput {
  /** The colours of the model, how much each covers, which are left out, and the filament of each (`spoolsToPrint`). */
  hexes: readonly string[]; share: readonly number[]; left: readonly string[]; to: readonly number[]; spools: readonly Spool[];
  /** Whether a filament is at home. */ have: (filament: number) => boolean;
  /** With one colour for each part: that of every part, by its place among `hexes`. Null: painted. */ mains: ReadonlyMap<string, number> | null;
  meets: Meets;
  /** How far apart they may be, where that is not as in the list of filaments. */ most?: number;
}
export function alikeOffers({ hexes, share, left, to, spools, have, mains, meets, most }: AlikeInput): AlikeOffer[] {
  const { close, alike } = splitterDefaults.filaments, far = most ?? close, key = (a: number, b: number): string => `${Math.min(a, b)} ${Math.max(a, b)}`;
  const filamentOf = new Map<string, number>(mains ? [...mains].map(([part, i]) => [part, to[i] ?? 0]) : hexes.map((h, i) => [h, to[i] ?? 0])), used = new Set(filamentOf.values());
  const apart = new Set((mains ? meets.parts : meets.colours).map(([a, b]) => key(filamentOf.get(a) ?? 0, filamentOf.get(b) ?? 0)));
  const covers = spools.map((_, f) => to.reduce((n, t, i) => (t === f + 1 ? n + share[i]! : n), 0)), out: (AlikeOffer & { off: number })[] = [];
  for (let a = 1; a <= spools.length; a++) for (let b = a + 1; b <= spools.length; b++) {
    const one = spools[a - 1]!, other = spools[b - 1]!, off = colourDistance(one.hex, other.hex);
    if (!used.has(a) || !used.has(b) || apart.has(key(a, b)) || one.type !== other.type || off > far) continue;
    // One at home stays, else the one that covers more.
    const into = have(a) !== have(b) ? (have(a) ? a : b) : covers[a - 1]! >= covers[b - 1]! ? a : b, from = into === a ? b : a;
    out.push({ from, into, off, hexes: hexes.filter((h, i) => to[i] === from && !left.includes(h)) });
  }
  const given = new Set<number>();
  return out.sort((a, b) => a.off - b.off).filter((o) => o.hexes.length > 0 && !given.has(o.from) && given.add(o.from)).slice(0, alike.offers).map(({ off: _, ...o }) => o);
}
/** For the estimate: the filament that each one gets, from 1. */
export const insteadOf = (count: number, from: number, into: number): number[] => Array.from({ length: count }, (_, i) => (i + 1 === from ? into : i + 1));

/** What it is about to save. Null: still being worked out. `now` and `then` are both estimates. */
export function alikeSaving(now: PrintCost | undefined, then: PrintCost | undefined): string | null {
  if (!now || !then) return null;
  if ('problem' in now || 'problem' in then) return LESS;
  const n = now.changes - then.changes, g = now.grams - then.grams, changes = n >= 100 ? 10 * Math.round(n / 10) : n >= 20 ? 5 * Math.round(n / 5) : Math.round(n);
  const said = [...(changes > 0 ? [`${changes} ${changes === 1 ? 'change' : 'changes'}`] : []), ...(g >= 0.5 ? [`${Math.round(g)} g`] : [])];
  return said.length ? `Saves about ${said.join(' and ')}.` : LESS;
}
export const LESS = 'One filament less to load.';
