/// <reference lib="webworker" />
import * as Comlink from 'comlink';
import { getOC } from 'replicad';
import wasmUrl from 'replicad-opencascadejs/wasm?url';
import { initOCCT } from './occt/init';
import { measureSet, stampSpan, shapeTrial, sharedShapeSize } from './occt/sizing';
import { outlineTrial } from './occt/sizing';
import { Evaluator } from './occt/evaluator';
import type { ExactWalls } from './occt/holeWalls';
import { isWasmFault } from './occt/fault';
import { readStep } from './occt/step';
import { canMake, cookiePreviewRegions, widenedCookieShape, type CookiePreviewRegions } from './occt/stampNodes';
import type { Region } from '@charm-studio/contours';
import type { CutterSettings, SceneNode, StampNode } from '@charm-studio/document';
import type { CutQuery, EvalRequest, EvalResponse, ExactFaceHit, ExportMesh, ExportRequest, FaceQuery, PropertiesQuery, PropertiesResult, WallsQuery } from './types';

const evaluator = new Evaluator();

let stallMs = 0;

/**
 * Run a kernel call; a WebAssembly fault also crashes the worker (after the call has rejected), so
 * the client restarts the kernel with fresh memory and re-evaluates the design (client.ts).
 */
async function guarded<T>(f: () => Promise<T> | T): Promise<T> {
  try {
    return await f();
  } catch (e) {
    if (isWasmFault(e)) {
      setTimeout(() => {
        throw e;
      });
    }
    throw e;
  }
}

const api = {
  measureSet, stampSpan, shapeTrial, sharedShapeSize,
  outlineTrial,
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
    return guarded(() => evaluator.evaluate(req));
  },
  async exportMeshes(req: ExportRequest): Promise<ExportMesh[]> {
    const meshes = await guarded(() => evaluator.exportMeshes(req));
    return Comlink.transfer(meshes, meshes.flatMap((m) => [m.positions.buffer, m.indices.buffer]));
  },
  /** Makes these parts and throws them away: what every set needs is loaded then, and the engine has run (see the page's state/warmUp.ts). */
  async warmUp(req: Pick<EvalRequest, 'nodes' | 'rootIds'>): Promise<void> {
    const other = new Evaluator();
    try {
      await guarded(() => other.evaluate({ ...req, generation: 0, quality: 'quality', knownMeshKeys: [] }));
    } finally {
      other.reset();
    }
  },
  /** Builds parts that will most likely be added next, and keeps them for that (evaluator.ts). */
  prepare(req: Pick<EvalRequest, 'nodes' | 'rootIds' | 'quality'>): Promise<void> {
    return guarded(() => evaluator.prepare(req));
  },
  /** Lets a newer edit cancel the evaluation that is running now. */
  supersede(generation: number): void {
    evaluator.supersede(generation);
  },
  async exportStl(req: ExportRequest): Promise<{ bytes: Uint8Array; objects: number; triangles: number }> {
    const r = await guarded(() => evaluator.exportStl(req));
    return Comlink.transfer(r, [r.bytes.buffer]);
  },
  resolveFace(q: FaceQuery): Promise<ExactFaceHit | null> {
    return evaluator.resolveFace(q);
  },
  properties(q: PropertiesQuery): Promise<PropertiesResult> {
    return guarded(() => evaluator.properties(q));
  },
  holeWalls(q: WallsQuery): Promise<ExactWalls[] | null> {
    return guarded(() => evaluator.holeWalls(q));
  },
  canCut(q: CutQuery): Promise<boolean> {
    return guarded(() => evaluator.canCut(q));
  },
  async exportStep(req: ExportRequest): Promise<Uint8Array> {
    const bytes = await guarded(() => evaluator.exportStep(req));
    return Comlink.transfer(bytes, [bytes.buffer]);
  },
  /** Display-only cookie outlines for a stamp (2D; never part of an export). */
  cookiePreview(stamp: StampNode, settings: CutterSettings, withCutter?: boolean): CookiePreviewRegions {
    return cookiePreviewRegions(stamp, settings, withCutter);
  },
  /** The shape the cookie should follow so that the dough holds together (2D). */
  widenCookie(stamp: StampNode, settings: CutterSettings): Region[] {
    return widenedCookieShape(stamp, settings);
  },
  /** Whether changed parts could be made, before the change is offered. */
  canMake(nodes: Record<string, SceneNode>): Promise<boolean> {
    return guarded(() => canMake(nodes));
  },
  /** A STEP file as parts for the document (in a worker of its own, see stepReader.ts). */
  readStep(bytes: ArrayBuffer, fileName: string) {
    return readStep(new Uint8Array(bytes), fileName);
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
