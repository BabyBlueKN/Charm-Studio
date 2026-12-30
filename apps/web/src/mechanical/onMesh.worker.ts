/// <reference lib="webworker" />
/** Cuts holes for hardware into opened models, off the screen's thread. */
import * as Comlink from 'comlink';
import { withoutHoles, type Ink, type MeshHole, type MeshNode, type Plain } from '@charm-studio/document';
import { loadEngine, type Engine } from '@charm-studio/mesh';
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import { holePart, ontoSurface, type HoledPart } from './onMesh';

let loading: Promise<Engine> | null = null;
const engine = (): Promise<Engine> => (loading ??= loadEngine(wasmUrl).catch((e: unknown) => { loading = null; throw e; }));

const api = {
  /** `node`: the model as it is, with the holes it has. Holes that were changed over by something else are part of it now. */
  async make(node: MeshNode, list: readonly MeshHole[], body: Ink, mirrored: boolean): Promise<HoledPart> {
    const { holes: _, ...bare } = node, plain: Plain = withoutHoles(node) ?? withoutHoles(bare)!, placed = list.map((h) => ontoSurface(plain, h));
    return holePart(await engine(), plain, placed, body, mirrored);
  },
};
export type HoleApi = typeof api;
Comlink.expose(api);
