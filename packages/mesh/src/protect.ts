/**
 * Places of a model that no tool may move or recolour. They are known by where they lie, not by the numbers of their triangles: what is protected
 * never moves, so it is found again on whatever a step made of the model, also when its triangles were divided. Knows nothing of a screen.
 */
import type { Local } from './cut';
import { triangleArea } from './topology';
import { TriTree } from './tree';
import type { TriMesh, Vec3 } from './types';

/** On the surface, mm: points are kept as 32-bit numbers, and halving a side rounds them. */
const ON_MM = 1e-3;
/** Facing the same way: the cosine of what lies between two of them. */
const SAME_WAY = 0.99;

const wayOf = ({ positions: p, indices: x }: TriMesh, t: number): Vec3 | null => {
  const [a, b, c] = [3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!], u = [0, 1, 2].map((k) => p[b + k]! - p[a + k]!), v = [0, 1, 2].map((k) => p[c + k]! - p[a + k]!);
  const n: Vec3 = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!], l = Math.sqrt(n[0] ** 2 + n[1] ** 2 + n[2] ** 2);
  return l > 1e-9 ? (n.map((w) => w / l) as Vec3) : null;
};

export class Protection {
  /** The protected triangles alone, and which they are in the model they were protected on. */
  private readonly own: TriMesh;
  private readonly which: number[] = [];
  private readonly tree: TriTree;
  private readonly found = new WeakMap<TriMesh, Int32Array>();

  constructor(private readonly mesh: Local, faces: ArrayLike<number>) {
    for (let t = 0; t < mesh.source.length; t++) if (faces[t]) this.which.push(t);
    this.own = { positions: mesh.positions, indices: Uint32Array.from(this.which.flatMap((t) => [mesh.indices[3 * t]!, mesh.indices[3 * t + 1]!, mesh.indices[3 * t + 2]!])) };
    this.tree = new TriTree(this.own.positions, this.own.indices);
  }
  get none(): boolean { return !this.which.length; }

  /** For each triangle of a model the protected one it is, or is a piece of; -1 for all others. */
  within(mesh: TriMesh): Int32Array {
    const had = this.found.get(mesh);
    if (had) return had;
    const { positions: p, indices: x } = mesh, out = new Int32Array(x.length / 3).fill(-1);
    if (!this.none) for (let t = 0; t < out.length; t++) {
      const [a, b, c] = [3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!], near = this.tree.nearestTriangle((p[a]! + p[b]! + p[c]!) / 3, (p[a + 1]! + p[b + 1]! + p[c + 1]!) / 3, (p[a + 2]! + p[b + 2]! + p[c + 2]!) / 3, ON_MM);
      if (near < 0) continue;
      // All three corners as well: a large triangle can come through a protected place.
      if (![a, b, c].every((v) => this.tree.nearest(p[v]!, p[v + 1]!, p[v + 2]!, 2 * ON_MM) < ON_MM)) continue;
      const m = wayOf(mesh, t), n = wayOf(this.own, near);
      if (!m || !n || m[0] * n[0] + m[1] * n[1] + m[2] * n[2] > SAME_WAY) out[t] = this.which[near]!;
    }
    this.found.set(mesh, out);
    return out;
  }
  /** A 1 for each protected triangle of a model, and for each of its points. */
  faces(mesh: TriMesh): Uint8Array { return Uint8Array.from(this.within(mesh), (t) => (t >= 0 ? 1 : 0)); }
  points(mesh: TriMesh): Uint8Array {
    const out = new Uint8Array(mesh.positions.length / 3);
    this.within(mesh).forEach((of, t) => { if (of >= 0) for (let k = 0; k < 3; k++) out[mesh.indices[3 * t + k]!] = 1; });
    return out;
  }
  /** A model that was recoloured, with the protected places in the colours they had. */
  coloursBack(made: Local): Local {
    const of = this.within(made), source = made.source.map((s, t) => (of[t]! >= 0 ? this.mesh.source[of[t]!]! : s));
    const mesh = { ...made, source };
    this.found.set(mesh, of);
    return mesh;
  }
}

/** Whether two models of one shape are painted the same, however their triangles are divided. */
export function samePaint(a: Local, b: Local): boolean {
  const mm2 = new Map<number, number>();
  for (const [m, s] of [[a, 1], [b, -1]] as const) for (let t = 0; t < m.source.length; t++) mm2.set(m.source[t]!, (mm2.get(m.source[t]!) ?? 0) + s * triangleArea(m.positions, m.indices, t));
  return [...mm2.values()].every((v) => Math.abs(v) < 1e-5);
}

/** Triangles as stretches, to be saved in a step: the first of each and how many there are. */
export function stretches(faces: ArrayLike<number>): number[] {
  const out: number[] = [];
  for (let t = 0; t < faces.length; t++) if (faces[t]) { if (out.length && out.at(-2)! + out.at(-1)! === t) out[out.length - 1]!++; else out.push(t, 1); }
  return out;
}
export function fromStretches(list: readonly number[], triangles: number): Uint8Array {
  const out = new Uint8Array(triangles);
  for (let i = 0; i < list.length; i += 2) out.fill(1, list[i]!, list[i]! + list[i + 1]!);
  return out;
}
