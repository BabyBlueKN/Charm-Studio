/**
 * Bambu Studio project export, off the UI thread: loads Bambu's preset files (3.7 MB, 230 kB compressed) on first
 * use, resolves the printer, process and filament presets, and writes the zipped 3MF.
 */
import * as Comlink from 'comlink';
import type { BambuCatalog, PlateGeometry, PresetData, VendorPresetData } from '@charm-studio/catalog';
import type { Project } from '@charm-studio/document';
import type { PrintPlan } from '@charm-studio/printopt';
import { buildFigureProject, buildHandlesProject, geometryPackage, shapesFile, plateHandlesOf, buildBambuProject, buildFineStampProject, type BambuExportResult, type FigureInput, type FigureResult, type PartMesh } from '@charm-studio/bambu3mf';

let presets: Promise<PresetData> | null = null;
const loadPresets = () => (presets ??= import('@charm-studio/catalog/presets').then((m) => m.bambuPresets));
let vendorPresets: Promise<VendorPresetData> | null = null;
const loadVendorPresets = () => (vendorPresets ??= import('@charm-studio/catalog/vendor-presets').then((m) => m.vendorPresets));

export interface ExportJob {
  project: Project;
  catalog: BambuCatalog;
  plan: PrintPlan;
  geometry: PlateGeometry;
  plateOf: [string, number][];
  meshes: [string, PartMesh][];
}

const api = {
  /** The shapes as a ZIP, with the handles in a file of their own that has print settings. */
  async geometry(project: Project, catalog: BambuCatalog | null, meshes: [string, PartMesh][]) {
    const ids = catalog ? plateHandlesOf(project) : [];
    const r = catalog && ids.length ? buildHandlesProject({ project, catalog, presets: await loadPresets(), meshes: new Map(meshes) }) : null;
    const bytes = geometryPackage(project, meshes, r?.ok ? { ids, bytes: r.bytes } : undefined);
    return Comlink.transfer(bytes, [bytes.buffer as ArrayBuffer]);
  },
  /** Stamps for an X2D with two nozzle sizes (packages/bambu3mf/src/fineStamps.ts). */
  async fineStamps(project: Project, catalog: BambuCatalog, meshes: [string, PartMesh][]): Promise<BambuExportResult> {
    const result = buildFineStampProject({ project, catalog, presets: await loadPresets(), meshes: new Map(meshes) });
    return result.ok ? Comlink.transfer(result, [result.bytes.buffer as ArrayBuffer]) : result;
  },
  /** One side of a design whose stamps and cutters are apart: its shapes, and its handles in a file of their own with print settings. */
  async side(project: Project, catalog: BambuCatalog | null, meshes: [string, PartMesh][]): Promise<{ shapes: Uint8Array | null; handles: Uint8Array | null }> {
    const here = new Set(meshes.map(([id]) => id));
    const ids = catalog ? plateHandlesOf(project).filter((id) => here.has(id)) : [];
    const r = catalog && ids.length ? buildHandlesProject({ project, catalog, presets: await loadPresets(), meshes: new Map(meshes) }) : null;
    const rest = r?.ok ? meshes.filter(([id]) => !ids.includes(id)) : meshes;
    const out = { shapes: rest.length ? shapesFile(project, rest) : null, handles: r?.ok ? r.bytes : null };
    return Comlink.transfer(out, [out.shapes, out.handles].flatMap((b) => (b ? [b.buffer as ArrayBuffer] : [])));
  },
  /** A design of handles only: one Bambu Studio project. */
  async handles(project: Project, catalog: BambuCatalog, meshes: [string, PartMesh][], plateOf: [string, number][]): Promise<BambuExportResult> {
    const r = buildHandlesProject({ project, catalog, presets: await loadPresets(), meshes: new Map(meshes), plateOf: new Map(plateOf) });
    return r.ok ? Comlink.transfer(r, [r.bytes.buffer as ArrayBuffer]) : r;
  },
  /** The parts of a figure as a Bambu Studio project with a filament for every colour. */
  async figure(job: Omit<FigureInput, 'presets' | 'vendorPresets'>): Promise<FigureResult> {
    const published = job.catalog.filaments.some((f) => f.presets.some((p) => p.settings?.valuesKey !== undefined));
    const r = buildFigureProject({ ...job, presets: await loadPresets(), vendorPresets: published ? await loadVendorPresets() : null });
    return r.ok ? Comlink.transfer(r, [r.bytes.buffer as ArrayBuffer]) : r;
  },
  async build(job: ExportJob): Promise<BambuExportResult> {
    const published = job.catalog.filaments.some((f) => f.presets.some((p) => p.settings?.valuesKey !== undefined));
    for (const [id, mesh] of job.meshes) {
      const node = job.project.nodes[id];
      if (node?.kind !== 'mesh' || !node.paint) continue;
      const slots = node.paint.colours.map(c => job.project.printing.filaments.findIndex(f => f.id === c.filamentId) + 1);
      if (slots.some(n => !n)) throw Error('Choose a filament for each colour on ' + node.name + '.');
      if (slots.some(n => n > 16)) throw Error('Choose one of the first 16 filaments for each colour on ' + node.name + '.');
      if (node.paint.of.length !== mesh.indices.length / 3) throw Error('The triangles changed on ' + node.name + '.');
      const paint = new Uint8Array(node.paint.of.length);
      for (let t = 0; t < paint.length; t++) paint[t] = slots[parseInt(node.paint.of[t]!, 16)]!;
      mesh.paint = paint;
    }
    const result = buildBambuProject({ ...job, presets: await loadPresets(), vendorPresets: published ? await loadVendorPresets() : null, plateOf: new Map(job.plateOf), meshes: new Map(job.meshes) });
    return result.ok ? Comlink.transfer(result, [result.bytes.buffer as ArrayBuffer]) : result;
  },
};
export type ExportWorkerApi = typeof api;
Comlink.expose(api);
