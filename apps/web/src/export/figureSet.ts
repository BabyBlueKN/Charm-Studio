/** Parts of other figures that go on the same plates: their filaments are joined with those of the figure in view, so that one that both have is one filament of the file. */
import type { FigureInput } from '@charm-studio/bambu3mf';

type Slot = FigureInput['filaments'][number];
type Part = FigureInput['parts'][number];
/** `which`: with a file of their own for the tiny parts, those of the others are shared in the same way. */
export interface SetAsk { not: string; which: 'all' | 'tiny' | 'large' }
export interface WaitingFigure<P extends Part> { subject: string; name: string; filaments: readonly Slot[]; parts: readonly P[]; /** So small that a fine nozzle is better for it. */ tiny: readonly boolean[] }

const same = (a: Slot, b: Slot): boolean => a.name === b.name && a.hex.toUpperCase() === b.hex.toUpperCase() && a.colourName === b.colourName;
/** The parts and the filaments of a job with those that wait. `more`: the filaments that only the others have, which come after those of the job. */
export function withFigures<P extends Part>(filaments: readonly Slot[], parts: readonly P[], waiting: readonly WaitingFigure<P>[], ask: SetAsk | undefined): { filaments: readonly Slot[]; parts: readonly P[]; more: readonly Slot[] } {
  if (!ask) return { filaments, parts, more: [] };
  const all = [...filaments], list = [...parts];
  for (const f of waiting) {
    if (f.subject === ask.not) continue;
    const to = new Map<number, number>(), numberOf = (n: number): number => {
      let k = to.get(n);
      if (k === undefined) { const slot = f.filaments[n - 1]!, had = all.findIndex((s) => same(s, slot)); k = had >= 0 ? had + 1 : all.push(slot); to.set(n, k); }
      return k;
    };
    f.parts.forEach((p, i) => { if (ask.which === 'all' || f.tiny[i] === (ask.which === 'tiny')) list.push({ ...p, name: `${f.name}, ${p.name}`, filament: numberOf(p.filament), ...(p.with && { with: p.with.map((w) => ({ ...w, filament: numberOf(w.filament) })) }) }); });
  }
  return { filaments: all, parts: list, more: all.slice(filaments.length) };
}
