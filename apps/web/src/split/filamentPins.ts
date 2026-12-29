/** Thin joints are held by cut pieces of filament (peg layout 11): what to cut, in one line. */
import type { NoPeg } from '@charm-studio/mesh';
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
/** The same with each joint under it, for the file that is printed; null: none to cut. `parts`: only joints of these. */
export function cutList(joints: readonly { between: readonly [string, string]; loose: readonly LoosePeg[] }[], parts: readonly string[], name: (key: string) => string): string | null {
  const here = joints.filter((j) => j.between.some((k) => parts.includes(k))), all = cutLine(here.flatMap((j) => j.loose));
  return all && [all, ...here.flatMap((j) => { const line = cutLine(j.loose); return line ? [`${name(j.between[0])} and ${name(j.between[1])}: ${line.replace(/^Cut /, '').replace(/ of [\d.]+ mm filament/, '')}`] : []; })].join('\n');
}
/** The pegs that are printed. */
export const printedOf = <P extends { filament?: unknown }>(pegs: readonly P[]): P[] => pegs.filter((p) => !p.filament);

/** `why`: what is in its way, null where it fits. `taper`: whether a taper fits there, looked at only where filament does not. */
export interface FilamentRoom { why: NoPeg | null; taper: boolean }
const WHY: Partial<Record<NoPeg, string>> = { around: 'one part lies around the other', lock: 'with it the parts could not be put together', off: 'the parts do not meet in a face there' };
/** Why it does not fit, in plain words, and the nearest thing that does. */
export const noFilamentWords = (r: FilamentRoom, wall: string): string | null => (r.why === null ? null : `Filament does not fit: ${WHY[r.why] ?? `a part is too thin here to keep ${wall} of wall around its hole`}. ${r.taper ? 'A taper fits.' : 'Flat and glued is best here.'}`);
