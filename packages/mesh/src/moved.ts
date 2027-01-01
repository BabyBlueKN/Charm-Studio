import { others } from './evenOut';
import { toTriangle, TriTree } from './tree';
import type { TriMesh, Vec3 } from './types';

/**
 * How far a step moved the surface at most, mm: the furthest any point of `after` that `before` does not have lies from the surface of
 * `before`. For steps that are meant to change a shape (a rough place made smooth, a repair), so that the person reads by how much.
 * Nothing new: 0.
 */
export function furthestMoved(before: TriMesh, after: TriMesh): number {
  const p = before.positions, q = after.positions, had = new Set<string>();
  for (let i = 0; i < p.length; i += 3) had.add(`${p[i]},${p[i + 1]},${p[i + 2]}`);
  let tree: TriTree | null = null, most = 0;
  for (let i = 0; i < q.length; i += 3) {
    if (had.has(`${q[i]},${q[i + 1]},${q[i + 2]}`)) continue;
    tree ??= new TriTree(before.positions, before.indices);
    const d = tree.nearest(q[i]!, q[i + 1]!, q[i + 2]!);
    if (d > most) most = d;
  }
  return most;
}

/** Upper bound in both directions for smoothing, even when the patch was triangulated again. */
export function surfaceMovement(before: TriMesh, after: TriMesh): number {
  // With the same corners in the same order, pair points by their weights in the face.
  // Their displacement is a weighted average of the three corner displacements.
  const old = before.indices, next = after.indices;
  if (old.length === next.length) {
    const p = before.positions, q = after.positions;
    let squared = 0, j = 0;
    for (; j < old.length && old[j] === next[j]; j++) {
      const i = 3 * old[j]!, x = p[i]! - q[i]!, y = p[i + 1]! - q[i + 1]!, z = p[i + 2]! - q[i + 2]!;
      squared = Math.max(squared, x * x + y * y + z * z);
    }
    if (j === old.length) return Math.sqrt(squared);
  }
  const [gone, fresh] = others(before, after);
  let most = 0, sampled = 0, splits = 0;
  const patches: (() => void)[] = [];
  // Sample both directions before refining either one so a large move on the second side counts immediately.
  function measure(from: TriMesh, changed: number[], to: TriMesh, target: number[]): void {
    if (!changed.length) return;
    // Unchanged faces have zero distance. Using only the opposite patch can only increase the bound.
    const p = to.positions, x = target.length ? new Uint32Array(3 * target.length) : to.indices;
    target.forEach((t, i) => {
      for (let k = 0; k < 3; k++) x[3 * i + k] = to.indices[3 * t + k]!;
    });
    const tree = new TriTree(p, x);
    const point = (j: number): Vec3 => {
      const i = 3 * from.indices[j]!, q = from.positions;
      return [q[i]!, q[i + 1]!, q[i + 2]!];
    };
    // Distance to ONE convex triangle is bounded everywhere by the largest corner distance to it.
    // Split to tighten that bound. Even at the work limit we keep the upper bound, never just a sample.
    function cover(a: Vec3, b: Vec3, c: Vec3, depth: number): void {
      const [distance, t] = tree.near((a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3);
      sampled = Math.max(sampled, distance);
      if (t < 0) { most = Infinity; return; }
      const i = 3 * x[3 * t]!, j = 3 * x[3 * t + 1]!, k = 3 * x[3 * t + 2]!;
      const upper = Math.sqrt(Math.max(toTriangle(p, i, j, k, ...a), toTriangle(p, i, j, k, ...b), toTriangle(p, i, j, k, ...c)));
      if (upper <= most) return;
      // After the original budget, keep refining loose bounds to within 0.05 mm of the sample.
      if (!depth || splits >= 200000 || upper <= sampled + (splits < 50000 ? 0.002 : 0.05)) { most = upper; return; }
      const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
      splits++;
      cover(a, ab, ca, depth - 1);
      cover(ab, b, bc, depth - 1);
      cover(ca, bc, c, depth - 1);
      cover(ab, bc, ca, depth - 1);
    }
    for (const t of changed) {
      const a = point(3 * t), b = point(3 * t + 1), c = point(3 * t + 2);
      sampled = Math.max(sampled, tree.nearest(...a), tree.nearest(...b), tree.nearest(...c));
    }
    patches.push(() => {
      for (const t of changed) cover(point(3 * t), point(3 * t + 1), point(3 * t + 2), 14);
    });
  }
  measure(before, gone, after, fresh);
  measure(after, fresh, before, gone);
  for (const patch of patches) patch();
  return most;
}

const mid = (a: Vec3, b: Vec3): Vec3 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
