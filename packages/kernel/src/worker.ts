/// <reference lib="webworker" />
import * as Comlink from 'comlink';
import { getOC } from 'replicad';
import wasmUrl from 'replicad-opencascadejs/wasm?url';
import { initOCCT } from './occt/init';
import { Evaluator } from './occt/evaluator';
import { cookiePreviewRegions, type CookiePreviewRegions } from './occt/stampNodes';
import type { StampNode } from '@charm-studio/document';
import type { EvalRequest, EvalResponse, ExactFaceHit, ExportMesh, ExportRequest, FaceQuery, PropertiesQuery, PropertiesResult } from './types';

const evaluator = new Evaluator();

let stallMs = 0;

import { contactProof } from './occt/contactProof';
import { sizeArtwork } from './occt/sizeArtwork';
import { reliefPreview } from './occt/relief';
const api = {
  reliefPreview, sizeArtwork, contactProof,
  async init(): Promise<{ ms: number }> {
    const t0 = performance.now();
    await initOCCT(wasmUrl);
    return { ms: performance.now() - t0 };
  },
  async evaluate(req: EvalRequest): Promise<EvalResponse> {
    if (stallMs > 0) {
      // Tests only: behave like a design that takes too long (blocks the worker like OCCT does).
      const until = Date.now() + stallMs;
      while (Date.now() < until) {
        /* busy */
      }
    }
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
  /** Display-only cookie outlines for a stamp (2D; never part of an export). */
  cookiePreview(stamp: StampNode, clearanceMm: number): CookiePreviewRegions {
    return cookiePreviewRegions(stamp, clearanceMm);
  },
  reset(): void {
    evaluator.reset();
  },
  /** Cache sizes and the WebAssembly heap (bytes), for memory checks. */
  stats(): { shapes: number; meshes: number; wasmHeapBytes: number } {
    let wasmHeapBytes = 0;
    try {
      wasmHeapBytes = (getOC() as unknown as { wasmMemory?: WebAssembly.Memory }).wasmMemory?.buffer.byteLength ?? 0;
    } catch {
      /* not initialised yet */
    }
    return { ...evaluator.stats(), wasmHeapBytes };
  },
  /** Error-recovery tests: make the worker fail the way an uncaught error or a WASM abort does. */
  /** Tests only: make every evaluation block the worker for this long (0 = off). */
  stallForTest(ms: number): void {
    stallMs = ms;
  },
  crashForTest(): void {
    setTimeout(() => {
      throw new Error('Simulated kernel crash');
    });
  },
};

export type KernelWorkerApi = typeof api;
Comlink.expose(api);
