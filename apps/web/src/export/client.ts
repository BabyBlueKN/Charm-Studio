/** UI-side client for the export worker (created on first use). */
import * as Comlink from 'comlink';
import type { BambuExportResult, FigureInput, FigureResult } from '@charm-studio/bambu3mf';
import type { FigureLook } from './shownPart';
import type { BuildResult, ExportJob, ExportWorkerApi } from './worker';

let api: Comlink.Remote<ExportWorkerApi> | null = null;

function exportWorker() {
  api ??= Comlink.wrap<ExportWorkerApi>(new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'export' }));
  return api;
}

export function geometryInWorker(project: ExportJob['project'], catalog: ExportJob['catalog'] | null, meshes: ExportJob['meshes']) {
  return exportWorker().geometry(project, catalog, meshes);
}

export function sideInWorker(project: ExportJob['project'], catalog: ExportJob['catalog'] | null, meshes: ExportJob['meshes']) {
  return exportWorker().side(project, catalog, meshes);
}

export function handlesInWorker(project: ExportJob['project'], catalog: ExportJob['catalog'], meshes: ExportJob['meshes'], plateOf: ExportJob['plateOf']): Promise<BambuExportResult> {
  return exportWorker().handles(project, catalog, meshes, plateOf);
}

/** All values of a profile of Bambu Studio, by its name. */
export const profileInWorker = (name: string) => exportWorker().profile(name);

export function figureInWorker(job: Omit<FigureInput, 'presets' | 'vendorPresets'>): Promise<FigureResult> {
  return exportWorker().figure(Comlink.transfer(job, job.parts.flatMap((p) => [p.positions, p.indices, ...(p.paint ? [p.paint] : [])].map((a) => (a as Float32Array).buffer as ArrayBuffer))));
}

/** As `figureInWorker`, but only to look at the plates. */
export function figureLookInWorker(job: Omit<FigureInput, 'presets' | 'vendorPresets'> & { parts: readonly { hidden?: Uint8Array }[] }): Promise<FigureLook> {
  return exportWorker().figureLook(Comlink.transfer(job, job.parts.flatMap((p) => [p.positions, p.indices, ...(p.paint ? [p.paint] : [])].map((a) => (a as Float32Array).buffer as ArrayBuffer))));
}

export function fineStampsInWorker(project: ExportJob['project'], catalog: ExportJob['catalog'], meshes: ExportJob['meshes']): Promise<BambuExportResult> {
  return exportWorker().fineStamps(project, catalog, meshes);
}

export function buildInWorker(job: ExportJob): Promise<BuildResult> {
  const buffers = job.meshes.flatMap(([, m]) => [(m.positions as Float32Array).buffer, (m.indices as Uint32Array).buffer]) as ArrayBuffer[];
  return exportWorker().build(Comlink.transfer(job, buffers));
}
