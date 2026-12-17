/** Works out the pegs beside the model's own worker, so that the next cut does not have to wait for them. Ended when the parts change. */
import * as Comlink from 'comlink';
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import { findPegs, loadEngine, makePegs, pegMesh, type PegJoint, type PegSizes, type TriMesh } from '@charm-studio/mesh';

type Mesh = TriMesh & { source: Int32Array };
const api = {
  async make(parts: Mesh[], sizes: PegSizes): Promise<{ parts: Mesh[]; joints: PegJoint[]; shapes: TriMesh[] }> {
    const plan = findPegs(parts, sizes), engine = await loadEngine(wasmUrl), r = makePegs(engine, parts, plan, sizes);
    return { ...r, shapes: r.joints.flatMap((j) => j.pegs.map((p) => pegMesh(engine, p, sizes))) };
  },
};
export type PegWorkerApi = typeof api;
Comlink.expose(api);
