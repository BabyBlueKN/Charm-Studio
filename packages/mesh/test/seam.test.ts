import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { connect, hitOn, loadEngine, SEAM_SIZES, seamSkin, seamThrough, TriTree, type Engine, type Vec3 } from '../src';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const meshOf = (m: Manifold) => { const g = m.getMesh(); return connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }); };

/** A leg: a round post 60 mm tall, radius 10, with a groove 1.5 mm deep and 2 mm high round it at 30 mm, as a hem. */
function leg() {
  const M = engine.Manifold, post = (r: number, z0: number, h: number) => M.cylinder(h, r, r, 64).translate([0, 0, z0]);
  return meshOf(M.union([post(10, 0, 29), post(8.5, 28.9, 2.2), post(10, 31, 29)]).refineToLength(1.5));
}
const on = (a: number, z: number, r = 10): Vec3 => [r * Math.cos(a), r * Math.sin(a), z];

describe('a seam drawn dot by dot', () => {
  it('runs round a groove near the dots, and is flat there', () => {
    const skin = seamSkin(leg()), seam = seamThrough(skin, [on(0.2, 32.5), on(2.3, 33), on(4.4, 32.6)], true);
    expect(seam.closed).toBe(true);
    // Every point lies in the groove, not at the height of the dots.
    for (const q of seam.points) expect(Math.abs(q[2] - 30)).toBeLessThan(1.6);
    expect(seam.flat).toBe(true);
    expect(Math.abs(seam.plane!.normal[2])).toBeGreaterThan(0.99);
    expect(seam.lengthMm).toBeGreaterThan(2 * Math.PI * 8);
  });

  it('keeps the dots where they were put without a groove, and goes the short way between them', () => {
    const skin = seamSkin(leg(), { ...SEAM_SIZES, groove: 0 }), seam = seamThrough(skin, [on(0.2, 45), on(1.2, 45)], false, { ...SEAM_SIZES, groove: 0 });
    expect(seam.closed).toBe(false);
    expect(seam.points[0]![2]).toBeCloseTo(45, 0);
    for (const q of seam.points) expect(Math.abs(Math.hypot(q[0], q[1]) - 10)).toBeLessThan(0.3);
    // About the arc between them, not round the back.
    expect(seam.lengthMm).toBeLessThan(13);
  });

  it('finds where a click meets the skin', () => {
    const skin = seamSkin(leg()), at = hitOn(skin.tree, [50, 0, 45], [-1, 0, 0]);
    expect(at![0]).toBeCloseTo(10, 0);
  });

  it('a loop drawn slanting across the post is not flat enough to cut flat when it winds', () => {
    const skin = seamSkin(leg(), { ...SEAM_SIZES, groove: 0 }), sizes = { ...SEAM_SIZES, groove: 0 };
    const seam = seamThrough(skin, [on(0, 10), on(1.6, 50), on(3.1, 10), on(4.7, 50)], true, sizes);
    expect(seam.flat).toBe(false);
    expect(seam.unevenMm).toBeGreaterThan(5);
  });
});

describe('where a ray meets the part (Codex, curves 4)', () => {
  it('goes past the far side of what it begins in, when only skin that faces the viewer counts', () => {
    // Two boxes one behind the other, looked at from inside the first.
    const box = (low: number, high: number, from: number): { positions: number[]; indices: number[] } => ({ positions: [[0, 0], [10, 0], [10, 10], [0, 10]].flatMap(([x, y]) => [x!, y!, low, x!, y!, high]), indices: [[0, 4, 2], [0, 6, 4], [1, 3, 5], [1, 5, 7], [0, 2, 3], [0, 3, 1], [2, 4, 5], [2, 5, 3], [4, 6, 7], [4, 7, 5], [6, 0, 1], [6, 1, 7]].flat().map((v) => v + from) });
    const [near, far] = [box(3, 8, 0), box(0, 2, 8)], tree = new TriTree(Float32Array.from([...near.positions, ...far.positions]), Uint32Array.from([...near.indices, ...far.indices]));
    expect(hitOn(tree, [4, 3, 4], [0, 0, -1])).toEqual([4, 3, 3]);
    expect(hitOn(tree, [4, 3, 4], [0, 0, -1], true)).toEqual([4, 3, 2]);
    for (const front of [false, true]) expect(hitOn(tree, [4, 3, 20], [0, 0, -1], front)).toEqual([4, 3, 8]);
  });
});
