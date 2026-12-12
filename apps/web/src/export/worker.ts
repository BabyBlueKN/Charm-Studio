/**
 * Bambu Studio project export, off the UI thread: loads Bambu's preset files (2.4 MB) on first
 * use, resolves the printer, process and filament presets, and writes the zipped 3MF.
 */
import * as Comlink from 'comlink';
import type { BambuCatalog, PlateGeometry, PresetData } from '@webcad/catalog';
import type { Project } from '@webcad/document';
import type { PrintPlan } from '@webcad/printopt';
import { geometryPackage, buildBambuProject, type BambuExportResult, type PartMesh } from '@webcad/bambu3mf';

let presets: Promise<PresetData> | null = null;
const loadPresets = () => (presets ??= import('@webcad/catalog/presets').then((m) => m.bambuPresets));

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
  async build(job: ExportJob): Promise<BambuExportResult> {
    const result = buildBambuProject({ ...job, presets: await loadPresets(), plateOf: new Map(job.plateOf), meshes: new Map(job.meshes) });
    return result.ok ? Comlink.transfer(result, [result.bytes.buffer as ArrayBuffer]) : result;
  },
};
export type ExportWorkerApi = typeof api;
Comlink.expose(api);
