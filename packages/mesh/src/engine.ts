/** The cutting library (Manifold, WebAssembly). Load once per worker; its memory never shrinks, so restart the worker after heavy jobs. */
import Module from 'manifold-3d';
import type { Manifold, ManifoldToplevel } from 'manifold-3d';

export type Engine = ManifoldToplevel;

/** The memory of each engine, as the WebAssembly module made it: the library does not hand it out itself. */
const memories = new WeakMap<Engine, WebAssembly.Memory>();

/** `wasmUrl` is for the browser, where the bundler decides where the .wasm file lives. */
export async function loadEngine(wasmUrl?: string): Promise<Engine> {
  // The module makes its memory itself and keeps it private: it is taken from the instance as the module is made, then let be.
  let memory: WebAssembly.Memory | undefined;
  const { instantiate, instantiateStreaming } = WebAssembly;
  const keep = <R extends WebAssembly.Instance | WebAssembly.WebAssemblyInstantiatedSource>(r: R): R => {
    const instance = r instanceof WebAssembly.Instance ? r : r.instance;
    memory = Object.values(instance.exports).find((v): v is WebAssembly.Memory => v instanceof WebAssembly.Memory) ?? memory;
    return r;
  };
  WebAssembly.instantiate = ((...a: Parameters<typeof instantiate>) => instantiate(...a).then(keep)) as typeof instantiate;
  if (instantiateStreaming) WebAssembly.instantiateStreaming = ((...a: Parameters<typeof instantiateStreaming>) => instantiateStreaming(...a).then(keep)) as typeof instantiateStreaming;
  let engine: Engine;
  try {
    engine = await Module(wasmUrl ? { locateFile: () => wasmUrl } : undefined);
  } finally {
    WebAssembly.instantiate = instantiate;
    if (instantiateStreaming) WebAssembly.instantiateStreaming = instantiateStreaming;
  }
  engine.setup();
  if (memory) memories.set(engine, memory);
  return engine;
}

/**
 * How many bytes of memory the engine holds now, 0 when that is not known. It never gets less: freed solids leave room in it for the
 * next ones, but the browser does not get it back until the worker ends. A wasm32 engine can hold 4 GiB at most.
 */
export function engineBytes(engine: Engine): number {
  return memories.get(engine)?.buffer.byteLength ?? 0;
}

/** The cutting library itself failed (out of memory, or a trap of its own): nothing more can be done with it, so this is never taken as a fault of the shape. */
export function isFatal(e: unknown): boolean {
  return e instanceof Error && /unreachable|aborted\(|memory access out of bounds|table index is out of bounds|allocation failed|out of memory/i.test(e.message);
}

/** Runs `job` and frees every solid handed to `own`, also when it throws. WebAssembly objects are not garbage collected. */
export function withSolids<T>(job: (own: <S extends Manifold>(solid: S) => S) => T): T {
  const all = new Solids();
  try {
    return job(all.own);
  } finally {
    all.free();
  }
}

/** Solids that live longer than one job. */
export class Solids {
  private all: Manifold[] = [];
  readonly own = <S extends Manifold>(solid: S): S => {
    this.all.push(solid);
    return solid;
  };
  free(): void {
    for (const s of this.all) s.delete();
    this.all = [];
  }
}
