/**
 * What the user changed on the Print page (W-65), on top of the chosen profile. A change is kept by the name of the setting in a Bambu
 * Studio project; sixteen are names of this app: `care_places` (more walls in thin places, and slower where a part is slim, for all or for one), `thin_post` (a post beside a part, only for one part of a figure), `joined_foot` (a sheet round the places where it stands, likewise), `tilt_foot` (a wide foot of our own under a figure that is tilted, likewise), `fin_hold` (thin fins beside a part that is tall on little, joined to it by small tines: 1 on the side that is seen least, 2 on the other, `auto` only where a thin part on its edge needs them), `own_cradle` (support of our own under its hidden faces, likewise), `follow_layers` (the layers of a figure's parts follow their shape, for all or for one: 1 as `follow_fine` says, 2 chosen by themselves), `free_edge` (hidden edges on the plate are set back a little, so that they do not jam in their joint), `follow_fine` (how fine those are: 0 finer to 100 faster), `fine_from` (the height in mm above its bottom from which one part gets fine layers), `fill_places` (light, normal or strong, and denser where a part is weak), `fill_range` (a place by hand in one part, as in `fillRange`), `print_turn` (when a part is printed on its plate, counted from 1), `fine_layer_height` (the thin layers of a part printed in zones), `speed` (all speeds of
 * the profile times this) and `even_gloss` (the outside walls at one speed). Every way of saving takes the changes from here, so the file, its layers and the page never differ.
 */
import type { MachinePreset } from '@charm-studio/catalog';
import { fillPlaceDefaults, ownPrintDefaults as D, shapeLayerEnds } from '@charm-studio/defaults';
import { printSetting } from './printSettings';
import type { OwnLayers, PlanObject, PrintPlan, Settings } from './strategy';

const LIST = {
  layer_height: { part: true }, fine_layer_height: {}, initial_layer_print_height: {}, initial_layer_speed: {},
  wall_loops: { part: true }, top_shell_layers: { part: true }, bottom_shell_layers: { part: true },
  sparse_infill_density: { part: true }, sparse_infill_pattern: { part: true },
  brim_type: { part: true }, brim_width: { part: true }, seam_position: { part: true }, ironing_type: { part: true },
  support_on_build_plate_only: {}, support_type: { part: true }, support_style: { part: true }, support_threshold_angle: { part: true }, support_top_z_distance: { part: true }, support_interface_top_layers: { part: true }, support_interface_spacing: {},
  enable_prime_tower: {}, flush_into_infill: {}, speed: {}, even_gloss: { part: true }, thin_post: { part: true }, joined_foot: { part: true }, tilt_foot: { part: true }, fin_hold: { part: true }, own_cradle: { part: true }, follow_layers: { part: true }, follow_fine: { part: true }, fine_from: { part: true }, free_edge: { part: true }, care_places: { part: true }, fill_places: { part: true }, fill_range: { part: true }, print_turn: { part: true }, reduce_crossing_wall: {},
} as const satisfies Record<string, { part?: true }>;
export type OwnKey = keyof typeof LIST;
export const OWN_KEYS = Object.keys(LIST) as OwnKey[];
/** Those that one part can have for itself. */
export const PART_KEYS = OWN_KEYS.filter((k) => 'part' in LIST[k]);
export type OwnValues = Readonly<Partial<Record<OwnKey, string>>>;
/** How each part prints: what the page shows before and after. */
export const HOW_KEYS: readonly OwnKey[] = ['follow_layers', 'follow_fine', 'fine_from', 'fill_places', 'fill_range', 'care_places'];
/** A place by hand, as it is kept: "12-20:60%" is from 12 to 20 mm above the bottom of the part, 60 % full. Null for anything else. */
export function fillRange(v: string | undefined): { from: number; to: number; percent: number } | null {
  const m = /^(\d{1,3}(?:\.\d{1,2})?)-(\d{1,3}(?:\.\d{1,2})?):(\d{1,3})%$/.exec(v ?? ''), [from, to, percent] = m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [0, 0, 0];
  return to > from && percent <= 100 ? { from, to, percent } : null;
}
/** From which height above its bottom a part gets fine layers, mm. Null: from none. */
export const fineFrom = (v: string | undefined): number | null => (/^\d{1,3}(?:\.\d{1,2})?$/.test(v ?? '') && Number(v) > 0 ? Number(v) : null);
export type FillLevel = keyof typeof fillPlaceDefaults.levels;
/** How full a part is by the level that counts for it: its own before that of all, and a number that was set by hand before a level. */
export function fillLevel(all: OwnValues | undefined, part?: OwnValues): FillLevel | null {
  const of = (v: OwnValues | undefined): string | undefined => (v?.sparse_infill_density ? 'even' : v?.fill_places), l = of(part) ?? of(all);
  return l !== undefined && l in fillPlaceDefaults.levels ? (l as FillLevel) : null;
}
/** Without these. */
export const withoutKeys = (v: OwnValues, keys: readonly OwnKey[]): OwnValues => Object.fromEntries(Object.entries(v).filter(([k]) => !keys.includes(k as OwnKey)));
/** `parts`: for one part alone, by its id. */
export interface OwnChanges { all: OwnValues; parts: Readonly<Record<string, OwnValues>> }
export const NO_CHANGES: OwnChanges = { all: {}, parts: {} };
/** How full a part is, by hand or by a level: the one that is chosen takes the place of the other. */
const INSTEAD: Partial<Record<OwnKey, OwnKey>> = { sparse_infill_density: 'fill_places', fill_places: 'sparse_infill_density' };
/** With one change; null takes it back. */
export function withChange(was: OwnValues, key: OwnKey, value: string | null): OwnValues {
  if ((was[key] ?? null) === value) return was;
  const other = value === null ? undefined : INSTEAD[key], rest = withoutKeys(was, other ? [key, other] : [key]);
  return value === null ? rest : { ...rest, [key]: value };
}
/** What can be chosen for one part of a list from several files, beside its walls and its foot (`print/sheet.ts`). */
export const EACH_KEYS: readonly OwnKey[] = [...HOW_KEYS, 'layer_height', 'free_edge', 'sparse_infill_density', 'print_turn'];
/** What a part brings along from its own page. The list shows it, and it can be taken back there, but not set. */
export const BROUGHT_KEYS: readonly OwnKey[] = ['wall_loops', 'top_shell_layers', 'bottom_shell_layers', 'sparse_infill_pattern', 'brim_type', 'brim_width', 'joined_foot', 'ironing_type', 'seam_position', 'support_type', 'support_style', 'support_threshold_angle', 'support_top_z_distance', 'support_interface_top_layers'];
export const LIST_KEYS: readonly OwnKey[] = [...EACH_KEYS, ...BROUGHT_KEYS];
export const isUnchanged = (o: OwnChanges): boolean => !Object.keys(o.all).length && !Object.values(o.parts).some((v) => Object.keys(v).length);

/* ------------------------------------------------------------------ what may be chosen */

export interface OwnLimits { min: number; max: number; step: number }
const first = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);
const two = (v: number): number => Math.round(v * 100) / 100;
/** The ends of a number, for this printer and nozzle; null for a choice from a list. `process`: the values of the profile. */
export function ownLimits(key: OwnKey, mp: Pick<MachinePreset, 'nozzleMm' | 'layerHeightMm'>, process: Settings): OwnLimits | null {
  const ends = ([min, max]: readonly [number, number] | readonly number[], step = 1): OwnLimits => ({ min: min!, max: max!, step });
  switch (key) {
    case 'layer_height': case 'fine_layer_height': case 'initial_layer_print_height': return ends([mp.layerHeightMm.min, mp.layerHeightMm.max], D.layerStepMm);
    // Only slower than the profile: that is what helps the first layer to stick.
    case 'initial_layer_speed': { const v = Number(first(process.initial_layer_speed)); return v > D.firstSpeedMmS ? ends([D.firstSpeedMmS, v]) : null; }
    case 'wall_loops': return ends(D.walls);
    case 'top_shell_layers': case 'bottom_shell_layers': return ends(D.shells);
    case 'sparse_infill_density': return ends([0, 100], D.fillStep);
    case 'brim_width': return ends(D.brimMm);
    case 'support_threshold_angle': return ends(D.slopeDeg, 5);
    case 'support_top_z_distance': return ends(D.gapNozzles.map((n) => two(n * mp.nozzleMm)), D.gapStepMm);
    case 'support_interface_top_layers': return ends(D.contactLayers);
    default: return null;
  }
}
const CHOICES: Partial<Record<OwnKey, readonly string[]>> = {
  fill_places: ['even', ...Object.keys(fillPlaceDefaults.levels)],
  sparse_infill_pattern: D.patterns, brim_type: ['auto_brim', 'no_brim', 'outer_only'], seam_position: ['aligned', 'back', 'nearest', 'random'], ironing_type: ['no ironing', 'topmost', 'top'],
  support_on_build_plate_only: ['0', '1'], support_type: D.supportTypes, support_style: D.supportStyles, enable_prime_tower: ['0', '1'], flush_into_infill: ['0', '1'], speed: Object.values(D.speed).map(String), even_gloss: ['0', '1'], thin_post: ['0', '1'], joined_foot: ['0', '1'], tilt_foot: ['0', '1'], fin_hold: ['0', 'auto', '1', '2'], care_places: ['0', '1'], own_cradle: ['0', '1', '2', '3', '5', '6'], follow_layers: ['0', '1', '2'], free_edge: ['0', '1'], follow_fine: Array.from({ length: 100 / shapeLayerEnds.step + 1 }, (_, k) => String(k * shapeLayerEnds.step)), support_interface_spacing: D.contactSpacings, reduce_crossing_wall: ['0', '1'],
};
export const ownChoices = (key: OwnKey): readonly string[] | null => CHOICES[key] ?? null;
const NUMBER = /^\d{1,3}(?:\.\d{1,3})?%?$/;
/** What is kept in a browser may be anything: only known names with a value that could be one of them. */
export function readChanges(raw: unknown): OwnChanges {
  const object = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
  const values = (v: unknown, keys: readonly OwnKey[]): OwnValues => {
    const o = object(v);
    return Object.fromEntries(keys.flatMap((k) => { const x = Object.hasOwn(o, k) ? o[k] : undefined, c = ownChoices(k); return typeof x === 'string' && (k === 'fill_range' ? !!fillRange(x) : k === 'print_turn' ? /^[1-9]\d{0,2}$/.test(x) : k === 'fine_from' ? fineFrom(x) !== null : c ? c.includes(x) : NUMBER.test(x) && x.endsWith('%') === (k === 'sparse_infill_density')) ? [[k, x]] : []; }));
  };
  const { all, parts } = object(raw);
  return { all: values(all, OWN_KEYS), parts: Object.fromEntries(Object.entries(object(parts)).filter(([id]) => id !== '__proto__').map(([id, v]) => [id, values(v, PART_KEYS)] as const).filter(([, v]) => Object.keys(v).length)) };
}
/** The changes this nozzle can print. The others wait for a nozzle that can: they are kept, and not used. */
export function fitting(own: OwnChanges, mp: Pick<MachinePreset, 'nozzleMm' | 'layerHeightMm'>, process: Settings): OwnChanges {
  const fits = (v: OwnValues): OwnValues => Object.fromEntries(Object.entries(v).filter(([k, x]) => {
    if (ownChoices(k as OwnKey) || k === 'fill_range' || k === 'print_turn' || k === 'fine_from') return true;
    const l = ownLimits(k as OwnKey, mp, process), n = Number.parseFloat(x);
    return !!l && n >= l.min - 1e-9 && n <= l.max + 1e-9;
  }));
  return { all: fits(own.all), parts: Object.fromEntries(Object.entries(own.parts).map(([id, v]) => [id, fits(v)])) };
}

/* ------------------------------------------------------------------ into the plan */

/** The layer heights among the changes that this nozzle prints, for `planPrint`: the zones of a part are worked out with them. */
export function ownLayers(own: OwnChanges, mp: Pick<MachinePreset, 'nozzleMm' | 'layerHeightMm'> | null | undefined): OwnLayers {
  if (!mp) return {};
  const { all } = fitting(own, mp, {});
  return { ...(all.layer_height && { layerMm: Number(all.layer_height) }), ...(all.fine_layer_height && { fineMm: Number(all.fine_layer_height) }), ...(all.initial_layer_print_height && { firstMm: Number(all.initial_layer_print_height) }) };
}
/** Those that `ownLayers` takes. A plan from an opened file has no zones of ours: there they are written like the others. */
const HEIGHTS: readonly OwnKey[] = ['layer_height', 'fine_layer_height', 'initial_layer_print_height'];
/** The speeds of a print, without the first layer, places in the air and moves: those are slow or fast for a reason of their own. */
const SPEEDS = ['outer_wall_speed', 'inner_wall_speed', 'sparse_infill_speed', 'internal_solid_infill_speed', 'top_surface_speed', 'gap_infill_speed', 'small_perimeter_speed'] as const;
/** All of these times `factor`, for a place of a part, but none slower than `least`: what is slower already stays. `of`: how the part prints elsewhere. */
export const slowerSpeeds = (of: (key: string) => string | string[] | undefined, factor: number, least: number): Settings => Object.fromEntries(SPEEDS.flatMap((k) => {
  const v = of(k), to = (x: string): string => (x.endsWith('%') || !(Number(x) > least) ? x : String(Math.max(least, Math.round(Number(x) * factor))));
  return v === undefined ? [] : [[k, Array.isArray(v) ? v.map(to) : to(v)]];
}));
/** What Bambu Studio does where a profile says nothing. */
const USUAL: Settings = { brim_type: 'auto_brim', brim_width: String(D.usualBrimMm), flush_into_infill: '0', reduce_crossing_wall: '0' };

/** Whether even gloss changes anything: profiles for looks have slow outside walls already. */
export const glossCounts = (process: Settings): boolean => [process.outer_wall_speed ?? []].flat().some((v) => Number(v) > D.glossMmS);

/** What a change writes. A number of solid layers counts only when the least thickness beside it is off. */
function writes(key: OwnKey, value: string, process: Settings): Settings {
  switch (key) {
    case 'fine_layer_height': case 'speed': case 'even_gloss': case 'thin_post': case 'joined_foot': case 'tilt_foot': case 'fin_hold': case 'own_cradle': case 'follow_layers': case 'follow_fine': case 'fine_from': case 'free_edge': case 'care_places': case 'fill_range': case 'print_turn': return {};
    // Even: as the profile has it, also where all others have a level.
    case 'fill_places': { const base = value in fillPlaceDefaults.levels ? `${fillPlaceDefaults.levels[value as FillLevel].base}%` : process.sparse_infill_density; return base === undefined ? {} : { sparse_infill_density: base }; }
    case 'top_shell_layers': case 'bottom_shell_layers': return { [key]: value, [key.replace('_layers', '_thickness')]: '0' };
    // One value for each kind of nozzle, as the profile has it.
    case 'initial_layer_speed': { const each = (v: number): string | string[] => (Array.isArray(process.initial_layer_speed) ? process.initial_layer_speed.map(() => String(v)) : String(v)); return { initial_layer_speed: each(Number(value)), initial_layer_infill_speed: each(Math.round(Number(value) * D.firstFill)) }; }
    default: return { [key]: value };
  }
}
const written = (own: OwnValues, process: Settings, leave: readonly OwnKey[]): Settings => Object.assign({}, ...(Object.entries(own) as [OwnKey, string][]).filter(([k]) => !leave.includes(k) && !(k === 'fill_places' && own.sparse_infill_density !== undefined)).map(([k, v]) => writes(k, v, process))) as Settings;
/** Bambu Studio takes only few patterns for a filling of 100 %. */
const solid = (s: Settings, density: string | undefined, pattern: string | undefined): Settings => (Number.parseFloat(density ?? '0') >= 100 && pattern !== undefined && !(D.solidPatterns as readonly string[]).includes(pattern) ? { ...s, sparse_infill_pattern: 'zig-zag' } : s);
const partly = (key: string): boolean => (printSetting(key)?.scope ?? 'print') !== 'print';

/**
 * The plan with the changes in it. `fixed`: parts that keep the settings of their own standard (handles, locks), as far as Bambu Studio
 * lets a part have its own. Heights of layers must be in the plan already, except in one from an opened file. Without changes it is the same plan.
 */
export function withOwnChanges(plan: PrintPlan, changes: OwnChanges, fixed: ReadonlySet<string> = new Set()): PrintPlan {
  const own = fitting(changes, plan.machinePreset, plan.process.settings);
  if (isUnchanged(own)) return plan;
  const base = plan.process.settings, all = written(own.all, base, plan.fromFile ? [] : HEIGHTS), factor = Number(own.all.speed ?? 1), most = Math.min(plan.machinePreset.maxSpeedMmS.x, plan.machinePreset.maxSpeedMmS.y);
  const each = (v: string | string[], one: (x: number) => number): string | string[] => { const to = (x: string): string => (x.endsWith('%') || !(Number(x) > 0) ? x : String(one(Number(x)))); return Array.isArray(v) ? v.map(to) : to(v); };
  const paced = (v: string | string[]): string | string[] => each(v, (x) => Math.min(most, Math.max(1, Math.round(x * factor))));
  /** The outside wall: with even gloss at one speed, where it is not slower already. */
  const outside = (v: string | string[], even: boolean): string | string[] => (even ? each(paced(v), (x) => Math.min(x, D.glossMmS)) : paced(v)), even = own.all.even_gloss === '1';
  const speeds = (s: Settings, from: Settings = {}, gloss = even): Settings => (factor === 1 && !gloss ? {} : Object.fromEntries(SPEEDS.flatMap((k) => { const v = s[k] ?? from[k]; return v === undefined || (factor === 1 && k !== 'outer_wall_speed') ? [] : [[k, k === 'outer_wall_speed' ? outside(v, gloss) : paced(v)]]; })));
  const now = (k: string, o?: PlanObject): string | string[] | undefined => o?.settings[k] ?? plan.globalSettings[k] ?? base[k] ?? USUAL[k];
  const globals: Settings = { ...plan.globalSettings, ...all, ...speeds(plan.globalSettings, base) }, globalSettings = solid(globals, first(globals.sparse_infill_density ?? base.sparse_infill_density), first(globals.sparse_infill_pattern ?? base.sparse_infill_pattern));
  const objects = plan.objects.map((o): PlanObject => {
    if (fixed.has(o.id)) {
      // What changed for the whole print is given back to this part.
      const back = Object.fromEntries(Object.keys(globalSettings).filter((k) => partly(k) && !(k in o.settings) && globalSettings[k] !== plan.globalSettings[k]).flatMap((k) => { const v = now(k); return v === undefined ? [] : [[k, v]]; }));
      return { ...o, settings: { ...o.settings, ...back } };
    }
    const part = own.parts[o.id] ?? {}, gloss = part.even_gloss ? part.even_gloss === '1' : even, mine = written(part, base, ['fine_layer_height', 'initial_layer_print_height']), { layer_height: _, ...rest } = mine, over = (s: Settings, more: Settings = rest): Settings => ({ ...s, ...Object.fromEntries(Object.entries({ ...all, ...more }).filter(([k]) => k in s)), ...speeds(s, {}, gloss) });
    // A part that is not as the others.
    const wall = now('outer_wall_speed', o), made: Settings = { ...over(o.settings), ...mine, ...(gloss !== even && wall !== undefined && { outer_wall_speed: outside(wall, gloss) }) }, from = (k: string): string | undefined => first(made[k] ?? globalSettings[k] ?? base[k]);
    const settings = solid(made, from('sparse_infill_density'), from('sparse_infill_pattern'));
    return { ...o, settings, ranges: o.ranges.map((r) => ({ ...r, settings: over(r.settings) })), ...(o.partSettings && { partSettings: over(o.partSettings) }) };
  });
  return { ...plan, globalSettings, objects, ...(plan.fromFile && own.all.layer_height && { structuralLayerMm: Number(own.all.layer_height) }) };
}

/* ------------------------------------------------------------------ what a plan prints with */

/** Values as they are printed, by name: of all parts together, null where they differ, and of each. */
export interface SettingsNow { all: Readonly<Record<string, string | null>>; parts: Readonly<Record<string, Readonly<Record<string, string>>>> }
/** `process`: all values of the profile the plan starts from, where they are known; else those of the catalogue. */
export function settingsNow(plan: PrintPlan, process: Settings, fixed: ReadonlySet<string> = new Set()): SettingsNow {
  const base: Settings = { ...USUAL, ...plan.process.settings, ...process, ...plan.globalSettings }, keys = OWN_KEYS.filter((k) => k !== 'speed' && k !== 'even_gloss' && k !== 'thin_post' && k !== 'joined_foot' && k !== 'tilt_foot' && k !== 'fin_hold' && k !== 'own_cradle' && k !== 'follow_layers' && k !== 'follow_fine' && k !== 'fine_from' && k !== 'free_edge' && k !== 'care_places' && k !== 'fill_places' && k !== 'fill_range' && k !== 'print_turn' && k !== 'fine_layer_height');
  /** Solid layers as they are printed: as many as the profile says, or more where they would be thinner than it wants. */
  const shells = (s: Settings, k: 'top_shell_layers' | 'bottom_shell_layers', v: string): string => { const thick = Number(first(s[k.replace('_layers', '_thickness')]) ?? 0), layer = Number(first(s.layer_height) ?? 0); return thick > 0 && layer > 0 && Number(v) > 0 ? String(Math.max(Number(v), Math.ceil(thick / layer - 1e-6))) : v; };
  const read = (s: Settings): Record<string, string> => Object.fromEntries(keys.flatMap((k) => { const v = first(s[k]); return v === undefined ? [] : [[k, k === 'top_shell_layers' || k === 'bottom_shell_layers' ? shells(s, k, v) : v]]; }));
  const parts = Object.fromEntries(plan.objects.filter((o) => !fixed.has(o.id)).map((o) => [o.id, read({ ...base, ...o.settings, ...o.partSettings })]));
  const all = Object.fromEntries(Object.entries(read(base)).map(([k, v]) => { const seen = new Set(Object.values(parts).map((p) => p[k] ?? v)); return [k, seen.size > 1 ? null : [...seen][0] ?? v]; }));
  return { all: { ...all, layer_height: String(plan.structuralLayerMm), fine_layer_height: String(plan.precisionLayerMm), speed: '1', even_gloss: '0', thin_post: '0', joined_foot: '0', tilt_foot: '0', fin_hold: '0', own_cradle: '0', follow_layers: '0', follow_fine: String(shapeLayerEnds.usual), fine_from: 'none', free_edge: '0', care_places: '0', fill_places: 'even', fill_range: 'none', print_turn: 'none', ...plan.usual }, parts };
}
