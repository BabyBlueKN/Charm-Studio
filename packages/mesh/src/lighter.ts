/**
 * A model with fewer triangles, for splitting: the same shape to within a small distance, and the same edges between the groups it is given
 * (colours), so that a cut along a colour still follows the colour exactly. Models made by AI often have far more triangles than a 0.4 mm
 * nozzle can show; every step of a split costs time for each of them.
 */
import { prepare, type Local } from './cut';
import { withSolids, type Engine } from './engine';
import { TriTree } from './tree';
import { MeshError } from './types';

export interface Lighter {
  mesh: Local;
  /** Triangles before and after. */
  before: number;
  after: number;
}

/**
 * `group`: a number for each triangle; edges between two groups are kept where they are. `toleranceMm`: how far the surface may move.
 * Each new triangle remembers the triangle of the file nearest to it in its own group (`source`), so a choice made on the whole model,
 * such as a colour, means the same on this one. Gives back the model as it was when it is not a closed solid or nothing would be saved.
 */
export function lighter(engine: Engine, mesh: Local, group: ArrayLike<number>, toleranceMm: number): Lighter {
  const before = mesh.indices.length / 3, same = { mesh, before, after: before };
  return withSolids((own) => {
    let made: { positions: Float32Array; indices: Uint32Array; ids: Uint32Array };
    try {
      // One closed body at a time, as a cut takes them: the library would join bodies that touch.
      const bodies = prepare(engine, mesh, own).bodies, positions: number[] = [], indices: number[] = [], ids: number[] = [];
      for (const { part } of bodies) {
        const m = new engine.Mesh64({
          numProp: 3, vertProperties: Float64Array.from(part.positions), triVerts: part.indices,
          runIndex: new Uint32Array([0, part.indices.length]), runOriginalID: new Uint32Array([engine.Manifold.reserveIDs(1)]),
          faceID: Uint32Array.from(part.source, (s) => group[s]!),
        });
        const q = own(own(new engine.Manifold(m)).simplify(toleranceMm)).getMesh64(), at = positions.length / 3;
        // One by one: spread into a call, hundreds of thousands of numbers overflow the stack.
        for (let i = 0; i < q.vertProperties.length; i++) positions.push(q.vertProperties[i]!);
        for (let i = 0; i < q.triVerts.length; i++) indices.push(q.triVerts[i]! + at);
        for (let i = 0; i < q.faceID.length; i++) ids.push(q.faceID[i]!);
      }
      made = { positions: Float32Array.from(positions), indices: Uint32Array.from(indices), ids: Uint32Array.from(ids) };
    } catch (e) {
      // Only a model the library cannot take is given back as it was; a fault here is not hidden.
      if (e instanceof MeshError || (e instanceof Error && e.name === 'ManifoldError')) return same;
      throw e;
    }
    const after = made.indices.length / 3;
    if (after >= 0.95 * before) return same;
    // The triangle of the file each new one stands for: the nearest in its own group.
    const trees = new Map<number, { tree: TriTree; of: number[] }>();
    for (let t = 0; t < before; t++) {
      const g = group[t]!;
      let e = trees.get(g);
      if (!e) trees.set(g, (e = { tree: null as unknown as TriTree, of: [] }));
      e.of.push(t);
    }
    for (const e of trees.values()) e.tree = new TriTree(mesh.positions, Uint32Array.from(e.of.flatMap((t) => [mesh.indices[3 * t]!, mesh.indices[3 * t + 1]!, mesh.indices[3 * t + 2]!])));
    const mid = (p: ArrayLike<number>, x: ArrayLike<number>, t: number, k: number): number => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3;
    const source = new Int32Array(after);
    for (let t = 0; t < after; t++) {
      const e = trees.get(made.ids[t]!)!, c = [0, 1, 2].map((k) => mid(made.positions, made.indices, t, k));
      let best = -1, far = Infinity;
      for (let r = 4 * toleranceMm + 0.5; best < 0; r *= 2) {
        e.tree.query(c[0]! - r, c[1]! - r, c[2]! - r, c[0]! + r, c[1]! + r, c[2]! + r, (i) => {
          const d = Math.hypot(...[0, 1, 2].map((k) => mid(mesh.positions, e.tree.idx, i, k) - c[k]!));
          if (d < far) [best, far] = [i, d];
        });
      }
      source[t] = mesh.source[e.of[best]!]!;
    }
    return { mesh: { positions: made.positions, indices: made.indices, source }, before, after };
  });
}
