/**
 * Test files only: opens a 3MF, uses its print settings and saves it again the way the app does, without a browser.
 * Shared by fromFile.test.ts and tools/bambu/check-file-settings.ts. Not used by the app.
 */
import { strFromU8, unzipSync } from 'fflate';
import { bambuCatalog } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { vendorData } from '@charm-studio/catalog/vendors';
import { vendorPresets } from '@charm-studio/catalog/vendor-presets';
import { mergeVendors, plateGeometry, plateIndexOf, printerById } from '@charm-studio/catalog';
import { buildBambuProject, type PartMesh } from '@charm-studio/bambu3mf';
import { printingDefaults } from '@charm-studio/defaults';
import { createProject, type Project } from '@charm-studio/document';
import { Evaluator } from '@charm-studio/kernel';
import { fileInUse, NO_CHANGES, planFromFile, projectFeatures, withOwnChanges, type OwnChanges, type PlanResult, type PrintPlan } from '@charm-studio/printopt';
import { fileMeshes } from '../export/fileMeshes';
import { paintMeshes } from '../export/paintMeshes';
import { addMeshNodes } from '../state/meshNodes';
import { read3mf } from '../state/read3mf';
import { applyFileSettings, understandSettings } from './fromFile';
import { withFileParts } from './exportQuality';

export const cat = mergeVendors(bambuCatalog, vendorData);

export function openFile(bytes: Uint8Array) {
  const file = read3mf(bytes);
  const found = file.slicer && understandSettings(file.slicer, file, cat, bambuPresets, vendorPresets);
  return { shapes: file.shapes, found: found! };
}
/** The project the shape worker makes when the user chooses to use the settings. */
export function openWithSettings(bytes: Uint8Array, code: string[] = []) {
  const { shapes, found } = openFile(bytes), project = createProject('sample.3mf');
  const made = addMeshNodes(project, shapes, shapes, 'sample.3mf', 1, new Map());
  applyFileSettings(project, 'sample.3mf', found, made, new Set(code), bambuCatalog);
  return { project, found, made };
}
/** The plan and the saved file of a project, with the meshes of the geometry kernel, as `exportBambu` makes them. */
export async function planFile(project: Project, own: OwnChanges = NO_CHANGES, /** Any other change, also one the page does not offer yet. */ also: (plan: PrintPlan) => PrintPlan = (x) => x) {
  const g = plateGeometry(printerById(cat, project.printing.printer!.modelId)!, { width: 256, depth: 256, height: 256 }, printingDefaults.plateGapRatio);
  const kernel = new Evaluator(), scene = { nodes: project.nodes, rootIds: project.rootIds };
  const exported = await kernel.exportMeshes(scene);
  const meshes = new Map<string, PartMesh>(exported.map((m) => [m.id, m]));
  const { results } = await kernel.evaluate({ ...scene, generation: 1, quality: 'performance', knownMeshKeys: [] });
  const bounds = new Map(results.filter((r) => meshes.has(r.id)).map((r) => [r.id, r.bounds!]));
  const plateOf = new Map([...bounds].map(([id, { min, max }]) => [id, plateIndexOf(g, { x0: min[0], x1: max[0], y0: min[1], y1: max[1] }, project.printing.plates.length)]));
  const file = fileInUse(project)!;
  const planned = withFileParts(planFromFile(cat, project, file, projectFeatures(project, (id) => bounds.get(id) ?? null), plateOf), project), result: PlanResult = planned.ok ? { ok: true, plan: also(withOwnChanges(planned.plan, own)) } : planned;
  const save = () => {
    if (!result.ok) throw new Error(result.error);
    paintMeshes(project, meshes);
    const same = fileMeshes(project, result.plan.fromFile!, meshes);
    const r = buildBambuProject({ project, catalog: cat, presets: bambuPresets, vendorPresets, plan: { ...result.plan, fromFile: same.plan }, geometry: g, plateOf, meshes: same.meshes });
    if (!r.ok) throw new Error(r.issues.map((i) => i.message).join(' '));
    const z = unzipSync(r.bytes), text = (k: string) => (z[k] ? strFromU8(z[k]) : '');
    return { bytes: r.bytes, issues: r.issues, cfg: JSON.parse(text('Metadata/project_settings.config')) as Record<string, string | string[]>, model: text('Metadata/model_settings.config'), ranges: text('Metadata/layer_config_ranges.xml'), events: text('Metadata/custom_gcode_per_layer.xml') };
  };
  return { result, plateOf, save };
}
