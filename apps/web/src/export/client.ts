/** UI-side client for the export worker (created on first use). */
import * as Comlink from 'comlink';
import type { BambuExportResult } from '@webcad/bambu3mf';
import type { ExportJob, ExportWorkerApi } from './worker';

let api: Comlink.Remote<ExportWorkerApi> | null = null;

export function buildInWorker(job: ExportJob): Promise<BambuExportResult> {
  api ??= Comlink.wrap<ExportWorkerApi>(new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'export' }));
  const buffers = job.meshes.flatMap(([, m]) => [(m.positions as Float32Array).buffer, (m.indices as Uint32Array).buffer]) as ArrayBuffer[];
  return api.build(Comlink.transfer(job, buffers));
}
