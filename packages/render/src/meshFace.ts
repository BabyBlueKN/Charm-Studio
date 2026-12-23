/**
 * One face of an object, read from its display mesh: which triangles belong to it, its boundary
 * and whether it is flat. For previews and for choosing what to aim at only; placement asks the
 * kernel for the exact face.
 */
import type { Vec3 } from '@charm-studio/core';

export interface FaceMeshSource {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
  /** Triangle ranges per B-rep face: [start, count, id] triples in index units. */
  faceGroups?: Uint32Array | undefined;
}

export interface MeshFace {
  planar: boolean;
  /** Outward normal of a flat face (local). */
  normal: Vec3;
  /** Closed boundary loops, outer and holes in no particular order (local). */
  loops: Vec3[][];
  /** Middle of the face's bounding box (local). */
  middle: Vec3;
}

const owners = new WeakMap<FaceMeshSource, Uint32Array>();

/**
 * The face each vertex belongs to (faces never share vertices). Must first be asked for before
 * anything reorders the triangles, as the picking tree does; the answer is remembered.
 */
export function vertexFaces(m: FaceMeshSource): Uint32Array | null {
  const known = owners.get(m);
  if (known) return known;
  if (!m.faceGroups?.length) return null;
  const out = new Uint32Array(m.positions.length / 3);
  for (let g = 0; g * 3 < m.faceGroups.length; g++) {
    const start = m.faceGroups[g * 3]!, end = start + m.faceGroups[g * 3 + 1]!;
    for (let i = start; i < end; i++) out[m.indices[i]!] = g;
  }
  owners.set(m, out);
  return out;
}

/** Vertex numbers of the triangles of the face that owns `vertex`. By owner, not by range: the picking tree reorders the triangles. */
export function faceIndices(m: FaceMeshSource, vertex: number): number[] {
  const of = vertexFaces(m), out: number[] = [];
  if (!of) return out;
  for (let i = 0; i < m.indices.length; i += 3) if (of[m.indices[i]!] === of[vertex]) out.push(m.indices[i]!, m.indices[i + 1]!, m.indices[i + 2]!);
  return out;
}

/** Normals of one flat face agree to this. */
const FLAT = 1e-4;

/** The face that owns `vertex`. Linear in the triangle count, so callers keep the answer. */
export function meshFace(m: FaceMeshSource, vertex: number): MeshFace | null {
  const of = vertexFaces(m);
  if (!of) return null;
  const face = of[vertex]!, { positions: p, normals: n, indices: ix } = m;
  const at = (v: number): Vec3 => [p[v * 3]!, p[v * 3 + 1]!, p[v * 3 + 2]!];
  const normal: Vec3 = [n[vertex * 3]!, n[vertex * 3 + 1]!, n[vertex * 3 + 2]!];
  const lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity];
  let planar = true;
  // Points by position, so a face whose triangles repeat a point still has one boundary.
  const ids = new Map<string, number>(), pts: Vec3[] = [], idOf = new Map<number, number>();
  const id = (v: number): number => {
    let k = idOf.get(v);
    if (k !== undefined) return k;
    const q = at(v), key = q.join();
    k = ids.get(key);
    if (k === undefined) {
      k = pts.length;
      ids.set(key, k);
      pts.push(q);
      for (let a = 0; a < 3; a++) {
        lo[a] = Math.min(lo[a]!, q[a]!);
        hi[a] = Math.max(hi[a]!, q[a]!);
      }
    }
    idOf.set(v, k);
    for (let a = 0; a < 3; a++) if (Math.abs(n[v * 3 + a]! - normal[a]!) > FLAT) planar = false;
    return k;
  };
  // Directed edges with no partner the other way round are the boundary.
  const open = new Map<number, [number, number]>();
  const SPAN = 2 ** 26;
  const edge = (a: number, b: number) => {
    if (a !== b && !open.delete(b * SPAN + a)) open.set(a * SPAN + b, [a, b]);
  };
  for (let i = 0; i < ix.length; i += 3) {
    if (of[ix[i]!] !== face) continue;
    const a = id(ix[i]!), b = id(ix[i + 1]!), c = id(ix[i + 2]!);
    edge(a, b);
    edge(b, c);
    edge(c, a);
  }
  const next = new Map<number, number[]>();
  for (const [a, b] of open.values()) next.set(a, [...(next.get(a) ?? []), b]);
  const loops: Vec3[][] = [];
  for (const first of next.keys()) {
    while (next.get(first)?.length) {
      const loop: Vec3[] = [];
      for (let v = first; ; ) {
        const to = next.get(v)?.pop();
        if (to === undefined) break;
        loop.push(pts[v]!);
        v = to;
        if (v === first) break;
      }
      if (loop.length > 2) loops.push(loop);
    }
  }
  return { planar, normal, loops, middle: [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2] };
}
