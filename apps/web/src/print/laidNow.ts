/**
 * How each part lies in the file it is printed from (W-83): in one file, as the plates of the page show it; shared over two files, as in its own. Another printer or nozzle
 * lays and holds a part another way, so what is said about it has to come from there.
 */
import type { FigureShare, FigureLook } from '../export/shownPart';

type Look = Extract<FigureLook, { ok: true }>;
export interface LaidPart { key: string; hold: Look['holds'][number]; risk: Look['risks'][number]; stand: Look['stands'][number]; cradle: Look['cradles'][number] | undefined; tiny: Look['tiny'][number]; /** The printer of its file. */ printer: string | null }
interface OneFile { keys: readonly string[]; /** All parts that are held, by their keys; the loose pegs come after them. */ held: readonly string[]; holds: readonly Look['holds'][number][]; risks: readonly Look['risks'][number][]; stands: readonly Look['stands'][number][]; cradles: readonly Look['cradles'][number][]; tiny: readonly Look['tiny'][number][]; posts: readonly string[]; over: readonly Over[] }
/** A place of denser filling that reaches over the top of its part. */
export interface Over { key: string; highMm: number; out: boolean }
interface Shares { on: boolean; ready: boolean; now: readonly (FigureShare | null)[] | null; pair: readonly [string, string] }
export interface LaidNow { parts: readonly LaidPart[]; /** The parts that have a thin post beside them. */ posts: readonly string[]; over: readonly Over[]; /** False while the shares are made: what is said is still of one file for all. */ sure: boolean; /** The plates where the chosen print order could not be kept, for each file. */ usualOrder: readonly { file: number; plates: readonly number[] }[] }

export function laidNow(one: OneFile, sharing: Shares, printer: string | null): LaidNow {
  if (!sharing.on || !sharing.ready) return { parts: one.holds.map((hold, i) => ({ key: one.keys[i] ?? '', hold, risk: one.risks[i] ?? null, stand: one.stands[i] ?? null, cradle: one.cradles[i], tiny: one.tiny[i] ?? [], printer })), posts: one.posts, over: one.over, sure: !sharing.on, usualOrder: [] };
  const sides = sharing.now!.flatMap((s, file) => (s?.look?.ok ? [{ file, only: s.only, look: s.look }] : []));
  const at = new Map(one.held.map((k, i) => [k, i])), parts = sides.flatMap(({ file, only, look }) => only.flatMap((h, i): LaidPart[] => (one.held[h] === undefined ? [] : [{ key: one.held[h], hold: look.holds[i]!, risk: look.risks[i] ?? null, stand: look.stands[i] ?? null, cradle: look.cradles[i], tiny: look.tiny[i] ?? [], printer: sharing.pair[file]! }])));
  return {
    parts: parts.sort((a, b) => at.get(a.key)! - at.get(b.key)!), sure: true,
    posts: sides.flatMap(({ only, look }) => look.posts.flatMap((p) => one.held[only[p.part] ?? -1] ?? [])),
    over: sides.flatMap(({ only, look }) => (look.over ?? []).flatMap(({ part, ...o }) => { const key = one.held[only[part] ?? -1]; return key === undefined ? [] : [{ key, ...o }]; })),
    usualOrder: sides.flatMap(({ file, look }) => (look.usualOrder ? [{ file, plates: look.usualOrder }] : [])),
  };
}

/** What became of a print order that was chosen, when the parts are shared over two files. `label`: what a file is called. */
export function sharedOrderWords({ usualOrder }: Pick<LaidNow, 'usualOrder'>, label: (file: number) => string): string {
  const other = usualOrder.map(({ file, plates }) => `${label(file)}, ${plates.length === 1 ? 'plate' : 'plates'} ${plates.map((k) => k + 1).join(' and ')}`);
  return `Your own print order counts in both files${other.length ? `, but not on ${other.join(', and ')}: there the printer would hit a part, so the lowest goes first` : ''}.`;
}
