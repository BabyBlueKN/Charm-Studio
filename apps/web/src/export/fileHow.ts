/** How the parts of a slicer's file print by its own word: what its maker set for an object, else for the whole file, as values that the list of parts keeps for each part (brief 97). */
import { autoBrimMm } from '@charm-studio/bambu3mf';
import { autoBrimDefaults, ownPrintDefaults } from '@charm-studio/defaults';
import type { SlicerSettings, SlicerValues } from '@charm-studio/io';
import { readChanges, type OwnKey, type OwnValues } from '@charm-studio/printopt';

/** `support`: whether the slicer puts support under it. `drawn`: its maker painted where support comes or may not come. */
export interface FileHow { own: OwnValues; support: boolean; drawn?: true }

const PLAIN: readonly OwnKey[] = ['layer_height', 'wall_loops', 'sparse_infill_density', 'sparse_infill_pattern', 'brim_type', 'brim_width', 'seam_position'];
const SUPPORT: readonly OwnKey[] = ['support_type', 'support_style', 'support_threshold_angle', 'support_top_z_distance', 'support_interface_top_layers'];

const SPEEDS = ['outer_wall_speed', 'inner_wall_speed', 'sparse_infill_speed', 'internal_solid_infill_speed', 'top_surface_speed', 'support_speed'];
/** `object`, `part`: its numbers in the file. `mesh`: the part as it lies there, mm. Nothing that is not a value this app knows comes along. */
export function howInFile({ project, objects }: Pick<SlicerSettings, 'project' | 'objects'>, object: string, part: string, mesh?: Parameters<typeof autoBrimMm>[0]): FileHow {
  const o = objects.get(object), from: (SlicerValues | undefined)[] = [o?.parts.get(part)?.settings, o?.settings, project];
  const of = (key: string): string | undefined => { const v = from.map((s) => s?.get(key)).find((x) => x !== undefined), one = Array.isArray(v) ? v[0] : v; return typeof one === 'string' ? one.trim() : undefined; };
  const support = of('enable_support') === '1', said: Partial<Record<OwnKey, string>> = {};
  for (const k of [...PLAIN, ...(support ? SUPPORT : [])]) { const v = of(k); if (v !== undefined) said[k] = v; }
  if (said.sparse_infill_density && !said.sparse_infill_density.endsWith('%')) said.sparse_infill_density += '%';
  // A ring inside holes as well is a ring for the list, which knows one kind. Ears placed by hand are points, which do not come along.
  if (said.brim_type === 'outer_and_inner') said.brim_type = 'outer_only';
  // "Automatic" says neither yes nor no. What the slicer makes of it is kept, so that a part without a brim gets none here either.
  if (said.brim_type === 'auto_brim' && mesh) {
    const fastest = Math.max(...SPEEDS.map((k) => Number(of(k))).filter((v) => v > 0)), slot = Number(of('extruder')) || 1, types = project.get('filament_type'), type = String((Array.isArray(types) ? types[slot - 1] : types) ?? '');
    const mm = Math.floor(autoBrimMm(mesh, (Number(of('initial_layer_print_height')) || 0.2) / 2, fastest > 0 ? fastest : autoBrimDefaults.fastest, autoBrimDefaults.sticks[type] ?? 1));
    said.brim_type = mm > 0 ? 'outer_only' : 'no_brim';
    said.brim_width = String(Math.min(mm, ownPrintDefaults.brimMm[1]));
  }
  if (said.brim_type === 'no_brim' || said.brim_type === 'brim_ears') delete said.brim_width;
  const ironed = of('ironing_type');
  if (ironed && ironed !== 'no ironing') said.ironing_type = ironed;
  // The slicer prints solid layers until both the number and the thickness are reached. Here one number says it.
  const high = Number(said.layer_height);
  for (const side of ['top', 'bottom'] as const) {
    const n = Number(of(`${side}_shell_layers`) ?? NaN), mm = Number(of(`${side}_shell_thickness`) ?? 0);
    if (Number.isInteger(n) && n > 0) said[`${side}_shell_layers`] = String(Math.max(n, high > 0 && mm > 0 ? Math.ceil(mm / high - 1e-6) : 0));
  }
  return { own: readChanges({ parts: { x: said } }).parts.x ?? {}, support };
}
/** The printer a file was made for, as it calls it, and its nozzle. */
export function madeOn({ project }: Pick<SlicerSettings, 'project'>): { printer: string; nozzleMm: number } | null {
  const [printer, nozzle] = ['printer_model', 'nozzle_diameter'].map((k) => { const v = project.get(k); return (Array.isArray(v) ? v[0] : v) ?? ''; }) as [string, string], nozzleMm = Number(nozzle);
  return printer && nozzleMm > 0 ? { printer, nozzleMm } : null;
}
/** What else its maker set and the list has no place for, in one sentence; null: nothing. */
export function notFromFile({ ranges, events, layers, ears }: Pick<SlicerSettings, 'ranges' | 'events' | 'layers' | 'ears'>, painted: boolean): string | null {
  const what = [painted && 'a painted seam', layers.size > 0 && 'layer heights that follow the shape', ranges.size > 0 && 'settings for some heights only', ears.size > 0 && 'brim ears placed by hand', events.length > 0 && 'pauses and other steps at a height'].filter((t): t is string => !!t);
  return what.length ? `Not taken from it: ${what.join(', ')}. To print with them, open this file by itself with Open.` : null;
}
