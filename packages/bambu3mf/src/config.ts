/**
 * The project configuration (Metadata/project_settings.config) Bambu Studio expects: the resolved
 * printer and process presets, one value per filament for every filament setting, and the keys
 * that say which presets were used and what was changed. Merging rules follow what Bambu Studio
 * 02.09 itself writes for the same presets (checked key by key with tools/bambu/check-export.ts).
 */
import { plateInFile } from '@charm-studio/catalog';
import type { Config, ConfigValue } from './writer';

export type Preset = Record<string, ConfigValue>;

/** Keys that describe a preset file rather than a print setting. */
const META = new Set([
  'name', 'inherits', 'include', 'from', 'instantiation', 'type', 'setting_id', 'filament_id', 'description', 'version',
  'compatible_printers', 'compatible_printers_condition', 'compatible_prints', 'compatible_prints_condition', 'renamed_from',
]);

export interface FilamentInput {
  /** Resolved preset (a Bambu product preset, or the generic preset a custom filament is based on). */
  preset: Preset;
  presetName: string;
  /** Bambu filament id of the preset (e.g. "GFA00"), "" if none. */
  filamentId: string;
  colour: string;
  /** Extruder (1-based) this filament prints with. */
  extruder: number;
  /** Changes to the preset (custom filaments); listed as differences from the system preset. */
  overrides: Config;
}

export interface ProjectConfigInput {
  machine: Preset;
  machineName: string;
  process: Preset;
  processName: string;
  /** Project-wide changes to the process preset. */
  processOverrides: Config;
  filaments: FilamentInput[];
  bedType: string;
  bambuVersion: string;
}

/**
 * Filament settings that hold one value per extruder variant (Bambu Studio 02.09,
 * `filament_options_with_variant` in PrintConfig.cpp).
 */
export const FILAMENT_VARIANT_KEYS: ReadonlySet<string> = new Set([
  'filament_flow_ratio', 'filament_max_volumetric_speed', 'filament_ramming_volumetric_speed', 'filament_pre_cooling_temperature',
  'filament_ramming_travel_time', 'filament_ramming_volumetric_speed_nc', 'filament_pre_cooling_temperature_nc', 'filament_ramming_travel_time_nc',
  'filament_extruder_variant', 'filament_retraction_length', 'filament_retract_length_nc', 'filament_retract_length_toolchange',
  'filament_retract_restart_extra_toolchange', 'filament_z_hop', 'filament_z_hop_types', 'filament_retract_restart_extra', 'filament_retraction_speed',
  'filament_deretraction_speed', 'filament_retraction_minimum_travel', 'filament_retract_when_changing_layer', 'filament_wipe', 'filament_wipe_distance',
  'filament_retract_before_wipe', 'filament_long_retractions_when_cut', 'filament_retraction_distances_when_cut', 'long_retractions_when_ec',
  'retraction_distances_when_ec', 'nozzle_temperature_initial_layer', 'nozzle_temperature', 'filament_flush_volumetric_speed', 'filament_flush_temp',
  'filament_flush_temp_fast', 'filament_enable_overhang_speed', 'filament_bridge_speed', 'filament_overhang_1_4_speed', 'filament_overhang_2_4_speed',
  'filament_overhang_3_4_speed', 'filament_overhang_4_4_speed', 'filament_overhang_totally_speed', 'override_process_overhang_speed',
  'volumetric_speed_coefficients', 'filament_adaptive_volumetric_speed', 'filament_preheat_temperature_delta', 'filament_cooling_before_tower',
  'slow_down_min_speed',
]);

const list = (v: ConfigValue | undefined): string[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

/**
 * Filament presets for multi-extruder printers hold one row per extruder variant ("Direct Drive
 * Standard", "Bowden High Flow", ...) for some settings. Bambu Studio keeps every row of those
 * settings, filament after filament, with `filament_extruder_variant` naming each row and
 * `filament_self_index` saying which filament (1-based) it belongs to; every other filament
 * setting has one value per filament.
 */
function filamentValues(f: FilamentInput, k: string): string[] {
  const variants = list(f.preset.filament_extruder_variant);
  const vals = list(f.overrides[k] ?? f.preset[k]);
  if (k === 'filament_extruder_variant') return variants.length ? variants : ['Direct Drive Standard'];
  // A preset without this setting adds nothing: Bambu Studio's built-in default for such settings
  // is an empty list, so its own merge writes the other filaments' values only (seen with
  // pre_start_fan_time, which Generic PLA leaves out).
  if (vals.length === 0) return [];
  if (variants.length > 1 && FILAMENT_VARIANT_KEYS.has(k)) return vals.length === variants.length ? vals : variants.map(() => vals[0]!);
  return [vals[0]!];
}

export function projectConfig(p: ProjectConfigInput): Config {
  if (p.filaments.length === 0) throw new Error('A Bambu project needs at least one filament.');
  const cfg: Config = {};
  for (const src of [p.machine, p.process]) for (const [k, v] of Object.entries(src)) if (!META.has(k)) cfg[k] = v;
  Object.assign(cfg, p.processOverrides);

  const keys = new Set<string>();
  for (const f of p.filaments) for (const k of Object.keys(f.preset)) if (!META.has(k)) keys.add(k);
  for (const f of p.filaments) for (const k of Object.keys(f.overrides)) keys.add(k);
  for (const k of keys) {
    cfg[k] = p.filaments.flatMap((f) => filamentValues(f, k));
  }

  const n = p.filaments.length;
  cfg.printer_settings_id = p.machineName;
  cfg.print_settings_id = p.processName;
  cfg.filament_settings_id = p.filaments.map((f) => f.presetName);
  cfg.filament_ids = p.filaments.map((f) => f.filamentId);
  cfg.filament_colour = p.filaments.map((f) => f.colour);
  cfg.filament_self_index = p.filaments.flatMap((f, i) => filamentValues(f, 'filament_extruder_variant').map(() => String(i + 1)));
  cfg.filament_map = p.filaments.map((f) => String(f.extruder));
  cfg.curr_bed_type = plateInFile(p.bedType);
  // Which settings differ from the system presets: process, each filament, printer.
  cfg.inherits_group = Array.from({ length: n + 2 }, () => '');
  cfg.different_settings_to_system = [Object.keys(p.processOverrides).sort().join(';'), ...p.filaments.map((f) => Object.keys(f.overrides).sort().join(';')), ''];
  cfg.name = 'project_settings';
  cfg.from = 'project';
  cfg.version = p.bambuVersion;
  return cfg;
}
