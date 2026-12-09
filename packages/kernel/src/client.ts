import * as Comlink from 'comlink';
import type { Project } from '@webcad/document';
import type { KernelWorkerApi } from './worker';
import type { EvalResponse, ExactFaceHit, ExportMesh, FaceQuery, MeshData, NodeResult, RenderQuality } from './types';

export type KernelStatus = 'loading' | 'ready' | 'busy' | 'error';

export interface KernelSnapshot {
  generation: number;
  /** The exact document state these results were computed from. */
  project: Project;
  results: Map<string, NodeResult>;
  meshes: Map<string, MeshData>;
  timings: EvalResponse['timings'];
}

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
  status: KernelStatus = 'loading';
  lastError: string | null = null;
  onStatus: (s: KernelStatus) => void = () => {};
  onResult: (snap: KernelSnapshot) => void = () => {};

  constructor(
    private readonly hangTimeoutMs = 60000,
    /** During a continuous burst of edits, still publish at least this often (ms). */
    private readonly maxStaleMs = 250,
  ) {
    this.start();
  }

  private start(): void {
    this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'geometry-kernel' });
    this.worker.addEventListener('error', (e) => this.fail(`Geometry worker error: ${e.message}`));
    this.api = Comlink.wrap<KernelWorkerApi>(this.worker);
    this.meshes.clear();
    this.setStatus('loading');
    this.initPromise = this.api.init().then(
      () => this.setStatus('ready'),
      (e: unknown) => this.fail(`Could not load the geometry kernel: ${String(e)}`),
    );
  }

  private setStatus(s: KernelStatus): void {
    this.status = s;
    this.onStatus(s);
  }

  private fail(msg: string): void {
    this.lastError = msg;
    this.setStatus('error');
    this.settleWaiters(false);
  }

  ready(): Promise<void> {
    return this.initPromise;
  }

  /** Request evaluation of a document state. Returns immediately; results arrive via onResult. */
  update(project: Project, quality: RenderQuality): void {
    const generation = ++this.generation;
    this.pending = { project, quality, generation };
    if (this.running) void this.api.supersede(generation).catch(() => {});
    void this.pump();
  }

  private async pump(): Promise<void> {
    if (this.running) return;
    this.running = true;
    let lastOk = true;
    try {
      await this.initPromise;
      while (this.pending && this.status !== 'error') {
        const { project, quality, generation } = this.pending;
        this.pending = null;
        this.setStatus('busy');
        let timer: ReturnType<typeof setTimeout> | undefined;
        const timeout = new Promise<never>((_, rej) => {
          timer = setTimeout(() => rej(new Error('Geometry evaluation timed out')), this.hangTimeoutMs);
        });
        try {
          const res = await Promise.race([
            this.api.evaluate({ generation, nodes: project.nodes, rootIds: project.rootIds, quality, knownMeshKeys: [...this.meshes.keys()] }),
            timeout,
          ]);
          if (res.cancelled) continue;
          for (const r of res.results) if (r.mesh && r.meshKey) this.meshes.set(r.meshKey, r.mesh);
          // A newer state is queued: skip publishing this one, unless the display would
          // otherwise go stale during a long burst of edits.
          if (this.pending && performance.now() - this.lastPublishAt < this.maxStaleMs) continue;
          if (generation <= this.publishedGeneration) continue;
          const results = new Map<string, NodeResult>();
          for (const r of res.results) results.set(r.id, r);
          this.pruneMeshes(results);
          this.publishedGeneration = generation;
          this.lastPublishAt = performance.now();
          this.lastError = null;
          lastOk = true;
          this.onResult({ generation, project, results, meshes: this.meshes, timings: res.timings });
        } catch (e) {
          lastOk = false;
          if (String(e).includes('timed out')) {
            this.restart();
            this.pending = this.pending ?? { project, quality, generation };
            await this.initPromise;
          } else {
            this.lastError = e instanceof Error ? e.message : String(e);
          }
        } finally {
          clearTimeout(timer);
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

  restart(): void {
    this.worker.terminate();
    this.start();
  }

  async exportMeshes(project: Project, only?: string[]): Promise<ExportMesh[]> {
    await this.initPromise;
    return this.api.exportMeshes({ nodes: project.nodes, rootIds: project.rootIds, ...(only ? { only } : {}) });
  }

  /** Binary STL, encoded in the worker. */
  async exportStl(project: Project, only?: string[]): Promise<{ bytes: Uint8Array; objects: number; triangles: number }> {
    await this.initPromise;
    return this.api.exportStl({ nodes: project.nodes, rootIds: project.rootIds, ...(only ? { only } : {}) });
  }

  async exportStep(project: Project, only?: string[]): Promise<Uint8Array> {
    await this.initPromise;
    return this.api.exportStep({ nodes: project.nodes, rootIds: project.rootIds, ...(only ? { only } : {}) });
  }

  /** Snap a display pick to the exact B-rep face (point and outward normal, world space). */
  async resolveFace(q: FaceQuery): Promise<ExactFaceHit | null> {
    await this.initPromise;
    return this.api.resolveFace(q);
  }

  dispose(): void {
    this.worker.terminate();
  }
}
