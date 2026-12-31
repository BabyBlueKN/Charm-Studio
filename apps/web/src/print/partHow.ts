/** How single parts of the list print, in words, and what was used last for a part like it (W-83 d). Kept in this browser only. */
import { EACH_KEYS, readChanges, withoutKeys, type OwnKey } from '@charm-studio/printopt';
import type { PartHow, SheetPartSaid } from '../export/sheetParts';

const KEY = 'charm-studio:print-part-how', MOST = 300;
/** "No support, 4 walls". Empty: as for all. */
export function howWords({ support, walls, smooth, seam, foot, own = {} }: PartHow): string {
  const has = (...keys: OwnKey[]): boolean => keys.some((k) => own[k] !== undefined);
  const t = [has('follow_layers', 'follow_fine', 'fine_from') && 'its own layers', has('fill_places', 'fill_range', 'sparse_infill_density') && 'its own filling', has('care_places') && 'its own weak places', has('free_edge') && 'its own edges', support && 'no support', walls && `${walls} walls`, smooth && 'smooth top', seam && 'seam on hidden faces', foot && 'brim and joined foot'].filter(Boolean).join(', ');
  return t && t[0]!.toUpperCase() + t.slice(1);
}
/** Of the same name and size, whichever side it lies on. One that lies tilted has another size; of two alike in one list the last one counts. */
const alike = ({ name, sizeMm }: Pick<SheetPartSaid, 'name' | 'sizeMm'>): string => `${name.toLowerCase()} ${sizeMm.map((v) => Math.round(v)).sort((a, b) => a - b).join('x')}`;
function kept(): Record<string, PartHow> {
  try { const all: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}'); return all && typeof all === 'object' && !Array.isArray(all) ? all as Record<string, PartHow> : {}; } catch { return {}; }
}
/** Without its turn, which was among the parts of one plate. */
function keptHow(how: PartHow | undefined): PartHow | null {
  if (!how?.own) return how ?? null;
  const { own: all, ...rest } = how, own = withoutKeys(all, ['print_turn']), next: PartHow = { ...rest, ...(Object.keys(own).length > 0 && { own }) };
  return Object.keys(next).length ? next : null;
}
/** After a file was saved. A part that prints as all others do is forgotten. */
export function keepHows(parts: readonly SheetPartSaid[], hows: Readonly<Record<string, PartHow>>): void {
  const all = new Map(Object.entries(kept()));
  for (const p of parts) { const k = alike(p), how = keptHow(hows[p.id]); all.delete(k); if (how) all.set(k, how); }
  try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries([...all].slice(-MOST)))); } catch { /* This browser keeps nothing. */ }
}
/** What it had last time, where that is not what it has now. What it cannot have any more is left out. */
export function lastHow(p: SheetPartSaid, now: PartHow | undefined): PartHow | null {
  const was = kept()[alike(p)];
  if (!was || typeof was !== 'object') return null;
  const { x: read = {} } = readChanges({ parts: { x: was.own } }).parts, own = Object.fromEntries(Object.entries(read).filter(([k]) => k !== 'print_turn' && EACH_KEYS.includes(k as OwnKey)));
  const how: PartHow = { ...(was.support === 'none' && { support: 'none' }), ...(WALLS.includes(was.walls as never) && { walls: was.walls! }), ...(was.smooth === true && { smooth: true }), ...(was.seam === true && p.hides && { seam: true }), ...(was.foot === true && { foot: true }), ...(Object.keys(own).length > 0 && { own }) };
  return howWords(how) && said(how) !== said(keptHow(now)) ? how : null;
}
/** Of two that are called alike the heights may differ. */
const said = (how: PartHow | null): string => `${howWords(how ?? {})} ${JSON.stringify(Object.entries(how?.own ?? {}).sort())}`;
export const WALLS = [2, 3, 4, 5, 6] as const;
