/**
 * The three V7 fit test receivers for an A1 with a 0.4 mm nozzle, in PLA: the same solids and the same
 * backing layer heights as the X2D job in docs/research/v7/coupons. It shows how the handle fits; stamps
 * are printed on the X2D, so that printer still confirms the fit for production.
 *
 *   node --import tsx tools/bambu/fit-test-a1.ts <output.3mf>
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { colourByCode, filamentById, makeSetup, plateGeometry, printerById, resolvePreset, slotFor } from '@charm-studio/catalog';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { fineStampDefaults as F, printingDefaults } from '@charm-studio/defaults';
import { commands, createProject, DocumentStore, type Project } from '@charm-studio/document';
import type { PrintPlan, Settings } from '@charm-studio/printopt';
import { buildBambuProject, type PartMesh } from '@charm-studio/bambu3mf';

const out = process.argv[2];
if (!out) throw new Error('Usage: fit-test-a1.ts <output.3mf>');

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

const model = printerById(cat, 'N2S')!;
const machinePreset = model.presets.find((p) => p.nozzleMm === 0.4)!;
const process_ = cat.processes.find((p) => p.name === '0.20mm Standard @BBL A1')!;
const full = resolvePreset(bambuPresets, 'process', process_.name);
/** A value for this printer: as many entries as its own profile has. */
const fit = (k: string, v: string): string | string[] => (Array.isArray(full[k]) ? (full[k] as string[]).map(() => v.split(',')[0]!) : v.split(',')[0]!);

const store = new DocumentStore(createProject('V7 fit test'));
const names = ['Loose (1 notch)', 'Normal (2 notches)', 'Tight (3 notches)'];
for (let i = 0; i < 3; i++) commands.addPrimitive(store, 'box');
const ids = store.project.rootIds.slice();
const pla = filamentById(cat, 'GFA00')!;
const slot = commands.addFilament(store, slotFor(pla, colourByCode(pla, '10100') ?? null)) as unknown as string;
commands.assignFilament(store, ids, slot);
const files = ['loose', 'nominal', 'tight'];
const meshes = new Map(ids.map((id, i) => [id, stl(`docs/research/v7/coupons/V7_receiver_${files[i]}_PLA.stl`, (i - 1) * 34)]));
const nodes = { ...store.project.nodes };
ids.forEach((id, i) => { nodes[id] = { ...nodes[id]!, name: names[i]! }; });
const project: Project = { ...store.project, nodes, printing: { ...store.project.printing, printer: { ...makeSetup(model, 0.4), bedType: F.bedType } } };

const globalSettings: Settings = {};
for (const [k, v] of Object.entries({ ...F.settings, ...F.variantSettings })) if (k in full || !['precise_z_height', 'print_sequence'].includes(k)) globalSettings[k] = fit(k, v);
const plan: PrintPlan = {
  strategy: 'custom', machinePreset, process: process_, globalSettings, structural: process_, precision: process_,
  structuralLayerMm: F.layerMm, precisionLayerMm: F.layerMm, nozzle: null, notes: [],
  objects: ids.map((id, i) => ({
    id, name: names[i]!, role: 'part', heightMm: 4, layerHeightMm: F.layerMm, note: null, settings: {},
    ranges: F.ranges.filter((r) => r.maxZ <= F.backingMm).map((r) => ({
      minZ: r.minZ, maxZ: r.maxZ, kind: 'stamp-backing', cls: 'structural', layerHeightMm: Number(r.settings.layer_height), layers: 1,
      settings: Object.fromEntries(Object.entries(r.settings).map(([k, v]) => [k, v.includes(',') ? (fit(k, v) as string | string[]) : v])),
    })),
  })),
};
const built = buildBambuProject({ project, catalog: cat, presets: bambuPresets, plan, geometry: plateGeometry(model, { width: 256, depth: 256, height: 256 }, printingDefaults.plateGapRatio), plateOf: new Map(ids.map((id) => [id, 0])), meshes });
for (const i of built.issues) console.log(`${i.severity}: ${i.message}`);
if (!built.ok) process.exit(1);
writeFileSync(out, built.bytes);
console.log(JSON.stringify(built.summary));
