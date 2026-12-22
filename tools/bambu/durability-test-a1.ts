/**
 * The handle durability test for an A1 with a 0.4 mm nozzle: three PLA discs (the V7 tight disc as the control and two
 * with the click ridge) and three PETG handles (V7, and one new click handle for each click disc). Same recipes as the V7 fit test, so only the
 * joint differs. Writes both jobs, slices them with the installed Bambu Studio and checks what it reports.
 * Parts come from packages/kernel/research/durability/click.py; the standard is not changed by this test.
 *
 *   node --import tsx tools/bambu/durability-test-a1.ts [output folder]
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { colourByCode, filamentById, makeSetup, plateGeometry, printerById, resolvePreset, slotFor } from '@charm-studio/catalog';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { fineStampDefaults as F, printingDefaults } from '@charm-studio/defaults';
import { commands, createProject, DocumentStore, type FilamentSlot, type Project } from '@charm-studio/document';
import type { PrintPlan, Settings } from '@charm-studio/printopt';
import { buildBambuProject, type PartMesh } from '@charm-studio/bambu3mf';

const out = resolve(process.argv[2] ?? 'tools/validate/out/durability-test');
const exe = 'C:/Program Files/Bambu Studio/bambu-studio.exe';
mkdirSync(out, { recursive: true });

/** Binary STL with shared corners joined. */
function stl(path: string, dx: number): PartMesh {
  const b = readFileSync(path), n = b.readUInt32LE(80);
  if (b.length !== 84 + 50 * n) throw new Error(`${path} is not a binary STL`);
  const seen = new Map<string, number>(), positions: number[] = [], indices: number[] = [];
  for (let t = 0; t < n; t++)
    for (let c = 0; c < 3; c++) {
      const o = 84 + 50 * t + 12 + 12 * c;
      const p = [b.readFloatLE(o) + dx, b.readFloatLE(o + 4), b.readFloatLE(o + 8)];
      const k = p.join();
      let i = seen.get(k);
      if (i === undefined) { i = positions.length / 3; seen.set(k, i); positions.push(...p); }
      indices.push(i);
    }
  return { positions, indices };
}

interface Job {
  /** Catalogue id of the printer; hotends are the fitted ones of a two-nozzle printer. */
  printer: string; hotends?: Record<string, string | string[]>;
  file: string; process: string; filament: Omit<FilamentSlot, 'id'>; layerMm: number; heightMm: number; pitchMm: number;
  settings: Record<string, string>; ranges: boolean; parts: [name: string, stl: string][];
}
const coupons = 'docs/research/v7/coupons', click = 'docs/research/v7/durability';
/** The handle recipe of the V7 fit test (docs/research/v7/coupons/README.md, A1 column). */
const handleSettings = {
  layer_height: '0.16', initial_layer_print_height: '0.2', wall_loops: '3', wall_generator: 'arachne', sparse_infill_density: '100%',
  sparse_infill_pattern: 'zig-zag', bottom_shell_layers: '4', top_shell_layers: '6', top_shell_thickness: '1', resolution: '0.004',
  slice_closing_radius: '0.010', xy_hole_compensation: '0', xy_contour_compensation: '0', enable_support: '0', brim_type: 'no_brim',
};
const pla = filamentById(cat, 'GFA00')!;
/** Generic PETG as the standard asks for it (R23.5 section 4): 255 °C nozzle, 80 °C bed, 8 mm³/s. */
const petg: Omit<FilamentSlot, 'id'> = {
  vendor: 'Generic', name: 'PETG', type: 'PETG', productId: null, colourName: 'White', colourCode: null, hex: '#FFFFFF', extruder: 'auto',
  custom: { densityGcm3: 1.27, nozzleTempC: { min: 250, max: 260 }, bedTempC: 80, maxVolumetricSpeedMm3S: 8 },
};
const toughPla = filamentById(cat, 'GFA10')!;
const discs: Job['parts'] = [['3 notches - as now', `${coupons}/V7_receiver_tight_PLA.stl`], ['4 notches - click', `${click}/click_disc_normal_PLA.stl`], ['5 notches - firm click', `${click}/click_disc_firm_PLA.stl`]];
const jobs: Job[] = [
  { printer: 'N2S', file: '1 Discs - A1 - PLA', process: '0.20mm Standard @BBL A1', filament: slotFor(pla, colourByCode(pla, '10100') ?? null), layerMm: F.layerMm, heightMm: 4, pitchMm: 34,
    settings: { ...F.settings, ...F.variantSettings }, ranges: true,
    parts: discs },
  // White PLA Tough+ on the auxiliary (Bowden) 0.4 mm nozzle, the side that prints stamp backings.
  { printer: 'N6', file: '1 Discs - X2D - PLA Tough+', process: F.process, filament: { ...slotFor(toughPla, colourByCode(toughPla, '12107') ?? null), extruder: F.backingFilament.extruder },
    hotends: { ...F.hotends, filament_nozzle_map: ['1'] }, layerMm: F.layerMm, heightMm: 4, pitchMm: 34, settings: { ...F.settings, ...F.variantSettings }, ranges: true, parts: discs },
  { printer: 'N2S', file: '2 Handles - A1 - PETG', process: '0.16mm Optimal @BBL A1', filament: petg, layerMm: 0.16, heightMm: 17.22, pitchMm: 34,
    settings: handleSettings, ranges: false,
    parts: [['Plain handle - for disc 3', `${coupons}/V7_handle_PETG.stl`], ['Click handle - for disc 4', `${click}/click_handle_PETG.stl`], ['Click handle - for disc 5', `${click}/click_handle_PETG.stl`]] },
];

let failed = false;
for (const job of jobs) {
  const model = printerById(cat, job.printer)!;
  const machinePreset = model.presets.find((p) => p.nozzleMm === 0.4)!;
  const process_ = cat.processes.find((p) => p.name === job.process)!;
  const full = resolvePreset(bambuPresets, 'process', process_.name);
  /** A value for this printer: as many entries as its own profile has. */
  const fit = (k: string, v: string): string | string[] => (Array.isArray(full[k]) ? (full[k] as string[]).map(() => v.split(',')[0]!) : v.split(',')[0]!);
  const store = new DocumentStore(createProject('Handle durability test'));
  for (const _ of job.parts) commands.addPrimitive(store, 'box');
  const ids = store.project.rootIds.slice();
  commands.assignFilament(store, ids, commands.addFilament(store, job.filament) as unknown as string);
  const meshes = new Map(ids.map((id, i) => [id, stl(job.parts[i]![1], (i - (ids.length - 1) / 2) * job.pitchMm)]));
  const nodes = { ...store.project.nodes };
  ids.forEach((id, i) => { nodes[id] = { ...nodes[id]!, name: job.parts[i]![0] }; });
  const project: Project = { ...store.project, nodes, printing: { ...store.project.printing, printer: { ...makeSetup(model, 0.4), bedType: F.bedType } } };
  const globalSettings: Settings = {};
  for (const [k, v] of Object.entries(job.settings)) if (k in full || !['precise_z_height', 'print_sequence'].includes(k)) globalSettings[k] = fit(k, v);
  const plan: PrintPlan = {
    strategy: 'custom', machinePreset, process: process_, globalSettings, structural: process_, precision: process_,
    structuralLayerMm: job.layerMm, precisionLayerMm: job.layerMm, nozzle: null, notes: [],
    objects: ids.map((id, i) => ({
      id, name: job.parts[i]![0], role: 'part', heightMm: job.heightMm, layerHeightMm: job.layerMm, note: null, settings: {},
      ranges: !job.ranges ? [] : F.ranges.filter((r) => r.maxZ <= F.backingMm).map((r) => ({
        minZ: r.minZ, maxZ: r.maxZ, kind: 'stamp-backing', cls: 'structural', layerHeightMm: Number(r.settings.layer_height), layers: 1,
        settings: Object.fromEntries(Object.entries(r.settings).map(([k, v]) => [k, v.includes(',') ? (fit(k, v) as string | string[]) : v])),
      })),
    })),
  };
  const built = buildBambuProject({ project, catalog: cat, presets: bambuPresets, plan, geometry: plateGeometry(model, { width: 256, depth: 256, height: 256 }, printingDefaults.plateGapRatio), plateOf: new Map(ids.map((id) => [id, 0])), meshes, ...(job.hotends ? { machineState: job.hotends } : {}) });
  for (const i of built.issues) console.log(`${i.severity}: ${i.message}`);
  if (!built.ok) { failed = true; continue; }
  const file = join(out, `${job.file}.3mf`);
  writeFileSync(file, built.bytes);
  if (!existsSync(exe)) { console.log(`${job.file}: written, NOT SLICED (Bambu Studio not found)`); failed = true; continue; }
  const dir = join(out, 'sliced', job.file);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  spawnSync(exe, ['--outputdir', dir, '--slice', '0', '--export-3mf', 'sliced.gcode.3mf', file], { cwd: dir, timeout: 600_000 });
  const resultFile = join(dir, 'result.json');
  const r = existsSync(resultFile) ? JSON.parse(readFileSync(resultFile, 'utf8')) as { return_code: number; error_string: string; sliced_plates: { total_predication: number; warning_message?: string; filaments: { total_used_g: number }[]; objects: { name: string }[] }[] } : null;
  const p = r?.sliced_plates?.[0];
  const ok = r?.return_code === 0 && p?.objects.length === job.parts.length;
  failed ||= !ok;
  console.log(`${job.file}: ${ok ? 'sliced' : 'SLICE FAILED'} (${r?.error_string ?? 'no result'}) ${p ? `${Math.round(p.total_predication / 60)} min, ${p.filaments.map((f) => f.total_used_g.toFixed(2)).join('+')} g, ${p.objects.length} parts, warnings: ${p.warning_message || 'none'}` : ''}`);
}
process.exit(failed ? 1 : 0);
