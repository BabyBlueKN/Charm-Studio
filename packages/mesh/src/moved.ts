import { TriTree } from './tree';
import type { TriMesh } from './types';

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
