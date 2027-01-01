/** Which shells belong together: a body is one outer shell with the hollow spaces inside it. */
import { triangleArea, volumes, type Edges } from './topology';
import { TriTree } from './tree';
import type { TriMesh } from './types';

export interface Bodies {
  /** Shell numbers per body, outer shell first. */
  bodies: number[][];
  /** Shells whose outside is inside, with nothing around them. */
  insideOut: number[];
  /** Closed shells without thickness. */
  flat: number[];
}

/** Coordinates are 32-bit numbers: two points closer than this may be the same point. */
export function roundingOf(positions: Float32Array): number {
  let largest = 0;
  for (const v of positions) largest = Math.max(largest, Math.abs(v));
  return largest * 2 ** -22;
}

// Slanted on purpose, so a ray rarely runs along an edge or a flat face.
const RAYS = [[0.5773, 0.5211, 0.6286], [-0.4127, 0.7713, 0.4843], [0.2719, -0.6317, 0.7259]];

/** `known`: a tree of this very mesh, when there is one. */
export function findBodies(mesh: TriMesh, { shell, shells }: Edges, known?: TriTree): Bodies {
  const { positions: p, indices: x } = mesh;
  const vol = volumes(mesh, shell, shells), area = new Float64Array(shells), first = new Int32Array(shells).fill(-1);
  for (let t = shell.length - 1; t >= 0; t--) {
    area[shell[t]!]! += triangleArea(p, x, t);
    first[shell[t]!] = t;
  }
  const rounding = roundingOf(p), out: Bodies = { bodies: [], insideOut: [], flat: [] };
  const bodyOf = new Map<number, number[]>(), hollow: number[] = [];
  for (let s = 0; s < shells; s++) {
    if (Math.abs(vol[s]!) <= rounding * area[s]!) out.flat.push(s);
    else if (vol[s]! < 0) hollow.push(s);
    else {
      bodyOf.set(s, [s]);
      out.bodies.push(bodyOf.get(s)!);
    }
  }
  if (!hollow.length) return out;
  const tree = known ?? new TriTree(p, x);
  for (const s of hollow) {
    const t = first[s]!, from = [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3);
    const votes = new Map<number, number>();
    for (const d of RAYS) {
      const winding = new Map<number, number>();
      tree.ray(from, d, (u, _d, side) => winding.set(shell[u]!, (winding.get(shell[u]!) ?? 0) + side));
      for (const [o, w] of winding) if (w > 0) votes.set(o, (votes.get(o) ?? 0) + 1);
    }
    // A body that exactly fills the hollow is as large as the hollow; what surrounds it is larger.
    const around = [...votes].filter(([o, n]) => n >= 2 && vol[o]! > -vol[s]! * (1 + 1e-6)).sort((a, b) => vol[a[0]]! - vol[b[0]]!)[0];
    const home = around && bodyOf.get(around[0]);
    if (home) home.push(s);
    else out.insideOut.push(s);
  }
  return out;
}

/** The triangles of some shells as a mesh of their own. `source` numbers the triangles of `mesh`. */
export function pick(mesh: TriMesh, shell: Int32Array, wanted: readonly number[], flip = false): TriMesh & { source: Int32Array } {
  const want = new Set(wanted), source: number[] = [];
  for (let t = 0; t < shell.length; t++) if (want.has(shell[t]!)) source.push(t);
  return pickTriangles(mesh, source, flip);
}

/** `pick` for one shell after the other of the same mesh, which is gone through once and not again for each. */
export function eachShell(mesh: TriMesh, { shell, shells }: Pick<Edges, 'shell' | 'shells'>): (one: number, flip?: boolean) => TriMesh & { source: Int32Array } {
  const first = new Uint32Array(shells + 1), list = new Uint32Array(shell.length), remap = new Int32Array(mesh.positions.length / 3).fill(-1);
  for (const s of shell) first[s + 1]!++;
  for (let s = 0; s < shells; s++) first[s + 1]! += first[s]!;
  const fill = first.slice();
  for (let t = 0; t < shell.length; t++) list[fill[shell[t]!]!++] = t;
  return (one, flip = false) => pickTriangles(mesh, list.subarray(first[one]!, first[one + 1]!), flip, remap);
}

/** findBodies assigns each shell to at most one body. Preserve face order across hollow shells. */
export function pickBodies(mesh: TriMesh, shell: Int32Array, bodies: number[][]) {
  if (bodies.length <= 1) return bodies.map((wanted) => pick(mesh, shell, wanted));
  const buckets = bodies.map((): number[] => []), byShell: number[][] = [];
  bodies.forEach((wanted, i) => {
    for (const s of wanted) byShell[s] = buckets[i]!;
  });
  for (let t = 0; t < shell.length; t++) byShell[shell[t]!]?.push(t);
  return buckets.map((source) => pickTriangles(mesh, source, false));
}

/** `remap`: -1 for each point, and so again afterwards. */
function pickTriangles(mesh: TriMesh, source: ArrayLike<number>, flip: boolean, remap = new Int32Array(mesh.positions.length / 3).fill(-1)) {
  const indices = new Uint32Array(source.length * 3), used: number[] = [];
  for (let i = 0; i < source.length; i++) {
    const t = source[i]!;
    for (let k = 0; k < 3; k++) {
      const v = mesh.indices[3 * t + (flip ? 2 - k : k)]!;
      if (remap[v]! < 0) {
        remap[v] = used.length;
        used.push(v);
      }
      indices[3 * i + k] = remap[v]!;
    }
  }
  const positions = new Float32Array(used.length * 3);
  used.forEach((v, i) => {
    for (let k = 0; k < 3; k++) positions[3 * i + k] = mesh.positions[3 * v + k]!;
    remap[v] = -1;
  });
  return { positions, indices, source: Int32Array.from(source) };
}
