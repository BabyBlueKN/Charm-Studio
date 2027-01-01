/** The cutting library, loaded when something has to be cut, and once. */
import { loadEngine, type Engine } from '@charm-studio/mesh';
import wasmUrl from 'manifold-3d/manifold.wasm?url';

let loading: Promise<Engine> | null = null;
export const engine = (): Promise<Engine> => (loading ??= loadEngine(wasmUrl).catch((e: unknown) => { loading = null; throw e; }));
