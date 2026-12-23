import { describe, expect, it } from 'vitest';
import { faceIndices, meshFace, vertexFaces } from './meshFace';

/** A flat ring (outer 10 mm square, 4 mm square hole) and a wall, as two faces with their own vertices. */
function ringAndWall() {
  const sq = (r: number) => [[-r, -r, 5], [r, -r, 5], [r, r, 5], [-r, r, 5]];
  const positions = [...sq(5), ...sq(2), [5, -5, 0], [5, 5, 0], [5, 5, 5], [5, -5, 5]].flat();
  const normals = [...Array.from({ length: 8 }, () => [0, 0, 1]), ...Array.from({ length: 4 }, () => [1, 0, 0])].flat();
  const indices: number[] = [];
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; indices.push(i, j, 4 + j, i, 4 + j, 4 + i); }
  indices.push(8, 9, 10, 8, 10, 11);
  return { positions: new Float32Array(positions), normals: new Float32Array(normals), indices: new Uint32Array(indices), faceGroups: new Uint32Array([0, 24, 1, 24, 6, 2]) };
}

describe('a face of the display mesh', () => {
  it('has its outer boundary and its hole, and no edges between its own triangles', () => {
    const f = meshFace(ringAndWall(), 0)!;
    expect(f.planar).toBe(true);
    expect(f.loops.map((l) => l.length)).toEqual([4, 4]);
    expect(f.middle).toEqual([0, 0, 5]);
  });

  it('is found by vertex even after the triangles have been put in another order', () => {
    const m = ringAndWall();
    expect([...vertexFaces(m)!]).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1]);
    m.indices.set([...m.indices].reverse());
    const wall = meshFace(m, 9)!;
    expect(wall.normal).toEqual([1, 0, 0]);
    expect(wall.loops).toHaveLength(1);
    expect(wall.loops[0]).toHaveLength(4);
    expect(faceIndices(m, 9)).toHaveLength(6);
    expect(faceIndices(m, 9).every((v) => v >= 8)).toBe(true);
  });

  it('is curved when its normals differ, and unknown without face ranges', () => {
    const m = ringAndWall();
    m.normals.set([0.6, 0, 0.8], 3);
    expect(meshFace(m, 0)!.planar).toBe(false);
    expect(meshFace({ ...m, faceGroups: undefined }, 0)).toBeNull();
  });
});
