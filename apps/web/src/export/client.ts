/** UI-side client for the export worker (created on first use). */
import * as Comlink from 'comlink';
import type { BambuExportResult, FigureResult } from '@charm-studio/bambu3mf';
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

export function figureInWorker(job: Parameters<ExportWorkerApi['figure']>[0]): Promise<FigureResult> {
  return exportWorker().figure(Comlink.transfer(job, job.parts.flatMap((p) => [p.positions, p.indices, ...(p.paint ? [p.paint] : [])].map((a) => (a as Float32Array).buffer as ArrayBuffer))));
}

/** As `figureInWorker`, but only to look at the plates. Null: without `parts`, when the worker does not have them any more. */
export function figureLookInWorker(job: Parameters<ExportWorkerApi['figureLook']>[0]): Promise<FigureLook | null> {
  return exportWorker().figureLook(Comlink.transfer(job, (job.parts ?? []).flatMap((p) => [p.positions, p.indices, ...(p.paint ? [p.paint] : [])].map((a) => (a as Float32Array).buffer as ArrayBuffer))));
}

export const figureCostInWorker = (job: Parameters<ExportWorkerApi['figureCost']>[0]) => exportWorker().figureCost(job);
export const figureFewerInWorker = (...ask: Parameters<ExportWorkerApi['figureFewer']>) => exportWorker().figureFewer(...ask);
export const figureShareInWorker = (job: Parameters<ExportWorkerApi['figureShare']>[0]) => exportWorker().figureShare(job);
export const holdInWorker = (mesh: Parameters<ExportWorkerApi['hold']>[0], supported: boolean) => exportWorker().hold(Comlink.transfer(mesh, [mesh.positions, mesh.indices].map((a) => (a as Float32Array).buffer as ArrayBuffer)), supported);
export const figureColoursInWorker = (key: string, plain: boolean) => exportWorker().figureColours(key, plain);
export const keepFigureInWorker = (job: Parameters<ExportWorkerApi['keepFigure']>[0]) => exportWorker().keepFigure(job);
export const loseFigureInWorker = (subject: string) => exportWorker().loseFigure(subject);
export const sheetAddInWorker = (ask: Parameters<ExportWorkerApi['sheetAdd']>[0]) => exportWorker().sheetAdd(ask);
export const sheetShapesInWorker = (ask: Parameters<ExportWorkerApi['sheetShapes']>[0]) => exportWorker().sheetShapes(Comlink.transfer(ask, ask.shapes.flatMap((s) => [s.positions, s.indices, ...(s.rgb ? [s.rgb] : [])].map((a) => a.buffer as ArrayBuffer))));
export const sheetHeldInWorker = (ask: Parameters<ExportWorkerApi['sheetHeld']>[0]) => exportWorker().sheetHeld(ask);
export const sheetScaleInWorker = (ids: readonly string[], by: number) => exportWorker().sheetScale(ids, by);
export const sheetTurnInWorker = (id: string, flat: boolean) => exportWorker().sheetTurn(id, flat);
export const sheetAwayInWorker = (id: string, on: boolean) => exportWorker().sheetAway(id, on);
export const saferInWorker = (...a: Parameters<ExportWorkerApi['safer']>) => exportWorker().safer(...a);
export const sheetShapeInWorker = (id: string) => exportWorker().sheetShape(id);
export const sheetLayInWorker = (downs: Parameters<ExportWorkerApi['sheetLay']>[0]) => exportWorker().sheetLay(downs);
export const sheetLaidBackInWorker = (ids: readonly string[]) => exportWorker().sheetLaidBack(ids);
export const sheetDropInWorker = (ids: readonly string[]): void => void exportWorker().sheetDrop(ids);
export const sheetLookInWorker = (job: Parameters<ExportWorkerApi['sheetLook']>[0]) => exportWorker().sheetLook(job);
export const sheetCostInWorker = async (job: Parameters<ExportWorkerApi['sheetLook']>[0]) => (await exportWorker().sheetLook(job, true)).cost;
export const sheetPaintInWorker = (id: string) => exportWorker().sheetPaint(id);
/** On the part that is painted now, whichever page began it. */
export const paintStrokeInWorker = (...ask: Parameters<ExportWorkerApi['paintStroke']>) => exportWorker().paintStroke(...ask);
export const paintAreaInWorker = (...ask: Parameters<ExportWorkerApi['paintArea']>) => exportWorker().paintArea(...ask);
export const paintStepInWorker = (what: Parameters<ExportWorkerApi['paintStep']>[0]) => exportWorker().paintStep(what);
export const sheetDrawnInWorker = (...ask: Parameters<ExportWorkerApi['sheetDrawn']>) => exportWorker().sheetDrawn(...ask);
export const sheetAsWasInWorker = (...ask: Parameters<ExportWorkerApi['sheetAsWas']>) => exportWorker().sheetAsWas(...ask);
export const sheetPaintCostInWorker = (job: Parameters<ExportWorkerApi['sheetPaintCost']>[0]) => exportWorker().sheetPaintCost(job);
export const sheetPaintEndInWorker = (keep: boolean) => exportWorker().sheetPaintEnd(keep);
export const splitPaintInWorker = (key: string, part: number) => exportWorker().splitPaint(key, part);
export const splitPaintCostInWorker = (way: Parameters<ExportWorkerApi['splitPaintCost']>[0]) => exportWorker().splitPaintCost(way);
export const splitPaintEndInWorker = (keep: boolean) => exportWorker().splitPaintEnd(keep);
export const sheetFileInWorker = (job: Parameters<ExportWorkerApi['sheetFile']>[0]) => exportWorker().sheetFile(job);
export const dropFigureInWorker = (): void => void (api && api.dropFigure());
export const filamentFactsInWorker = (names: readonly string[]) => exportWorker().filamentFacts(names);

export function fineStampsInWorker(project: ExportJob['project'], catalog: ExportJob['catalog'], meshes: ExportJob['meshes']): Promise<BambuExportResult> {
  return exportWorker().fineStamps(project, catalog, meshes);
}

export function buildInWorker(job: ExportJob): Promise<BuildResult> {
  const buffers = job.meshes.flatMap(([, m]) => [(m.positions as Float32Array).buffer, (m.indices as Uint32Array).buffer]) as ArrayBuffer[];
  return exportWorker().build(Comlink.transfer(job, buffers));
}
