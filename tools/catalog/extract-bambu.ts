/**
 * Builds packages/catalog/data/bambu.json and bambu-presets.json from Bambu Studio's system profiles:
 * the `resources` folder of an installed Bambu Studio, or of a checkout of github.com/bambulab/BambuStudio.
 *
 *   node --import tsx tools/catalog/extract-bambu.ts ["C:/Program Files/Bambu Studio/resources"]
 *
 * Everything in the output is read from Bambu Studio's own files (official, versioned with the
 * app), except the few hand-recorded facts in NOZZLE_MATERIALS, each with its source. Bambu Studio
 * is AGPL-3.0; this keeps only factual values (dimensions, limits, temperatures, colour codes) and
 * English names, with the profile version, so a newer Bambu Studio can refresh the catalog. Run
 * extract-vendors.ts afterwards: its settings rest on these presets.
 */
import { writeFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { num, readJson, resolver, str, type Profiles, type Raw } from './profiles';
import type {
  BambuCatalog,
  ProcessPreset,
  FilamentBase,
  FilamentColour,
  FilamentPreset,
  FilamentProduct,
  MachinePreset,
  PrinterExtruder,
  PrinterModel,
} from '../../packages/catalog/src/types';

const res = resolve(process.argv[2] ?? 'C:/Program Files/Bambu Studio/resources');
const bbl = join(res, 'profiles', 'BBL');

/** Stock and optional nozzle materials, recorded by hand (Bambu Studio's profiles do not list them). */
const NOZZLE_MATERIALS: Record<string, { materials: string[]; source: string }> = {
  'Bambu Lab A1': {
    materials: ['stainless_steel', 'hardened_steel'],
    source: 'Bambu Lab A1 spec sheet (stainless steel, 0.4 included, 0.2/0.6/0.8 optional); Bambu store A1 hotends (hardened steel 0.4)',
  },
  'Bambu Lab X2D': {
    materials: ['hardened_steel'],
    source: 'Bambu Lab X2D launch material and reviews: ships with two 0.4 mm hardened steel nozzles',
  },
};

const nums = (v: unknown): number[] => (Array.isArray(v) ? v : typeof v === 'string' ? v.split(';') : []).map((x) => Number.parseFloat(String(x))).filter(Number.isFinite);
const points = (v: unknown): [number, number][] =>
  (Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : [])
    .flatMap((p) => String(p).split(','))
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => p.split('x').map(Number) as [number, number]);

// ---------- Printers
const machines = resolver(join(bbl, 'machine'));
const vendor = readJson(join(bbl.replace(/BBL$/, ''), 'BBL.json'));
const multiNozzle = readJson(join(res, 'info', 'multi_nozzle_rules.json')) as { printer_models: Record<string, unknown> };
const blacklist = readJson(join(res, 'printers', 'filaments_blacklist.json')) as { blacklist: Raw[] };

const printers: PrinterModel[] = [];
for (const { name } of vendor.machine_model_list as { name: string }[]) {
  const model = machines.raw.get(name);
  if (!model) continue;
  const modelId = String(model.model_id);
  const infoPath = join(res, 'printers', `${modelId}.json`);
  const info = existsSync(infoPath) ? (readJson(infoPath) as { '00.00.00.00': { print?: Raw; printer_is_enclosed?: boolean; use_ams_type?: string; tool_head_display_names?: Record<string, { nozzle?: string[] }> } })['00.00.00.00'] : null;
  const presetNames = machines.names.filter((n) => {
    const d = machines.raw.get(n)!;
    return d.instantiation === 'true' && machines.resolve(n).printer_model === name;
  });
  if (presetNames.length === 0) continue;
  const presets: MachinePreset[] = presetNames
    .map((n) => {
      const d = machines.resolve(n);
      return {
        name: n,
        settingId: String(d.setting_id ?? ''),
        nozzleMm: num(d.printer_variant) ?? num(d.nozzle_diameter)!,
        extruderNozzlesMm: nums(d.nozzle_diameter),
        layerHeightMm: { min: num(d.min_layer_height)!, max: num(d.max_layer_height)! },
        maxSpeedMmS: { x: num(d.machine_max_speed_x)!, y: num(d.machine_max_speed_y)!, z: num(d.machine_max_speed_z)!, e: num(d.machine_max_speed_e)! },
        maxAccelMmS2: {
          x: num(d.machine_max_acceleration_x)!,
          y: num(d.machine_max_acceleration_y)!,
          z: num(d.machine_max_acceleration_z)!,
          extruding: num(d.machine_max_acceleration_extruding)!,
          travel: num(d.machine_max_acceleration_travel)!,
        },
        defaultProcess: str(d.default_print_profile),
        defaultFilament: str(d.default_filament_profile),
      };
    })
    .sort((a, b) => a.nozzleMm - b.nozzleMm);
  const ref = machines.resolve(presets.find((p) => p.nozzleMm === 0.4)?.name ?? presets[0]!.name);
  const types = (ref.extruder_type as string[] | undefined) ?? ['Direct Drive'];
  const physical = (ref.physical_extruder_map as string[] | undefined)?.map(Number) ?? types.map((_, i) => i);
  const areas = (ref.extruder_printable_area as string[] | undefined) ?? [];
  const heights = nums(ref.extruder_printable_height);
  const bed = points(ref.printable_area);
  const extruders: PrinterExtruder[] = types.map((t, i) => {
    const disp = info?.tool_head_display_names?.[String(physical[i])]?.nozzle?.[0] ?? null;
    return {
      index: i,
      name: types.length > 1 ? (disp?.replace(/ Nozzle$/, '') ?? `Extruder ${i + 1}`) : null,
      drive: t,
      variants: String((ref.extruder_variant_list as string[] | undefined)?.[i] ?? `${t} Standard`)
        .split(',')
        .map((v) => v.replace(`${t} `, '')),
      printableArea: areas[i] ? points(areas[i]) : bed,
      printableHeightMm: heights[i] ?? num(ref.printable_height)!,
    };
  });
  const print = info?.print;
  // One extruder that takes several tools, each of which counts as a nozzle of its own.
  const tools = types.length === 1 && String(ref.handle_hotend_as_extruder) === '1' ? nums(ref.extruder_max_nozzle_count)[0] ?? 1 : 1, kinds = Array.isArray(ref.default_nozzle_volume_type) ? (ref.default_nozzle_volume_type as string[]) : [];
  printers.push({
    id: modelId,
    name,
    structure: String(ref.printer_structure ?? ''),
    enclosed: info?.printer_is_enclosed ?? null,
    nozzleDiametersMm: [...new Set(presets.map((p) => p.nozzleMm))],
    nozzleMaterials: NOZZLE_MATERIALS[name]?.materials ?? null,
    nozzleMaterialsSource: NOZZLE_MATERIALS[name]?.source ?? null,
    bed: { area: bed, heightMm: num(ref.printable_height)!, excluded: points(ref.bed_exclude_area).length ? [points(ref.bed_exclude_area)] : [] },
    bedTypes: { default: String(model.default_bed_type ?? ''), unsupported: String(model.not_support_bed_type ?? '').split(';').filter(Boolean) },
    extruders,
    ...(tools > 1 && { tools: { count: tools, flexibleOnly: kinds.flatMap((k, i) => (/^TPU/.test(k) ? [i + 1] : [])), /* docs/H3C_FACTS.md */ ...(kinds.some((k) => /^TPU/.test(k)) && { flexibleMm: 2.85 }) } }),
    nozzleTempMaxC: Array.isArray(print?.nozzle_temp_range) ? (print!.nozzle_temp_range as number[])[1]! : null,
    bedTempMaxC: Array.isArray(print?.bed_temp_range) ? (print!.bed_temp_range as number[])[1]! : null,
    amsType: info?.use_ams_type === 'f1' ? 'AMS lite' : info?.use_ams_type ? 'AMS' : null,
    mixedNozzleDiameters: name in multiNozzle.printer_models,
    presets,
  });
}

// ---------- Filaments: every Bambu Lab material (support materials are marked)
const filaments = resolver(join(bbl, 'filament'));
const colourData = readJson(join(bbl, 'filament', 'filaments_color_codes.json')) as {
  data: { fila_id: string; fila_color_code: string; fila_color_type: string; fila_color_name: { en: string }; fila_color: string[] }[];
};
const KIND: Record<string, FilamentColour['kind']> = { 单色: 'single', 渐变色: 'gradient', 多拼色: 'multicolour' };
const FINISHES = ['Matte', 'Silk', 'Translucent', 'Glow', 'Galaxy', 'Sparkle', 'Marble', 'Metal', 'Wood', 'Aero'];
const machineNames = new Set(printers.flatMap((p) => p.presets.map((q) => q.name)));
/** Temperature of each plate type; null where Bambu Studio sets 0, which means "do not use this plate". */
const plates = (d: Raw) => ({
  coolPlate: num(d.cool_plate_temp) || null,
  engineeringPlate: num(d.eng_plate_temp) || null,
  smoothPei: num(d.hot_plate_temp) || null,
  texturedPei: num(d.textured_plate_temp) || null,
});
function filamentPreset(n: string): FilamentPreset | null {
  const d = filaments.resolve(n);
  const printerPresets = ((d.compatible_printers as string[] | undefined) ?? []).filter((m) => machineNames.has(m));
  if (printerPresets.length === 0) return null;
  return {
    name: n,
    settingId: String(d.setting_id ?? ''),
    printerPresets,
    nozzleTempC: num(d.nozzle_temperature)!,
    maxVolumetricSpeedMm3S: num(d.filament_max_volumetric_speed)!,
    bedTempC: plates(d),
  };
}
/** Preset family: the name without its printer, e.g. "Generic PLA @BBL A1" is "Generic PLA". */
const familyOf = (n: string) => n.replace(/ @.*$/, '');
const products = new Map<string, FilamentProduct>();
/** Families that are not Bambu Lab's own: Bambu Studio's generics and the vendor presets it ships. */
const bases = new Map<string, FilamentBase>();
for (const n of [...filaments.names].sort((a, b) => a.localeCompare(b))) {
  if (filaments.raw.get(n)!.instantiation !== 'true') continue;
  const preset = filamentPreset(n);
  if (!preset) continue;
  const d = filaments.resolve(n);
  const type = str(d.filament_type) ?? '';
  const family = familyOf(n);
  const range = { min: num(d.nozzle_temperature_range_low)!, max: num(d.nozzle_temperature_range_high)! };
  if (!n.startsWith('Bambu ')) {
    let b = bases.get(family);
    if (!b) {
      b = {
        family,
        vendor: str(d.filament_vendor) ?? '',
        type,
        diameterMm: num(d.filament_diameter) ?? 1.75,
        densityGcm3: num(d.filament_density)!,
        nozzleTempC: range,
        softeningTempC: num(d.temperature_vitrification),
        minNozzleHrc: num(d.required_nozzle_HRC) ?? 0,
        presets: [],
      };
      bases.set(family, b);
    }
    b.presets.push(preset);
    continue;
  }
  const id = String(d.filament_id);
  let p = products.get(id);
  if (!p) {
    const finish = FINISHES.find((f) => family.includes(f)) ?? (family.includes('-CF') ? 'Carbon fibre (matte)' : family.includes('-GF') ? 'Glass fibre (matte)' : 'Standard');
    p = {
      id,
      name: family,
      vendor: str(d.filament_vendor) ?? 'Bambu Lab',
      type,
      densityGcm3: num(d.filament_density)!,
      diameterMm: num(d.filament_diameter) ?? 1.75,
      nozzleTempC: range,
      bedTempC: plates(d),
      softeningTempC: num(d.temperature_vitrification),
      cooling: { fanMinPct: num(d.fan_min_speed)!, fanMaxPct: num(d.fan_max_speed)!, noFanFirstLayers: num(d.close_fan_the_first_x_layers) ?? 0, overhangFanPct: num(d.overhang_fan_speed) },
      drying: {
        tempC: num(d.filament_dev_ams_drying_temperature) ?? null,
        hours: num(d.filament_dev_ams_drying_time) ?? null,
      },
      minNozzleHrc: num(d.required_nozzle_HRC) ?? 0,
      finish,
      ...(str(d.filament_is_support) === '1' ? { support: true } : {}),
      colours: [],
      presets: [],
    };
    products.set(id, p);
  }
  p.presets.push(preset);
}
for (const p of products.values()) {
  p.presets.sort((a, b) => a.name.localeCompare(b.name));
  p.colours = colourData.data
    .filter((c) => c.fila_id === p.id)
    .map((c) => ({ code: c.fila_color_code, name: c.fila_color_name.en, hex: c.fila_color.map((h) => h.slice(0, 7).toUpperCase()), kind: KIND[c.fila_color_type] ?? 'single' }));
}

// AMS: Bambu Studio's blacklist names the filament types the AMS cannot feed.
const amsBlocked = blacklist.blacklist.filter((b) => b.action === 'prohibition' && b.slot === 'ams' && typeof b.type === 'string').map((b) => ({ type: String(b.type), vendor: b.vendor ? String(b.vendor) : null }));
for (const p of [...products.values(), ...bases.values()]) p.amsCompatible = !amsBlocked.some((b) => b.type === p.type && (!b.vendor || b.vendor === p.vendor));

// ---------- Process presets (print settings): the values the optimiser starts from.
const PROCESS_KEYS = [
  'layer_height', 'initial_layer_print_height', 'line_width', 'outer_wall_line_width', 'inner_wall_line_width', 'top_surface_line_width',
  'sparse_infill_line_width', 'internal_solid_infill_line_width', 'initial_layer_line_width',
  'outer_wall_speed', 'inner_wall_speed', 'small_perimeter_speed', 'small_perimeter_threshold', 'sparse_infill_speed',
  'internal_solid_infill_speed', 'top_surface_speed', 'gap_infill_speed', 'travel_speed', 'initial_layer_speed',
  'default_acceleration', 'outer_wall_acceleration', 'inner_wall_acceleration', 'top_surface_acceleration',
  'wall_loops', 'top_shell_layers', 'bottom_shell_layers', 'top_shell_thickness', 'bottom_shell_thickness',
  'sparse_infill_density', 'sparse_infill_pattern', 'wall_generator', 'wall_sequence', 'seam_position', 'resolution',
  'elefant_foot_compensation', 'xy_contour_compensation', 'xy_hole_compensation', 'precise_outer_wall', 'enable_arc_fitting',
  'detect_thin_wall', 'only_one_wall_top', 'ironing_type',
] as const;
const processes = resolver(join(bbl, 'process'));
const processList: ProcessPreset[] = processes.names
  .filter((n) => processes.raw.get(n)!.instantiation === 'true')
  .map((n) => {
    const d = processes.resolve(n);
    const settings: Record<string, string | string[]> = {};
    for (const k of PROCESS_KEYS) if (d[k] !== undefined) settings[k] = d[k] as string | string[];
    return {
      name: n,
      settingId: String(d.setting_id ?? ''),
      layerHeightMm: num(d.layer_height)!,
      printerPresets: ((d.compatible_printers as string[] | undefined) ?? []).filter((m) => machineNames.has(m)),
      settings,
    };
  })
  .filter((p) => p.printerPresets.length > 0)
  .sort((a, b) => a.name.localeCompare(b.name));

const catalog: BambuCatalog = {
  format: 1,
  source: {
    app: 'Bambu Studio',
    profilesVersion: String(vendor.version),
    extractedAt: new Date().toISOString().slice(0, 10),
    licence: 'Values read from Bambu Studio system profiles (AGPL-3.0); see THIRD_PARTY_LICENSES',
  },
  nozzleHrc: Object.fromEntries(Object.entries((readJson(join(res, 'info', 'nozzle_info.json')) as { nozzle_hrc: Record<string, number> }).nozzle_hrc).filter(([k]) => k !== 'undefine')),
  printers: printers.sort((a, b) => a.name.localeCompare(b.name)),
  filaments: [...products.values()].sort((a, b) => a.name.localeCompare(b.name)),
  bases: [...bases.values()].sort((a, b) => a.family.localeCompare(b.family)),
  processes: processList,
};
// ---------- raw presets for the Bambu project export (Phase 7)
// Bambu Studio needs the complete configuration in a project file, so the export resolves the
// chosen printer, process and filament presets in the browser. The files are kept as Bambu ships
// them (each inherits from its parent), which is far smaller than resolved copies.
const genericFilaments = [...bases.values()].filter((b) => b.family.startsWith('Generic ')).flatMap((b) => b.presets.map((p) => p.name));
function closure(r: Profiles, names: Iterable<string>): Record<string, Raw> {
  const out: Record<string, Raw> = {};
  const add = (n: string) => {
    if (out[n]) return;
    const own = r.raw.get(n);
    if (!own) throw new Error(`Profile not found: ${n}`);
    const { description: _d, ...keep } = own;
    out[n] = keep;
    for (const l of [...((own.include as string[] | undefined) ?? []), ...(typeof own.inherits === 'string' && own.inherits ? [own.inherits] : [])]) add(l);
  };
  for (const n of names) add(n);
  return out;
}
const presetData = {
  format: 1,
  profilesVersion: String(vendor.version),
  machine: closure(machines, machineNames),
  process: closure(processes, processList.map((p) => p.name)),
  filament: closure(filaments, [...products.values(), ...bases.values()].flatMap((p) => p.presets.map((q) => q.name))),
  genericFilaments,
};
writeFileSync(resolve('packages/catalog/data/bambu-presets.json'), JSON.stringify(presetData) + '\n');
console.log(`presets: ${Object.keys(presetData.machine).length} machine, ${Object.keys(presetData.process).length} process, ${Object.keys(presetData.filament).length} filament files (${genericFilaments.length} generic, ${[...bases.keys()].filter((f) => !f.startsWith('Generic ')).length} vendor families)`);

const out = resolve('packages/catalog/data/bambu.json');
writeFileSync(out, JSON.stringify(catalog, null, 1) + '\n');
console.log(`${catalog.filaments.filter((f) => f.support).length} support materials; ${catalog.processes.length} process presets, ${catalog.printers.length} printers, ${catalog.filaments.length} filaments, ${catalog.filaments.reduce((n, f) => n + f.colours.length, 0)} colours → ${out}`);
