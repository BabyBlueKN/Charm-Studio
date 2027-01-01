/**
 * For tests: whole browser windows of the app without a browser. Each has its own copy of the app's code with its model worker, as two tabs
 * have; what the browser keeps (IndexedDB, localStorage) is the same for all. Exact shapes are boxes, since the kernel does not run here.
 */
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { vi } from 'vitest';
import type { Project } from '@charm-studio/document';

type WorkerKind = 'model' | 'pegs' | 'shared' | 'ready';
type Jobs = Record<string, (...args: unknown[]) => unknown>;
interface Inside { jobs: Record<WorkerKind, Jobs>; /** Runs before the answer of a job in a worker comes back. */ late: ((job: string) => void | Promise<void>) | null; /** Jobs that a test does not need, with what comes back at once. */ instead?: Record<string, unknown> }
/** What stands between the page and its workers, for one window: each has workers of its own. */
function comlinkOf(own: Inside): object {
  const kindOf = (jobs: Jobs): WorkerKind => (jobs['look'] && jobs['make'] ? 'ready' : jobs['make'] ? 'pegs' : jobs['nodes'] ? 'shared' : 'model');
  // Each live model worker keeps its room until it ends.
  const rooms: { user?: { ended?: boolean }; jobs: Jobs }[] = [];
  const jobsOf = (worker: { of: WorkerKind; ended?: boolean }): Jobs => {
    if (worker.of !== 'model') return own.jobs[worker.of];
    const room = rooms.find((r) => r.user === worker) ?? rooms.find((r) => !r.user || r.user.ended);
    if (!room) throw new Error('No free model worker in this window.');
    room.user = worker;
    return room.jobs;
  };
  return {
    expose: (jobs: Jobs) => {
      const kind = kindOf(jobs);
      if (kind !== 'model' || !rooms.length) own.jobs[kind] = jobs;
      if (kind === 'model') rooms.push({ jobs });
    }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v,
    wrap: (worker: { of: WorkerKind; ended?: boolean }) => new Proxy({}, { get: (_, job: string) => (job === 'then' ? undefined : async (...args: unknown[]) => {
      // Nothing comes back from a worker that was ended.
      if (worker.ended) return new Promise(() => undefined);
      if (own.instead && job in own.instead) return structuredClone(own.instead[job]);
      // Copied, as between a page and a worker.
      const out = structuredClone(await jobsOf(worker)[job]!(...args.map((a) => (typeof a === 'function' ? a : structuredClone(a)))));
      await own.late?.(job);
      return out;
    }) }),
  };
}
class Kept implements Storage {
  private readonly m = new Map<string, string>();
  get length(): number { return this.m.size; }
  key(i: number): string | null { return [...this.m.keys()][i] ?? null; }
  getItem(k: string): string | null { return this.m.get(k) ?? null; }
  setItem(k: string, v: string): void { this.m.set(k, v); }
  removeItem(k: string): void { this.m.delete(k); }
  clear(): void { this.m.clear(); }
}
/** The kernel: each exact shape is a box as large as its numbers say, moved but not turned. */
function kernelHere(): object {
  return {
    KernelClient: class {
      status = 'ready'; lastError = null; onCrash = null; onStatus = null; onResult = null;
      update(): void { /* nothing is drawn */ }
      whenIdle(): Promise<boolean> { return Promise.resolve(true); }
      exportMeshes(p: Project, only: string[] = p.rootIds): Promise<unknown[]> {
        // As the real one: what is hidden is not made.
        return Promise.resolve(only.filter((id) => p.nodes[id]!.visible).map((id) => {
          const boxes: number[][] = [], add = (at: number[], n: Project['nodes'][string]): void => {
            const here = n.transform.position.map((v, k) => v + at[k]!);
            if (n.kind === 'group') n.childIds.forEach((c) => add(here, p.nodes[c]!)); else boxes.push(here);
          };
          add([0, 0, 0], p.nodes[id]!);
          return { id, name: p.nodes[id]!.name, color: p.nodes[id]!.color, ...boxMesh(boxes, 10) };
        }));
      }
    },
  };
}
export function boxMesh(at: number[][], size: number): { positions: Float32Array; indices: Uint32Array } {
  const F = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
  const C = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
  return { positions: Float32Array.from(at.flatMap((o) => C.flatMap((c) => c.map((v, k) => v * size + o[k]!)))), indices: Uint32Array.from(at.flatMap((_, i) => F.map((v) => v + 8 * i))) };
}

const load = async () => ({
  model: await import('../split/model'), shared: await import('./sharedModel'), app: await import('./app'), tabs: await import('./tabs'), designs: await import('./designs'), ui: await import('./uiMode'),
  doc: await import('@charm-studio/document'), bar: await import('../ui/AppTabs'),
  undo: await import('./oneUndo'), actions: await import('./actions'),
  outstanding: (await import('./outstanding')).outstanding,
  hand: { ...(await import('../split/sculpt')), ...(await import('../split/rebuilt')), ...(await import('../split/kept')) },
  paint: { ...(await import('../split/paintPart')), ...(await import('../split/byHand')), ...(await import('../split/inkChoice')) },
});
export type Win = Awaited<ReturnType<typeof load>> & { inside: Inside; session: Storage };
/** Opens a window of the app. `session`: of the window that is reloaded. */
export async function openWindow(session: Storage = new Kept()): Promise<Win> {
  vi.resetModules();
  const inside: Inside = { jobs: { model: {}, pegs: {}, shared: {}, ready: {} }, late: null };
  vi.doMock('comlink', () => comlinkOf(inside));
  vi.doMock('@charm-studio/kernel/browser', kernelHere);
  vi.doMock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
  vi.stubGlobal('sessionStorage', session);
  await import('../split/worker');
  // Undo can reopen the original file while the current model and the cuts for Redo still have workers.
  // Load all three while this window owns the Comlink mock. A later import would register in the newest window.
  for (const room of [1, 2]) await import(/* @vite-ignore */ `../split/worker.ts?room=${room}`);
  await import('../split/ready.worker');
  await import('../split/pegs.worker');
  await import('./shared.worker');
  return { ...(await load()), inside, session };
}
/** A browser in which nothing is kept yet. */
export function browserHere(): void {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('localStorage', new Kept());
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('addEventListener', () => undefined);
  vi.stubGlobal('removeEventListener', () => undefined);
  vi.stubGlobal('requestAnimationFrame', (f: () => void) => setTimeout(f, 0));
  vi.stubGlobal('cancelAnimationFrame', (n: number) => clearTimeout(n));
  vi.stubGlobal('confirm', () => true);
  vi.stubGlobal('Worker', class { of: string; ended = false; constructor(url: URL) { const u = String(url); this.of = u.includes('ready.worker') ? 'ready' : u.includes('pegs.worker') ? 'pegs' : u.includes('shared.worker') ? 'shared' : 'model'; } terminate(): void { this.ended = true; } postMessage(): void { /* nothing listens */ } });
}
