/**
 * Moves an area of a model with a soft edge: an arm goes away from the dress, a braid to the side. Most of the area goes along whole; towards its
 * edge it goes less and less, and the edge itself and all that lies beside the area stay to the last bit. So it bends near the place where it is
 * joined, and nothing is torn: only points are moved, the triangles and their colours stay as they are.
 *
 * How far a point goes along depends on how far it is from the edge of the area in a straight line, not along the skin: all round an arm that is
 * the same, however rough its triangles are, so that a round arm stays round where it bends.
 */
import { TriTree } from './tree';
import { MeshError, type TriMesh, type Vec3 } from './types';
import { neighboursOf } from './regions';

export interface SoftMoveSizes {
  /** From the edge of the area it takes this far until it goes along whole, mm. */
  softMm: number;
  offset: Vec3;
}

export class SoftMover {
  /** The points that may move, and how far each is from the edge of the area, mm. */
  readonly points: Uint32Array;
  private readonly far: Float32Array;
  /** The middle of what goes along. */
  readonly middle: Vec3;
  /** The furthest any point is from the edge: a softer one leaves nothing that goes along whole. */
  readonly furthestMm: number;
  constructor(readonly mesh: TriMesh, chosen: Uint8Array, near: Int32Array = neighboursOf(mesh.indices, mesh.positions.length / 3)) {
    const { positions: p, indices: x } = mesh, rim: number[] = [], mine = new Uint8Array(p.length / 3);
    if (chosen.length !== x.length / 3) throw new MeshError('bad-pick', 'This was chosen on another model.');
    for (let i = 0; i < x.length; i++) {
      const t = Math.floor(i / 3);
      if (!chosen[t]) continue;
      mine[x[i]!] = 1;
      const u = near[i]!;
      if (u < 0 || !chosen[u]) rim.push(x[i]!, x[i % 3 === 2 ? i - 2 : i + 1]!, x[i]!);
    }
    if (!rim.length) throw new MeshError('bad-pick', mine.includes(1) ? 'All of the model is chosen. Choose only what should move.' : 'Choose what should move.');
    const edge = new TriTree(p, Uint32Array.from(rim));
    // A point of the area that also belongs to a triangle beside it lies on the edge.
    for (let i = 0; i < x.length; i++) if (!chosen[Math.floor(i / 3)]) mine[x[i]!] = 0;
    const points: number[] = [], far: number[] = [], sum: Vec3 = [0, 0, 0];
    mine.forEach((yes, v) => {
      if (!yes) return;
      points.push(v);
      far.push(edge.nearest(p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!));
      for (let k = 0; k < 3; k++) sum[k]! += p[3 * v + k]!;
    });
    if (!points.length) throw new MeshError('bad-pick', 'This place is too small to move. Choose a larger one.');
    this.points = Uint32Array.from(points);
    this.far = Float32Array.from(far);
    this.middle = sum.map((v) => v / points.length) as Vec3;
    this.furthestMm = far.reduce((m, v) => Math.max(m, v), 0);
  }
  /** How much of the way each of `points` goes, 0 to 1. */
  shares(softMm: number): Float32Array {
    return this.far.map((d) => { const s = Math.min(1, d / Math.max(1e-6, softMm)); return s * s * (3 - 2 * s); });
  }
  /** All points of the model, as they are then. */
  moved({ softMm, offset }: SoftMoveSizes): Float32Array {
    const { points } = this, out = Float32Array.from(this.mesh.positions), share = this.shares(softMm);
    points.forEach((v, i) => { for (let k = 0; k < 3; k++) out[3 * v + k] = out[3 * v + k]! + share[i]! * offset[k]!; });
    return out;
  }
}

/**
 * The skin within `radiusMm` of places on the model, as a brush goes over it: only what hangs together with the triangle that was touched, so
 * that the dress behind a braid is not taken with it. Adds to `on`.
 */
export function brushArea(mesh: TriMesh, near: Int32Array, tree: TriTree, touched: readonly { triangle: number; at: Vec3 }[], radiusMm: number, on: Uint8Array): Uint8Array {
  const { positions: p, indices: x } = mesh, r = radiusMm;
  for (const { triangle, at } of touched) {
    const inside = new Set<number>();
    tree.query(at[0] - r, at[1] - r, at[2] - r, at[0] + r, at[1] + r, at[2] + r, (t) => {
      const q = [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3 - at[k]!);
      if (q[0]! * q[0]! + q[1]! * q[1]! + q[2]! * q[2]! <= r * r) inside.add(t);
    });
    const work = [triangle];
    inside.delete(triangle);
    while (work.length) {
      const t = work.pop()!;
      on[t] = 1;
      for (let k = 0; k < 3; k++) { const u = near[3 * t + k]!; if (inside.delete(u)) work.push(u); }
    }
  }
  return on;
}
