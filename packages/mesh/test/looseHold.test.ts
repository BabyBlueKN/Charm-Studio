/** A part and support of our own that only touches it, as two bodies (W-65): the foot where the part stands stays with it, the rest ends at its face. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { looseHoldDefaults } from '../../defaults/src/index';
import { checkMesh, loadEngine, looseHold, type Engine, type TriMesh } from '../src';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const meshOf = (m: Manifold): TriMesh => { const g = m.getMesh(); return { positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }; };
const solidOf = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: Float32Array.from(m.positions), triVerts: Uint32Array.from(m.indices) }));
const foot = { ...looseHoldDefaults, padMm: 0.6, firstLayerMm: 0.2 };
/** A block that stands on its edge, on a pad, with a wall against one side, and on the other side a post that stands only on the pad close to the edge. */
function leaning() {
  const M = engine.Manifold, block = M.cube([14, 14, 14]).rotate([45, 0, 0]).translate([0, 0, 0]), at = (x: number, y: number, z: number, w: number, d: number, h: number): Manifold => M.cube([w, d, h]).translate([x, y, z]);
  const support = M.union([at(-4, -9, 0, 22, 18, 0.6), at(4, 6.5, 0, 5, 1, 8), at(4, -2.4, 0.6, 5, 0.6, 2.2)]).subtract(block), part = meshOf(block);
  return { block, support, made: looseHold(engine, { ...part, source: new Int32Array(part.indices.length / 3).map((_, i) => (i < 6 ? i : -1)) } as unknown as Parameters<typeof looseHold>[1], meshOf(support), foot)! };
}
const areaOf = (m: Manifold, z: number, off: number, n: Manifold): number => m.slice(z).offset(off, 'Round').intersect(n.slice(z)).area();

describe('support that only touches', () => {
  it('keeps the foot where the part stands with the part, and is an object by itself elsewhere', () => {
    const { block, support, made } = leaning(), part = solidOf(made.mesh), alone = solidOf(made.support);
    for (const m of [made.mesh, made.support]) expect(checkMesh(engine, m)).toMatchObject({ ready: true });
    expect(checkMesh(engine, made.mesh).shells).toBe(1);
    // Close to the edge it stands on, which is thinner than a line, no other object.
    for (const z of [0.1, 0.3, 0.5]) { expect(areaOf(block, z, 0.5, support), `before, ${z}`).toBeGreaterThan(1); expect(areaOf(block, z, 2.5, alone), `${z}`).toBeLessThan(1e-6); }
    // Nothing is lost, nothing twice.
    expect(part.intersect(alone).volume()).toBeLessThan(1e-3);
    expect(part.volume() + alone.volume()).toBeCloseTo(block.volume() + support.volume(), 1);
    // The wall ends at the face as it did.
    expect(areaOf(part, 6.8, 0.02, alone)).toBeGreaterThan(0);
  });
  it('leaves nothing in the air: what stands only on that foot goes with it', () => {
    const { made } = leaning(), pieces = solidOf(made.support).decompose();
    for (const p of pieces) expect(p.boundingBox().min[2]).toBeCloseTo(0, 5);
  });
  it('says which faces are from the part and which are not', () => {
    const { made } = leaning();
    expect(made.mesh.source).toHaveLength(made.mesh.indices.length / 3);
    expect(new Set(made.mesh.source)).toEqual(new Set([-1, 0, 1, 2, 3, 4, 5]));
  });
});
