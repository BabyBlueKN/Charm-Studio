import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { connect, cutAlongLoop, edgeLoop, loadEngine, neighboursOf, planeOf, wayOffLoop, type Engine, type TriMesh, type Vec3 } from '../src';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const meshOf = (m: Manifold) => { const g = m.getMesh(); return connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }); };
const SIZES = { stepMm: 1, evenMm: 3, outMm: 0.5, bandMm: 2, away: -0.3 };

/** A round trunk of radius 14 along z with a round post of radius 12 standing out of it along x: where the post enters, the edge is a saddle. */
const TRUNK = 14, POST = 12;
function trunkWithPost() {
  const M = engine.Manifold;
  return meshOf(M.union([M.cylinder(80, TRUNK, TRUNK, 96, true), M.cylinder(45, POST, POST, 64).rotate([0, 90, 0])]).refineToLength(1.5));
}
/** The triangles of the post: those that lie outside the trunk. */
function post({ positions: p, indices: x }: TriMesh): Uint8Array {
  return Uint8Array.from({ length: x.length / 3 }, (_, t) => {
    let far = 0;
    for (let k = 0; k < 3; k++) far += Math.hypot(p[3 * x[3 * t + k]!]!, p[3 * x[3 * t + k]! + 1]!) / 3;
    return Number(far > TRUNK + 0.05 && p[3 * x[3 * t]!]! > 0);
  });
}
/** How far a point is from the edge where the post enters the trunk, mm. */
const offEdge = ([x, y, z]: Vec3): number => Math.hypot(Math.hypot(y, z) - POST, x - Math.sqrt(Math.max(0, TRUNK * TRUNK - y * y)));

describe('the edge of an area as a closed line', () => {
  it('follows the edge where a post enters a trunk, a little outside it, and the post comes off straight along it', () => {
    const model = trunkWithPost(), on = post(model), loop = edgeLoop(model, on, SIZES)!;
    expect(loop).not.toBeNull();
    // Once round the post, in steps of about 1 mm, and not flat: the edge is a saddle.
    expect(loop.lengthMm).toBeGreaterThan(2 * Math.PI * POST * 0.95);
    expect(loop.lengthMm).toBeLessThan(2 * Math.PI * POST * 1.25);
    expect(loop.points.length).toBeGreaterThan(60);
    expect(planeOf(loop.points).unevenMm).toBeGreaterThan(2);
    expect(loop.acrossMm).toBe(0);
    // On the trunk, outside the edge by about what was asked, never far from it.
    for (const q of loop.points) expect(offEdge(q)).toBeLessThan(1.6);
    expect(loop.offMm).toBeLessThan(1.6);
    const { way, awayShare } = wayOffLoop(model, loop, on, [1, 0, 0], SIZES);
    expect(way[0]).toBeGreaterThan(0.999);
    expect(awayShare).toBe(0);
    // The cut along it: the post comes off whole, with a flat floor across the way it comes off.
    const cut = cutAlongLoop(engine, model, loop.points, undefined, way, true);
    expect(cut.gates.passed).toBe(true);
    expect(cut.seamOffMm).toBeLessThan(1);
    expect(cut.floorMm2).toBeGreaterThan(100);
    expect(Math.abs(cut.plane.normal[0])).toBeGreaterThan(0.999);
  });

  it('turns the way to the side that is asked for, and says where the skin leans out over the line', () => {
    const model = trunkWithPost(), on = post(model), loop = edgeLoop(model, on, SIZES)!;
    expect(wayOffLoop(model, loop, on, [-1, 0, 0], SIZES).way[0]).toBeLessThan(-0.999);
    // Seen from the trunk's side every bit of the post's skin at the line faces away: it could not come off that way.
    expect(wayOffLoop(model, loop, on, [-1, 0, 0], { ...SIZES, away: 0.5 }).awayShare).toBe(1);
  });

  it('goes straight across the hollow a part left that was cut off before', () => {
    const model = trunkWithPost(), near = neighboursOf(model.indices, model.positions.length / 3), gone = post(model);
    // The trunk above the middle of the post, as an area: its edge runs round the trunk and meets the post, which is gone.
    const band = Uint8Array.from(gone, (g, t) => { const z = model.positions[3 * model.indices[3 * t]! + 2]!; return Number(!g && z > 0.2); });
    const loop = edgeLoop(model, band, { ...SIZES, outMm: 0 }, gone, gone, near)!;
    expect(loop).not.toBeNull();
    // Where the area ends at the post, the line does not climb round it: it takes the straight way, through where the post stood.
    expect(loop.acrossMm).toBeGreaterThan(POST);
    expect(loop.across.some((v) => v === 1)).toBe(true);
    for (const q of loop.points) { expect(q[0]).toBeLessThan(TRUNK + 0.5); expect(q[2]).toBeLessThan(3); }
  });

  it('finds no line for an area with no edge', () => {
    const model = trunkWithPost();
    expect(edgeLoop(model, new Uint8Array(model.indices.length / 3), SIZES)).toBeNull();
  });
});
