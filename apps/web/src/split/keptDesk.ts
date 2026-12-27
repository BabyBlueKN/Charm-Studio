/**
 * Protected places, in the worker: what was brushed with Protect stays protected for the tools that work on one place, until it is let go or
 * another model is opened. Part of the worker's own API (`worker.ts`); how a place is found again is in packages/mesh/src/protect.ts.
 */
import * as Comlink from 'comlink';
import { fromStretches, Protection, stretches, type TriMesh } from '@charm-studio/mesh';

type Mesh = TriMesh & { source: Int32Array };
export class KeptDesk {
  private now: { of: unknown; guard: Protection; id: number } | null = null;
  private count = 0;
  /** `model`: the model that is open, as it was placed. Another one has nothing protected. */
  constructor(private readonly model: () => unknown) {}
  get guard(): Protection | null { return this.now && this.now.of === this.model() ? this.now.guard : null; }
  set(mesh: Mesh, faces: ArrayLike<number>): void {
    const guard = new Protection(mesh, faces);
    this.now = guard.none ? null : { of: this.model(), guard, id: ++this.count };
  }
  clear(): void { this.now = null; }
  /** For a step: which triangles of the part are protected, and a number for this protection. Null when none are. */
  on(mesh: Mesh): { faces: number[]; id: number } | null {
    const faces = this.guard && stretches(this.guard.faces(mesh));
    return faces?.length ? { faces, id: this.now!.id } : null;
  }
  /** Of a step, as it was saved with it. */
  of(mesh: Mesh, faces: readonly number[] | undefined): Protection | null {
    if (!faces) return null;
    // The one in use is what most steps are made with: it has been found on this part already.
    const now = this.guard;
    return now && JSON.stringify(stretches(now.faces(mesh))) === JSON.stringify(faces) ? now : new Protection(mesh, fromStretches(faces, mesh.source.length));
  }
}
/** A 1 for each corner of the picture of a part that is protected: it has the triangles of the part one after the other, without faces of a cut. */
export function cornersOf(mesh: Mesh, indices: ArrayLike<number>, corners: number, points: ArrayLike<number>): Uint8Array | null {
  const out = new Uint8Array(corners);
  let i = 0, some = false;
  for (let t = 0; t < mesh.source.length; t++) if (mesh.source[t] !== -1) for (let k = 0; k < 3; k++, i++) if (points[mesh.indices[3 * t + k]!]) { out[indices[i]!] = 1; some = true; }
  return some ? Comlink.transfer(out, [out.buffer]) : null;
}
