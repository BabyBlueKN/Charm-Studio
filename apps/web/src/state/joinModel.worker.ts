/** Joins shapes with an opened model, or cuts them out of it, away from the page. */
import * as Comlink from 'comlink';
import { joinShapes, loadEngine, type Joined, type JoinShape, type JoinWay } from '@charm-studio/mesh';
import wasmUrl from 'manifold-3d/manifold.wasm?url';

const api = {
  async join(shapes: JoinShape[], way: JoinWay): Promise<{ made: Joined } | { why: string }> {
    const engine = await loadEngine(wasmUrl);
    try {
      const made = joinShapes(engine, shapes, way);
      return Comlink.transfer({ made }, [made.positions.buffer, made.indices.buffer, made.shape.buffer, made.triangle.buffer]);
    } catch (e) {
      // What the user can put right is said in words, anything else is a fault.
      if (e instanceof Error && e.name === 'MeshError') return { why: e.message };
      throw e;
    }
  },
};
export type JoinModelApi = typeof api;
Comlink.expose(api);
