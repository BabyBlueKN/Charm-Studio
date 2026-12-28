/** Thin joints are held by cut pieces of filament (peg layout 10): what to cut, in one line. */
import type { LoosePeg } from './assembly';

const mm = (v: number): string => v.toFixed(2).replace(/\.?0+$/, '');

/** "Cut 2 pieces of 1.75 mm filament, 7.5 mm long."; several lengths one after the other, the longest first. Null: none to cut. */
export function cutLine(pegs: readonly LoosePeg[]): string | null {
  const pins = pegs.filter((p) => p.filament), by = new Map<number, number>();
  if (!pins.length) return null;
  for (const p of pins) by.set(p.lengthMm, (by.get(p.lengthMm) ?? 0) + 1);
  const [first, ...more] = [...by].sort(([a], [b]) => b - a).map(([long, n]) => ({ long: mm(long), n }));
  return `Cut ${first!.n} ${first!.n === 1 ? 'piece' : 'pieces'} of ${mm(pins[0]!.widthMm)} mm filament, ${first!.long} mm long${more.map((q) => `, and ${q.n} of ${q.long} mm`).join('')}.`;
}
/** The pegs that are printed. */
export const printedOf = <P extends { filament?: unknown }>(pegs: readonly P[]): P[] => pegs.filter((p) => !p.filament);
