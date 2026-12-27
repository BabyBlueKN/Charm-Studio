/**
 * Protected places, in the worker: what was brushed with Protect stays protected for the other tools, until it is let go or another model is
 * opened. It is saved with the design (`Recipe.kept`). Part of the worker's own API (`worker.ts`); how a place is found again is in packages/mesh/src/protect.ts.
 */
import * as Comlink from 'comlink';
import { fromStretches, madeFine, Protection, stretches, type Pieces, type TriMesh } from '@charm-studio/mesh';

type Mesh = TriMesh & { source: Int32Array };
/**
 * Protected triangles of a part, as a step and a design keep them: stretches of them, the first of each and how many. `fineMm`: they are those of
 * the part divided as finely as this, as a brush had it: a part of a few large triangles has none that lie in the place alone. `pieces`: what lies on
 * larger triangles, by its places.
 */
export interface Spared { faces: number[]; fineMm?: number; pieces?: Pieces }
const fineOf = (mesh: Mesh, mm: number | undefined): Mesh => (mm ? madeFine(mesh, mm) as Mesh : mesh);
/** Null when they do not fit the part. */
export function guardOf(mesh: Mesh, { faces, fineMm, pieces }: Spared): Protection | null {
  const on = fineOf(mesh, fineMm), guard = (faces.length || pieces) && (!faces.length || faces.at(-2)! + faces.at(-1)! <= on.source.length) ? new Protection(on, fromStretches(faces, on.source.length), pieces) : null;
  return guard?.none ? null : guard;
}
export class KeptDesk {
  private now: { of: unknown; guard: Protection; id: number; fineMm?: number } | null = null;
  private last: { mesh: Mesh; as: string; guard: Protection } | null = null;
  private found = new WeakMap<Mesh, { id: number; spared: Spared | null }>();
  private count = 0;
  /** `model`: the model that is open, as it was placed. Another one has nothing protected. */
  constructor(private readonly model: () => unknown) {}
  get guard(): Protection | null { return this.now && this.now.of === this.model() ? this.now.guard : null; }
  set(mesh: Mesh, faces: ArrayLike<number>, fineMm?: number): void {
    const guard = new Protection(mesh, faces);
    this.now = guard.none ? null : { of: this.model(), guard, id: ++this.count, ...(fineMm && { fineMm }) };
  }
  clear(): void { this.now = null; }
  /** As it was saved with a design. False when it does not fit the part. */
  put(mesh: Mesh, spared: Spared): boolean {
    const guard = guardOf(mesh, spared);
    this.now = guard && { of: this.model(), guard, id: ++this.count, ...(spared.fineMm && { fineMm: spared.fineMm }) };
    return !!guard;
  }
  /** For a step: which triangles of the part are protected, and a number for this protection. Null when none are. */
  on(mesh: Mesh): (Spared & { id: number }) | null {
    const { guard } = this, { id, fineMm } = this.now ?? { id: 0 };
    if (!guard) return null;
    let had = this.found.get(mesh);
    if (had?.id !== id) {
      const divided = !!fineMm && !guard.allOn(mesh), on = divided ? fineOf(mesh, fineMm) : mesh, faces = stretches(guard.within(on).map((t) => (t >= 0 ? 1 : 0))), pieces = guard.pieces(on);
      this.found.set(mesh, had = { id, spared: faces.length || pieces ? { faces, ...(divided && { fineMm }), ...(pieces && { pieces }) } : null });
    }
    return had.spared && { ...had.spared, id };
  }
  /** Of a step, as it was saved with it. */
  of(mesh: Mesh, spared: Spared | null | undefined): Protection | null {
    if (!spared) return null;
    // Always from what is kept, and not from the one in use, so that a step comes out the same when it is made again. Most steps ask for the last one.
    const as = JSON.stringify([spared.faces, spared.fineMm, spared.pieces]);
    if (this.last?.mesh === mesh && this.last.as === as) return this.last.guard;
    const guard = guardOf(mesh, spared);
    if (!guard) throw new Error('What was protected does not fit this model any more, so nothing was changed.');
    this.last = { mesh, as, guard };
    return guard;
  }
  /** Whether what is protected on the whole model would stay as it is. */
  holds(from: Mesh, made: Mesh): boolean { return !this.guard || from.source.includes(-1) || this.guard.heldBy(made); }
}
/** A 1 for each corner of the picture of a part that is protected: it has the triangles of the part one after the other, without faces of a cut. */
export function cornersOf(mesh: Mesh, indices: ArrayLike<number>, corners: number, points: ArrayLike<number>): Uint8Array | null {
  const out = new Uint8Array(corners);
  let i = 0, some = false;
  for (let t = 0; t < mesh.source.length; t++) if (mesh.source[t] !== -1) for (let k = 0; k < 3; k++, i++) if (points[mesh.indices[3 * t + k]!]) { out[indices[i]!] = 1; some = true; }
  return some ? Comlink.transfer(out, [out.buffer]) : null;
}
