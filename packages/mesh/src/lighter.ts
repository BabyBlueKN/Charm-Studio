/**
 * A model with fewer triangles, for splitting: the same shape to within a small distance, and the same edges between the groups and the
 * paints it is given, so that a cut along a colour still follows the colour exactly and a painted detail inside a part stays painted.
 * Models made by AI often have far more triangles than a 0.4 mm nozzle can show; every step of a split costs time for each of them.
 */
import { prepare, type Local } from './cut';
import { withSolids, type Engine } from './engine';
import { edges, triangleArea, volume } from './topology';
import { toTriangle, TriTree } from './tree';
import { MeshError } from './types';

/** What a lighter body must hold to be taken; a body that does not is kept as it was. */
export const lighterSizes = {
  /** The whole model is given back as it was when fewer than this share of its triangles would be saved. */
  leastSaving: 0.05,
  /** How far the new surface may be from the old one and the old from the new, in tolerances. */
  deviationTimes: 2,
  /** How much the volume of a body may change, as a share of it. Never more than its area times the tolerance. */
  volumeShare: 0.02,
  /** How much the area of one paint on a body may change, as a share of it; its edge may also move by the tolerance. */
  paintShare: 0.02,
  /** Most corners of the old model that are measured against the new surface, spread evenly. */
  samples: 60_000,
};

export interface Lighter {
  mesh: Local;
  /** Triangles before and after. */
  before: number;
  after: number;
  /** Closed bodies kept as they were, because lighter they would have lost their shape, their paint or themselves. */
  asWas: number;
}

/**
 * `group`: a number for each triangle (a small whole number, the part it goes to). `paint`: a number for each triangle, the same for the
 * same paint; without it only the groups count. Edges between two groups, two paints, and between the surface of the file, a cut face and
 * a made face are kept where they are. `toleranceMm`: how far the surface may move.
 * Each new triangle remembers the triangle of the file nearest to it on its own body, in its own group and paint (`source`), so a choice
 * made on the whole model, such as a colour, means the same on this one. A body that would lose its shape or paint is kept as it was.
 * Gives back the model as it was when it is not a closed solid or nothing would be saved.
 */
export function lighter(engine: Engine, mesh: Local, group: ArrayLike<number>, toleranceMm: number, paint?: ArrayLike<number>): Lighter {
  const before = mesh.indices.length / 3, same: Lighter = { mesh, before, after: before, asWas: 0 };
  // One number for each (group, paint, kind of face) that occurs: the library keeps the edge between two of them.
  const numbers = new Map<number, number>(), key = new Uint32Array(before);
  for (let t = 0; t < before; t++) {
    const s = mesh.source[t]!, kind = s >= 0 ? 0 : s === -1 ? 1 : 2, code = (group[t]! * 3 + kind) * 2 ** 32 + (paint ? paint[t]! >>> 0 : 0);
    let k = numbers.get(code);
    if (k === undefined) numbers.set(code, (k = numbers.size));
    key[t] = k;
  }
  return withSolids((own) => {
    let bodies: Local[];
    try {
      // One closed body at a time, as a cut takes them: the library would join bodies that touch.
      bodies = prepare(engine, mesh, own).bodies.map((b) => b.part);
    } catch (e) {
      // Only a model the library cannot take is given back as it was; a fault here is not hidden.
      if (e instanceof MeshError) return same;
      throw e;
    }
    const made: Local[] = [];
    let after = 0, asWas = 0, corners = 0;
    for (const part of bodies) {
      let light: Local | null;
      try {
        light = lightBody(engine, mesh, part, key, numbers.size, toleranceMm);
      } catch (e) {
        if (!(e instanceof Error && e.name === 'ManifoldError')) throw e;
        light = null;
      }
      if (!light) asWas++;
      // `part.source` numbers the triangles of `mesh`; what goes out numbers those of the file.
      const m = light ?? { positions: part.positions, indices: part.indices, source: part.source.map((t) => mesh.source[t]!) };
      made.push(m);
      after += m.indices.length / 3;
      corners += m.positions.length / 3;
    }
    if (after > (1 - lighterSizes.leastSaving) * before) return { ...same, asWas };
    const positions = new Float32Array(3 * corners), indices = new Uint32Array(3 * after), source = new Int32Array(after);
    let v = 0, t = 0;
    for (const m of made) {
      positions.set(m.positions, 3 * v);
      for (let i = 0; i < m.indices.length; i++) indices[3 * t + i] = m.indices[i]! + v;
      source.set(m.source, t);
      v += m.positions.length / 3;
      t += m.indices.length / 3;
    }
    return { mesh: { positions, indices, source }, before, after, asWas };
  });
}

/** One closed body with fewer triangles and the file triangle of each, or null when it would not be the same body any more. */
function lightBody(engine: Engine, mesh: Local, part: Local, key: Uint32Array, keys: number, toleranceMm: number): Local | null {
  const { deviationTimes, volumeShare, paintShare, samples } = lighterSizes, old = part.indices.length / 3;
  const light = withSolids((own) => {
    const m = new engine.Mesh64({
      numProp: 3, vertProperties: Float64Array.from(part.positions), triVerts: part.indices,
      runIndex: new Uint32Array([0, part.indices.length]), runOriginalID: new Uint32Array([engine.Manifold.reserveIDs(1)]),
      faceID: Uint32Array.from(part.source, (t) => key[t]!),
    });
    const q = own(own(new engine.Manifold(m)).simplify(toleranceMm)).getMesh64();
    return { positions: Float32Array.from(q.vertProperties), indices: Uint32Array.from(q.triVerts), ids: Uint32Array.from(q.faceID) };
  });
  const { positions, indices, ids } = light, count = indices.length / 3;
  // A very small body is gone altogether; one that saves nothing is better kept exactly.
  if (!count || count >= old || ids.length !== count) return null;

  // Still closed, and as many shells as before: no neck fell apart, no hollow closed.
  const e = edges(indices);
  if (e.open.length || e.nonManifold.length || e.flipped.length || e.shells !== edges(part.indices).shells) return null;

  // Each paint covers as much as before, give or take its edge moving by the tolerance, and none is gone.
  const was = new Float64Array(keys), is = new Float64Array(keys);
  let area = 0;
  for (let t = 0; t < old; t++) {
    const a = triangleArea(part.positions, part.indices, t);
    was[key[part.source[t]!]!]! += a;
    area += a;
  }
  for (let t = 0; t < count; t++) {
    if (ids[t]! >= keys || !was[ids[t]!]) return null;
    is[ids[t]!]! += triangleArea(positions, indices, t);
  }
  for (let k = 0; k < keys; k++) if (was[k]! > 0 && (!is[k] || Math.abs(is[k]! - was[k]!) > paintShare * was[k]! + toleranceMm * Math.sqrt(was[k]!))) return null;

  // A surface that moves by the tolerance changes the volume by no more than its area times the tolerance.
  const full = volume(part);
  if (Math.abs(volume({ positions, indices }) - full) > Math.min(area * toleranceMm, volumeShare * Math.abs(full))) return null;

  // The old triangles of this body, one tree for each key: a new triangle looks only among those it may stand for.
  const lists: number[][] = Array.from({ length: keys }, () => []);
  for (let t = 0; t < old; t++) lists[key[part.source[t]!]!]!.push(t);
  const trees = lists.map((of) => {
    const idx = new Uint32Array(3 * of.length);
    of.forEach((t, i) => idx.set(part.indices.subarray(3 * t, 3 * t + 3), 3 * i));
    return of.length ? new TriTree(part.positions, idx) : null;
  });
  const reach = deviationTimes * toleranceMm, source = new Int32Array(count), p = positions;
  for (let t = 0; t < count; t++) {
    const a = 3 * indices[3 * t]!, b = 3 * indices[3 * t + 1]!, c = 3 * indices[3 * t + 2]!, k = ids[t]!, tree = trees[k]!;
    const x = (p[a]! + p[b]! + p[c]!) / 3, y = (p[a + 1]! + p[b + 1]! + p[c + 1]!) / 3, z = (p[a + 2]! + p[b + 2]! + p[c + 2]!) / 3;
    const near = nearestTo(tree, x, y, z, reach);
    // The middle of a new triangle and of each of its sides lie on the old surface of the same paint, or the shape or the paint moved.
    if (near.far > reach) return null;
    for (const [i, j] of [[a, b], [b, c], [c, a]] as const) {
      if (tree.nearest((p[i]! + p[j]!) / 2, (p[i + 1]! + p[j + 1]!) / 2, (p[i + 2]! + p[j + 2]!) / 2, reach) === Infinity) return null;
    }
    source[t] = mesh.source[part.source[lists[k]![near.triangle]!]!]!;
  }

  // And the other way: nothing of the old body stands out of the new one, such as a small bump taken away.
  const now = new TriTree(positions, indices), corners = part.positions.length / 3, step = Math.max(1, Math.ceil(corners / samples));
  for (let v = 0; v < corners; v += step) {
    if (now.nearest(part.positions[3 * v]!, part.positions[3 * v + 1]!, part.positions[3 * v + 2]!, reach) === Infinity) return null;
  }
  return { positions, indices, source };
}

/**
 * The triangle of a tree nearest to a point, by the true distance to the triangle, and that distance. The box that is searched grows until
 * the nearest found is no further than the box reaches: then nothing outside it can be nearer.
 */
function nearestTo(tree: TriTree, x: number, y: number, z: number, first: number): { triangle: number; far: number } {
  const { pos, idx } = tree;
  for (let r = Math.max(first, 1e-3); ; r *= 4) {
    let triangle = -1, far = r * r;
    tree.query(x - r, y - r, z - r, x + r, y + r, z + r, (i) => {
      const d = toTriangle(pos, 3 * idx[3 * i]!, 3 * idx[3 * i + 1]!, 3 * idx[3 * i + 2]!, x, y, z);
      if (d <= far) [triangle, far] = [i, d];
    });
    if (triangle >= 0) return { triangle, far: Math.sqrt(far) };
  }
}
