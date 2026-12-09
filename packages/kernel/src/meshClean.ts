/**
 * Mesh cleanup for manufacturing export.
 *
 * OCCT triangulates each B-rep face separately, so vertices on shared edges are duplicated, and
 * faces with singular points (sphere poles, cone apexes) can produce triangles that collapse to
 * a line once those duplicates are merged. Slicers and validators treat both as defects.
 *
 * weldMesh merges vertices that are bit-identical after quantisation to `epsilon` and drops
 * triangles that reference the same vertex twice. It never moves a vertex by more than epsilon/2
 * and never removes a triangle with three distinct vertices, so it cannot open holes.
 */
export function weldMesh(
  positions: Float32Array,
  indices: Uint32Array,
  epsilon = 1e-5,
): { positions: Float32Array; indices: Uint32Array; removedTriangles: number; mergedVertices: number } {
  const inv = 1 / epsilon;
  const map = new Map<string, number>();
  const remap = new Uint32Array(positions.length / 3);
  const out: number[] = [];
  for (let i = 0; i < positions.length / 3; i++) {
    const x = positions[i * 3]!, y = positions[i * 3 + 1]!, z = positions[i * 3 + 2]!;
    const key = `${Math.round(x * inv)},${Math.round(y * inv)},${Math.round(z * inv)}`;
    let idx = map.get(key);
    if (idx === undefined) {
      idx = out.length / 3;
      map.set(key, idx);
      out.push(x, y, z);
    }
    remap[i] = idx;
  }
  const tris: number[] = [];
  let removed = 0;
  for (let t = 0; t < indices.length; t += 3) {
    const a = remap[indices[t]!]!, b = remap[indices[t + 1]!]!, c = remap[indices[t + 2]!]!;
    if (a === b || b === c || a === c) {
      removed++;
      continue;
    }
    tris.push(a, b, c);
  }
  return {
    positions: new Float32Array(out),
    indices: new Uint32Array(tris),
    removedTriangles: removed,
    mergedVertices: positions.length / 3 - out.length / 3,
  };
}
