/**
 * Bambu Studio project export, off the UI thread: loads Bambu's preset files (3.7 MB, 230 kB compressed) on first
 * use, resolves the printer, process and filament presets, and writes the zipped 3MF.
 */
import * as Comlink from 'comlink';
import type { BambuCatalog, PlateGeometry, PresetData, VendorPresetData } from '@charm-studio/catalog';
import type { Project } from '@charm-studio/document';
import type { PrintPlan } from '@charm-studio/printopt';
import { geometryPackage, buildBambuProject, buildFineStampProject, type BambuExportResult, type PartMesh } from '@charm-studio/bambu3mf';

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
  geometry(project: Project, meshes: [string, PartMesh][]) {
    const bytes = geometryPackage(project, meshes);
    return Comlink.transfer(bytes, [bytes.buffer as ArrayBuffer]);
  },
  /** Stamps for an X2D with two nozzle sizes (packages/bambu3mf/src/fineStamps.ts). */
  async fineStamps(project: Project, catalog: BambuCatalog, meshes: [string, PartMesh][]): Promise<BambuExportResult> {
    const result = buildFineStampProject({ project, catalog, presets: await loadPresets(), meshes: new Map(meshes) });
    return result.ok ? Comlink.transfer(result, [result.bytes.buffer as ArrayBuffer]) : result;
  },
  async build(job: ExportJob): Promise<BambuExportResult> {
    const published = job.catalog.filaments.some((f) => f.presets.some((p) => p.settings?.valuesKey !== undefined));
    const result = buildBambuProject({ ...job, presets: await loadPresets(), vendorPresets: published ? await loadVendorPresets() : null, plateOf: new Map(job.plateOf), meshes: new Map(job.meshes) });
    return result.ok ? Comlink.transfer(result, [result.bytes.buffer as ArrayBuffer]) : result;
  },
};
export type ExportWorkerApi = typeof api;
Comlink.expose(api);
