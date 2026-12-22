/** Finishes the parts beside the model's own worker, so that the next cut does not have to wait: first pegs, then rooms inside. Ended when the parts change. */
import * as Comlink from 'comlink';
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import { hollowPart, loadEngine, pegMesh, pegParts, type HollowSizes, type PegJoint, type PegOverride, type PegShape, type PegSizes, type TriMesh } from '@charm-studio/mesh';

type Mesh = TriMesh & { source: Int32Array };
/** `holed`: the parts with holes for pegs, as they look. `parts`: these with the rooms inside. `roomsMm3`: for each part, 0 without a room, null when it failed and the part is still solid. */
export interface Finished { holed: Mesh[]; parts: Mesh[]; joints: PegJoint[]; shapes: TriMesh[]; roomsMm3: (number | null)[] }
const api = {
  /** `seated`: the parts that sit in a tapered seat, and take no peg. `hand`: the shape for all, and what was chosen by hand for a joint of two parts. */
  async make(given: Mesh[], pegs: PegSizes | null, hollow: (HollowSizes | null)[], seated: number[] = [], hand: { shape?: PegShape; joints: [number, number, PegOverride][]; layout?: number } = { joints: [] }): Promise<Finished> {
    const chosen = (a: number, b: number): PegOverride | undefined => hand.joints.find(([x, y]) => (x === a && y === b) || (x === b && y === a))?.[2];
    const engine = await loadEngine(wasmUrl), { parts: holed, joints } = pegs ? pegParts(engine, given, pegs, seated, { ...(hand.shape && { shape: hand.shape }), ...(hand.layout !== undefined && { layout: hand.layout }), joints: chosen }) : { parts: given, joints: [] };
    // One part that cannot be made hollow does not stop the others.
    const made = holed.map((p, i) => {
      try {
        return { room: hollow[i] ? hollowPart(engine, p, hollow[i]) : null, failed: false };
      } catch (e) {
        console.warn('A part could not be made hollow:', e);
        return { room: null, failed: true };
      }
    });
    return {
      holed, joints, parts: holed.map((p, i) => made[i]!.room?.mesh ?? p), roomsMm3: made.map((m) => (m.failed ? null : m.room?.hollowMm3 ?? 0)),
      shapes: pegs ? joints.flatMap((j) => j.pegs.map((p) => pegMesh(engine, p, pegs))) : [],
    };
  },
};
export type PegWorkerApi = typeof api;
Comlink.expose(api);
