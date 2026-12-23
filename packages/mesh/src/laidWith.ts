/** Between a part and the same part with something added to it on the plate (CX-51, CX-58): where it lies, and what was added, in the part's own place. */
import { TriTree } from './tree';
import type { TriMesh, Vec3 } from './types';

type Rows = readonly [Vec3, Vec3, Vec3];
export interface LaidWith {
  /** As `layDown` gives it, but for the part with what was added: its middle over the origin, on the plate. */
  lay: { turn: [Vec3, Vec3, Vec3]; move: Vec3; size: Vec3 };
  /** What was added, where it is beside the part as that was given. */
  added: TriMesh;
}

/** `made` is `part` turned by `turn` and moved by `at` across the plate, with its lowest point on it, and with `added`. */
export function laidWith(part: TriMesh, turn: Rows, at: readonly [number, number], made: TriMesh, added: readonly TriMesh[]): LaidWith {
  const p = part.positions, q = made.positions, up = turn[2], min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity];
  let low = Infinity;
  for (let i = 0; i < p.length; i += 3) low = Math.min(low, up[0] * p[i]! + up[1] * p[i + 1]! + up[2] * p[i + 2]!);
  for (let i = 0; i < q.length; i++) {
    const k = i % 3;
    min[k] = Math.min(min[k]!, q[i]!);
    max[k] = Math.max(max[k]!, q[i]!);
  }
  const shift: Vec3 = [at[0], at[1], -low], positions = new Float32Array(added.reduce((n, m) => n + m.positions.length, 0)), indices = new Uint32Array(added.reduce((n, m) => n + m.indices.length, 0));
  let v = 0, t = 0;
  for (const m of added) {
    const first = v / 3;
    for (const i of m.indices) indices[t++] = first + i;
    for (let i = 0; i < m.positions.length; i += 3) for (let k = 0; k < 3; k++) positions[v++] = turn.reduce((sum, row, j) => sum + row[k]! * (m.positions[i + j]! - shift[j]!), 0);
  }
  return {
    lay: { turn: turn.map((r) => [...r]) as [Vec3, Vec3, Vec3], move: [shift[0] - (min[0] + max[0]) / 2, shift[1] - (min[1] + max[1]) / 2, shift[2] - min[2]], size: max.map((m, k) => m - min[k]!) as Vec3 },
    added: { positions, indices },
  };
}

/** Farther than this from the part as it was cut is not its surface, mm. */
const OFF_MM = 0.02;
/** 1 for each triangle that finishing gave a part: its pins, the walls of its holes and pockets, a room inside. `plain`: the part as it was cut. */
export function newFaces(part: TriMesh & { source: Int32Array }, plain: TriMesh): Uint8Array {
  const { positions: p, indices: x } = part, tree = new TriTree(plain.positions, plain.indices);
  return Uint8Array.from(part.source, (s, t) => {
    if (s !== -1) return 0;
    const [a, b, c] = [3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!], [X, Y, Z] = [0, 1, 2].map((k) => (p[a + k]! + p[b + k]! + p[c + k]!) / 3) as Vec3;
    return Number(!(tree.nearest(X, Y, Z, 1, OFF_MM / 2) < OFF_MM));
  });
}
