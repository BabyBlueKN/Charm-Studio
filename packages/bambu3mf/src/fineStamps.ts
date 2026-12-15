/**
 * Stamps with fine details for an X2D with two nozzle sizes (R23.5 sections 4 to 6): the backing with
 * 0.4 mm on AUX, the raised details with 0.2 mm on MAIN. Bambu Studio cannot slice that pair on the
 * X2D, so this writes the project its mixed-nozzle utility starts from: the ordinary X2D 0.4 profile,
 * two filaments, and a filament change at the top of the backing. Slicing it directly in Bambu Studio
 * would print everything with 0.4 mm, which the export says.
 */
import { arrange, colourByCode, filamentById, makeSetup, plateGeometry, printerById, resolvePreset, slotFor, type BambuCatalog, type PresetData } from '@charm-studio/catalog';
import { fineStampDefaults as F, printingDefaults } from '@charm-studio/defaults';
import type { FilamentSlot, Project } from '@charm-studio/document';
import type { PrintPlan, Settings } from '@charm-studio/printopt';
import { buildBambuProject, type BambuExportResult, type PartMesh } from './project';

export interface FineStampInput {
  project: Project;
  catalog: BambuCatalog;
  presets: PresetData;
  /** Exact-geometry export meshes of the printed parts, world coordinates. */
  meshes: ReadonlyMap<string, PartMesh>;
}

const TOL = 0.01;
const fail = (message: string): BambuExportResult => ({ ok: false, issues: [{ severity: 'error', message }] });

/** The visible stamps of a project, the only parts this job prints. */
export const stampsOf = (project: Project): string[] =>
  project.rootIds.filter((id) => {
    const n = project.nodes[id];
    return !!n && n.visible && n.kind === 'stamp';
  });

/** Why a stamp cannot use this recipe, or null. It is proven for one shape only: 4 mm backing with 3 mm raised details. */
export function fineStampProblem(project: Project, id: string): string | null {
  const n = project.nodes[id];
  if (!n || n.kind !== 'stamp') return 'This part is not a stamp.';
  const s = n.settings;
  if (s.mode !== 'deboss') return `"${n.name}" has its picture cut in. Fine details with two nozzles need raised details.`;
  if (Math.abs(s.backingMm - F.backingMm) > TOL || Math.abs(s.detailMm - F.detailMm) > TOL)
    return `"${n.name}" has a ${s.backingMm} mm backing and ${s.detailMm} mm details. Fine details with two nozzles need ${F.backingMm} mm and ${F.detailMm} mm.`;
  const [rx, ry] = n.transform.rotation;
  if (Math.abs(rx % 360) > 1e-6 || Math.abs(ry % 360) > 1e-6 || n.transform.mirror[2]) return `"${n.name}" must lie flat, details up.`;
  if (n.features?.some((f) => !f.suppressed && (f.kind === 'shell' || (f.kind === 'linearPattern' && f.axis === 'z')))) return `"${n.name}" has a change that alters its height.`;
  return null;
}

function slot(cat: BambuCatalog, id: string, f: { productId: string; colourCode: string; extruder: number }): FilamentSlot | null {
  const product = filamentById(cat, f.productId);
  const colour = product && colourByCode(product, f.colourCode);
  return product && colour ? { ...slotFor(product, colour), id, extruder: f.extruder } : null;
}

export function buildFineStampProject({ project, catalog, presets, meshes }: FineStampInput): BambuExportResult {
  const ids = stampsOf(project);
  if (!ids.length) return fail('There is no stamp to export.');
  for (const id of ids) {
    const why = fineStampProblem(project, id);
    if (why) return fail(why);
  }
  const model = printerById(catalog, F.modelId);
  const machinePreset = model?.presets.find((p) => p.nozzleMm === F.projectNozzleMm);
  const process = catalog.processes.find((p) => p.name === F.process);
  const backing = slot(catalog, 'fine-backing', F.backingFilament), detail = slot(catalog, 'fine-detail', F.detailFilament);
  if (!model || !machinePreset || !process || !backing || !detail) return fail('The printer list has no X2D 0.4 profile, PLA Basic or PLA Tough+ for this job.');

  const geometry = plateGeometry(model, { width: 256, depth: 256, height: 256 }, printingDefaults.plateGapRatio);
  const boxes = [];
  for (const id of ids) {
    const m = meshes.get(id), name = project.nodes[id]!.name;
    if (!m) return fail(`"${name}" has no finished shape yet.`);
    const min: [number, number, number] = [Infinity, Infinity, Infinity], max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < m.positions.length; i++) {
      const a = i % 3, v = m.positions[i]!;
      if (v < min[a]!) min[a] = v;
      if (v > max[a]!) max[a] = v;
    }
    // The finished solid decides: the filament change must sit on the real top of the backing.
    if (Math.abs(max[2] - min[2] - F.backingMm - F.detailMm) > TOL) return fail(`"${name}" is ${(max[2] - min[2]).toFixed(2)} mm tall; this job needs ${F.backingMm + F.detailMm} mm.`);
    boxes.push({ id, min, max, extruders: [F.backingFilament.extruder, F.detailFilament.extruder] });
  }
  // All stamps on one plate, where both nozzles reach.
  const placed = arrange(geometry, boxes, [], { spacingMm: printingDefaults.arrangeSpacingMm, edgeMarginMm: printingDefaults.arrangeEdgeMarginMm, maxPlates: 1, plateCount: 1 });
  if (placed.tooLarge.length || placed.noRoom.length) return fail('The stamps do not fit on one X2D plate. Hide some and export them separately.');
  const moves = new Map(placed.moves.map((m) => [m.id, m]));
  const moved = new Map<string, PartMesh>();
  for (const [id, m] of meshes) {
    const d = moves.get(id);
    if (!ids.includes(id)) continue;
    moved.set(id, d ? { indices: m.indices, positions: Float64Array.from(m.positions, (v, i) => (i % 3 === 0 ? v + d.dx : i % 3 === 1 ? v + d.dy : v)) } : m);
  }

  const globalSettings: Settings = { ...F.settings };
  const full = resolvePreset(presets, 'process', process.name);
  for (const [k, v] of Object.entries(F.variantSettings)) {
    const own = full[k];
    globalSettings[k] = Array.isArray(own) ? own.map(() => v) : v;
  }
  const height = F.backingMm + F.detailMm;
  const plan: PrintPlan = {
    strategy: 'custom', machinePreset, process, globalSettings, structural: process, precision: process,
    structuralLayerMm: F.layerMm, precisionLayerMm: F.layerMm, nozzle: null, notes: [],
    objects: ids.map((id) => ({
      id, name: project.nodes[id]!.name, role: 'stamp', heightMm: height, layerHeightMm: F.layerMm, note: null,
      settings: { sparse_infill_density: '100%', wall_loops: '3' },
      ranges: F.ranges.map((r) => ({
        minZ: r.minZ, maxZ: r.maxZ, kind: r.minZ < F.backingMm ? 'stamp-backing' : 'raised-detail', cls: r.minZ < F.backingMm ? 'structural' : 'precision',
        layerHeightMm: Number(r.settings.layer_height), layers: Math.round((r.maxZ - r.minZ) / Number(r.settings.layer_height)), settings: { ...r.settings } as Settings,
      })),
    })),
  };
  const nodes = { ...project.nodes };
  for (const id of ids) nodes[id] = { ...nodes[id]!, filamentId: backing.id };
  const job: Project = {
    ...project, nodes, rootIds: ids,
    printing: { ...project.printing, printer: { ...makeSetup(model, F.projectNozzleMm), bedType: F.bedType }, filaments: [backing, detail], plates: [{ id: 'fine-stamps', name: 'Stamps' }] },
  };
  const built = buildBambuProject({ project: job, catalog, presets, plan, geometry, plateOf: new Map(ids.map((id) => [id, 0])), meshes: moved, machineState: F.hotends });
  if (built.ok) built.issues.push({ severity: 'warning', message: 'Slice this file with your X2D two-nozzle slicer, not directly in Bambu Studio. Bambu Studio alone would treat both nozzles as 0.4 mm.' });
  return built;
}
