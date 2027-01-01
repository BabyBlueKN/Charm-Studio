/** Thin joints are held by cut pieces of filament (peg layout 13): what to cut, in one line. And round pins, with the drill bit for their holes. */
import { magnetDefaults, splitterDefaults } from '@charm-studio/defaults';
import { pocketSize, type Magnet, type NoPeg } from '@charm-studio/mesh';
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
const inBit = (widthMm: number): string => { const { inches } = splitterDefaults.pegs.loose.round, [name, wide] = inches.reduce((best, b) => (Math.abs(b[1] - widthMm) < Math.abs(best[1] - widthMm) ? b : best)), off = wide - widthMm; return `${name} inch, ${mm(Math.round(100 * Math.abs(off) + 1e-6) / 100)} mm ${off < 0 ? 'narrower' : 'wider'}`; };
/** "Clean the holes with a 3 mm drill bit (nearest inch bit: 1/8 inch, 0.18 mm wider)." */
export const bitWords = (widthMm: number): string => `Clean the holes with a ${mm(widthMm)} mm drill bit (nearest inch bit: ${inBit(widthMm)}).`;
/** "2 round pins of 3 mm, each in two halves. Clean with a 3 mm drill bit."; the thickest first. Null: none. */
export function drillLine(pegs: readonly LoosePeg[]): string | null {
  const by = new Map<number, number>(), turning = pegs.filter((p) => p.drill && p.pivot && p.turns).length;
  for (const p of pegs) if (p.drill) by.set(p.widthMm, (by.get(p.widthMm) ?? 0) + 1);
  const all = [...by].sort(([a], [b]) => b - a);
  return all.length ? `${all.map(([w, n]) => `${n} round ${n === 1 ? 'pin' : 'pins'} of ${mm(w)} mm`).join(', ')}, each in two halves. ${turning ? `${turning === 1 ? 'One of them lets its part turn: glue it into that part' : `${turning} of them let their part turn: glue each into that part`} only. ` : ''}${all.length === 1 ? `Clean with a ${mm(all[0]![0])} mm drill bit` : `Clean each hole with the drill bit of its size: ${all.map(([w]) => `${mm(w)} mm`).join(', ')}`}.` : null;
}
/** The bit that cleans a pocket for a magnet: as wide as the magnet with its room. */
export const pocketMm = (acrossMm: number, roomMm: number): string => `${mm(Math.round(100 * (acrossMm + 2 * roomMm)) / 100)} mm`;
/** The hole for a magnet as it is made, from the same numbers, and how to clean it. */
export function pocketWords(magnet: Magnet, roomMm: number): string {
  const { acrossMm, deepMm } = pocketSize(magnet, { ...magnetDefaults, roomMm }), across = pocketMm(acrossMm, 0);
  return `Hole: ${across} across, ${pocketMm(deepMm, 0)} deep. Clean it only by hand, with a ${across} drill or Forstner bit, and no deeper: the bottom stays flat.`;
}
/** The pegs that are printed. */
export const printedOf = <P extends { filament?: unknown }>(pegs: readonly P[]): P[] => pegs.filter((p) => !p.filament);

/** `why`: what is in its way, null where it fits. `taper`: whether a taper fits there, looked at only where filament does not. */
export interface FilamentRoom { why: NoPeg | null; taper: boolean }
const WHY: Partial<Record<NoPeg, string>> = { around: 'one part lies around the other', lock: 'with it the parts could not be put together', off: 'the parts do not meet in a face there' };
/** Why it does not fit, in plain words, and the nearest thing that does. */
export const noFilamentWords = (r: FilamentRoom, wall: string): string | null => (r.why === null ? null : `Filament does not fit: ${WHY[r.why] ?? `a part is too thin here to keep ${wall} of wall around its hole`}. ${r.taper ? '“Slides in” fits.' : 'Flat and glued is best here.'}`);
