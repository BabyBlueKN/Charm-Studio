/**
 * Runs the print check (W-62b) for one part in a worker, on the mesh that is exported (never the display mesh), placed as the part
 * stands now. Read only: it changes nothing. A job that is no longer wanted is stopped: the caller aborts it when the dialog closes
 * or the part changes, and it gives up when the selection or the open design changes. A worker that fails (it stops with an error,
 * runs out of memory or sends what cannot be read) or takes longer than `CHECK_TIME_MS` ends the check with a plain message, and a
 * part with more than `CHECK_MAX_TRIANGLES` is not checked, so "Checking…" never stays for ever.
 */
import type { Remote } from 'comlink';
import { hasFixedPrintPart, topLevelSelection } from '@charm-studio/document';
import { docStore, kernel, resultsAreCurrent, useApp } from '../state/app';
import { partsNotReady } from '../state/wording';
import type { PartCheck } from './printCheck';
import type { PrintCheckApi } from './printCheck.worker';
import { checkInWorker } from './checkWorker';

export { CHECK_MAX_TRIANGLES, CHECK_TIME_MS } from './checkWorker';

export interface CheckedPart extends PartCheck {
  /** The mesh that was checked, in world space: the map is drawn on it. */
  positions: Float32Array;
  indices: Uint32Array;
}

const newWorker = (): Worker => new Worker(new URL('./printCheck.worker.ts', import.meta.url), { type: 'module', name: 'print-check' });

/** The check of part `id`, or undefined when it is no longer wanted. Cookie parts are not checked: they keep their standard position. */
export async function checkPart(id: string, signal: AbortSignal): Promise<CheckedPart | undefined> {
  const epoch = docStore.loadEpoch;
  const current = () => !signal.aborted && docStore.loadEpoch === epoch && topLevelSelection(docStore.project, useApp.getState().selection)[0] === id;
  if (!docStore.project.nodes[id] || hasFixedPrintPart(docStore.project, id)) return;
  const ok = await kernel.whenIdle();
  if (!current()) return;
  if (!ok || !resultsAreCurrent()) throw new Error(partsNotReady('The print check', kernel.lastError));
  const [mesh] = await kernel.exportMeshes(docStore.project, [id]);
  if (!current() || !mesh) return;
  const check = await checkInWorker(newWorker, (api: Remote<PrintCheckApi>) => api.check(mesh.positions, mesh.indices), mesh.indices.length / 3, signal);
  return current() ? { ...check, positions: mesh.positions, indices: mesh.indices } : undefined;
}
