/** How single parts of the list print, in words, and what was used last for a part like it (W-83 d). Kept in this browser only. */
import type { PartHow, SheetPartSaid } from '../export/sheetParts';

const KEY = 'charm-studio:print-part-how', MOST = 300;
/** "No support, 4 walls". Empty: as for all. */
export function howWords({ support, walls, smooth, seam }: PartHow): string {
  const t = [support && (support === 'all' ? 'support where it shows' : 'no support'), walls && `${walls} walls`, smooth && 'smooth top', seam && 'seam on hidden faces'].filter(Boolean).join(', ');
  return t && t[0]!.toUpperCase() + t.slice(1);
}
/** Of the same name and size, whichever side it lies on. One that lies tilted has another size; of two alike in one list the last one counts. */
const alike = ({ name, sizeMm }: Pick<SheetPartSaid, 'name' | 'sizeMm'>): string => `${name.toLowerCase()} ${sizeMm.map((v) => Math.round(v)).sort((a, b) => a - b).join('x')}`;
function kept(): Record<string, PartHow> {
  try { const all: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}'); return all && typeof all === 'object' && !Array.isArray(all) ? all as Record<string, PartHow> : {}; } catch { return {}; }
}
/** After a file was saved. A part that prints as all others do is forgotten. */
export function keepHows(parts: readonly SheetPartSaid[], hows: Readonly<Record<string, PartHow>>): void {
  const all = new Map(Object.entries(kept()));
  for (const p of parts) { const k = alike(p), how = hows[p.id]; all.delete(k); if (how) all.set(k, how); }
  try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries([...all].slice(-MOST)))); } catch { /* This browser keeps nothing. */ }
}
/** What it had last time, where that is not what it has now. What it cannot have any more is left out. */
export function lastHow(p: SheetPartSaid, now: PartHow | undefined): PartHow | null {
  const was = kept()[alike(p)];
  if (!was || typeof was !== 'object') return null;
  const how: PartHow = { ...((was.support === 'none' || (was.support === 'all' && p.hides)) && { support: was.support }), ...(WALLS.includes(was.walls as never) && { walls: was.walls! }), ...(was.smooth === true && { smooth: true }), ...(was.seam === true && p.hides && { seam: true }) };
  return howWords(how) && howWords(how) !== howWords(now ?? {}) ? how : null;
}
export const WALLS = [2, 3, 4, 5, 6] as const;
