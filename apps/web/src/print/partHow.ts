/** How single parts of the list print, in words, and what was used last for a part like it (W-83 d). Kept in this browser only. */
import type { PartHow, SheetPartSaid } from '../export/sheetParts';
import type { PrintCost } from '../export/shownPart';

const KEY = 'charm-studio:print-part-how', MOST = 300;
/** "No support, 4 walls". Empty: as for all. */
export function howWords({ support, walls, smooth, seam }: PartHow): string {
  const t = [support && 'no support', walls && `${walls} walls`, smooth && 'smooth top', seam && 'seam on hidden faces'].filter(Boolean).join(', ');
  return t && t[0]!.toUpperCase() + t.slice(1);
}
/** Of the same name and size, however it lies. */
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
  const how: PartHow = { ...(was.support === 'none' && { support: 'none' }), ...(WALLS.includes(was.walls as never) && { walls: was.walls! }), ...(was.smooth === true && { smooth: true }), ...(was.seam === true && p.hides && { seam: true }) };
  return howWords(how) && howWords(how) !== howWords(now ?? {}) ? how : null;
}
export const WALLS = [2, 3, 4, 5, 6] as const;

/** "10 min and 2.1 g less than without painting." Both are worked out here, not by the slicer. */
export function lessWords(now: PrintCost, plain: PrintCost): string {
  if ('problem' in now || 'problem' in plain) return '';
  const min = Math.round((now.seconds - plain.seconds) / 60), g = Math.round(10 * (now.grams - plain.grams)) / 10;
  if (!min && !g) return 'As much as without painting.';
  const say = (v: number, unit: string): string => `${Math.abs(v)} ${unit}`, way = (v: number): string => (v > 0 ? 'more' : 'less');
  const both = !min ? `${say(g, 'g')} ${way(g)}` : !g ? `${say(min, 'min')} ${way(min)}` : min > 0 === g > 0 ? `${say(min, 'min')} and ${say(g, 'g')} ${way(g)}` : `${say(min, 'min')} ${way(min)}, ${say(g, 'g')} ${way(g)}`;
  return `About ${both} than without painting.`;
}
