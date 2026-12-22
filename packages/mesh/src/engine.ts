/** The cutting library (Manifold, WebAssembly). Load once per worker; its memory never shrinks, so restart the worker after heavy jobs. */
import Module from 'manifold-3d';
import type { Manifold, ManifoldToplevel } from 'manifold-3d';

export type Engine = ManifoldToplevel;

/** The memory of each engine, as the WebAssembly module made it: the library does not hand it out itself. */
const memories = new WeakMap<Engine, WebAssembly.Memory>();

/** Where the library's .wasm file is when no address is given: beside its module, in Node (tests and tools). */
async function wasmNextToModule(): Promise<string> {
  // A name the bundler does not follow: in the browser an address is always given, and this is never reached.
  const node = 'node:module', { createRequire } = (await import(/* @vite-ignore */ node)) as typeof import('node:module');
  return createRequire(import.meta.url).resolve('manifold-3d/manifold.wasm');
}
/** The library's WebAssembly, made from `source`: an address (streamed where the browser can, else from its bytes), or a file in Node. */
async function instantiate(source: { url: string } | { file: string }, imports: WebAssembly.Imports): Promise<WebAssembly.WebAssemblyInstantiatedSource> {
  if ('file' in source) {
    const fs = 'node:fs/promises', { readFile } = (await import(/* @vite-ignore */ fs)) as typeof import('node:fs/promises');
    return WebAssembly.instantiate(await readFile(source.file), imports);
  }
  const { url } = source;
  if (typeof WebAssembly.instantiateStreaming === 'function') {
    try {
      return await WebAssembly.instantiateStreaming(fetch(url), imports);
    } catch {
      // A server that does not say it is WebAssembly: the bytes are read as they are below.
    }
  }
  const response = await fetch(url);
  if (!response.ok) throw new Error(`The cutting library could not be loaded (${response.status}).`);
  return WebAssembly.instantiate(await response.arrayBuffer(), imports);
}

/**
 * `wasmUrl` is for the browser, where the bundler decides where the .wasm file lives. The module is made through Emscripten's
 * `instantiateWasm`, so that its memory, which the library keeps to itself, is known from the instance (`engineBytes`); nothing global
 * is changed, and each engine has its own.
 */
export async function loadEngine(wasmUrl?: string): Promise<Engine> {
  const source = wasmUrl ? { url: wasmUrl } : { file: await wasmNextToModule() };
  let memory: WebAssembly.Memory | undefined, failed!: (e: unknown) => void;
  const broken = new Promise<never>((_, reject) => { failed = reject; });
  const options = {
    locateFile: () => ('url' in source ? source.url : source.file),
    instantiateWasm(imports: WebAssembly.Imports, done: (instance: WebAssembly.Instance, module: WebAssembly.Module) => void): object {
      instantiate(source, imports).then(({ instance, module }) => {
        memory = Object.values(instance.exports).find((v): v is WebAssembly.Memory => v instanceof WebAssembly.Memory);
        done(instance, module);
      }, failed);
      return {}; // the exports come later, through `done`
    },
  };
  const engine = await Promise.race([(Module as unknown as (o: typeof options) => Promise<Engine>)(options), broken]);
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
