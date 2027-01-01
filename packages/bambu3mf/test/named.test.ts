/**
 * Bambu Studio opens a project with its own profiles and takes over from the file only what the file calls changed (`different_settings_to_system`: process, each filament,
 * printer). What differs without being named there can go back to the profile, as the owner saw with a file made by hand (2027-01-01).
 */
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { resolvePreset, sameSetting, slotFor } from '@charm-studio/catalog';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { buildFigureProject, type Config, type FigureInput } from '../src';

const slot = (name: string, colour = 0) => { const p = catalog.filaments.find((f) => f.name === name)!; return slotFor(p, p.colours[colour]!); };
const block = (name: string, filament: number, highMm: number) => { const s = 9; return { name, filament, positions: [-s, -s, 0, s, -s, 0, s, s, 0, -s, s, 0, -s, -s, highMm, s, -s, highMm, s, s, highMm, -s, s, highMm], indices: [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7] }; };
function file(more: Partial<FigureInput>): { config: Config; model: string } {
  const r = buildFigureProject({ title: 'x', catalog, presets, printerId: 'N2S', filaments: [slot('Bambu PLA Basic'), slot('Bambu PLA Silk')], parts: [block('low', 1, 12), block('high', 2, 20)], ...more });
  if (!r.ok) throw new Error(r.issues[0]!.message);
  const z = unzipSync(r.bytes);
  return { config: JSON.parse(strFromU8(z['Metadata/project_settings.config']!)) as Config, model: strFromU8(z['Metadata/model_settings.config']!) };
}
/** What belongs to this one file and not to a profile. */
const OF_THE_FILE = new Set(['name', 'from', 'version', 'type', 'inherits', 'include', 'setting_id', 'filament_id', 'instantiation', 'description', 'print_settings_id', 'printer_settings_id', 'filament_settings_id', 'compatible_printers', 'compatible_prints', 'compatible_printers_condition', 'compatible_prints_condition', 'filament_self_index']);
/** The values that are not those of the profile, and not named either. */
function unnamed(c: Config): string[] {
  const named = (c.different_settings_to_system as string[]).map((s) => new Set(s.split(';'))), filaments = c.filament_settings_id as string[], out: string[] = [], profiles = filaments.map((n) => resolvePreset(presets, 'filament', n));
  // A few profiles for the process also hold a setting of the filament (`pre_start_fan_time`): there the filament's counts.
  const one = (kind: 'process' | 'machine', name: string, at: number): void => { for (const [k, v] of Object.entries(resolvePreset(presets, kind, name))) if (!OF_THE_FILE.has(k) && !profiles.some((p) => k in p) && !sameSetting(c[k], v) && !named[at]!.has(k)) out.push(`${kind} ${k}: ${String(c[k])}, not ${String(v)}`); };
  expect(named).toHaveLength(filaments.length + 2);
  one('process', c.print_settings_id as string, 0);
  one('machine', c.printer_settings_id as string, named.length - 1);
  const rows = (f: number, k: string, n: number): number => (n === filaments.length ? 1 : [profiles[f]!.filament_extruder_variant ?? ['']].flat().length);
  for (const k of new Set(profiles.flatMap((p) => Object.keys(p)))) {
    const all = [c[k] ?? []].flat();
    if (OF_THE_FILE.has(k) || !all.length) continue;
    let at = 0;
    // One value for each filament, or one for each kind of nozzle of each filament. One that says nothing has no place in the list.
    filaments.forEach((_, f) => { const v = [profiles[f]![k] ?? []].flat(), n = rows(f, k, all.length), mine = all.slice(at, at + n); at += n; if (v.length && mine.some((x, i) => !sameSetting(x, v[i] ?? v[0]!)) && !named[f + 1]!.has(k)) out.push(`filament ${f + 1} ${k}: ${mine.join()}, not ${v.join()}`); });
  }
  return out;
}

const OWN = { sparse_infill_density: '20%', brim_type: 'no_brim', enable_prime_tower: '0', initial_layer_print_height: '0.24' };
describe('a file names every value that is not the profile’s own', () => {
  // One nozzle, two nozzles, and a tool for each filament.
  for (const printerId of ['N2S', 'N1', 'O1D', 'N6', 'N10']) for (const strategy of ['figure-speed', 'figure-balanced', 'figure-quality', 'figure-ultra', 'balanced'] as const) it(`${printerId}, ${strategy}`, () => {
    for (const how of [{}, { byColour: true }, { inTurn: true }]) for (const own of [{}, OWN]) expect(unnamed(file({ printerId, strategy, own, ...how }).config), JSON.stringify([how, own])).toEqual([]);
  });
  it('finds one that is missing', () => {
    const { config } = file({ strategy: 'figure-speed' });
    expect(unnamed({ ...config, different_settings_to_system: ['', '', '', ''] }).map((s) => s.split(':')[0])).toEqual(expect.arrayContaining(['process wall_loops', 'process default_acceleration', 'filament 1 slow_down_layer_time']));
    expect(unnamed({ ...config, z_hop: ['0.1'] })).toHaveLength(1);
  });
  it('says at the plate itself that it prints by object', () => {
    for (const strategy of ['figure-speed', 'figure-balanced'] as const) expect(file({ strategy, byColour: true }).model).toMatch(/<plate>[^]*key="print_sequence" value="by object"[^]*<\/plate>/);
  });
});
