import { beforeAll, describe, expect, it } from 'vitest';
import { connect, Cutter, findSpots, loadEngine, outlines, spotOf, type Engine, type Plane, type TriMesh } from '../src/index';
import { box, join, table } from './shapes';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });

/** A cup with a post in its middle: cut level, the wall and the post have the same middle. */
function cup(sides: number): TriMesh {
  const { Manifold } = engine, tube = Manifold.cylinder(40, 20, 20, sides).subtract(Manifold.cylinder(40, 16, 16, sides).translate([0, 0, 10])), all = Manifold.union(tube, Manifold.cylinder(40, 4, 4, sides)), m = all.getMesh();
  return connect({ positions: Float32Array.from(m.vertProperties), indices: Uint32Array.from(m.triVerts) });
}
const plane: Plane = { normal: [0, 0, 1], point: [0, 0, 20.003] };

describe('findSpots', () => {
  it('tells a post from the wall around it', () => {
    for (const sides of [7, 12, 24, 32, 64]) {
      const m = cup(sides), c = new Cutter(engine, m), exact = c.places(plane), quick = outlines(m, plane.normal, 20.003);
      expect(quick).toHaveLength(2);
      const wall = findSpots([spotOf(quick[0]!)], exact.map(spotOf)), post = findSpots([spotOf(quick[1]!)], exact.map(spotOf));
      expect([wall, post]).toEqual([[0], [1]]);
      const cut = c.cut(plane, post!).parts.at(-1)!, wide = Math.max(...cut.mesh.positions.filter((_, i) => i % 3 === 0));
      expect(wide).toBeLessThan(4.01); // the post, not the rim
      c.dispose();
    }
  });
  it('gives nothing rather than a guess', () => {
    const a = { centre: [0, 0, 0] as [number, number, number], areaMm2: 100, reachMm: 8 }, b = { ...a, areaMm2: 100.01 }, far = { ...a, centre: [9, 0, 0] as [number, number, number] };
    expect(findSpots([a], [b, b])).toBeNull();
    expect(findSpots([a], [far])).toBeNull();
    expect(findSpots([a, b], [a, far])).toBeNull();
    expect(findSpots([far, a], [a, far])).toEqual([1, 0]);
  });
});

it('a loose body beside the plane goes with its side', () => {
  const block = box(40, 40, 40), eye = { ...box(4, 4, 4) }, low = { ...box(4, 4, 4) };
  eye.positions = eye.positions.map((v, i) => v + [60, 0, 30][i % 3]!);
  low.positions = low.positions.map((v, i) => v + [60, 0, 2][i % 3]!);
  const c = new Cutter(engine, join(block, eye, low)), r = c.cut({ normal: [0, 0, 1], point: [0, 0, 20.3] });
  expect(r.parts.map((p) => [Math.round(Math.min(...p.mesh.positions.filter((_, i) => i % 3 === 2))), p.side])).toEqual(expect.arrayContaining([[20, 1], [0, -1], [30, 1], [2, -1]]));
  c.dispose();
});

it('what stays joined across the plane stays in place, with the loose bodies on it', () => {
  const button = box(3, 3, 3), top = table();
  const high = Math.max(...top.positions.filter((_, i) => i % 3 === 2));
  button.positions = button.positions.map((v, i) => v + [5, 5, high + 5][i % 3]!);
  const c = new Cutter(engine, join(top, button)), level: Plane = { normal: [0, 0, 1], point: [0, 0, 5.3] };
  expect(c.places(level).length).toBeGreaterThan(1);
  const sides = c.cut(level, [0]).parts.map((p) => p.side);
  expect([...sides].sort()).toEqual([-1, 0, 0]);
  c.dispose();
});
