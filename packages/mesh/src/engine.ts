/** The cutting library (Manifold, WebAssembly). Load once per worker; its memory never shrinks, so restart the worker after heavy jobs. */
import Module from 'manifold-3d';
import type { Manifold, ManifoldToplevel } from 'manifold-3d';

export type Engine = ManifoldToplevel;

/** `wasmUrl` is for the browser, where the bundler decides where the .wasm file lives. */
export async function loadEngine(wasmUrl?: string): Promise<Engine> {
  const engine = await Module(wasmUrl ? { locateFile: () => wasmUrl } : undefined);
  engine.setup();
  return engine;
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
