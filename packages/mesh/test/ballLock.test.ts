/** Ball joints beside parts that are locked, and two of them near each other. */
import type { Manifold } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { ballDefaults, ballKeyDefaults, splitterDefaults } from '@charm-studio/defaults';
import { connect, connectWithBall, cutAtPlane, hurtJoints, keepJoints, loadEngine, type BallAsk, type BallOptions, type Engine, type TriMesh, type Vec3 } from '../src';
import type { Local } from '../src/cut';

const { sizes } = ballKeyDefaults, pegs = splitterDefaults.pegs;
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const meshOf = (s: Manifold): TriMesh => { const m = s.getMesh(); return connect({ positions: Float32Array.from(m.vertProperties), indices: m.triVerts }); };
const solidOf = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));
const volume = (m: TriMesh): number => solidOf(m).volume();
const middle = (m: TriMesh, k: number): number => { const { min, max } = solidOf(m).boundingBox(); return (min[k]! + max[k]!) / 2; };
const split = (s: TriMesh, normal: Vec3, point: Vec3, k: number): Local[] => cutAtPlane(engine, s, { normal, point }).parts.map((p) => p.mesh as Local).sort((a, b) => middle(a, k) - middle(b, k));
const make = (parts: readonly Local[], asks: (a: number, b: number) => BallAsk | undefined, kept?: BallOptions['kept']) => connectWithBall(engine, parts, sizes, asks, { filament: () => ballDefaults.filaments.PLA, ...(kept && { kept }) });
const first = (ask: BallAsk) => (a: number, b: number): BallAsk | undefined => (a === 0 && b === 1 ? ask : undefined);
/** A body with an arm on it. */
const body = (): Manifold => engine.Manifold.cube([40, 40, 30], true).translate([0, 0, -15]), arm = (mm: number, x = 0): Manifold => engine.Manifold.cylinder(26, mm / 2, mm / 2, 64).translate([x, 0, -1]);
const lockOf = (made: ReturnType<typeof make>, part: number) => ({ part, ...keepJoints([], [], part, pegs.gapMm, made.joints) });

describe('a ball joint of a locked part', () => {
  it('is made again just the same when the part beside it is cut, also when its size was left to the app', () => {
    const [low, up] = split(meshOf(body().add(arm(14))), [0, 0, 1], [0, 0, 0], 2) as [Local, Local], was = make([low, up], first({})), kept = JSON.parse(JSON.stringify(lockOf(was, 1))) as ReturnType<typeof lockOf>;
    expect(was.joints[0]).toMatchObject({ made: true });
    expect(kept.balls).toHaveLength(1);
    const [under, over] = split(low, [0, 0, 1], [0, 0, -22], 2) as [Local, Local], now = make([under, over, up], (_, b) => (b === 2 ? {} : undefined), [{ ...kept, part: 2 }]), joint = now.joints.find((j) => j.made)!;
    expect(joint).toMatchObject({ ballMm: was.joints[0]!.ballMm, turnDeg: was.joints[0]!.turnDeg, parts: [1, 2] });
    expect(solidOf(now.parts[2]!).subtract(solidOf(was.parts[1]!)).volume()).toBeLessThan(1e-3);
    expect(solidOf(was.parts[1]!).subtract(solidOf(now.parts[2]!)).volume()).toBeLessThan(1e-3);
  });
  it('is told to be harmed by a cut through its socket, its hole or its seam, and not by one elsewhere', () => {
    const [low, up] = split(meshOf(body().add(arm(14))), [0, 0, 1], [0, 0, 0], 2) as [Local, Local], was = make([low, up], first({ ballMm: 6 })), harmed = (locked: number, part: Local, normal: Vec3, point: Vec3): number => hurtJoints(engine, [part], split(part, normal, point, 2), pegs, [lockOf(was, locked)]).length;
    expect(harmed(1, low, [0, 0, 1], [0, 0, -4])).toBe(1);
    // Beside the socket, but through the face that the arm turns on.
    expect(harmed(1, low, [1, 0, 0], [6.5, 0, 0])).toBe(1);
    expect(harmed(1, low, [0, 0, 1], [0, 0, -22])).toBe(0);
    expect(harmed(1, low, [1, 0, 0], [12, 0, 0])).toBe(0);
    expect(harmed(0, up, [0, 0, 1], [0, 0, 3])).toBe(1);
    expect(harmed(0, up, [0, 0, 1], [0, 0, 20])).toBe(0);
    // And without the part on the other side it could not be made at all.
    expect(hurtJoints(engine, [up], [], pegs, [lockOf(was, 0)])).toHaveLength(1);
  });
  it('a part that was locked without one gets none', () => {
    const parts = split(meshOf(body().add(arm(14))), [0, 0, 1], [0, 0, 0], 2), done = make(parts, first({ ballMm: 6 }), [{ part: 0 }]);
    expect(done.joints).toMatchObject([{ made: false, why: 'locked' }]);
    expect(done.parts).toEqual(parts);
  });
  it('a third part that is locked gives up nothing for it, but for what it had given up when it was locked', () => {
    // A low wall on the body close beside the arm, in the room that the arm needs to tip.
    const [low, up] = split(meshOf(body().add(arm(14))), [0, 0, 1], [0, 0, 0], 2) as [Local, Local], wall = meshOf(engine.Manifold.cube([4, 10, 1]).translate([7.3, -5, 0])), third: Local = { ...wall, source: new Int32Array(wall.indices.length / 3) }, parts = [low, up, third], ask = first({ ballMm: 6, openMm: 1.5 });
    const free = make(parts, ask);
    expect(free.joints[0]).toMatchObject({ made: true, takes: [2] });
    expect(volume(free.parts[2]!)).toBeLessThan(volume(third) - 0.01);
    const shut = make(parts, ask, [{ part: 2 }]);
    expect(shut.parts[2]).toEqual(third);
    if (!shut.joints[0]!.made) expect(shut.joints[0]!.why).toBe('locked');
    const kept = make(parts, ask, [lockOf(free, 2)]);
    expect(kept.joints[0]).toMatchObject({ made: true, takes: [2] });
    expect(kept.parts[2]).toEqual(free.parts[2]);
  });
});

describe('two ball joints near each other', () => {
  /** What is taken out of the parts by the two, and the least that is left between them. */
  const between = (parts: Local[]): number => { const { joints } = make(parts, (a, b) => (a === 0 && b > 0 ? { ballMm: 6 } : undefined)); expect(joints.map((j) => j.made)).toEqual([true, true]); const [p, q] = joints.map((j) => (j.socket === 0 ? solidOf(j.spaces[0]!) : null)); return p && q ? p.minGap(q, 30) : Infinity; };
  it.each([10.5, 13, 16])('two arms %f mm apart on one body', (apart) => {
    const [low, one, two] = split(meshOf(body().add(arm(10, -apart / 2)).add(arm(10, apart / 2))), [0, 0, 1], [0, 0, 0], 2) as [Local, Local, Local];
    expect(between([low, one, two])).toBeGreaterThanOrEqual(sizes.wallMm);
  });
  it('on both sides of a narrow body: with a wall between them, or refused in words', () => {
    for (const wide of [14, 18, 22, 26]) {
      const M = engine.Manifold, rod = M.cylinder(wide + 40, 5, 5, 64, true).rotate([0, 90, 0]), all = meshOf(M.cube([wide, 30, 40], true).add(rod)), [left, rest] = split(all, [1, 0, 0], [-wide / 2, 0, 0], 0) as [Local, Local], [mid, right] = split(rest, [1, 0, 0], [wide / 2, 0, 0], 0) as [Local, Local];
      const { joints } = make([mid, left, right], (a) => (a === 0 ? { ballMm: 6 } : undefined)), [p, q] = joints as [typeof joints[0] & object, typeof joints[0] & object];
      if (p.made && q.made && p.socket === 0 && q.socket === 0) expect(solidOf(p.spaces[0]!).minGap(solidOf(q.spaces[0]!), 30), `${wide} mm`).toBeGreaterThanOrEqual(0);
      for (const j of joints) if (!j.made) expect(j.text.length).toBeGreaterThan(20);
      // Whatever is made, the body stays one piece.
      expect(p.made || q.made).toBe(true);
    }
  });
});
