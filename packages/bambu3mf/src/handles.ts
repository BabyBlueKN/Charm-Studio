/**
 * Handles as a Bambu Studio project with print settings (owner, 2026-12-16): PLA Tough+ with a 0.4 mm nozzle,
 * fine layers for the part that goes into the stamp, normal ones above it. The file is not sliced here.
 */
import { arrange, colourByCode, filamentById, makeSetup, plateGeometry, printerById, slotFor, type BambuCatalog, type PresetData } from '@charm-studio/catalog';
import { handlePlateDefaults, handlePrintDefaults as H, modelingDefaults, printingDefaults } from '@charm-studio/defaults';
import type { NodeId, Project } from '@charm-studio/document';
import { featuresOf, planPrint } from '@charm-studio/printopt';
import { buildBambuProject, type BambuExportResult, type PartMesh } from './project';

export interface HandlesInput {
  project: Project;
  catalog: BambuCatalog;
  presets: PresetData;
  /** Exact-geometry export meshes of the handles, world coordinates. */
  meshes: ReadonlyMap<string, PartMesh>;
  /** Where the handles already lie, when they are the whole design; otherwise they get plates of their own. */
  plateOf?: ReadonlyMap<string, number>;
}

const fail = (message: string): BambuExportResult => ({ ok: false, issues: [{ severity: 'error', message }] });

/** The visible handles this recipe is for: the ones the Handles tab makes, in any size, standing upright. */
export const plateHandlesOf = (project: Project): NodeId[] =>
  project.rootIds.filter((id) => {
    const n = project.nodes[id];
    if (!n || !n.visible || n.role !== 'solid' || n.kind !== 'handle' || n.features?.some((f) => !f.suppressed)) return false;
    const [rx, ry] = n.transform.rotation;
    if (Math.abs(rx % 360) > 1e-6 || Math.abs(ry % 360) > 1e-6 || n.transform.mirror[2]) return false;
    return n.settings.standard === 'V7' || n.settings.standard === 'V7.1' || n.settings.standard === 'V7.1F';
  });

export function buildHandlesProject({ project, catalog, presets, meshes, plateOf }: HandlesInput): BambuExportResult {
  const ids = plateHandlesOf(project);
  if (!ids.length) return fail('There is no handle to save.');
  const has04 = (id: string | undefined) => { const m = id ? printerById(catalog, id) : undefined; return m?.presets.some((p) => p.nozzleMm === H.nozzleMm) ? m : undefined; };
  const own = has04(project.printing.printer?.modelId);
  const model = own ?? has04(H.modelId);
  const product = filamentById(catalog, H.filament.productId), colour = product && colourByCode(product, H.filament.colourCode);
  if (!model || !product || !colour) return fail('The printer list has no 0.4 mm nozzle or PLA Tough+ for the handles.');
  const plate = modelingDefaults.buildPlate;
  const geometry = plateGeometry(model, { width: plate.width, depth: plate.depth, height: plate.width }, printingDefaults.plateGapRatio);
  const filament = { ...slotFor(product, colour), id: 'handles' };

  const boxes = [];
  for (const id of ids) {
    const m = meshes.get(id);
    if (!m) return fail(`"${project.nodes[id]!.name}" has no finished shape yet.`);
    const min: [number, number, number] = [Infinity, Infinity, Infinity], max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < m.positions.length; i++) {
      const a = i % 3, v = m.positions[i]!;
      if (v < min[a]!) min[a] = v;
      if (v > max[a]!) max[a] = v;
    }
    boxes.push({ id, min, max, extruders: [0] });
  }
  let plates = plateOf, placedMeshes: ReadonlyMap<string, PartMesh> = meshes, plateCount = project.printing.plates.length;
  if (!own || !plates || ids.some((id) => (plates!.get(id) ?? -1) < 0)) {
    const placed = arrange(geometry, boxes, [], { spacingMm: handlePlateDefaults.gapMm, edgeMarginMm: printingDefaults.arrangeEdgeMarginMm, maxPlates: printingDefaults.maxPlates, plateCount: 1 });
    if (placed.tooLarge.length || placed.noRoom.length) return fail('The handles do not fit on this printer.');
    const moves = new Map(placed.moves.map((m) => [m.id, m]));
    placedMeshes = new Map(ids.map((id) => {
      const m = meshes.get(id)!, d = moves.get(id)!;
      return [id, { indices: m.indices, positions: Float64Array.from(m.positions, (v, i) => (i % 3 === 0 ? v + d.dx : i % 3 === 1 ? v + d.dy : v)) }];
    }));
    plates = new Map(placed.moves.map((m) => [m.id, m.plate]));
    plateCount = placed.plateCount;
  }

  const setup = { ...makeSetup(model, H.nozzleMm), bedType: H.bedType };
  const planned = planPrint(catalog, setup, boxes.map((b) => featuresOf(project, project.nodes[b.id]!, b.max[2] - b.min[2])), 'custom', { structuralLayerMm: H.normalLayerMm, precisionLayerMm: H.fineLayerMm });
  if (!planned.ok) return fail(planned.error);
  const plan = planned.plan;
  if (!plan.process.name.startsWith(H.normalProcess) || !plan.precision.name.startsWith(H.fineProcess)) return fail(`${model.name} has no “${H.normalProcess}” and “${H.fineProcess}” settings for a ${H.nozzleMm} mm nozzle.`);
  plan.globalSettings = { ...plan.globalSettings, ...H.settings };
  for (const o of plan.objects) o.settings = { ...o.settings, ...H.settings };

  const nodes = { ...project.nodes };
  for (const id of ids) nodes[id] = { ...nodes[id]!, filamentId: filament.id };
  const job: Project = {
    ...project, nodes, rootIds: ids,
    printing: { ...project.printing, printer: setup, filaments: [filament], plates: Array.from({ length: plateCount }, (_, k) => ({ id: `handles-${k + 1}`, name: plateCount > 1 ? `Handles ${k + 1}` : 'Handles' })) },
  };
  return buildBambuProject({ project: job, catalog, presets, plan, geometry, plateOf: plates, meshes: placedMeshes, estimate: true });
}
