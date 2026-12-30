/**
 * Bambu Studio's support with its top layers, the ones the part lies on, in another material (W-65): PLA and PETG hardly stick to each other, so
 * nothing has to be left between them. With the same material that would weld the support to the part, so there a gap is always kept.
 */
import { touchFilamentDefaults } from '@charm-studio/defaults';
import { GAPS, noGap, weldsAt, type Gap } from '@charm-studio/printopt';
import type { Config } from './writer';

const BY = 'support_interface_filament';
export { letsGo, materialOf, mayTouch, mixes, offersTouch, touchTypeOf } from '@charm-studio/printopt';
/** All that belongs together: `n` is the number of the filament in the file. */
export const touchSettings = (n: number): Record<string, string> => ({ ...touchFilamentDefaults.settings, [BY]: String(n) });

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
  const usual = (g: Gap): string => (Number(profile[g]) >= touchFilamentDefaults.sameLeastMm ? String(profile[g]) : touchFilamentDefaults.sameUsualMm), kept = new Set<Gap>();
  let changed = false;
  for (const o of objects) {
    // Off for it now can be turned on in Bambu Studio, so all are looked at.
    const about = (more: Readonly<Config>): Gap[] => weldsAt({ value: (k) => more[k] ?? o.settings[k] ?? all[k] ?? profile[k], prints: o.inks.map((n) => types[n - 1] ?? ''), typeOf: (f) => types[Number(f) - 1] ?? '' }), welds = about({});
    for (const g of GAPS) if (noGap(o.settings[g] ?? all[g]) && !welds.includes(g)) kept.add(g);
    for (const r of o.ranges) for (const g of about(r.settings)) if (r.settings[g] !== undefined) { r.settings[g] = usual(g); changed = true; }
    for (const g of welds) { o.settings[g] = usual(g); changed = true; }
  }
  // What the file says for all is what a part added later in Bambu Studio gets. `some`: there are others, that keep it.
  if (!some) for (const g of GAPS) if (!kept.has(g) && noGap(all[g])) { all[g] = usual(g); changed = true; }
  return changed;
}
