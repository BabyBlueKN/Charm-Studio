import { beforeAll, describe, expect, it } from 'vitest';
import { connect, cutAtPlane, loadEngine, pegMesh, type Engine, type TriMesh } from '@charm-studio/mesh';
import { ballKeyDefaults, splitterDefaults } from '@charm-studio/defaults';
import { ballJoints, ringOf } from './ballWork';

type Mesh = TriMesh & { source: Int32Array };
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const lowest = (m: TriMesh): number => m.positions.reduce((s, v, i) => (i % 3 === 2 ? Math.min(s, v) : s), Infinity);
/** An arm this thick with a round end, up to 25 mm above a body: the body first. */
function arm(mm: number): Mesh[] {
  const m = engine.Manifold.cube([40, 40, 30], true).translate([0, 0, -15]).add(engine.Manifold.cylinder(26, mm / 2, mm / 2, 64).translate([0, 0, -1])).add(engine.Manifold.sphere(mm / 2, 64).translate([0, 0, 25])).getMesh();
  return cutAtPlane(engine, connect({ positions: Float32Array.from(m.vertProperties), indices: m.triVerts }), { normal: [0, 0, 1], point: [0, 0, 0] }).parts.map((p) => p.mesh as Mesh).sort((a, b) => lowest(a) - lowest(b));
}

describe('ball joints among the connectors', () => {
  it('puts the loose piece in the list of joints, and shows how far the part reaches', () => {
    const parts = arm(14), { parts: out, balls: [ball], joints: [joint] } = ballJoints(engine, parts, () => ({ ballMm: 6 }));
    expect(ball).toMatchObject({ made: true, ballMm: 6, moves: 1, why: null });
    expect(out.map((p, i) => p === parts[i])).toEqual([false, false]);
    expect(joint).toMatchObject({ parts: ball!.parts, why: null, areaMm2: 0 });
    expect(joint!.pegs).toHaveLength(1);
    expect(joint!.pegs[0]).toMatchObject({ widthMm: 6.1, ball: expect.anything() });
    // The peg is the loose piece itself: as long as is said, and drawn where it goes.
    const p = pegMesh(engine, joint!.pegs[0]!, splitterDefaults.pegs).positions, z = [...p].filter((_, i) => i % 3 === 2);
    expect(Math.max(...z) - Math.min(...z)).toBeCloseTo(joint!.pegs[0]!.lengthMm, 0);
    // The ring stands clear of the end of the arm, wider than the arm, and no lower than the arm reaches when it is tipped.
    const r = ball!.ring!.positions, wide = Math.max(...[...r].filter((_, i) => i % 3 === 0));
    expect(wide).toBeGreaterThan(2);
    expect(Math.max(...[...r].filter((_, i) => i % 3 === 2))).toBeGreaterThan(25);
  });
  it('makes none where it was not asked for, and says the size that would fit', () => {
    const parts = arm(10), none = ballJoints(engine, parts, () => undefined);
    expect(none).toEqual({ parts, balls: [], joints: [] });
    const { parts: out, balls: [ball], joints: [joint] } = ballJoints(engine, parts, () => ({ ballMm: 12 }));
    expect(ball!.made).toBe(false);
    expect(ball!.largest).toBeGreaterThanOrEqual(5);
    expect(ball!.text).toContain('The largest common size that fits is');
    expect(ball!.ring).toBeUndefined();
    expect(joint).toMatchObject({ why: 'no-room', pegs: [] });
    expect(out).toEqual(parts);
  });
  it('lets an arm on a body as thick tip once the seam may open', () => {
    const m = engine.Manifold.cylinder(50, 6, 6, 64).translate([0, 0, -25]).getMesh(), parts = cutAtPlane(engine, connect({ positions: Float32Array.from(m.vertProperties), indices: m.triVerts }), { normal: [0, 0, 1], point: [0, 0, 0.01] }).parts.map((p) => p.mesh as Mesh);
    const [shut, open] = [{ ballMm: 6 }, { ballMm: 6, openMm: ballKeyDefaults.tipOpenMm }].map((ask) => ballJoints(engine, parts, () => ask).balls[0]!);
    expect(shut!.text).toContain('It does not tip to the side');
    expect(shut!.ring).toBeUndefined();
    expect(open!.text).toMatch(/It tips [1-3]\d° to the side/);
    expect(open!.ring).toBeDefined();
  });
  it('has no size for a thin arm', () => {
    const { balls: [ball] } = ballJoints(engine, arm(4), () => ({}));
    expect(ball!.made).toBe(false);
    expect(ball!.largest).toBeUndefined();
  });
  it('shows no ring where the part hardly tips', () => {
    const limb = arm(14)[1]!, j = { at: [0, 0, 0] as [number, number, number], way: [0, 0, 1] as [number, number, number], ball: 1, moves: 1 };
    expect(ringOf({ ...j, turns: [{ way: [1, 0, 0], deg: 2 }] } as never, limb)).toBeUndefined();
    expect(ringOf({ ...j, moves: null, turns: [{ way: [1, 0, 0], deg: 20 }] } as never, limb)).toBeUndefined();
  });
});
