/// <reference lib="webworker" />
import * as Comlink from 'comlink';
import wasmUrl from 'replicad-opencascadejs/wasm?url';
import { initOCCT } from './occt/init';
import { Evaluator } from './occt/evaluator';
import type { EvalRequest, EvalResponse, ExactFaceHit, ExportMesh, ExportRequest, FaceQuery, PropertiesQuery, PropertiesResult } from './types';

const evaluator = new Evaluator();

const api = {
  async init(): Promise<{ ms: number }> {
    const t0 = performance.now();
    await initOCCT(wasmUrl);
    return { ms: performance.now() - t0 };
  },
  async evaluate(req: EvalRequest): Promise<EvalResponse> {
    // Meshes stay cached in the worker, so they are structured-cloned rather than transferred.
    return evaluator.evaluate(req);
  },
  async exportMeshes(req: ExportRequest): Promise<ExportMesh[]> {
    const meshes = await evaluator.exportMeshes(req);
    return Comlink.transfer(meshes, meshes.flatMap((m) => [m.positions.buffer, m.indices.buffer]));
  },
  /** Lets a newer edit cancel the evaluation that is running now. */
  supersede(generation: number): void {
    evaluator.supersede(generation);
  },
  async exportStl(req: ExportRequest): Promise<{ bytes: Uint8Array; objects: number; triangles: number }> {
    const r = await evaluator.exportStl(req);
    return Comlink.transfer(r, [r.bytes.buffer]);
  },
  resolveFace(q: FaceQuery): Promise<ExactFaceHit | null> {
    return evaluator.resolveFace(q);
  },
  properties(q: PropertiesQuery): Promise<PropertiesResult> {
    return evaluator.properties(q);
  },
  async exportStep(req: ExportRequest): Promise<Uint8Array> {
    const bytes = await evaluator.exportStep(req);
    return Comlink.transfer(bytes, [bytes.buffer]);
  },
  reset(): void {
    evaluator.reset();
  },
  stats(): { shapes: number; meshes: number } {
    return evaluator.stats();
  },
};

export type KernelWorkerApi = typeof api;
Comlink.expose(api);
