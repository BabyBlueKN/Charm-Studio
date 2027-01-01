import type { Manifold } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { magnetDefaults, splitterDefaults } from '@charm-studio/defaults';
import { checkMesh, connect, connectParts, cutAtPlane, hurtJoints, keepJoints, keptNow, loadEngine, pegParts, type Engine, type PegJoint, type PegOptions, type PegSizes, type TriMesh, type Vec3 } from '../src';
import type { Local } from '../src/cut';

/** The connectors of a part that is locked stay as they were made, whatever becomes of the part beside it. */
const { post: _post, ...loose } = splitterDefaults.pegs as PegSizes, sizes: PegSizes = splitterDefaults.pegs;
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const meshOf = (s: Manifold): TriMesh => { const m = s.getMesh(); return connect({ positions: Float32Array.from(m.vertProperties), indices: m.triVerts }); };
const solidOf = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));
/** What two solids do not have in common. */
const unlike = (a: TriMesh, b: TriMesh): number => { const [p, q] = [solidOf(a), solidOf(b)]; return p.subtract(q).volume() + q.subtract(p).volume(); };
/** Cut across at `at`, along x or z, the lower one first; what was a cut face before still is. */
const cut = (part: Local, axis: 0 | 2, at: number): [Local, Local] => {
  const normal: Vec3 = axis ? [0, 0, 1] : [1, 0, 0], point: Vec3 = axis ? [0, 0, at] : [at, 0, 0], low = (m: TriMesh): number => m.positions.reduce((s, v, i) => (i % 3 === axis ? Math.min(s, v) : s), Infinity);
  return cutAtPlane(engine, part, { normal, point }).parts.map((p) => { const m = p.mesh as Local; return { ...m, source: m.source.map((s) => (s < 0 ? -1 : part.source[s]!)) }; }).sort((a, b) => low(a) - low(b)) as [Local, Local];
};
const block = (x: number, y: number, z = 40): Local => { const m = meshOf(engine.Manifold.cube([x, y, z], true)); return { ...m, source: Int32Array.from({ length: m.indices.length / 3 }, (_, i) => i) }; };
const count = (j: PegJoint): number => j.pegs.length + (j.posts?.length ?? 0) + (j.pins?.length ?? 0) + (j.taper ? 1 : 0);

const KINDS: [string, PegSizes, PegOptions][] = [
  ['a square peg on the locked part', sizes, { joints: () => ({ mode: 'on', on: 0 }) }],
  ['a square peg on the part beside it', sizes, { joints: () => ({ mode: 'on', on: 1 }) }],
  ['round pins', sizes, { joints: () => ({ mode: 'pin', on: 0 }) }],
  ['a taper', sizes, { joints: () => ({ mode: 'taper', on: 1 }) }],
  ['a loose peg', loose, {}],
  ['a loose half round peg', sizes, { joints: () => ({ shape: 'half' }) }],
  ['round pins in halves', sizes, { joints: () => ({ mode: 'dowel' }) }],
  ['pieces of filament', sizes, { joints: () => ({ mode: 'filament' }) }],
  ['a loose peg from an older split', loose, { layout: 4 }],
  ['a square peg that leans', sizes, { joints: () => ({ mode: 'on', on: 0, tiltDeg: 12, towardDeg: 30 }) }],
];

describe('a locked part keeps its connectors', () => {
  it.each(KINDS)('%s: the same after the part beside it was cut away from it, and the cut is refused through it', (_, using, options) => {
    const [lower, upper] = cut(block(60, 30, 80), 2, 0), first = pegParts(engine, [lower, upper], using, [], options), kept = keepJoints(first.joints, [], 0, using.gapMm);
    expect(kept.joints).toHaveLength(1);
    // It goes through a file of the design.
    const read = JSON.parse(JSON.stringify(kept)) as typeof kept;

    // Nothing changed: both parts come out as before.
    const same = keptNow(engine, [lower, upper], using, [{ ...read, part: 0 }]), again = pegParts(engine, [lower, upper], using, [], { ...options, kept: same.joints, closed: same.closed });
    expect(same.joints[0]!.parts).toEqual(first.joints[0]!.parts);
    again.parts.forEach((p, i) => expect(unlike(p, first.parts[i]!)).toBeLessThan(1e-3));

    // The upper one is cut above the connector, and given in another order.
    const [near, far] = cut(upper, 2, 26), parts = [far, lower, near], now = keptNow(engine, parts, using, [{ ...read, part: 1 }]);
    expect(hurtJoints(engine, [upper], [near, far], using, [read])).toEqual([]);
    expect(now.joints).toHaveLength(1);
    const made = pegParts(engine, parts, using, [], { kept: now.joints, closed: now.closed });
    expect(unlike(made.parts[1]!, first.parts[0]!)).toBeLessThan(1e-3);
    made.parts.forEach((p) => expect(checkMesh(engine, p).ready).toBe(true));
    // The part beside it has its half, and the new cut a connector of its own.
    expect(solidOf(made.parts[2]!).intersect(solidOf(made.parts[1]!)).volume()).toBeLessThan(1e-3);
    expect(made.joints.map((j) => [[...j.parts].sort().join(), count(j) > 0]).sort()).toEqual([['0,2', true], ['1,2', true]]);

    // Through the middle of it.
    const [left, right] = cut(upper, 0, (first.joints[0]!.pins ?? first.joints[0]!.pegs)[0]?.at[0] ?? 0);
    const hurt = hurtJoints(engine, [upper], [left, right], using, [read]);
    expect(hurt.length).toBeGreaterThan(0);
    expect(hurt[0]).toMatchObject({ part: 0 });
    // Another part was cut: that is nothing to it.
    expect(hurtJoints(engine, [far], cut(far, 0, 0), using, [read])).toEqual([]);
  });

  it('gives each piece its pin where the part beside it is cut between the two', () => {
    const [lower, upper] = cut(block(80, 24), 2, 0), first = pegParts(engine, [lower, upper], sizes, [], { joints: () => ({ mode: 'pin', on: 0 }) }), kept = keepJoints(first.joints, [], 0, sizes.gapMm);
    expect(first.joints[0]!.pins).toHaveLength(2);
    const [left, right] = cut(upper, 0, 0), parts = [lower, left, right];
    expect(hurtJoints(engine, [upper], [left, right], sizes, [kept])).toEqual([]);
    const now = keptNow(engine, parts, sizes, [{ ...kept, part: 0 }]), made = pegParts(engine, parts, sizes, [], { kept: now.joints, closed: now.closed });
    expect(now.joints.map((j) => j.parts[1]).sort()).toEqual([1, 2]);
    expect(now.joints.every((j) => j.pins!.length === 1)).toBe(true);
    expect(unlike(made.parts[0]!, first.parts[0]!)).toBeLessThan(1e-3);
  });

  it('takes nothing new, and says so, and keeps its half when the part beside it is gone', () => {
    const [lower, upper] = cut(block(60, 30), 2, 0), none = pegParts(engine, [lower, upper], sizes, [], { closed: [0] });
    expect(none.joints).toMatchObject([{ why: 'locked', pegs: [] }]);
    expect(none.parts[0]).toBe(lower);
    const first = pegParts(engine, [lower, upper], sizes, [], { joints: () => ({ mode: 'on', on: 1 }) }), kept = keepJoints(first.joints, [], 0, sizes.gapMm), alone = keptNow(engine, [lower], sizes, [{ ...kept, part: 0 }]);
    expect(alone.joints[0]!.parts).toContain(-1);
    const made = pegParts(engine, [lower], sizes, [], { kept: alone.joints, closed: alone.closed });
    expect(made.joints).toEqual([]);
    expect(unlike(made.parts[0]!, first.parts[0]!)).toBeLessThan(1e-3);
  });

  it.each([12, 30, 45])('finds the part that a loose peg leaning by %i degrees goes into', (tiltDeg) => {
    // Short and wide: beside the slanted face nothing of its hole goes all the way across.
    const [lower, upper] = cut(block(30, 30), 2, 0), first = pegParts(engine, [lower, upper], loose, [], { joints: () => ({ mode: 'on', widthMm: 6, depthMm: 3, tiltDeg }) }), whole = solidOf(upper).volume();
    expect(first.joints[0]!.pegs).toHaveLength(1);
    expect(first.joints[0]!.tilt!.deg).toBe(tiltDeg);
    for (const mine of [0, 1]) {
      const kept = JSON.parse(JSON.stringify(keepJoints(first.joints, [], mine, loose.gapMm))) as ReturnType<typeof keepJoints>, now = keptNow(engine, [lower, upper], loose, [{ ...kept, part: mine }]), made = pegParts(engine, [lower, upper], loose, [], { kept: now.joints, closed: now.closed });
      expect([...now.joints[0]!.parts].sort(), `${mine}`).toEqual([0, 1]);
      expect(whole - solidOf(made.parts[1]!).volume()).toBeGreaterThan(100);
      made.parts.forEach((p, i) => expect(unlike(p, first.parts[i]!), `${mine} ${i}`).toBeLessThan(1e-3));
      // A cut through its hole is told.
      expect(hurtJoints(engine, [upper], cut(upper, 2, 2), loose, mine ? [] : [kept])).toHaveLength(mine ? 0 : 1);
    }
  });

  it.each([['built in', sizes, 1], ['loose', loose, 1], ['built in and leaning', sizes, 0], ['loose and leaning', loose, 0], ['a wide one', sizes, 1, 12]] as [string, PegSizes, number, number?][])('a cut near the pointed end of the hole of a square peg is told: %s', (_, using, upright, widthMm = 6) => {
    const lean = upright ? {} : { tiltDeg: 15, towardDeg: 30 }, [lower, upper] = cut(block(40, 40, 60), 2, 0), first = pegParts(engine, [lower, upper], using, [], { joints: () => ({ mode: 'on', on: 0, widthMm, depthMm: 5, ...lean }) }), kept = keepJoints(first.joints, [], 0, using.gapMm), { posts = [], pegs } = first.joints[0]!;
    expect((posts[0] ?? pegs[0])!.pointed).toBe(true);
    // How far up the hole goes: the highest place of the part that was not there before it was made.
    const hole = solidOf(upper).subtract(solidOf(first.parts[1]!)).boundingBox().max[2], hurt = (at: number): number => hurtJoints(engine, [upper], cut(upper, 2, at), using, [kept]).length;
    expect(hole).toBeGreaterThan(8);
    // Through the point, and so near that less than two printed lines stay over it.
    for (const at of [hole - 2, hole - 0.5, hole + 0.1, hole + 0.46, hole + 0.75]) expect(hurt(at), at.toFixed(2)).toBe(1);
    // Two printed lines stay.
    for (const at of [hole + 0.95, hole + 3]) expect(hurt(at), at.toFixed(2)).toBe(0);
  });

  it('makes a connector once where both of its parts are locked', () => {
    const [lower, upper] = cut(block(60, 30), 2, 0), first = pegParts(engine, [lower, upper], sizes), both = [0, 1].map((part) => ({ ...keepJoints(first.joints, [], part, sizes.gapMm), part }));
    const now = keptNow(engine, [lower, upper], sizes, both);
    expect(now.joints).toHaveLength(1);
    const made = pegParts(engine, [lower, upper], sizes, [], { kept: now.joints, closed: now.closed });
    made.parts.forEach((p, i) => expect(unlike(p, first.parts[i]!)).toBeLessThan(1e-3));
  });

  it('protects a locked magnet from the opening and never cuts an orphan pocket', () => {
    const [lower, upper] = cut(block(30, 30), 2, 0);
    const first = connectParts(engine, [lower, upper], sizes, magnetDefaults, () => ({ magnet: { diameterMm: 5, thickMm: 2 }, hold: 'one' }));
    const kept = JSON.parse(JSON.stringify(keepJoints([], first.magnets, 0, sizes.gapMm)));
    expect(kept.magnets[0].pairs).toHaveLength(1);
    const pieces = cut(upper, 2, 0.6);
    expect(hurtJoints(engine, [upper], pieces, sizes, [kept])).toHaveLength(1);
    const parts = [lower, ...pieces], now = keptNow(engine, parts, sizes, [{ part: 0, ...kept }]);
    const made = connectParts(engine, parts, sizes, magnetDefaults, () => undefined, [], { closed: now.closed, joints: () => ({ mode: 'off' }) }, now.magnets);
    expect(made.magnets).toHaveLength(0);
    for (const [i, part] of parts.entries()) expect(unlike(part, made.parts[i]!)).toBeCloseTo(0, 5);
  });

  it('keeps the pockets of its magnets', () => {
    const ask = () => ({ magnet: { diameterMm: 5, thickMm: 2 } }), [lower, upper] = cut(block(60, 30), 2, 0), first = connectParts(engine, [lower, upper], sizes, magnetDefaults, ask), kept = keepJoints(first.joints, first.magnets, 0, sizes.gapMm);
    expect(kept.magnets![0]!.pairs.length).toBe(2);
    const [near, far] = cut(upper, 2, 12), parts = [near, far, lower], now = keptNow(engine, parts, sizes, [{ ...kept, part: 2 }]);
    expect(now.magnets).toMatchObject([{ pairs: [{}, {}] }]);
    expect(hurtJoints(engine, [upper], [near, far], sizes, [kept])).toEqual([]);
    const made = connectParts(engine, parts, sizes, magnetDefaults, () => undefined, [], { kept: now.joints, closed: now.closed }, now.magnets);
    expect(unlike(made.parts[2]!, first.parts[0]!)).toBeLessThan(1e-3);
    expect(made.magnets).toHaveLength(1);
    expect(hurtJoints(engine, [upper], cut(upper, 0, first.magnets[0]!.pairs[0]!.pockets[0].at[0]), sizes, [kept]).length).toBe(1);
  });
});
