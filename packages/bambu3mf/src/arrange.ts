/**
 * Ways to arrange parts on plates that are printed one colour after another (W-83 b): which parts may share a plate. Within that, there are as few plates as can be (`colourPlates`).
 */
import { colourPlates, type ColourArea, type ColourPart, type ColourPlate, type ColourRules, type HighOf } from './byColour';
import type { HeadRoom } from './purge';

/** `plates`: any, so the fewest plates. `colour`: one filament on a plate. `small`: small parts by themselves. `height`: low, middle and tall by themselves. `figure`: those of one file. */
export type Arrange = 'plates' | 'colour' | 'small' | 'height' | 'figure';
export interface ArrangeRules { /** Up to so high a part is low, and then of middle height, mm. */ heightsMm: readonly number[]; /** A part no longer than this is small, mm. */ smallMm: number }
export interface Arranged { filament: number; heightMm: number; /** Its longest side. */ longMm: number; /** The file or figure it belongs to. */ from?: string | undefined }

/** Of each part, what it may share a plate with: those of the same number. The plates of 0 come first. */
export function platemates(parts: readonly Arranged[], by: Arrange, r: ArrangeRules): number[] {
  const small = (p: Arranged): boolean => p.longMm <= r.smallMm + 1e-6, band = (p: Arranged): number => r.heightsMm.filter((h) => p.heightMm > h + 1e-6).length;
  if (by === 'plates') return parts.map(() => 0);
  if (by === 'small') return parts.map((p) => Number(small(p)));
  if (by === 'height') return parts.map(band);
  const names = parts.map((p) => (by === 'colour' ? String(p.filament) : p.from ?? '')), known = [...new Set(names)];
  return names.map((n) => known.indexOf(n));
}

/** `colourPlates` for each of these groups, one after the other. */
export function platesApart(parts: readonly ColourPart[], groups: readonly number[], area: ColourArea, room: HeadRoom, loads: (list: readonly number[]) => boolean, r: ColourRules, highOf: HighOf = (list) => Math.max(...list.map((i) => parts[i]!.heightMm))): { plates: ColourPlate[] } | { plates: null; large: number[] } {
  const plates: ColourPlate[] = [], large: number[] = [];
  for (const g of [...new Set(groups)].sort((a, b) => a - b)) {
    const of = parts.flatMap((_, i) => (groups[i] === g ? [i] : [])), made = colourPlates(of.map((i) => parts[i]!), area, room, (list) => loads(list.map((k) => of[k]!)), r, (list) => highOf(list.map((k) => of[k]!)));
    if (made.plates) plates.push(...made.plates.map((p) => p.map((o) => o.map((m) => ({ ...m, part: of[m.part]! }))))); else large.push(...made.large.map((k) => of[k]!));
  }
  return large.length ? { plates: null, large: large.sort((a, b) => a - b) } : { plates };
}
