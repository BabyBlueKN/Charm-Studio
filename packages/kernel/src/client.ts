import type { measureSet, stampSpan, shapeTrial, sharedShapeSize } from './occt/sizing';
import type { outlineTrial } from './occt/sizing';
import * as Comlink from 'comlink';
import type { Region } from '@charm-studio/contours';
import { isPiece, type HoleAsk, type Project, type CutterSettings, type SceneNode, type StampNode } from '@charm-studio/document';
import type { CookiePreviewRegions } from './occt/stampNodes';
import type { KernelWorkerApi } from './worker';
import type { EvalResponse, ExactFaceHit, ExportMesh, FaceQuery, MeshData, NodeResult, PropertiesResult, RenderQuality } from './types';
import type { ExactWalls } from './occt/holeWalls';

export type KernelStatus = 'loading' | 'ready' | 'busy' | 'error';

export interface KernelSnapshot {
  generation: number;
  /** The exact document state these results were computed from. */
  project: Project;
  results: Map<string, NodeResult>;
  meshes: Map<string, MeshData>;
  timings: EvalResponse['timings'];
}

/** Solids opened from a file can hold thousands of faces: their time to be built and drawn grows with what is stored (a part of 1,174 faces, 146,000 characters, took 5 to 30 s). */
function openedAllowanceMs(p: Project): number {
  let chars = 0;
  for (const n of Object.values(p.nodes)) if (n.kind === 'imported') chars += n.shape.length;
  return Math.min(600_000, chars * 0.2);
}

/** Each piece of a cut part is cut again when its design is opened, which takes long for a part of very many faces. */
const piecesAllowanceMs = (p: Project): number => Math.min(600_000, Object.values(p.nodes).filter(isPiece).length * 60_000);

/** Trying a cut: a stamp with 100,000 faces took OCCT 3 minutes on a busy computer. */
const CUT_MS_PER_FACE = 5;

interface Pending {
  project: Project;
  quality: RenderQuality;
  generation: number;
}

/**
 * Main-thread client for the geometry worker.
 *
 * - Each requested document state gets a generation number when it is requested. If an older
 *   evaluation is still running, the worker is told immediately so it stops at its next yield.
 * - A result is published only if no newer state is waiting, so consumers never treat an old
 *   result as current. `whenIdle()` resolves true only when the newest requested state was
 *   evaluated successfully; tools that need exact bounds must check it.
 * - If the worker hangs it is restarted and state is rebuilt from the document.
 */
export class KernelClient {
  private worker!: Worker;
  private api!: Comlink.Remote<KernelWorkerApi>;
  private generation = 0;
  private meshes = new Map<string, MeshData>();
  private pending: Pending | null = null;
  private running = false;
  private initPromise!: Promise<void>;
  /** Generation of the newest successfully published result. */
  private publishedGeneration = -1;
  private lastPublishAt = 0;
  private published = new Map<string, NodeResult>();
  status: KernelStatus = 'loading';
  lastError: string | null = null;
  onStatus: (s: KernelStatus) => void = () => {};
  onResult: (snap: KernelSnapshot) => void = () => {};
  /** The worker crashed and was restarted automatically (the message is the worker's error). */
  onCrash: (message: string) => void = () => {};
  /** Last requested document state, re-evaluated after a crash. */
  private lastRequest: { project: Project; quality: RenderQuality; generation: number } | null = null;
  private crashedGeneration = -1;

  constructor(
    private hangTimeoutMs = 60000,
    /** During a continuous burst of edits, still publish at least this often (ms). */
    private readonly maxStaleMs = 250,
  ) {
    this.start();
  }

  private start(): void {
    const epoch = ++this.epoch;
    this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'geometry-kernel' });
    this.worker.addEventListener('error', (e) => {
      if (epoch !== this.epoch) return;
      e.preventDefault();
      // A crash (uncaught error, WASM abort) restarts the worker once and re-evaluates the current
      // design; the document is the truth, so nothing is lost. A second crash on the same design
      // is reported instead of looping.
      const generation = this.lastRequest?.generation ?? -1;
      if (this.crashedGeneration === generation) {
        this.fail(`The geometry kernel stopped twice on this design (${e.message || 'worker error'}). Reload the page, then undo the last change.`);
        return;
      }
      this.crashedGeneration = generation;
      this.onCrash(e.message || 'worker error');
      this.restart();
      if (this.lastRequest) {
        this.pending ??= this.lastRequest;
        void this.pump();
      }
    });
    this.api = Comlink.wrap<KernelWorkerApi>(this.worker);
    this.meshes.clear();
    this.setStatus('loading');
    // The previous worker's initialisation will never answer now: release whoever waits on it, so
    // they move on to this one (review round 2, 2026-12-11: a crash during a restart's
    // initialisation left the evaluation loop waiting forever).
    this.endInit?.();
    const replaced = new Promise<void>((resolve) => (this.endInit = resolve));
    if (this.crashNextInit) {
      this.crashNextInit = false;
      void this.api.crashForTest().catch(() => {});
    }
    const init = this.api.init().then(
      async () => {
        if (this.stallMs) await this.api.stallForTest(this.stallMs);
        // A recoverable error (a design that timed out) stays shown until the next edit.
        if (epoch === this.epoch && this.status !== 'error') this.setStatus('ready');
      },
      (e: unknown) => {
        if (epoch === this.epoch) this.fail(`Could not load the geometry kernel: ${String(e)}`);
      },
    );
    this.initPromise = Promise.race([init, replaced]);
  }

  private endInit: (() => void) | null = null;
  private crashNextInit = false;

  /** Wait for the current worker's initialisation, following restarts that happen meanwhile. */
  private async initialised(): Promise<void> {
    for (;;) {
      const epoch = this.epoch;
      await this.initPromise;
      if (epoch === this.epoch) return;
    }
  }

  private setStatus(s: KernelStatus): void {
    this.status = s;
    this.onStatus(s);
  }

  /** Fatal failure: every waiting caller is settled, nothing is left hanging. */
  private fail(msg: string): void {
    this.lastError = msg;
    this.setStatus('error');
    this.rejectOutstanding(new Error(msg));
    this.settleWaiters(false);
  }

  /** Worker instance counter: replies from a terminated worker are ignored. */
  private epoch = 0;
  private outstanding = new Set<(e: Error) => void>();

  private rejectOutstanding(e: Error): void {
    const all = [...this.outstanding];
    this.outstanding.clear();
    for (const reject of all) reject(e);
  }

  /**
   * Call the worker with a deadline. Rejects if the kernel is unavailable, fails, restarts, or
   * does not answer in time; a reply from a previous worker instance is never returned.
   */
  private async call<T>(label: string, fn: (api: Comlink.Remote<KernelWorkerApi>) => Promise<T>, timeoutMs: number): Promise<T> {
    await this.initialised();
    if (this.status === 'error') throw new Error(this.lastError ?? 'The geometry kernel is unavailable');
    const epoch = this.epoch;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let reject!: (e: Error) => void;
    const abort = new Promise<never>((_, rej) => {
      reject = rej;
      timer = setTimeout(() => rej(new Error(`${label} timed out after ${Math.round(timeoutMs / 1000)} s`)), timeoutMs);
    });
    this.outstanding.add(reject);
    try {
      const res = await Promise.race([fn(this.api), abort]);
      if (epoch !== this.epoch) throw new Error(`${label} was interrupted because the geometry kernel restarted`);
      return res;
    } finally {
      clearTimeout(timer);
      this.outstanding.delete(reject);
    }
  }

  ready(): Promise<void> {
    return this.initialised();
  }

  /** Request evaluation of a document state. Returns immediately; results arrive via onResult. */
  update(project: Project, quality: RenderQuality): void {
    if (this.status === 'error' && this.recoverable) {
      // The design that timed out was replaced (undo, or any other edit): carry on with a fresh worker.
      this.recoverable = false;
      this.lastError = null;
      this.restart();
    }
    const generation = ++this.generation;
    this.pending = { project, quality, generation };
    this.lastRequest = this.pending;
    if (this.running) void this.api.supersede(generation).catch(() => {});
    void this.pump();
  }

  private async pump(): Promise<void> {
    if (this.running) return;
    this.running = true;
    let lastOk = true;
    try {
      await this.initialised();
      while (this.pending && this.status !== 'error') {
        const { project, quality, generation } = this.pending;
        this.pending = null;
        this.setStatus('busy');
        const epoch = this.epoch;
        try {
          const res = await this.call(
            'Geometry evaluation',
            (api) => api.evaluate({ generation, filamentColours: Object.fromEntries(project.printing.filaments.map(f => [f.id, f.hex])), nodes: project.nodes, rootIds: project.rootIds, quality, knownMeshKeys: [...this.meshes.keys()] }),
            this.hangTimeoutMs + openedAllowanceMs(project) + piecesAllowanceMs(project),
          );
          // A reply from a replaced worker, or after a fatal error, is never published.
          if (res.cancelled || epoch !== this.epoch || (this.status as KernelStatus) === 'error') continue;
          for (const r of res.results) if (r.mesh && r.meshKey) this.meshes.set(r.meshKey, r.mesh);
          // A newer state is queued: skip publishing this one, unless the display would
          // otherwise go stale during a long burst of edits.
          if (this.pending && performance.now() - this.lastPublishAt < this.maxStaleMs) continue;
          if (generation <= this.publishedGeneration) continue;
          const results = new Map<string, NodeResult>();
          for (const r of res.results) results.set(r.id, r);
          this.pruneMeshes(results);
          this.publishedGeneration = generation;
          this.published = results;
          this.lastPublishAt = performance.now();
          this.lastError = null;
          lastOk = true;
          this.onResult({ generation, project, results, meshes: this.meshes, timings: res.timings });
        } catch (e) {
          lastOk = false;
          if (String(e).includes('timed out')) {
            // One restart per hanging document state; a state that hangs again is reported, not retried forever.
            const newer = this.pending as Pending | null; // set by update() while this call was waiting
            if (this.timedOutGeneration === generation && newer && newer.generation > generation) {
              // The design changed while it hung (an undo during the retry): drop the hung state and
              // evaluate the newer one on a fresh worker instead of reporting an error for it.
              this.restart();
              await this.initialised();
              continue;
            }
            if (this.timedOutGeneration === generation) {
              // Stop the hung computation with a fresh worker; the error stays until the design
              // changes (undo, or any edit), which recovers without reloading the page.
              this.worker.terminate();
              this.recoverable = true;
              this.fail(`Geometry evaluation keeps timing out for this design (over ${Math.round((this.hangTimeoutMs + openedAllowanceMs(project) + piecesAllowanceMs(project)) / 1000)} s). Undo the last change to continue.`);
              break;
            }
            this.timedOutGeneration = generation;
            this.restart();
            this.pending = this.pending ?? { project, quality, generation };
            await this.initialised();
          } else {
            this.lastError = e instanceof Error ? e.message : String(e);
          }
        }
      }
    } finally {
      this.running = false;
      if (this.status === 'busy') this.setStatus('ready');
      if (this.status === 'error') {
        // Never re-pump after a fatal error (an init failure would otherwise loop forever).
        this.pending = null;
        this.settleWaiters(false);
      } else if (this.pending) {
        void this.pump();
      } else {
        this.settleWaiters(lastOk && this.publishedGeneration === this.generation);
      }
    }
  }

  private idleWaiters: Array<(ok: boolean) => void> = [];

  private settleWaiters(ok: boolean): void {
    const waiters = this.idleWaiters;
    this.idleWaiters = [];
    for (const w of waiters) w(ok);
  }

  /**
   * Resolves once the most recently requested document state has been processed: true if its
   * results were published, false if evaluation failed or the kernel is unavailable.
   */
  whenIdle(): Promise<boolean> {
    if (this.status === 'error') return Promise.resolve(false);
    if (!this.running && !this.pending) return Promise.resolve(this.publishedGeneration === this.generation);
    return new Promise((r) => this.idleWaiters.push(r));
  }

  private pruneMeshes(results: Map<string, NodeResult>): void {
    const used = new Set([...results.values()].map((r) => r.meshKey).filter(Boolean));
    if (this.meshes.size > 200) for (const k of [...this.meshes.keys()]) if (!used.has(k)) this.meshes.delete(k);
  }

  private timedOutGeneration = -1;
  /** The current error clears on the next document change (a design that took too long). */
  private recoverable = false;
  private stallMs = 0;

  /** Tests only: shorten the hang deadline and make every evaluation block the worker (0 = off). */
  async stallForTest(stallMs: number, hangTimeoutMs: number): Promise<void> {
    this.stallMs = stallMs;
    this.hangTimeoutMs = hangTimeoutMs;
    if (this.status === 'error') return; // applied by the next worker
    await this.call('Stall test', (api) => api.stallForTest(stallMs), 10000);
  }

  /** Replace the worker. Calls still waiting on the old worker are rejected. */
  restart(): void {
    this.worker.terminate();
    this.rejectOutstanding(new Error('The geometry kernel restarted'));
    this.start();
  }

  exportMeshes(project: Project, only?: string[]): Promise<ExportMesh[]> {
    return this.call('Mesh export', (api) => api.exportMeshes({ nodes: project.nodes, rootIds: project.rootIds, ...(only ? { only } : {}) }), this.hangTimeoutMs * 2 + openedAllowanceMs(project));
  }

  /** Binary STL, encoded in the worker. */
  exportStl(project: Project, only?: string[]): Promise<{ bytes: Uint8Array; objects: number; triangles: number }> {
    return this.call('STL export', (api) => api.exportStl({ nodes: project.nodes, rootIds: project.rootIds, ...(only ? { only } : {}) }), this.hangTimeoutMs * 2 + openedAllowanceMs(project));
  }

  exportStep(project: Project, only?: string[]): Promise<Uint8Array> {
    return this.call('STEP export', (api) => api.exportStep({ nodes: project.nodes, rootIds: project.rootIds, ...(only ? { only } : {}) }), this.hangTimeoutMs * 2 + openedAllowanceMs(project));
  }

  /** Has the worker make a set and throw it away, so that the first one of a visit is not slower than the next. */
  warmUp(project: Project): Promise<void> {
    return this.call('Warming up', (api) => api.warmUp({ nodes: project.nodes, rootIds: project.rootIds }), this.hangTimeoutMs);
  }

  /** Has the worker build parts that will most likely be added next: then nobody waits for them. An edit made meanwhile goes first. */
  prepare(project: Pick<Project, 'nodes' | 'rootIds'>, quality: RenderQuality): Promise<void> {
    return this.call('Building ahead', (api) => api.prepare({ nodes: project.nodes, rootIds: project.rootIds, quality }), this.hangTimeoutMs);
  }

  measureSet(...args: Parameters<typeof measureSet>) {
    return this.call('Measure cookie set', (api) => api.measureSet(...args), this.hangTimeoutMs);
  }

  stampSpan(...args: Parameters<typeof stampSpan>) {
    return this.call('Measure stamp span', (api) => api.stampSpan(...args), this.hangTimeoutMs);
  }

  /** One stamp size for several designs of the same shape (a list of names with one cutter). */
  sharedShapeSize(...args: Parameters<typeof sharedShapeSize>) {
    return this.call('Size the names', (api) => api.sharedShapeSize(...args), this.hangTimeoutMs);
  }

  shapeTrial(...args: Parameters<typeof shapeTrial>) {
    return this.call('Size cookie shape', (api) => api.shapeTrial(...args), this.hangTimeoutMs);
  }

  /** The set for a drawn cookie outline (W-63). */
  outlineTrial(...args: Parameters<typeof outlineTrial>) {
    return this.call('Size drawn cookie', (api) => api.outlineTrial(...args), this.hangTimeoutMs);
  }

  /** Display-only cookie outlines (what the cutter cuts and the stamp presses); never exported. */
  cookiePreview(stamp: StampNode, settings: CutterSettings, withCutter = false): Promise<CookiePreviewRegions> {
    return this.call('Cookie preview', (api) => api.cookiePreview(stamp, settings, withCutter), this.hangTimeoutMs);
  }

  /** The shape the stamp's cookie should follow so that no part of it is too thin to cut. */
  widenCookie(stamp: StampNode, settings: CutterSettings): Promise<Region[]> {
    return this.call('Widen the cookie', (api) => api.widenCookie(stamp, settings), this.hangTimeoutMs);
  }

  /** Whether these stamps and cutters could be made. */
  canMake(nodes: Record<string, SceneNode>): Promise<boolean> {
    return this.call('Try a change', (api) => api.canMake(nodes), this.hangTimeoutMs);
  }

  /** Snap a display pick to the exact B-rep face (point and outward normal, world space). */
  resolveFace(q: FaceQuery): Promise<ExactFaceHit | null> {
    return this.call('Face measurement', (api) => api.resolveFace(q), 15000);
  }

  /** Exact volume, area and centre of mass of one or two objects, and the distance between two. */
  properties(project: Project, ids: string[]): Promise<PropertiesResult> {
    return this.call('Measurement', (api) => api.properties({ nodes: project.nodes, rootIds: project.rootIds, ids }), 30000);
  }

  /** How much plastic is left round a hole for hardware in an exact part. */
  holeWalls(project: Project, id: string, holeId: string, asks: HoleAsk[]): Promise<ExactWalls[] | null> {
    return this.call('Looking at the walls', (api) => api.holeWalls({ nodes: project.nodes, id, holeId, asks }), 30000);
  }

  /** Whether the straight cut set up in `trial` gives two closed pieces that are the part together. */
  async canCut(trial: Project, partId: string, pieceIds: string[]): Promise<boolean> {
    const faces = (this.meshes.get(this.published.get(partId)?.meshKey ?? '')?.faceGroups.length ?? 0) / 3;
    try {
      return await this.call('The cut', (api) => api.canCut({ nodes: trial.nodes, partId, pieceIds }), this.hangTimeoutMs * 2 + openedAllowanceMs(trial) + faces * CUT_MS_PER_FACE);
    } catch (e) {
      // The worker would go on with it, and everything after would wait.
      if (String(e).includes('timed out')) this.stopCut();
      throw e;
    }
  }

  /** Give up the cut that is being tried: one step of OCCT cannot be interrupted, so a new worker takes over. */
  stopCut(): void {
    this.restart();
    if (this.lastRequest) this.update(this.lastRequest.project, this.lastRequest.quality);
  }

  /** Worker cache sizes and WebAssembly heap size (memory checks). */
  stats(): Promise<{ shapes: number; meshes: number; wasmHeapBytes: number }> {
    return this.call('Kernel statistics', (api) => api.stats(), 10000);
  }

  /** Tests only: the next worker that starts crashes while it initialises. */
  crashNextInitForTest(): void {
    this.crashNextInit = true;
  }

  /** Tests only: crash the worker as an uncaught error would. */
  crashForTest(): Promise<void> {
    return this.call('Crash test', (api) => api.crashForTest(), 10000);
  }

  dispose(): void {
    this.worker.terminate();
  }
}
