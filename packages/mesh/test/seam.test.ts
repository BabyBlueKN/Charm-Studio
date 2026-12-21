import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { connect, hitOn, loadEngine, SEAM_SIZES, seamSkin, seamThrough, type Engine, type Vec3 } from '../src';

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
