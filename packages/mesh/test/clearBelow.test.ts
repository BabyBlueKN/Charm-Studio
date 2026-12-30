/** Support of ours that was made before a face was painted red: nothing of it is left below that, and nothing hangs in the air. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { checkMesh, clearBelow, loadEngine, type Engine, type TriMesh, type Vec3 } from '../src';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const meshOf = (m: Manifold): TriMesh => { const g = m.getMesh(); return { positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }; };
const solidOf = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: Float32Array.from(m.positions), triVerts: Uint32Array.from(m.indices) }));
const at = (x: number, y: number, z: number, w: number, d: number, h: number): Manifold => engine.Manifold.cube([w, d, h]).translate([x, y, z]), sizes = { besideMm: 1, firstLayerMm: 0.2 };
/** A square that looks down at `z`. */
const square = (x: number, y: number, z: number, X: number, Y: number): [Vec3, Vec3, Vec3][] => [[[x, y, z], [x, Y, z], [X, Y, z]], [[x, y, z], [X, Y, z], [X, y, z]]];
/** A plate 20 mm up, on two posts that a bar joins; the bar bears a third one between them. */
const table = () => ({ part: meshOf(at(0, 0, 20, 40, 10, 4)), support: meshOf(engine.Manifold.union([at(2, 4, 0, 3, 3, 20), at(35, 4, 0, 3, 3, 20), at(2, 4, 8, 36, 3, 2), at(18, 4, 8, 3, 3, 12)])) });

describe('support that was made before red was painted', () => {
  it('loses what stands below red, with room beside it, and what stood only on that', () => {
    const { part, support } = table(), left = clearBelow(engine, support, part, square(34, 0, 20, 40, 10), sizes)!, solid = solidOf(left);
    expect(checkMesh(engine, left)).toMatchObject({ ready: true });
    expect(solid.intersect(at(33.05, -1, -1, 10, 20, 30)).volume()).toBeLessThan(1e-3);
    // The bar still hangs on the first post, and bears the third.
    expect(solid.volume()).toBeCloseTo(180 + (33 - 5) * 6 + 3 * 3 * 10, 0);
    // Red over the middle: the third post goes, and each half of the bar stays on its own post.
    const both = solidOf(clearBelow(engine, support, part, square(16, 0, 20, 23, 10), sizes)!).decompose();
    expect(both.map((m) => m.boundingBox().min[2])).toEqual([0, 0]);
    // The first post and the last one: then the bar would hang in the air.
    expect(clearBelow(engine, support, part, [...square(0, 0, 20, 6, 10), ...square(34, 0, 20, 40, 10)], sizes)).toBeNull();
  });
  it('stays as it is where nothing of it stands below red, or red cannot be seen from the plate', () => {
    const { part, support } = table();
    expect(clearBelow(engine, support, part, square(8, 0, 20, 12, 2), sizes)).toBe(support);
    expect(clearBelow(engine, support, part, [], sizes)).toBe(support);
    // It looks up.
    expect(clearBelow(engine, support, part, square(34, 0, 24, 40, 10).map(([a, b, c]) => [a, c, b] as [Vec3, Vec3, Vec3]), sizes)).toBe(support);
    // The underside of something above the plate.
    expect(clearBelow(engine, support, part, square(34, 0, 40, 40, 10), sizes)).toBe(support);
  });
  it('is taken out below a stroke that is thinner than a line', () => {
    const { part, support } = table(), left = clearBelow(engine, support, part, square(36.4, 0, 20, 36.45, 10), sizes)!;
    expect(solidOf(left).intersect(at(35.45, -1, -1, 1.95, 20, 30)).volume()).toBeLessThan(1e-3);
  });
});
