/**
 * Free what touches, as the model's worker has it: tried in a worker of its own (`free.worker.ts`), looked at, and only then made a step of the
 * model. Part of the worker's own API (`worker.ts`).
 */
import * as Comlink from 'comlink';
import type { MeshHealth, TriMesh } from '@charm-studio/mesh';
import type { FreeWorkerApi } from './free.worker';
import type { FreeMade, FreeResult } from './freeJob';
import { cameFree, type FreeStep } from './recipe';
import type { Health, PartData } from './worker';

type Mesh = TriMesh & { source: Int32Array };
export interface FreeTried { results: FreeResult[]; slits: FreeMade['slits']; /** The model as it would be; null when nothing came free. */ part: PartData | null; /** The surface goes through itself somewhere, as it did before. */ older: boolean }
interface Given {
  part(key: string): Mesh;
  dataOf(key: string, mesh: Mesh): PartData;
  buffersOf(d: PartData): Transferable[];
  /** Three bytes for each triangle; null when it has no colours. */
  colours(mesh: Mesh): Promise<Uint8Array | null>;
  /** Why it may not become this: a place that is protected would change. */
  against(from: Mesh, made: Mesh): string | null;
  /** Makes it the part called so. */
  keep(key: string, mesh: Mesh, health: MeshHealth, from: Mesh): void;
}
const STOPPED = 'This needs more memory than this browser gives. Nothing was changed.';
const about = ({ things, sizes, slit }: FreeStep['free']): string => JSON.stringify([things, sizes, slit]);

export function freeDesk({ part, dataOf, buffersOf, colours, against, keep }: Given) {
  let end: (() => void) | null = null;
  /** What was tried last: keeping it is the same work, already done. */
  let tried: { from: Mesh; about: string; mesh: Mesh; health: MeshHealth } | null = null;
  const stop = (): void => { end?.(); end = null; };
  /** Null when it was stopped. */
  async function run(mesh: Mesh, { things, sizes, slit }: FreeStep['free'], onThing?: (index: number) => void): Promise<FreeMade | null> {
    stop();
    const worker = new Worker(new URL('./free.worker.ts', import.meta.url), { type: 'module', name: 'free' });
    let mine!: () => void;
    const stopped = new Promise<null>((resolve, reject) => { mine = () => { worker.terminate(); resolve(null); }; worker.onerror = () => reject(new Error(STOPPED)); });
    end = mine;
    try {
      const paint = await Promise.race([colours(mesh), stopped]);
      if (end !== mine) return null;
      const { positions, indices, source } = mesh, job = Comlink.wrap<FreeWorkerApi>(worker).free({ positions, indices, source }, things, sizes, paint, onThing && Comlink.proxy((i: number) => { if (end === mine) onThing(i); }), slit);
      return await Promise.race([job as Promise<FreeMade>, stopped]).catch((e: unknown) => { throw e instanceof Error && /memory|allocation|array length|array buffer/i.test(e.message) ? new Error(STOPPED) : e; });
    } finally {
      worker.terminate();
      if (end === mine) end = null;
    }
  }
  const healthOf = (h: MeshHealth): Health => ({ ready: h.ready, bodies: h.shells, issues: h.issues.map(({ kind, count, at }) => ({ kind, count, shown: at.length })) });
  return {
    /** Frees things without changing the model, to be looked at first. What is refused says why; the others go on. */
    async freeTry(key: string, step: FreeStep['free'], onThing?: (index: number) => void): Promise<FreeTried | null> {
      const from = part(key);
      tried = null;
      const r = await run(from, step, onThing);
      if (!r) return null;
      if (!r.mesh || !r.health) return { results: r.results, slits: r.slits, part: null, older: false };
      const why = against(from, r.mesh);
      if (why) return { results: r.results.map((w) => w ?? why), slits: r.slits, part: null, older: false };
      tried = { from, about: about(cameFree(step, r.results, r.slits)), mesh: r.mesh, health: r.health };
      const d = dataOf(key, r.mesh);
      return Comlink.transfer({ results: r.results, slits: r.slits, part: d, older: r.health.issues.some((i) => i.count > 0) }, buffersOf(d));
    },
    /** Does it for good: what was tried when it is the same, else, as when a saved model is opened, once more. All of it has to come free, as it did then. */
    async free(key: string, step: FreeStep['free']): Promise<{ part: PartData; health: Health } | null> {
      const from = part(key), known = tried?.from === from && tried.about === about(step) ? tried : null, r = known ?? (await run(from, step));
      if (!r) return null;
      if (!r.mesh || !r.health || ('results' in r && r.results.some((w) => w !== null))) throw new Error('What was freed before could not be freed again the same way.');
      const name = `${key}.1`;
      keep(name, r.mesh, r.health, from);
      tried = null;
      const d = dataOf(name, r.mesh);
      return Comlink.transfer({ part: d, health: healthOf(r.health) }, buffersOf(d));
    },
    /** Stops it, and forgets what was tried. */
    noFree(): void { stop(); tried = null; },
  };
}
