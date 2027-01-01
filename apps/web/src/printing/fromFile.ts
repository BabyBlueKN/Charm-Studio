/**
 * What the print settings in an opened Bambu Studio or OrcaSlicer 3MF mean here (W-26d): in plain words, before
 * anything uses them, and as values the project can keep once the user chooses to use them. Runs in the shape worker.
 *
 * Every setting of the file ends in one of three places: used, listed as not used, or (when its maker did not change
 * it, it only differs because of another slicer version) counted in the short list. Code is always shown and never
 * used unless it was turned on by its id.
 */
import {
  checkSetup, genericFilamentFor, makeSetup, nearestSpools, plateGeometry, presetFor, printerById, resolvePreset, sameSetting, settingOverrides, slotFor,
  type BambuCatalog, type FilamentProduct, type MachinePreset, type PresetData, type PrinterModel, type ResolvedPreset, type VendorPresetData,
} from '@charm-studio/catalog';
import { modelingDefaults, printingDefaults } from '@charm-studio/defaults';
import { newId } from '@charm-studio/core';
import {
  MAX_FILE_CODE, triangles, validateCustomFilament, validateFilamentSlot, type CustomFilament, type FileFilament, type FileHelper, type FileObject, type FilamentSlot, type FilePlate, type FileValue, type FileValues, type MeshNode, type PaintedMarks, type PrinterSetup, type Project,
} from '@charm-studio/document';
import { paintStates, renumberPaint, type SlicerSettings, type SlicerValues } from '@charm-studio/io';
import { allowedFilamentValue, allowedValue, CODE_NAMES, FILAMENT_CODE_NAMES, FILAMENT_SETTINGS, openedFilament, openedMaterials, PRINT_SETTINGS, printSetting, settingValueText, speedRange } from '@charm-studio/printopt';
import { MOST_MARKS, packMarks, type MarkKind, type Marks } from '../state/marks';
import { isHelper, type PaintedFor, type Shape } from '../state/read3mf';
import { fileSupport } from './exportQuality';
import { HELPS } from './helperShapes';

export interface Line { label: string; text: string }
export interface FileCode { id: string; title: string; text: string; canUse: boolean; why: string }
export interface FileSettingsView {
  /** "Bambu Studio 02.09.02.65", or empty when the file does not say. */
  app: string;
  rows: Line[];
  filaments: { hex: string; text: string; note: string }[];
  /** Settings for one object, one part or a range of heights. */
  parts: Line[];
  /** Other settings that are used and differ from the printer's standard profile. */
  more: Line[];
  /** Used too, but nothing says that whoever made the file changed them. */
  same: Line[];
  /** Not used, each with what it was or why. */
  left: Line[];
  /** Names of small differences to the profiles known here, which the maker of the file did not make. */
  quiet: string[];
  /** Names of values that no profile known here has, and that the file does not mark as changed. Not used. */
  unknown: string[];
  code: FileCode[];
  /** Whether there is anything to use. */
  usable: boolean;
}

interface PartValues { settings: FileValues; partSettings: FileValues; ranges: { minZ: number; maxZ: number; settings: FileValues }[]; helper?: FileHelper }
/** What the file says about a plate. A filament is a number from 1. */
interface PlateValues {
  bed?: string; vase?: true; tower?: [number, number]; nozzles?: { mode: string; of: number[] }; first?: number[]; later?: { from: number; to: number; order: number[] }[];
  events: { z: number; kind: 'pause' | 'filament' | 'code'; filament: number; code: string; id: string }[];
}
const HELPERS: Readonly<Record<string, FileHelper>> = { modifier_part: 'modifier', negative_part: 'negative', support_blocker: 'blocker', support_enforcer: 'enforcer' };
/** How Bambu Studio can share filaments between two nozzles. */
const NOZZLE_MODES = new Set(['Auto For Flush', 'Auto For Match', 'Manual']);
/** Kept in the worker until the user chooses. A filament is a number from 1 here; it gets its slot's id in `applyFileSettings`. */
export interface FoundSettings {
  view: FileSettingsView;
  printer: PrinterSetup | null;
  machine: string | null;
  process: string | null;
  settings: FileValues;
  filaments: { slot: Omit<FilamentSlot, 'id'>; changes: FileValues }[] | null;
  plates: string[];
  order: Map<number, 'by layer' | 'by object'>;
  /** Plate of the file: front left corner and size, mm. */
  bed: { x: number; y: number; w: number; d: number };
  /** By place in the build list. */
  plateOf: Map<number, number>;
  parts: Map<Shape, PartValues>;
  /** By id of the code: the key, its value, and the filament it belongs to. */
  code: Map<string, { key: string; value: FileValue; filament: number | null }>;
  /** Names in `settings` that are not marked as changed and that no profile here has. */
  standard: string[];
  plate: PlateValues[];
  flush: { matrix: string[]; multiplier?: string[] } | null;
  /** By object of the file. */
  layers: Map<string, number[]>;
  ears: Map<string, [number, number, number, number][]>;
}

export interface FileParts { shapes: readonly Shape[]; painted: ReadonlySet<PaintedFor>; damaged: ReadonlySet<MarkKind>; finePaint: boolean; ownColours: boolean }

/** Names and bookkeeping of a project file. They say nothing about how it prints, or are shown another way. */
const NOT_SETTINGS = new Set([
  'name', 'from', 'version', 'inherits', 'include', 'type', 'instantiation', 'setting_id', 'filament_id', 'description', 'renamed_from', 'inherits_group', 'different_settings_to_system',
  'printer_settings_id', 'print_settings_id', 'filament_settings_id', 'filament_ids', 'filament_colour', 'filament_colour_type', 'filament_multi_colour', 'default_filament_colour',
  'filament_type', 'filament_vendor', 'filament_self_index', 'filament_extruder_variant', 'print_extruder_id', 'print_extruder_variant', 'printer_extruder_id', 'printer_extruder_variant',
  'compatible_printers', 'compatible_printers_condition', 'compatible_prints', 'compatible_prints_condition', 'print_compatible_printers', 'upward_compatible_machine',
  'printer_model', 'printer_variant', 'nozzle_diameter', 'nozzle_type', 'nozzle_volume_type', 'default_nozzle_volume_type', 'curr_bed_type', 'default_print_profile', 'default_filament_profile',
  'wipe_tower_x', 'wipe_tower_y', 'flush_volumes_matrix', 'flush_multiplier', 'filament_map_mode', 'filename_format', 'gcode_flavor', 'thumbnail_size', 'thumbnails',
]);
/** What a slicer keeps with a plate that is shown another way, or is not about printing. */
const ABOUT_A_PLATE = /^(plater_(id|name)|locked|print_sequence|bed_type|spiral_mode|(first_layer|other_layers)_print_sequence(_nums)?|filament_(map_mode|maps|volume_maps)|(gcode|thumbnail|thumbnail_no_light|top|pick|pattern|pattern_bbox)_file)$/;
const ABOUT_A_PART = /^(name|extruder|module|matrix|uuid|face_count|volume_type|mesh_shared|text_info|locked)$|^source_/;

/** The same value, written another way: "100%" and "100", "0.5,0.5" and "0.5x0.5". Only for telling what to list. */
const alike = (a: FileValue | undefined, b: FileValue | undefined): boolean => {
  const flat = (v: FileValue | undefined) => (v === undefined ? v : list(v).map((x) => x.replace(/%$/, '').split(/[,x]/).map((n) => (/^\s*-?[\d.]+\s*$/.test(n) ? String(Number(n)) : n)).join(',')));
  return sameSetting(a, b) || sameSetting(flat(a), flat(b));
};
const list = (v: FileValue | undefined): string[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
const one = (v: FileValue | undefined): string => list(v)[0] ?? '';
const words = (key: string): string => { const s = key.replace(/_/g, ' ').replace(/\bgcode\b/g, 'code').trim(); return s.charAt(0).toUpperCase() + s.slice(1); };
const short = (v: FileValue): string => { const s = list(v).join(', ').replace(/\s+/g, ' ').trim(); return s.length > 60 ? `${s.slice(0, 57)}…` : s || 'empty'; };
const upper = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const lower = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);
const count = (n: number, thing: string): string => `${n} ${thing}${n === 1 ? '' : 's'}`;
const num = (s: string): string => String(Math.round(Number(s) * 1000) / 1000);
/** A name from the file, short enough to show and without characters that turn text around. */
const clean = (s: string, max = 80): string => s.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

function valueWords(key: string, v: FileValue, filaments: number): string {
  if (printSetting(key)?.kind !== 'filament') return settingValueText(key, v);
  return v === '0' ? 'the part’s own' : `filament ${one(v)}${Number(v) > filaments ? ' (missing)' : ''}`;
}

/** One setting the way people say it: "5 walls", "0.08 mm layers". */
function say(key: string, v: FileValue, filaments: number): string {
  const t = valueWords(key, v, filaments);
  switch (key) {
    case 'layer_height': return `${t} layers`;
    case 'wall_loops': return count(Number(v), 'wall');
    case 'sparse_infill_density': return `${t} filling`;
    case 'enable_support': return v === '1' ? 'with supports' : 'no supports';
    case 'extruder': return t;
    default: return `${lower(PRINT_SETTINGS[key]!.label)}: ${t}`;
  }
}

function findPrinter(cat: BambuCatalog, project: SlicerValues): { model: PrinterModel; mp: MachinePreset } | null {
  for (const name of [one(project.get('printer_settings_id')), list(project.get('inherits_group')).at(-1) ?? ''])
    for (const model of cat.printers) { const mp = model.presets.find((p) => p.name === name); if (mp) return { model, mp }; }
  const model = cat.printers.find((p) => p.name === one(project.get('printer_model')));
  const mp = model?.presets.find((p) => p.nozzleMm === Number(one(project.get('nozzle_diameter'))));
  return model && mp ? { model, mp } : null;
}

/** Kinds of plate as Bambu Studio writes them. It turns any other word into another plate without a note. */
const PLATE_WORDS = new Set(['Cool Plate', 'Engineering Plate', 'High Temp Plate', 'Textured PEI Plate']);
const PLATE_NAMES: Record<string, string> = { 'High Temp Plate': 'Smooth PEI Plate / High Temp Plate', 'Smooth PEI Plate': 'Smooth PEI Plate / High Temp Plate' };

export function understandSettings(raw: SlicerSettings, file: FileParts, cat: BambuCatalog, presets: PresetData, vendorPresets: VendorPresetData | null): FoundSettings | null {
  const { project } = raw;
  const view: FileSettingsView = { app: '', rows: [], filaments: [], parts: [], more: [], same: [], left: [], quiet: [], unknown: [], code: [], usable: false };
  const left = (label: string, text: string) => { if (!view.left.some((l) => l.label === label && l.text === text)) view.left.push({ label, text }); };
  const app = /^(BambuStudio|OrcaSlicer)-([\d.]{1,20})/.exec(raw.app);
  // OrcaSlicer has long written Bambu Studio's name with its own, shorter version numbers.
  if (app) view.app = app[1] === 'OrcaSlicer' ? `OrcaSlicer ${app[2]}` : /^\d\d\./.test(app[2]!) ? `Bambu Studio ${app[2]}` : `Bambu Studio or OrcaSlicer ${app[2]}`;

  // ---- the printer
  const known = findPrinter(cat, project);
  const machine = known ? resolvePreset(presets, 'machine', known.mp.name) : null;
  let printer: PrinterSetup | null = null;
  const printerName = clean(one(project.get('printer_model')) || one(project.get('printer_settings_id')));
  if (known) {
    const { model, mp } = known;
    printer = makeSetup(model, mp.nozzleMm);
    const materials = list(project.get('nozzle_type')), flows = list(project.get('nozzle_volume_type')), sizes = list(project.get('nozzle_diameter'));
    printer.nozzles.forEach((n, i) => {
      const m = materials[i], f = flows[i];
      if (m && m in cat.nozzleHrc) n.material = m;
      if (f && model.extruders[i]?.variants.includes(f)) n.flow = f;
      else if (f) left('Nozzle flow', `${clean(f)}. ${n.flow} is used.`);
      if (sizes[i] !== undefined && Number(sizes[i]) !== mp.nozzleMm) left('A second nozzle size', `${clean(sizes[i])} mm. Every nozzle is set to ${mp.nozzleMm} mm.`);
    });
    const bed = one(project.get('curr_bed_type'));
    if (bed) {
      const setup = { ...printer, bedType: PLATE_NAMES[bed] ?? bed };
      if (checkSetup(cat, setup).issues.some((i) => i.code === 'plate-type')) left('Build plate', `${clean(bed)}. ${printer.bedType} is used.`);
      else printer = setup;
    }
    view.rows.push({ label: 'Printer', text: `${model.name}, ${mp.nozzleMm} mm nozzle, ${printer.bedType}` });
  } else if (printerName) {
    view.rows.push({ label: 'Printer', text: `${printerName}${project.has('nozzle_diameter') ? `, ${clean(one(project.get('nozzle_diameter')), 10)} mm nozzle` : ''}` });
    left('Printer', `Charm Studio does not know this printer. Your design starts with ${printingDefaults.printer.modelName}, ${printingDefaults.printer.nozzleMm} mm nozzle; choose your own under Printing.`);
    left('Speeds, line widths and settings of the printer', 'They only fit the printer they were made for.');
  }

  // ---- what the maker of the file changed, by the file's own account
  const told = project.has('different_settings_to_system');
  const changed = list(project.get('different_settings_to_system')).map((s) => new Set(s.split(';').filter((k) => /^[\w.-]{1,80}$/.test(k))));
  const changedProcess = changed[0] ?? new Set<string>(), changedMachine = changed.length > 1 ? changed.at(-1)! : new Set<string>();

  // ---- filaments
  const colours = list(project.get('filament_colour')), ids = list(project.get('filament_ids')), names = list(project.get('filament_settings_id')), types = list(project.get('filament_type'));
  const vendors = list(project.get('filament_vendor')), parents = list(project.get('inherits_group'));
  const many = Math.max(colours.length, types.length, names.length), self = list(project.get('filament_self_index'));
  /** The values of one filament: one for each kind of nozzle where the slicer keeps those apart. */
  const ofFilament = (key: string, i: number): string[] => {
    const v = list(project.get(key));
    if (self.length > many && v.length === self.length) return v.filter((_, k) => self[k] === String(i + 1));
    return v.length === many && v[i] !== undefined ? [v[i]!] : [];
  };
  const filamentBases: ResolvedPreset[] = [];
  const filamentCode: { i: number; key: string; text: string; standard: string }[] = [];
  let filaments: FoundSettings['filaments'] = [];
  if (many > printingDefaults.maxFilaments) {
    left('Filaments', `The file lists ${many}, and a design holds ${printingDefaults.maxFilaments}. Colors are matched to filaments instead.`);
    filaments = null;
  }
  const mapped = raw.plates.map((p) => (/^manual/i.test(one(p.settings.get('filament_map_mode'))) ? one(p.settings.get('filament_maps')).split(/\s+/) : []));
  const sameMap = mapped.length > 0 && mapped.every((m) => m.length > 0 && m.join() === mapped[0]!.join());
  for (let i = 0; filaments && i < many; i++) {
    const type = clean(types[i] ?? '', 40).toUpperCase(), name = names[i] ?? '', hex = /^#[0-9a-f]{6}/i.test(colours[i] ?? '') ? colours[i]!.slice(0, 7).toUpperCase() : '#CCCCCC';
    const candidates = [name, parents[i + 1] ?? ''].filter(Boolean);
    const fits = (f: FilamentProduct) => !type || f.type.toUpperCase() === type;
    const product = cat.filaments.find((f) => ids[i] && f.id === ids[i] && fits(f))
      ?? cat.filaments.find((f) => fits(f) && f.presets.some((p) => candidates.includes(p.name)));
    const ownPreset = product && known ? presetFor(product, known.mp.name) : undefined;
    const shown = clean(name.replace(/ @.*$/, '')) || type || 'Filament';
    let slot: Omit<FilamentSlot, 'id'> | null = null, base: ResolvedPreset | null = null, note = '';
    if (product && (ownPreset || !known)) {
      const near = nearestSpools(hex, product.colours.filter((c) => c.hex[0]).map((c) => ({ productId: product.id, vendor: product.vendor, product: product.name, type: product.type, finish: product.finish, colour: c.name, code: c.code, hex: c.hex[0]!.slice(0, 7) })), 1)[0];
      const colour = near && near.distance < 1 ? product.colours.find((c) => c.name === near.spool.colour)! : null;
      slot = { ...slotFor(product, colour), hex, ...(!colour && { colourName: 'Color from the file' }) };
      if (ownPreset) {
        const s = ownPreset.settings;
        base = resolvePreset(presets, 'filament', s?.base ?? ownPreset.name);
        if (s && s.kind !== 'studio') base = { ...base, ...settingOverrides(presets, vendorPresets, s) };
      }
    } else if (type) {
      const generic = known ? genericFilamentFor(presets, type, known.mp.name) : null;
      if (generic) base = resolvePreset(presets, 'filament', generic);
      const about = cat.bases.find((b) => b.type.toUpperCase() === type && b.family.startsWith('Generic'));
      const v = (key: string, other: number) => { const x = Number(one(ofFilament(key, i))); return Number.isFinite(x) && x > 0 ? x : other; };
      const plate = { 'Cool Plate': 'cool_plate_temp', 'Engineering Plate': 'eng_plate_temp', 'Textured PEI Plate': 'textured_plate_temp' }[printer?.bedType ?? one(project.get('curr_bed_type'))] ?? 'hot_plate_temp';
      const custom: CustomFilament = {
        densityGcm3: v('filament_density', about?.densityGcm3 ?? 0),
        nozzleTempC: { min: v('nozzle_temperature_range_low', about?.nozzleTempC.min ?? 0), max: v('nozzle_temperature_range_high', about?.nozzleTempC.max ?? 0) },
        bedTempC: v(plate, 0),
        maxVolumetricSpeedMm3S: v('filament_max_volumetric_speed', 0),
      };
      if (!validateCustomFilament(custom)) slot = { vendor: clean(vendors[i] ?? '') || 'Other', name: shown, type, productId: null, colourName: 'Color from the file', colourCode: null, hex, custom, extruder: 'auto' };
      if (known && !generic) note = `Bambu Studio has no general ${type} settings for this printer, so another filament must be chosen before saving for printing.`;
    }
    if (!slot || validateFilamentSlot({ ...slot, id: 'x' })) {
      left('Filaments', `“${shown}” cannot be used: its material or temperatures are missing or not possible. Colors are matched to filaments instead.`);
      filaments = null;
      break;
    }
    const extruder = sameMap ? Number(mapped[0]![i]) - 1 : -1;
    if (known && known.model.extruders.length > 1 && extruder >= 0 && extruder < known.model.extruders.length) slot.extruder = extruder;
    if (base) filamentBases.push(base);
    const label = `Filament ${i + 1}`, changes: FileValues = {}, mine = changed[i + 1] ?? new Set<string>(), said: string[] = [];
    if (known && base) {
      for (const [key, s] of Object.entries(FILAMENT_SETTINGS)) {
        const v = ofFilament(key, i), was = base[key];
        // A custom filament has its own temperatures in the app, so the file's are always kept beside them.
        if (!v.length || v.every((x) => x === 'nil') || (!slot.custom && sameSetting(v, was))) continue;
        const a = allowedFilamentValue(key, v), most = key.startsWith('nozzle_') ? known.model.nozzleTempMaxC : key.includes('plate') ? known.model.bedTempMaxC : null;
        const text = `${[...new Set(v)].map((x) => clean(x, 20)).join(' / ')}${s.unit && ` ${s.unit}`}`;
        if (!a || (most !== null && a.some((x) => Number(x) > most))) left(`${label}: ${s.label}`, `${text} is not possible on this printer.`);
        else if (was !== undefined && list(was).length !== a.length && a.length > 1) left(`${label}: ${s.label}`, text);
        else {
          changes[key] = a;
          if (!sameSetting(a, was)) said.push(`${s.label} ${text}`);
        }
      }
      for (const key of new Set([...Object.keys(base), ...mine])) {
        // `filament_dev_`: how the AMS dries it.
        if (key in FILAMENT_SETTINGS || key in FILAMENT_CODE_NAMES || NOT_SETTINGS.has(key) || key.startsWith('filament_dev_')) continue;
        const v = ofFilament(key, i);
        if (!v.length || alike(v, base[key])) continue;
        if (mine.has(key)) left(`${label}: ${lower(words(key))}`, short(v));
        else view.quiet.push(`${label}: ${lower(words(key))}`);
      }
    } else for (const key of mine) if (!(key in FILAMENT_CODE_NAMES)) left(`${label}: ${lower(words(key))}`, short(ofFilament(key, i)));
    for (const key of Object.keys(FILAMENT_CODE_NAMES)) filamentCode.push({ i, key, text: ofFilament(key, i).join('\n'), standard: list(base?.[key]).join('\n') });
    filaments.push({ slot, changes });
    view.filaments.push({ hex, text: `${slot.name}${slot.name.toUpperCase().includes(type) ? '' : ` (${type})`}, ${slot.colourName}`, note: [said.length ? `With ${said.join(', ')}.` : '', note].filter(Boolean).join(' ') });
  }
  const slots = filaments?.length ?? 0;
  /** How much is flushed between two filaments: a number for every pair, once for each nozzle. */
  let flush: FoundSettings['flush'] = null;
  const nozzles = known?.model.extruders.length ?? 1, amounts = list(project.get('flush_volumes_matrix')), times = list(project.get('flush_multiplier'));
  const amount = (v: string, most: number) => /^\d{1,6}(\.\d{1,9})?$/.test(v) && Number(v) <= most;
  if (slots > 1 && known && amounts.length) {
    if (amounts.length === slots * slots * nozzles && amounts.every((v) => amount(v, 10000))) flush = { matrix: amounts, ...(times.length === nozzles && times.every((v) => amount(v, 100)) && { multiplier: times }) };
    else left('How much is flushed between two colors', 'The numbers do not fit the filaments, so Bambu Studio works them out.');
  }

  // ---- the print profile
  const processName = known ? [one(project.get('print_settings_id')), parents[0] ?? ''].find((n) => cat.processes.some((p) => p.name === n && p.printerPresets.includes(known.mp.name))) ?? null : null;
  const base = known ? resolvePreset(presets, 'process', processName ?? known.mp.defaultProcess ?? cat.processes.find((p) => p.printerPresets.includes(known.mp.name))!.name) : null;
  /** The value of a setting as this app would write it, or null. */
  const carry = (key: string, v: FileValue): FileValue | null => {
    const s = printSetting(key);
    if (!s || (s.own && !known)) return null;
    const a = allowedValue(key, v);
    if (a === null) return null;
    if (s.kind === 'filament') return Number(one(a)) <= slots ? one(a) : null;
    const was = base?.[key];
    if (Array.isArray(was)) return list(a).length === was.length ? list(a) : null;
    return Array.isArray(a) ? (a.length === 1 ? a[0]! : null) : a;
  };
  const settings: FileValues = {}, standard: string[] = [];
  const shownAbove = new Set(['layer_height', 'initial_layer_print_height', 'wall_loops', 'top_shell_layers', 'bottom_shell_layers', 'sparse_infill_density', 'sparse_infill_pattern', 'enable_support', 'support_type', 'brim_type', 'brim_width', 'print_sequence']);
  for (const [key, s] of Object.entries(PRINT_SETTINGS)) {
    const v = project.get(key);
    if (v === undefined || key === 'extruder' || (s.kind === 'filament' && one(v) === '0')) continue;
    if (s.own && !known) continue;
    const a = carry(key, v);
    if (a === null) { left(s.label, `${short(v)}. ${speedRange(s, v) || 'Charm Studio does not know this value, so the printer\'s standard one is used.'}`); continue; }
    if (s.own && base && sameSetting(a, base[key])) continue;
    settings[key] = a;
    if (told && !changedProcess.has(key) && base && base[key] === undefined) standard.push(key);
    if (!shownAbove.has(key)) (changedProcess.has(key) || (base?.[key] !== undefined ? !sameSetting(a, base[key]) : !told) ? view.more : view.same).push({ label: s.label, text: valueWords(key, a, slots) });
  }
  const others = (mine: ReadonlySet<string>, was: ResolvedPreset | null, prefix: string) => {
    for (const key of new Set([...Object.keys(was ?? {}), ...mine])) {
      const v = project.get(key);
      if (v === undefined || key in PRINT_SETTINGS || key in CODE_NAMES || key.endsWith('_gcode') || NOT_SETTINGS.has(key) || (was && alike(v, was[key]))) continue;
      if (mine.has(key)) left(prefix + (prefix ? lower(words(key)) : words(key)), short(v));
      else view.quiet.push(words(key));
    }
  };
  others(changedProcess, base, '');
  others(changedMachine, machine, 'Printer: ');
  const profiles = [base, machine, ...filamentBases], marked = new Set(changed.flatMap((s) => [...s]));
  for (const key of project.keys())
    if (!(key in PRINT_SETTINGS || key in FILAMENT_SETTINGS || key in CODE_NAMES || key.endsWith('_gcode') || key.endsWith('_notes') || NOT_SETTINGS.has(key) || marked.has(key) || profiles.some((p) => p && key in p))) view.unknown.push(words(key));
  for (const key of ['process_notes', 'printer_notes', 'filament_notes']) if (list(project.get(key)).some((s) => s.trim())) left('Notes', short(project.get(key)!));

  if (settings.layer_height) {
    const first = settings.initial_layer_print_height;
    view.rows.push({ label: 'Layers', text: `${num(one(settings.layer_height))} mm thick${first ? `, the first one ${num(one(first))} mm` : ''}${processName ? ` (${processName.replace(/ @.*$/, '')})` : ''}` });
  }
  if (settings.wall_loops) view.rows.push({ label: 'Walls', text: [count(Number(settings.wall_loops), 'wall'), settings.top_shell_layers && `${one(settings.top_shell_layers)} solid layers on top`, settings.bottom_shell_layers && `${one(settings.bottom_shell_layers)} at the bottom`].filter(Boolean).join(', ') });
  if (settings.sparse_infill_density) view.rows.push({ label: 'Filling', text: [settingValueText('sparse_infill_density', settings.sparse_infill_density), settings.sparse_infill_pattern && settingValueText('sparse_infill_pattern', settings.sparse_infill_pattern)].filter(Boolean).join(', ') });
  if (settings.enable_support) view.rows.push({ label: 'Supports', text: settings.enable_support === '1' ? upper(settingValueText('support_type', settings.support_type ?? 'tree(auto)')) : 'None' });
  if (settings.brim_type) view.rows.push({ label: 'Brim', text: `${upper(settingValueText('brim_type', settings.brim_type))}${settings.brim_width && settings.brim_type !== 'no_brim' ? `, ${num(one(settings.brim_width))} mm wide` : ''}` });

  // ---- plates
  const plates = raw.plates.length ? raw.plates.slice(0, printingDefaults.maxPlates).map((p, k) => clean(one(p.settings.get('plater_name')), 120) || `Plate ${k + 1}`) : ['Plate 1'];
  if (raw.plates.length > plates.length) left('Plates', `The file has ${raw.plates.length}; the first ${plates.length} are used.`);
  if (raw.plates.length) view.rows.push({ label: 'Plates', text: plates.length === 1 ? (/^Plate 1$/.test(plates[0]!) ? '1' : `1: ${plates[0]!}`) : `${plates.length}: ${plates.slice(0, 6).join(', ')}${plates.length > 6 ? '…' : ''}` });
  const order: FoundSettings['order'] = new Map(), plate: PlateValues[] = [];
  const towerX = list(project.get('wipe_tower_x')).flatMap((v) => v.split(',')), towerY = list(project.get('wipe_tower_y')).flatMap((v) => v.split(','));
  const plateValues = (p: SlicerSettings['plates'][number], k: number): PlateValues => {
    const out: PlateValues = { events: [] }, name = plates[k]!, say: string[] = [];
    const numbers = (key: string) => one(p.settings.get(key)).trim().split(/\s+/).filter(Boolean).slice(0, 5000).map(Number);
    const isOrder = (o: readonly number[]) => o.length > 0 && o.length <= slots && new Set(o).size === o.length && o.every((n) => Number.isInteger(n) && n >= 1 && n <= slots);
    const bed = one(p.settings.get('bed_type'));
    if (bed && bed !== 'Default Plate' && bed !== one(project.get('curr_bed_type'))) {
      if (printer && known && PLATE_WORDS.has(bed) && !checkSetup(cat, { ...printer, bedType: PLATE_NAMES[bed] ?? bed }).issues.some((i) => i.code === 'plate-type')) { out.bed = bed; say.push(PLATE_NAMES[bed] ?? bed); }
      else left(`Build plate of ${name}`, `${clean(bed)}. The kind of plate of the whole design is used.`);
    }
    if (/^(1|true)$/.test(one(p.settings.get('spiral_mode'))) && settings.spiral_mode !== '1') { out.vase = true; say.push('printed as a vase'); }
    const x = Number(towerX[k] ?? NaN), y = Number(towerY[k] ?? NaN);
    if (known && Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) < 5000 && Math.abs(y) < 5000) out.tower = [x, y];
    const mode = one(p.settings.get('filament_map_mode')), maps = numbers('filament_maps');
    // Without a list, Bambu Studio has not shared them out yet.
    if (known && NOZZLE_MODES.has(mode) && (maps.length === slots || (!maps.length && mode !== 'Manual')) && maps.every((n) => Number.isInteger(n) && n >= 1 && n <= nozzles)) out.nozzles = { mode, of: maps };
    else if (nozzles > 1 && /^manual|^nozzle/i.test(mode)) left(`Which nozzle prints which filament on ${name}`, 'Bambu Studio chooses it.');
    if (/[1-9]/.test(one(p.settings.get('filament_volume_maps')))) left(`Kind of nozzle for each filament on ${name}`, 'Bambu Studio chooses it.');
    const first = numbers('first_layer_print_sequence');
    if (first.some((n) => n !== 0)) {
      if (isOrder(first)) { out.first = first; say.push(`first layer in the order ${first.map((n) => `filament ${n}`).join(', ')}`); }
      else left(`Order of the filaments on ${name}`, 'It does not fit the filaments, so Bambu Studio chooses it.');
    }
    const other = numbers('other_layers_print_sequence'), blocks = numbers('other_layers_print_sequence_nums')[0] ?? 0;
    if (blocks > 0 && other.length) {
      const size = other.length / blocks, later = Array.from({ length: Math.min(blocks, 200) }, (_, b) => other.slice(b * size, (b + 1) * size)).map(([from, to, ...o]) => ({ from: from!, to: to!, order: o }));
      if (blocks <= 200 && Number.isInteger(size) && later.every((l) => Number.isInteger(l.from) && Number.isInteger(l.to) && l.from >= 2 && l.to >= l.from && l.to < 1e9 && isOrder(l.order))) { out.later = later; say.push('its own order of filaments on the other layers'); }
      else left(`Order of the filaments on ${name}`, 'It does not fit the filaments, so Bambu Studio chooses it.');
    }
    if (say.length) view.parts.push({ label: name, text: say.join(', ') });
    return out;
  };
  raw.plates.slice(0, plates.length).forEach((p, k) => {
    const v = one(p.settings.get('print_sequence'));
    if (v === 'by layer' || v === 'by object') order.set(k, v);
    plate.push(plateValues(p, k));
  });
  raw.plates.slice(0, plates.length).forEach((p, k) => {
    for (const [key, v] of p.settings) if (!ABOUT_A_PLATE.test(key) && one(v).trim()) left(`${words(key)} on ${plates[k]!}`, short(v));
  });
  const inTurn = plates.filter((_, k) => (order.get(k) ?? settings.print_sequence) === 'by object');
  if (inTurn.length) view.rows.push({ label: 'Order', text: `One part after another${inTurn.length < plates.length ? ` on ${inTurn.join(', ')}` : ''}` });

  const area = list(project.get('printable_area')).map((p) => p.split('x').map(Number)).filter((p): p is [number, number] => p.length === 2 && p.every((n) => Number.isFinite(n) && Math.abs(n) < 5000));
  const corners = area.length > 2 ? area : known?.model.bed.area.length ? known.model.bed.area : [[0, 0], [256, 256]];
  const xs = corners.map((p) => p[0]!), ys = corners.map((p) => p[1]!);
  const bed = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs) || 256, d: Math.max(...ys) - Math.min(...ys) || 256 };

  // ---- objects, parts and heights
  const plateOf = new Map<number, number>(), parts = new Map<Shape, PartValues>();
  const at = new Map(raw.plates.slice(0, plates.length).flatMap((p, k) => p.items.map((i) => [`${i.object}/${i.instance}`, k] as const)));
  const place = new Map<string, number>();
  for (const s of file.shapes) if (s.from && !place.has(s.from.object)) place.set(s.from.object, place.size + 1);
  const done = new Set<string>();
  const values = (from: SlicerValues, where: string, scope: 'object' | 'part' | 'height'): FileValues => {
    const out: FileValues = {};
    for (const [key, v] of from) {
      if (scope !== 'height' && ABOUT_A_PART.test(key)) continue;
      const s = printSetting(key), fits = s && (scope === 'object' ? s.scope !== 'print' : s.scope === 'part' || (scope === 'height' && key === 'layer_height'));
      const a = fits ? carry(key, v) : null;
      if (a !== null) out[key] = a;
      else left(where, `${s ? lower(s.label) : lower(words(key))}: ${short(v)}${fits && speedRange(s, v) ? '. ' + speedRange(s, v) : ''}`);
    }
    return out;
  };
  const tell = (where: string, v: FileValues) => { const t = Object.entries(v).map(([k, x]) => say(k, x, slots)); if (t.length) view.parts.push({ label: where, text: t.join(', ') }); };
  const cache = new Map<string, FileValues>(), heights = new Map<string, PartValues['ranges']>();
  let outside = 0, unprinted = 0;
  for (const s of file.shapes) {
    const f = s.from;
    if (!f) continue;
    const o = raw.objects.get(f.object), name = clean(one(o?.settings.get('name'))) || clean(s.name) || `Object ${f.object}`;
    if (!plateOf.has(f.item)) {
      const k = at.get(`${f.object}/${f.copy}`);
      if (k !== undefined) plateOf.set(f.item, k);
      else if (raw.plates.length) { plateOf.set(f.item, -1); outside++; }
      if (!f.printable) unprinted++;
    }
    const part = o?.parts.get(f.part), partName = clean(one(part?.settings.get('name'))) || name;
    if (!done.has(f.object)) {
      done.add(f.object);
      const v = o ? values(o.settings, name, 'object') : {};
      cache.set(f.object, v);
      tell(name, v);
      let from = -Infinity;
      const ok: PartValues['ranges'] = [];
      for (const r of [...(raw.ranges.get(place.get(f.object)!) ?? [])].sort((a, b) => a.minZ - b.minZ)) {
        const where = `${name}, ${num(String(r.minZ))} to ${num(String(r.maxZ))} mm high`;
        if (!(r.maxZ > r.minZ) || r.minZ < from - 1e-6 || r.minZ < 0 || ok.length >= 1000) { left(where, 'These heights do not fit together.'); continue; }
        from = r.maxZ;
        const x = values(r.settings, where, 'height');
        if (x.extruder === '0') delete x.extruder;
        if (!Object.keys(x).length) continue;
        ok.push({ minZ: r.minZ, maxZ: r.maxZ, settings: x });
        tell(where, x);
      }
      heights.set(f.object, ok);
    }
    if (isHelper(s)) {
      if (f.copy) continue;
      const helper = HELPERS[f.kind], label = `Helper shape “${partName}” in ${name}`;
      if (!helper) { left(label, 'It is of a kind this app does not know, so it is opened hidden and not used.'); continue; }
      const inside = part ? values(part.settings, label, 'part') : {}, own = one(part?.settings.get('extruder'));
      if (/^[1-9]\d*$/.test(own) && Number(own) <= slots) inside.extruder = own;
      for (const x of file.shapes) if (x.from!.object === f.object && x.from!.part === f.part) parts.set(x, { settings: {}, partSettings: inside, ranges: [], helper });
      view.parts.push({ label, text: [`It ${HELPS[helper]}`, ...Object.entries(inside).map(([k, v]) => say(k, v, slots))].join(', ') });
      continue;
    }
    const partKey = `${f.object}/${f.part}`, seen = cache.has(partKey);
    const partSettings = seen ? cache.get(partKey)! : part ? values(part.settings, partName === name ? name : `${partName}, a part of ${name}`, 'part') : {};
    if (!seen) { cache.set(partKey, partSettings); tell(partName === name ? name : `${partName}, a part of ${name}`, partSettings); }
    parts.set(s, { settings: cache.get(f.object)!, partSettings, ranges: heights.get(f.object)! });
  }
  if (outside) left('Parts beside the plates', `${count(outside, 'object')}. With the print settings, they stand behind the plates and must be moved onto one to print.`);
  if (unprinted) left('Parts that are not printed', `${count(unprinted, 'object')} turned off for printing. With the print settings, they are opened hidden.`);
  for (const [item, low] of lowest(file.shapes)) if (low.z < -0.005) left(`“${low.name}” stands ${num(String(-low.z))} mm below the plate`, `The slicer cuts that off.${item >= 0 ? ' With the print settings, the whole object stands on the plate here.' : ''}`);

  // ---- what is painted, happens at a height, or is in other files
  const PAINTED: Record<MarkKind, string> = { support: 'where supports go', seam: 'where layers start', fuzzy: 'rough skin', colour: 'colors, finer than the triangles of the shape' };
  const byHand = [...[...file.painted].map((p) => PAINTED[p]), ...(file.finePaint && slots ? [PAINTED.colour] : [])];
  if (byHand.length) view.more.push({ label: 'Painted by hand', text: byHand.join(', ') });
  if (file.finePaint && !slots) left('Colors painted finer than one triangle', 'Each triangle gets the color that most of it has.');
  for (const p of file.damaged) left(`Painted by hand: ${PAINTED[p]}`, 'A part of it cannot be read and is left out.');
  if (file.ownColours && slots) left('Colors stored on the surface', 'With the filaments of the file, each part prints in its own filament, as it does in Bambu Studio.');
  const OTHER = { 'layer-profile': ['Layer heights that follow the shape', 'They are damaged and were not read.'], 'brim-ears': ['Brim ears placed by hand', 'They are damaged, or an older slicer saved them in another way.'], sliced: ['A print that is already sliced', 'It is not read. The design has to be sliced again.'], prusa: ['PrusaSlicer settings', 'Charm Studio reads settings from Bambu Studio and OrcaSlicer only.'] } as const;
  const layers: FoundSettings['layers'] = new Map(), ears: FoundSettings['ears'] = new Map();
  for (const [object, n] of place) {
    const name = clean(one(raw.objects.get(object)?.settings.get('name'))) || `Object ${object}`, l = raw.layers.get(n), e = raw.ears.get(n);
    if (l) { layers.set(object, l); const thick = l.filter((_, i) => i % 2); view.parts.push({ label: name, text: `layer heights that follow the shape, ${num(String(Math.min(...thick)))} to ${num(String(Math.max(...thick)))} mm` }); }
    if (e?.length) { ears.set(object, e); view.parts.push({ label: name, text: `${count(e.length, 'brim ear')} placed by hand` }); }
  }
  for (const o of raw.others) left(...(OTHER[o] as [string, string]));
  for (const p of raw.problems) left('Print settings', p === 'large' ? 'A part of them is too big to be read.' : 'A part of them is damaged and was not read. The shapes are not affected.');

  // ---- code: always shown, never used unless turned on
  const code: FoundSettings['code'] = new Map();
  const codeText = (v: string) => v.replace(/\r\n?/g, '\n').trim();
  const add = (id: string, title: string, key: string, value: FileValue, text: string, filament: number | null, able: boolean) => {
    const tooLong = text.length > MAX_FILE_CODE, canUse = able && !!known && !tooLong;
    const why = key === 'post_process' ? 'This starts programs on the computer that slices the file, so Charm Studio never saves it.'
      : !known ? 'It was written for another printer, so it cannot be turned on.'
      : tooLong ? 'It is too long to be used.'
      : able && id.startsWith('height/') ? 'Whoever made the file wrote it for this height.'
      : able ? 'It differs from the code Charm Studio knows for this printer. That can be another version of the slicer, or a change by whoever made the file.'
      : 'Charm Studio cannot save this kind of code.';
    view.code.push({ id, title, text: tooLong ? `${text.slice(0, MAX_FILE_CODE)}\n…` : text, canUse, why });
    if (canUse) code.set(id, { key, value, filament });
  };
  for (const [key, v] of project) {
    if (!(key.endsWith('_gcode') || key === 'post_process') || key in FILAMENT_CODE_NAMES) continue;
    const text = codeText(list(v).join('\n'));
    if (text && text !== codeText(list(machine?.[key]).join('\n'))) add(key, key === 'post_process' ? 'Programs to run after slicing' : CODE_NAMES[key] ?? words(key), key, v, text, null, key in CODE_NAMES);
  }
  for (const f of filamentCode) {
    const text = codeText(f.text);
    if (text && text !== codeText(f.standard)) add(`${f.key}/${f.i + 1}`, `Filament ${f.i + 1}: ${lower(FILAMENT_CODE_NAMES[f.key]!)}`, f.key, [f.text], text, f.i, filaments !== null);
  }
  const happens = new Map<number, string[]>();
  raw.events.forEach((e, k) => {
    const on = plate[e.plate - 1], name = plates[e.plate - 1] ?? `plate ${e.plate}`, at = `at ${num(String(e.z))} mm`, where = `${at}${plates.length > 1 ? ` on ${name}` : ''}`;
    const say = (t: string) => happens.set(e.plate, [...(happens.get(e.plate) ?? []), t]);
    const event = { z: e.z, filament: e.filament, code: '', id: '' }, ok = !!on && e.z > 0 && e.z < 5000;
    if (e.kind === 'pause' && ok) {
      on.events.push({ ...event, kind: 'pause' });
      say(`a pause ${at}`);
      if (e.message.trim()) left(`Message of the pause ${where}`, short(e.message));
    } else if (e.kind === 'filament' && ok && e.filament >= 1 && e.filament <= slots) {
      on.events.push({ ...event, kind: 'filament' });
      say(`filament ${e.filament} from ${num(String(e.z))} mm`);
    } else if (e.kind === 'code' || e.kind === 'template' || e.kind === 'other') {
      if (!e.code.trim()) return;
      const able = ok && e.kind !== 'other';
      if (k < 50) add(`height/${k}`, `Code ${where}`, '', e.code, codeText(e.code), null, able);
      if (k < 50 && able) on.events.push({ ...event, kind: 'code', code: codeText(e.code), id: `height/${k}` });
      if (k >= 50) left('More code at certain heights', 'Only the first pieces are shown, and the others are left out.');
    } else left(`${e.kind === 'pause' ? 'A pause' : 'A change of filament'} ${where}`, e.kind === 'colour' ? 'It asks to change the spool by hand, which is not saved.' : 'It does not fit the plates or filaments of the file.');
  });
  for (const [p, what] of happens) view.parts.push({ label: plates[p - 1]!, text: what.slice(0, 20).join(', ') + (what.length > 20 ? ` and ${what.length - 20} more` : '') });

  view.usable = Object.keys(settings).length > 0 || !!printer || !!filaments?.length || view.parts.length > 0;
  if (!view.usable && !view.left.length && !view.code.length) return null;
  return { view, printer, machine: known?.mp.name ?? null, process: processName, settings, filaments, plates, order, bed, plateOf, parts, code, standard, plate, flush, layers, ears };
}

/** Lowest point of what each standing object prints, by place in the build list. */
function lowest(shapes: readonly Shape[]): Map<number, { name: string; z: number }> {
  const out = new Map<number, { name: string; z: number }>();
  for (const s of shapes) {
    if (!s.from || isHelper(s)) continue;
    const low = out.get(s.from.item) ?? { name: clean(s.name) || 'An object', z: Infinity };
    for (let i = 2; i < s.positions.length; i += 3) low.z = Math.min(low.z, s.positions[i]! + (s.origin?.[2] ?? 0));
    out.set(s.from.item, low);
  }
  return out;
}

/** Where a slicer puts plate `k` of `n`: rows of about √n plates, a fifth of their size apart. */
export function filePlateOrigin(k: number, n: number, w: number, d: number): [number, number] {
  const cols = Math.ceil(Math.sqrt(n) - 1e-9);
  return [(k % cols) * w * 1.2, 0 - Math.floor(k / cols) * d * 1.2];
}

/**
 * Puts the settings into a project that was just made from the same shapes: printer, filaments, plates, each part on
 * its place, and the values. `source`: the shape as it was read, before any repair. `middle`: the point of the
 * shape its node stands on. `on`: the ids of the code the user turned on.
 */
export function applyFileSettings(project: Project, name: string, found: FoundSettings, made: readonly { shape: Shape; source: Shape; node: MeshNode; middle: readonly number[] }[], on: ReadonlySet<string>, cat: BambuCatalog): void {
  const p = project.printing;
  if (found.printer) p.printer = found.printer;
  if (found.filaments?.length) p.filaments = found.filaments.map((f) => ({ ...f.slot, id: newId('f') }));
  p.plates = found.plates.map((n) => ({ id: newId('pl'), name: n }));
  const slotIds = found.filaments?.length ? p.filaments.map((f) => f.id) : [];
  const named = (values: FileValues): FileValues => Object.fromEntries(Object.entries(values).map(([k, v]) => [k, printSetting(k)?.kind === 'filament' && v !== '0' ? slotIds[Number(v) - 1]! : v]));
  const own: Record<string, FileValues> = {}, code: FileValues = {};
  found.filaments?.forEach((f, i) => { if (Object.keys(f.changes).length) own[slotIds[i]!] = { ...f.changes }; });
  for (const [id, c] of found.code) if (on.has(id) && c.key) {
    if (c.filament === null) code[c.key] = c.value;
    else (own[slotIds[c.filament]!] ??= {})[c.key] = c.value;
  }
  const left = [...new Set([...found.view.left.map((l) => l.label.slice(0, 300)), ...(found.view.code.some((c) => !on.has(c.id) || !found.code.has(c.id)) ? ['The code in the file, which is off'] : [])])].slice(0, 500);
  p.fromFile = {
    name: name.slice(0, 200), use: true, machine: found.machine, process: found.process, settings: named(found.settings),
    ...(Object.keys(own).length && { filaments: own }),
    ...(found.order.size && { order: Object.fromEntries([...found.order].map(([k, v]) => [p.plates[k]!.id, v])) }),
    ...(Object.keys(code).length && { code }),
    ...(found.standard.length && { standard: found.standard }),
    ...(left.length && { left }),
    ...(p.filaments.length && { types: Object.fromEntries(p.filaments.map((f) => [f.id, openedFilament(f)])) }),
    ...(found.flush && slotIds.length && { flush: { filaments: p.filaments.map((f): FileFilament => ({ id: f.id, hex: f.hex, type: f.type })), ...found.flush } }),
  };
  const by = (n: number) => slotIds[n - 1]!, about: Record<string, FilePlate> = {};
  found.plate.forEach(({ events, nozzles, first, later, ...same }, k) => {
    const happens = events.filter((e) => e.kind !== 'code' || on.has(e.id)).map((e) => (e.kind === 'filament' ? { z: e.z, kind: e.kind, filamentId: by(e.filament) } : e.kind === 'code' ? { z: e.z, kind: e.kind, code: e.code } : { z: e.z, kind: e.kind }));
    const mine: FilePlate = {
      ...same,
      ...(slotIds.length && nozzles && { nozzles: { mode: nozzles.mode, of: nozzles.of.slice(0, slotIds.length).map((nozzle, i) => ({ filamentId: slotIds[i]!, nozzle })) } }),
      ...(slotIds.length && first && { first: first.map(by) }),
      ...(slotIds.length && later && { later: later.map((l) => ({ ...l, order: l.order.map(by) })) }),
      ...(happens.length && { events: happens }),
    };
    if (Object.keys(mine).length) about[p.plates[k]!.id] = mine;
  });
  if (Object.keys(about).length) p.fromFile.plates = about;

  const d = modelingDefaults.buildPlate, model = p.printer ? printerById(cat, p.printer.modelId) ?? null : null;
  const { pitchMm } = plateGeometry(model, { width: d.width, depth: d.depth, height: d.width }, printingDefaults.plateGapRatio);
  const low = new Map<number, number>();
  /** Front of everything that stands on no plate. It goes behind the plates as one group, so it never lands on one. */
  let front = Infinity;
  for (const { shape, middle } of made) {
    if (!shape.from) continue;
    if (!isHelper(shape)) low.set(shape.from.item, Math.min(low.get(shape.from.item) ?? Infinity, middle[2]!));
    if (found.plateOf.get(shape.from.item) === -1) for (let i = 1; i < shape.positions.length; i += 3) front = Math.min(front, shape.positions[i]! + (shape.origin?.[1] ?? 0));
  }
  const depth = p.printer ? found.bed.d : d.depth;
  const objects = new Map<number, string>(), numbers = new Map<number, number>(), sources = new Map<string, string>(), whole: Record<string, FileObject> = {}, firstCopy = new Map<string, number>();
  for (const { shape, source, node, middle } of made) {
    const f = shape.from, v = found.parts.get(source);
    if (!f) continue;
    const plate = found.plateOf.get(f.item) ?? 0, k = Math.max(0, plate), [ox, oy] = filePlateOrigin(k, found.plates.length, found.bed.w, found.bed.d);
    node.transform.position = [middle[0]! - ox - found.bed.x - found.bed.w / 2 + k * pitchMm, middle[1]! - oy - found.bed.y - found.bed.d / 2, middle[2]! - (low.get(f.item) ?? middle[2]!)];
    if (plate < 0) node.transform.position[1] = middle[1]! - front + depth / 2 + printingDefaults.arrangeSpacingMm;
    if (!f.printable) node.visible = false;
    const places = slotIds.length ? paintWithSlots(node, f, slotIds, p.filaments) : null;
    if (!v) continue;
    const part = numbers.get(f.item) ?? 0;
    numbers.set(f.item, part + 1);
    if (!objects.has(f.item)) objects.set(f.item, newId('o'));
    const at = middle.map((c, d) => c - (shape.origin?.[d] ?? 0)) as [number, number, number], origin = shape.origin ?? [0, 0, 0];
    let top = 0;
    for (let i = 2; i < shape.positions.length; i += 3) top = Math.max(top, shape.positions[i]! - at[2]);
    const same = `${f.object} ${f.turn}`;
    if (!sources.has(same)) sources.set(same, newId('s'));
    const from = sources.get(same)!;
    if (!whole[from]) {
      const l = found.layers.get(f.object), e = found.ears.get(f.object), [a, b, c, d, g, h, m, n, q] = f.matrix as [number, number, number, number, number, number, number, number, number];
      whole[from] = { parts: 0, ...(l && { layers: l.map((x) => String(Math.round(x * 1e6) / 1e6)).join(';') }), ...(e && { ears: e.map(([x, y, z, r]) => [x * a + y * d + z * m, x * b + y * g + z * n, x * c + y * h + z * q, r]) }) };
    }
    if (f.copy === firstCopy.get(from) || !firstCopy.has(from)) { firstCopy.set(from, f.copy); if (!v.helper) whole[from].parts++; }
    const marks = marksOf(f, places);
    node.filePrint = {
      object: objects.get(f.item)!, part, tallMm: top, aboveMm: Math.max(0, middle[2]! - (low.get(f.item) ?? middle[2]!)),
      ...(Object.keys(v.settings).length && { settings: named(v.settings) }),
      ...(Object.keys(v.partSettings).length && { partSettings: named(v.partSettings) }),
      ...(v.ranges.length && { ranges: v.ranges.map((r) => ({ minZ: r.minZ, maxZ: r.maxZ, settings: named(r.settings) })) }),
      source: from, at, ...(v.helper && { helper: v.helper }), ...(marks && { marks }), ...(f.marksLost && { marksLost: true }),
      ...(plate >= 0 && { plate: { id: p.plates[k]!.id, x: origin[0] - ox - found.bed.x, y: origin[1] - oy - found.bed.y } }),
    };
    if (v.helper) { node.visible = false; continue; }
    const support = fileSupport(found.settings, v.settings);
    if (support !== 'off') node.support = support;
  }
  if (p.filaments.length) for (const { node } of made) if (node.filePrint && !node.filePrint.helper) node.filePrint.types = openedMaterials(project, node);
  const kept = Object.entries(whole).filter(([, o]) => o.layers || o.ears);
  if (kept.length) p.fromFile.objects = Object.fromEntries(kept);
}

/** The filaments of the file for a part and its painted triangles, instead of the ones matched to its colours. Returns the place of each filament of the file in the part's colours, from 1. */
function paintWithSlots(node: MeshNode, f: NonNullable<Shape['from']>, ids: readonly string[], slots: readonly FilamentSlot[]): Map<number, number> | null {
  const valid = (n: number) => (n >= 1 && n <= ids.length ? n : 1), own = valid(f.slot);
  delete node.paint;
  node.filamentId = ids[own - 1]!;
  const fine = f.marks?.colour;
  if (!f.slots && !fine) return null;
  const all = new Set<number>([own, ...(f.slots ?? [])]);
  for (const mark of new Set(fine?.values())) for (const n of paintStates(mark, MOST_MARKS.colour) ?? []) all.add(n);
  const used = [...all].filter((n) => n && valid(n) === n);
  const digit = new Map(used.map((n, i) => [n, '0123456789abcdef'.charCodeAt(i)]));
  if (used.length < 2 || used.length > 16) return null;
  const of = f.slots ? Uint8Array.from(f.slots, (n) => digit.get(n) ?? digit.get(own)!) : new Uint8Array(triangles(node).indices.length / 3).fill(digit.get(own)!);
  node.paint = { of: new TextDecoder().decode(of), colours: used.map((n) => ({ hex: slots[n - 1]!.hex, filamentId: ids[n - 1]! })) };
  return new Map(used.map((n, i) => [n, i + 1]));
}

/** The painted places of a part, for the project. Colours get the numbers of the part's own list, so they follow when a filament is changed. */
function marksOf(f: NonNullable<Shape['from']>, places: ReadonlyMap<number, number> | null): PaintedMarks | null {
  const out: PaintedMarks = {};
  for (const [kind, marks] of Object.entries(f.marks ?? {}) as [MarkKind, Marks][]) {
    if (!marks.size || (kind === 'colour' && !places)) continue;
    // A filament the file does not have prints as the part's own.
    const to = Array.from({ length: MOST_MARKS.colour + 1 }, (_, n) => places?.get(n) ?? 0), known = new Map<string, string>();
    const renumbered = (m: string) => { let r = known.get(m); if (r === undefined) known.set(m, r = renumberPaint(m, to)); return r; };
    out[kind] = packMarks(kind === 'colour' ? new Map([...marks].map(([t, m]) => [t, renumbered(m)])) : marks);
  }
  if (!Object.keys(out).length) return null;
  return f.mirrored ? { ...out, mirrored: true } : out;
}
