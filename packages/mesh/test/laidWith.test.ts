import { beforeAll, describe, expect, it } from 'vitest';
import { connect, laidWith, layDown, loadEngine, newFaces, turnedTo, turnTo, type Engine, type TriMesh, type Vec3 } from '../src';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const meshOf = (m: { getMesh(): { vertProperties: Float32Array; triVerts: Uint32Array } }): TriMesh => { const g = m.getMesh(), c = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }); return { positions: c.positions, indices: c.indices }; };
const boxOf = ({ positions: p }: TriMesh): [Vec3, Vec3] => { const at = (k: number): number[] => Array.from(p).filter((_, i) => i % 3 === k); return [[0, 1, 2].map((k) => Math.min(...at(k))) as Vec3, [0, 1, 2].map((k) => Math.max(...at(k))) as Vec3]; };

describe('a part with something added to it on the plate', () => {
  it('lies in the middle with it, and what was added is found beside the part as it was given', () => {
    const part = meshOf(engine.Manifold.cube([10, 20, 30]).translate([3, 4, 5])), down: Vec3 = [Math.SQRT1_2, 0, -Math.SQRT1_2], turned = turnedTo(part, down), at: [number, number] = [7, -2];
    // On the plate it was moved across it too, and got a post beside it.
    const moved = { ...turned, positions: turned.positions.map((v, i) => v + (i % 3 < 2 ? at[i % 3]! : 0)) }, [lo, hi] = boxOf(moved), post = meshOf(engine.Manifold.cube([2, 2, 8]).translate([hi[0] + 1, lo[1], 0]));
    const made: TriMesh = { positions: Float32Array.from([...moved.positions, ...post.positions]), indices: moved.indices }, { lay, added } = laidWith(part, turnTo(down), at, made, [post]);
    expect(lay.size[0]).toBeCloseTo(hi[0] - lo[0] + 3, 3);
    // Both, turned and moved as it says, lie as they did, about the origin and on the plate.
    const put = ({ positions: p }: TriMesh): Vec3[] => Array.from({ length: p.length / 3 }, (_, i) => lay.turn.map((r, k) => r[0] * p[3 * i]! + r[1] * p[3 * i + 1]! + r[2] * p[3 * i + 2]! + lay.move[k]!) as Vec3), all = [...put(part), ...put(added)];
    for (const k of [0, 1]) expect(Math.min(...all.map((q) => q[k]!)) + Math.max(...all.map((q) => q[k]!))).toBeCloseTo(0, 3);
    expect(Math.min(...all.map((q) => q[2]))).toBeCloseTo(0, 3);
    const off = put(part)[0]!.map((v, k) => v - moved.positions[k]!);
    put(added).forEach((q, i) => q.forEach((v, k) => expect(v - off[k]!).toBeCloseTo(post.positions[3 * i + k]!, 3)));
  });

  it('is as `layDown` has it when nothing was added and it is not turned', () => {
    const part = meshOf(engine.Manifold.cube([10, 20, 30]).translate([3, 4, 5])), { lay, added } = laidWith(part, turnTo([0, 0, -1]), [0, 0], turnedTo(part, [0, 0, -1]), []), usual = layDown(part.positions, [0, 0, -1]);
    expect(lay.size).toEqual(usual.size);
    lay.move.forEach((v, k) => expect(v).toBeCloseTo(usual.move[k]!, 4));
    expect(added.indices).toHaveLength(0);
  });
});

it('knows the pins and holes that finishing gave a part from its cut face', () => {
  const M = engine.Manifold, block = M.cube([20, 20, 10]), plain = meshOf(block), done = meshOf(block.add(M.cylinder(4, 2, 2, 24).translate([5, 5, 10])).subtract(M.cylinder(4, 2, 2, 24).translate([15, 15, 7])));
  // The whole top is a cut face.
  const { positions: p, indices: x } = done, zs = (t: number): number[] => [0, 1, 2].map((k) => p[3 * x[3 * t + k]! + 2]!), mid = (t: number): number => zs(t).reduce((a, b) => a + b, 0) / 3;
  const inside = (t: number): boolean => [0, 1, 2].some((k) => { const i = 3 * x[3 * t + k]!; return Math.min(Math.hypot(p[i]! - 5, p[i + 1]! - 5), Math.hypot(p[i]! - 15, p[i + 1]! - 15)) > 2.1; });
  const source = Int32Array.from({ length: x.length / 3 }, (_, t) => (mid(t) > 9.99 || !inside(t) ? -1 : t)), got = newFaces({ ...done, source }, plain);
  got.forEach((v, t) => expect(v, `triangle ${t} at ${mid(t)}`).toBe(Number(source[t] === -1 && Math.abs(mid(t) - 10) > 0.05)));
  expect(got.reduce((a, v) => a + v, 0)).toBeGreaterThan(40);
});
