/**
 * Bambu Studio's support with its top layers, the ones the part lies on, in another material (W-65): PLA and PETG hardly stick to each other, so
 * nothing has to be left between them. With the same material that would weld the support to the part, so there a gap is always kept.
 */
import { touchFilamentDefaults } from '@charm-studio/defaults';
import type { Config } from './writer';

const GAP = 'support_top_z_distance', BY = 'support_interface_filament';
/** The material a type is made of: PLA-CF is PLA. Null: none of those that are known to part from each other. */
export function materialOf(type: string): string | null {
  const known = touchFilamentDefaults.pairs.flat();
  return known.find((m) => type === m || type.startsWith(`${m}-`)) ?? null;
}
/** Whether a filament comes off all of these again. Only a plain one: what is filled with fibres has no place there. */
export function mayTouch(touch: string, parts: readonly string[]): boolean {
  return touchFilamentDefaults.pairs.flat().includes(touch as never) && parts.length > 0 && parts.every((p) => { const m = materialOf(p); return m !== null && touchFilamentDefaults.pairs.some((pair) => (pair as readonly string[]).includes(m) && (pair as readonly string[]).includes(touch) && m !== touch); });
}
/** All that belongs together: `n` is the number of the filament in the file. */
export const touchSettings = (n: number): Record<string, string> => ({ ...touchFilamentDefaults.settings, [BY]: String(n) });

/** Whether these filaments are of materials that must not get into each other. */
export const mixes = (types: readonly string[]): boolean => new Set(types.map((t) => materialOf(t) ?? t)).size > 1;

const on = (o: Readonly<Config>, all: Readonly<Config>): boolean => String(o.enable_support ?? all.enable_support ?? '0') === '1';
/** The filament of the top layers of the support, by the settings that count. 0: that of the part. */
export const touchNumber = (all: Readonly<Config>): number => Number(all[BY] ?? 0) || 0;
/** Whether something here gets support whose top layers are in that filament. */
export const touchedHere = (objects: readonly { settings: Readonly<Config> }[], all: Readonly<Config>): boolean => touchNumber(all) > 0 && objects.some((o) => on(o.settings, all));

/**
 * No support without a gap below a part of the same material, whoever asked for it: the gap of the profile is put back. `types`: the materials of
 * the file's filaments, in order; `inks`: the filaments each object prints with. Returns what was changed.
 */
export function keepGap(all: Config, objects: readonly { settings: Config; ranges: readonly { settings: Config }[]; inks: readonly number[] }[], profile: Readonly<Config>, types: readonly string[], some = false): boolean {
  const least = touchFilamentDefaults.sameLeastMm, usual = Number(profile[GAP]) >= least ? String(profile[GAP]) : touchFilamentDefaults.sameUsualMm, none = (v: unknown): boolean => v !== undefined && !(Number.parseFloat(String(v)) >= least);
  let changed = false, kept = false;
  for (const o of objects) {
    // Off for it now can be turned on in Bambu Studio, so all are looked at.
    const by = Number(o.settings[BY] ?? all[BY] ?? 0) || 0, free = by > 0 && mayTouch(types[by - 1] ?? '', o.inks.map((n) => types[n - 1] ?? ''));
    if (free) { kept = true; continue; }
    for (const s of [o.settings, ...o.ranges.map((r) => r.settings)]) if (none(s[GAP])) { s[GAP] = usual; changed = true; }
    if (o.settings[GAP] === undefined && none(all[GAP] ?? profile[GAP] ?? usual)) { o.settings[GAP] = usual; changed = true; }
  }
  // What the file says for all is what a part added later in Bambu Studio gets. `some`: there are others, that keep it.
  if (!some && !kept && none(all[GAP])) { all[GAP] = usual; changed = true; }
  return changed;
}
