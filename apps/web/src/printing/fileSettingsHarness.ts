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
import { newId } from '@charm-studio/core';
import { createProject, identityTransform, packed, type MeshNode, type Project } from '@charm-studio/document';
import { featuresOf, fileInUse, planFromFile } from '@charm-studio/printopt';
import { isHelper, read3mf, type Shape } from '../state/read3mf';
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
  const made = shapes.map((shape) => {
    const p = shape.positions, axis = (d: number) => Array.from(p).filter((_, i) => i % 3 === d);
    const middle = [0, 1].map((d) => (Math.min(...axis(d)) + Math.max(...axis(d))) / 2).concat(Math.min(...axis(2)));
    const id = newId();
    const node: MeshNode = { id, kind: 'mesh', name: shape.name, parentId: null, transform: identityTransform(), visible: !isHelper(shape), locked: false, role: 'solid', color: '#888888', positions: packed(Float32Array.from(p, (v, i) => v - middle[i % 3]!)), indices: packed(shape.indices) };
    project.nodes[id] = node;
    project.rootIds.push(id);
    return { shape, source: shape, node, middle };
  });
  applyFileSettings(project, 'sample.3mf', found, made, new Set(code), bambuCatalog);
  return { project, found, made };
}
export function planFile(project: Project, made: { shape: Shape; node: MeshNode; middle: number[] }[]) {
  const g = plateGeometry(printerById(cat, project.printing.printer!.modelId)!, { width: 256, depth: 256, height: 256 }, 0.2);
  const meshes = new Map<string, PartMesh>(), plateOf = new Map<string, number>();
  for (const { shape, node, middle } of made) {
    if (!node.visible) continue;
    const t = node.transform.position, positions = Float32Array.from(shape.positions, (v, i) => v - middle[i % 3]! + t[i % 3]!);
    meshes.set(node.id, { positions, indices: shape.indices });
    plateOf.set(node.id, plateIndexOf(g, { x0: t[0], x1: t[0], y0: t[1], y1: t[1] }, project.printing.plates.length));
  }
  const height = (id: string) => { const z = Array.from(meshes.get(id)!.positions).filter((_, i) => i % 3 === 2); return Math.max(...z) - Math.min(...z); };
  const file = fileInUse(project)!;
  const result = withFileParts(planFromFile(cat, project, file, [...meshes.keys()].map((id) => featuresOf(project, project.nodes[id]!, height(id))), plateOf), project);
  const save = () => {
    if (!result.ok) throw new Error(result.error);
    const r = buildBambuProject({ project, catalog: cat, presets: bambuPresets, vendorPresets, plan: result.plan, geometry: g, plateOf, meshes });
    if (!r.ok) throw new Error(r.issues.map((i) => i.message).join(' '));
    const z = unzipSync(r.bytes), text = (k: string) => (z[k] ? strFromU8(z[k]) : '');
    return { bytes: r.bytes, issues: r.issues, cfg: JSON.parse(text('Metadata/project_settings.config')) as Record<string, string | string[]>, model: text('Metadata/model_settings.config'), ranges: text('Metadata/layer_config_ranges.xml') };
  };
  return { result, plateOf, save };
}
