import { newId } from '@charm-studio/core';
import { printingDefaults, printOptDefaults } from '@charm-studio/defaults';

/** One installed nozzle (one per extruder). */
export interface NozzleSetup {
  diameterMm: number;
  /** Nozzle material id as Bambu Studio names it: stainless_steel, hardened_steel, tungsten_carbide, brass. */
  material: string;
  /** Nozzle flow variant: "Standard", "High Flow", … */
  flow: string;
}

/**
 * The printer a project is for. A copy of the user's saved configuration, so a project opens the
 * same everywhere; catalog details are looked up by model id.
 */
export interface PrinterSetup {
  /** Bambu model id, e.g. "N2S" (A1) or "N6" (X2D). */
  modelId: string;
  modelName: string;
  /** One entry per extruder, in Bambu Studio's extruder order. */
  nozzles: NozzleSetup[];
  /** Build plate type, e.g. "Textured PEI Plate". */
  bedType: string;
}

/** Properties of a filament that is not in the Bambu catalog (third-party or custom). */
export interface CustomFilament {
  densityGcm3: number;
  nozzleTempC: { min: number; max: number };
  bedTempC: number;
  maxVolumetricSpeedMm3S: number;
}

/** A filament loaded for this project (a Bambu Studio filament slot). */
export interface FilamentSlot {
  id: string;
  vendor: string;
  /** Product name, e.g. "Bambu PLA Basic" or a custom name. */
  name: string;
  /** Material family, e.g. "PLA", "PETG". */
  type: string;
  /** Bambu filament id (e.g. "GFA00"); null for custom filaments. */
  productId: string | null;
  colourName: string;
  /** Bambu colour code (e.g. "10100"); null for custom colours. */
  colourCode: string | null;
  /** sRGB hex used in the viewport (first colour of gradient spools). */
  hex: string;
  /** Present for custom filaments only. */
  custom: CustomFilament | null;
  /** Extruder: 'auto' lets the slicer choose; otherwise the extruder index. */
  extruder: 'auto' | number;
}

export interface Plate {
  id: string;
  name: string;
}

/** Print optimisation strategy (spec §15, §16.2). */
export type StrategyKind = 'max-speed' | 'balanced' | 'max-detail' | 'intelligent' | 'custom';
export const STRATEGY_KINDS: readonly StrategyKind[] = ['intelligent', 'balanced', 'max-speed', 'max-detail', 'custom'];

export interface CustomStrategy {
  structuralLayerMm: number;
  precisionLayerMm: number;
}

export interface OptimisationSettings {
  strategy: StrategyKind;
  /** Layer heights for the Custom strategy; kept when another strategy is chosen. */
  custom: CustomStrategy | null;
}

/** A slicer setting as Bambu Studio writes it: text, or one text for each kind of nozzle. */
export type FileValue = string | string[];
export type FileValues = Record<string, FileValue>;

/**
 * Print settings taken from a Bambu Studio or OrcaSlicer file because the user chose to use them (schema 27, W-26d).
 * Parts carry what is theirs alone (`FilePartSettings`). Only the settings in `PRINT_SETTINGS` (packages/printopt)
 * are ever written to a file; a filament is named by the id of its slot.
 */
export interface FilePrintSettings {
  /** Name of the file they came from. */
  name: string;
  /** Off: kept, but the project prints with its own strategy. */
  use: boolean;
  /** Bambu Studio printer preset they were made for; null when it is not in the catalog. */
  machine: string | null;
  /** Bambu Studio print profile they start from; null when it is not in the catalog. */
  process: string | null;
  settings: FileValues;
  /** What the file changes in a filament, by slot id. */
  filaments?: Record<string, FileValues>;
  /** Plates, by id, that do not follow the project's own order ("by layer" or "by object"). */
  order?: Record<string, 'by layer' | 'by object'>;
  /** Code and scripts the user turned on after seeing them. Absent: none. */
  code?: FileValues;
}

/** What a file says about one part only (schema 27). Used while `printing.fromFile` is. */
export interface FilePartSettings {
  /** Parts with the same value were one object in the file and are saved as one again. */
  object: string;
  /** Place of the part in that object, from 0. */
  part: number;
  /** Height the part had when it was opened, mm; settings for a height range hold only while it has not changed. */
  tallMm: number;
  /** How far the part stood above the bottom of the object, mm. */
  aboveMm: number;
  /** For the whole object. */
  settings?: FileValues;
  /** For this part of it. */
  partSettings?: FileValues;
  /** For a range of heights, measured from the bottom of the object, mm. */
  ranges?: { minZ: number; maxZ: number; settings: FileValues }[];
}

/** Printing setup of a project: kept apart from geometry settings (AGENTS rule 6). */
export interface PrintingSettings {
  printer: PrinterSetup | null;
  filaments: FilamentSlot[];
  /** Plates in order; at least one. Parts belong to the plate their footprint centre lies on. */
  plates: Plate[];
  optimisation: OptimisationSettings;
  /** Stamps and cutters are laid out on plates of their own, and saved as two files (schema 17, together.ts). */
  apart?: boolean;
  /** Print settings from an opened file (schema 27). Absent: none. */
  fromFile?: FilePrintSettings;
}

export function defaultOptimisation(): OptimisationSettings {
  return { strategy: printOptDefaults.strategy, custom: null };
}

export function defaultPrintingSettings(): PrintingSettings {
  return { printer: null, filaments: [], plates: [{ id: newId('pl'), name: 'Plate 1' }], optimisation: defaultOptimisation() };
}

export function validateOptimisation(o: unknown): string | null {
  if (!o || typeof o !== 'object') return 'Optimisation: invalid';
  const v = o as OptimisationSettings;
  if (!STRATEGY_KINDS.includes(v.strategy)) return 'Optimisation: unknown strategy';
  if (v.custom !== null) {
    if (!v.custom || typeof v.custom !== 'object') return 'Optimisation: invalid custom strategy';
    for (const h of [v.custom.structuralLayerMm, v.custom.precisionLayerMm]) if (!finite(h) || h <= 0 || h > 2) return 'Optimisation: invalid layer height';
  }
  if (v.strategy === 'custom' && v.custom === null) return 'Optimisation: the custom strategy needs layer heights';
  return null;
}

const HEX = /^#[0-9a-fA-F]{6}$/;
const finite = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const text = (x: unknown, max = 200): x is string => typeof x === 'string' && x.length <= max;

export function validatePrinterSetup(s: unknown): string | null {
  if (!s || typeof s !== 'object') return 'Printer: invalid';
  const p = s as PrinterSetup;
  if (!text(p.modelId, 40) || !p.modelId || !text(p.modelName)) return 'Printer: invalid model';
  if (!text(p.bedType, 80)) return 'Printer: invalid plate type';
  if (!Array.isArray(p.nozzles) || p.nozzles.length < 1 || p.nozzles.length > 8) return 'Printer: invalid nozzle list';
  for (const n of p.nozzles) {
    if (!n || !finite(n.diameterMm) || n.diameterMm <= 0 || n.diameterMm > 2) return 'Printer: invalid nozzle diameter';
    if (!text(n.material, 40) || !text(n.flow, 40)) return 'Printer: invalid nozzle';
  }
  return null;
}

export function validateCustomFilament(c: unknown): string | null {
  if (!c || typeof c !== 'object') return 'Custom filament: invalid';
  const f = c as CustomFilament;
  if (!finite(f.densityGcm3) || f.densityGcm3 < 0.5 || f.densityGcm3 > 5) return 'Density must be between 0.5 and 5 g/cm³';
  if (!f.nozzleTempC || !finite(f.nozzleTempC.min) || !finite(f.nozzleTempC.max)) return 'Nozzle temperature is invalid';
  if (f.nozzleTempC.min < 150 || f.nozzleTempC.max > 450 || f.nozzleTempC.min > f.nozzleTempC.max) return 'Nozzle temperatures must be 150–450 °C, lowest first';
  if (!finite(f.bedTempC) || f.bedTempC < 0 || f.bedTempC > 150) return 'Bed temperature must be 0–150 °C';
  if (!finite(f.maxVolumetricSpeedMm3S) || f.maxVolumetricSpeedMm3S <= 0 || f.maxVolumetricSpeedMm3S > 100) return 'Maximum flow must be above 0 and at most 100 mm³/s';
  return null;
}

export function validateFilamentSlot(s: unknown): string | null {
  if (!s || typeof s !== 'object') return 'Filament: invalid';
  const f = s as FilamentSlot;
  if (!text(f.id, 64) || !f.id) return 'Filament: invalid id';
  if (!text(f.vendor) || !text(f.name) || !f.name.trim() || !text(f.type, 40) || !f.type) return 'Filament: name and type are required';
  if (f.productId !== null && !text(f.productId, 40)) return 'Filament: invalid product';
  if (!text(f.colourName) || (f.colourCode !== null && !text(f.colourCode, 40))) return 'Filament: invalid colour';
  if (typeof f.hex !== 'string' || !HEX.test(f.hex)) return 'Filament: colour must be #RRGGBB';
  if (f.custom !== null) {
    const e = validateCustomFilament(f.custom);
    if (e) return e;
  } else if (f.productId === null) return 'Filament: a custom filament needs its properties';
  if (f.extruder !== 'auto' && !(Number.isInteger(f.extruder) && f.extruder >= 0 && f.extruder < 8)) return 'Filament: invalid extruder';
  return null;
}

/** G-code of the printer or a filament, or programs the slicer starts. */
export const isCodeKey = (key: string): boolean => key.endsWith('_gcode') || key === 'post_process';
export const hasFileCode = (f: FilePrintSettings): boolean =>
  Object.keys(f.code ?? {}).length > 0 || Object.values(f.filaments ?? {}).some((v) => Object.keys(v).some(isCodeKey));

/** Longest code of a file's own that a project keeps, characters. */
export const MAX_FILE_CODE = 200_000;
const SETTING_KEY = /^[a-z][a-z0-9_]{0,79}$/;
const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const fileValues = (v: unknown, max = 200): boolean =>
  isRecord(v) && Object.keys(v).length <= 500 && Object.entries(v).every(([k, x]) => SETTING_KEY.test(k) && (Array.isArray(x) ? x.length <= 64 && x.every((y) => text(y, max)) : text(x, max)));

export function validateFilePart(s: unknown): string | null {
  const bad = 'Settings from a file: invalid part';
  if (!isRecord(s) || !text(s.object, 64) || !s.object || !Number.isInteger(s.part) || (s.part as number) < 0 || !finite(s.tallMm) || s.tallMm < 0 || !finite(s.aboveMm) || s.aboveMm < 0) return bad;
  for (const v of [s.settings, s.partSettings]) if (v !== undefined && !fileValues(v)) return bad;
  if (s.ranges === undefined) return null;
  if (!Array.isArray(s.ranges) || s.ranges.length > 1000) return bad;
  return s.ranges.every((r: unknown) => isRecord(r) && finite(r.minZ) && finite(r.maxZ) && r.maxZ > r.minZ && fileValues(r.settings)) ? null : bad;
}

function validateFromFile(s: unknown): string | null {
  const bad = 'Settings from a file: invalid';
  if (!isRecord(s) || !text(s.name, 260) || typeof s.use !== 'boolean') return bad;
  for (const n of [s.machine, s.process]) if (n !== null && !text(n)) return bad;
  if (!fileValues(s.settings) || (s.code !== undefined && !fileValues(s.code, MAX_FILE_CODE))) return bad;
  if (s.filaments !== undefined && !(isRecord(s.filaments) && Object.keys(s.filaments).length <= 64 && Object.values(s.filaments).every((v) => fileValues(v, MAX_FILE_CODE)))) return bad;
  if (s.order !== undefined && !(isRecord(s.order) && Object.values(s.order).every((v) => v === 'by layer' || v === 'by object'))) return bad;
  return null;
}

export function validatePrintingSettings(s: unknown): string | null {
  if (!s || typeof s !== 'object') return 'Printing settings: invalid';
  const p = s as PrintingSettings;
  if (p.printer !== null) {
    const e = validatePrinterSetup(p.printer);
    if (e) return e;
  }
  if (!Array.isArray(p.filaments) || p.filaments.length > printingDefaults.maxFilaments) return 'Printing settings: invalid filament list';
  const ids = new Set<string>();
  for (const f of p.filaments) {
    const e = validateFilamentSlot(f);
    if (e) return e;
    if (ids.has(f.id)) return 'Filament: duplicate id';
    ids.add(f.id);
  }
  if (!Array.isArray(p.plates) || p.plates.length < 1 || p.plates.length > printingDefaults.maxPlates) return 'Printing settings: invalid plate list';
  for (const pl of p.plates) if (!pl || !text(pl.id, 64) || !pl.id || !text(pl.name, 120)) return 'Plate: invalid';
  if (p.apart !== undefined && typeof p.apart !== 'boolean') return 'Printing settings: invalid layout';
  if (p.fromFile !== undefined) {
    const e = validateFromFile(p.fromFile);
    if (e) return e;
  }
  return validateOptimisation(p.optimisation);
}
