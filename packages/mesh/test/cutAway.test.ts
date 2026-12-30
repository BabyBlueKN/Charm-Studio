import { beforeAll, expect, it } from 'vitest';
import { brushed, connect, loadEngine, neighboursOf, seenPast, type CutAway, type Engine, type TriMesh, type Vec3 } from '../src';
import { TriTree } from '../src/tree';

let engine: Engine, mesh: TriMesh, tree: TriTree;
const DOWN: Vec3 = [0, 0, -1], EYE: Vec3 = [0, 0, 50];
/** Kept below this height. */
const under = (z: number): CutAway => [0, 0, -1, z];
beforeAll(async () => {
  engine = await loadEngine();
  // A plate from 0 to 4 and one from 5 to 10 over it.
  const { Manifold } = engine, g = Manifold.union(Manifold.cube([8, 8, 4], true).translate([0, 0, 2]), Manifold.cube([8, 8, 5], true).translate([0, 0, 7.5])).refineToLength(1).getMesh();
  mesh = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) });
  tree = new TriTree(mesh.positions, mesh.indices);
});

it('a view line starts where the view is cut open, and meets no skin on the cut itself', () => {
  expect(seenPast(tree, EYE, DOWN)).toBe(EYE);
  expect(seenPast(tree, EYE, DOWN, under(4.5))![2]).toBeCloseTo(4.5, 3);
  // A face that lies in the cut is seen. Through a plate there is only the cut; past everything there is nothing.
  expect(seenPast(tree, EYE, DOWN, under(4))).not.toBeNull();
  expect(seenPast(tree, EYE, DOWN, under(2))).toBeNull();
  expect(seenPast(tree, EYE, DOWN, under(-1))).toBeNull();
  expect(seenPast(tree, EYE, [1, 0, 0], under(4.5))).toBeNull();
  // The eye on the side that is left: as ever, but for what lies behind the cut.
  expect(seenPast(tree, EYE, DOWN, [0, 0, 1, -7])).toEqual(EYE);
  expect(seenPast(tree, EYE, DOWN, [0, 0, 1, -20])).toBeNull();
});
it('the brushes go over what is seen: the lower plate, not the upper one that is cut away', () => {
  const near = neighboursOf(mesh.indices, mesh.positions.length / 3), heights = (cut?: CutAway): number[] => {
    const on = brushed({ ...mesh, source: Int32Array.from({ length: mesh.indices.length / 3 }, (_, t) => t) } as never, near, tree, EYE, [DOWN], 1.5, undefined, cut);
    return [...new Set([...on].flatMap((v, t) => (v ? [Math.round(mesh.positions[3 * mesh.indices[3 * t]! + 2]!)] : [])))];
  };
  expect(heights()).toEqual([10]);
  expect(heights(under(4.5))).toEqual([4]);
  expect(heights(under(2))).toEqual([]);
});
