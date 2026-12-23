/** Which filaments the parts are printed in, as chosen under "Colours and filaments", for the assembly sheet. Only kept while the page is open. */
import type { Spool } from '@charm-studio/catalog';
import { spoolName } from '../printing/spools';
import type { SheetInput } from './sheet';
import type { Ink } from './worker';

export interface FilamentNote { /** The parts it was worked out for. */ of: object; inks: readonly Ink[]; spools: readonly Spool[]; /** For each ink its spool, counted from 1. */ to: readonly number[]; painted: boolean }
/** Less of a part than this is not worth a word: as in the list of colours. */
const LEAST = 0.005;

let note: FilamentNote | null = null;
export const noteFilaments = (n: FilamentNote): void => { note = n; };

/** The filaments of each part, most of it first: only one when the parts are not painted. Null when none were chosen for these parts. */
export function filamentsFor(of: { parts: readonly { key: string; volumeMm3: number }[] }, from: FilamentNote | null = note): SheetInput['filaments'] {
  if (from?.of !== of || !from.spools.length) return null;
  const lists = of.parts.map(({ key }) => {
    const share = new Map<number, number>();
    from.inks.forEach((ink, i) => { const f = from.to[i]; if (f) share.set(f, (share.get(f) ?? 0) + (ink.parts[key] ?? 0)); });
    const all = [...share].sort((a, b) => b[1] - a[1] || a[0] - b[0]), kept = from.painted ? all.filter(([, v], i) => !i || v >= LEAST) : all.slice(0, 1);
    return [key, kept.map(([f]) => ({ name: spoolName(from.spools[f - 1]!), hex: from.spools[f - 1]!.hex }))] as const;
  });
  // The pegs go in the filament of the part that has the largest area in one: near enough the largest part.
  const largest = [...of.parts].sort((a, b) => b.volumeMm3 - a.volumeMm3)[0]!.key, byKey = Object.fromEntries(lists);
  return { of: byKey, pegs: byKey[largest]![0]!, painted: from.painted && lists.some(([, l]) => l.length > 1) };
}
