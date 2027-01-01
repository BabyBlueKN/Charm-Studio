/** Where a figure comes apart, on a plain one made in code: the head at the collar before its face comes off its hair, each along one closed line. */
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults as D } from '@charm-studio/defaults';
import { byPlace, loadEngine, naturalJoints, neighboursOf, withoutCrumbs, type NaturalJoint, type TriMesh } from '../src/index';
import { groupsBeside } from '../src/naturalJoints';
import { makeSimple, SIMPLE_PARTS, type SimpleFigure, type SimplePart } from './simpleFigure';

let one: SimpleFigure, of: Int32Array;
const small = SIMPLE_PARTS.map((p) => p === 'mouth'), names = (j: NaturalJoint): SimplePart[] => j.members.map((i) => SIMPLE_PARTS[i]!);
beforeAll(async () => { one = makeSimple(await loadEngine()); of = Int32Array.from(one.truth); withoutCrumbs(one.mesh, one.near, of, D.naturalJoints.crumbMm2); }, 120_000);

describe('the joints of a plain figure', () => {
  const upper = new Set<SimplePart>(['hair', 'face', 'mouth']);

  it('parts the head from the rest along one nearly flat line, and never a face together with a shirt from the hair', () => {
    const joints = naturalJoints(one.mesh, one.near, of, small, D.naturalJoints), head = joints.find((j) => { const its = new Set(names(j)); return [...upper].every((p) => its.has(p)) ? its.size === 3 : [...upper].every((p) => !its.has(p)) && its.size === 4; });
    expect(head).toBeDefined();
    expect(head!.unevenMm).toBeLessThan(0.25 * head!.wideMm);
    // The flattest first.
    joints.forEach((j, i) => { if (i) expect(j.unevenMm / j.wideMm).toBeGreaterThanOrEqual(joints[i - 1]!.unevenMm / joints[i - 1]!.wideMm); });
    const line = joints.indexOf(head!), face = joints.findIndex((j) => names(j).includes('face') !== names(j).includes('hair'));
    if (face >= 0) expect(line).toBeLessThan(face);
  });

  it('keeps a small mouth on its face, and points each way off the part that comes off', () => {
    for (const j of naturalJoints(one.mesh, one.near, of, small, D.naturalJoints)) {
      expect(names(j).includes('mouth')).toBe(names(j).includes('face'));
      const has = new Set(j.members), p = one.mesh.positions, x = one.mesh.indices, mean = (mine: boolean): number => { let s = 0, a = 0; of.forEach((i, t) => { if (has.has(i) === mine) { a += one.area[t]!; s += one.area[t]! * [0, 1, 2].reduce((q, k) => q + p[3 * x[3 * t]! + k]! * j.way[k]!, 0); } }); return s / a; };
      expect(mean(true)).toBeGreaterThan(mean(false));
    }
  });

  it('goes straight across the face that an earlier cut left', () => {
    // The head alone, cut at the neck: the skin below is what the cut took. Its ears, which only touch the hair, stay with that here.
    const gone = Int32Array.from(of, (i) => (upper.has(SIMPLE_PARTS[i]!) ? i : -1));
    withoutCrumbs(one.mesh, one.near, gone, 100);
    const joints = naturalJoints(one.mesh, one.near, gone, small, D.naturalJoints);
    expect(joints).toHaveLength(1);
    expect(['face', 'face,mouth', 'hair']).toContain(names(joints[0]!).sort().join());
  });
});

it('gives a sliver on the wrong side of a seam to what lies round it, and leaves a small thing that is whole', () => {
  const mixed = of.slice(), shirt = SIMPLE_PARTS.indexOf('shirt'), hair = SIMPLE_PARTS.indexOf('hair'), t = mixed.findIndex((i, k) => i === shirt && [0, 1, 2].every((s) => mixed[one.near[3 * k + s]!] === shirt));
  mixed[t] = hair;
  withoutCrumbs(one.mesh, one.near, mixed, D.naturalJoints.crumbMm2);
  expect(mixed[t]).toBe(shirt);
  expect(mixed.includes(SIMPLE_PARTS.indexOf('mouth'))).toBe(true);
});

it('gives a second line out from under a lip that hangs over the joint, and none where nothing does', async () => {
  const { Manifold } = await loadEngine(), fine = 0.7;
  /** A post that stands in a pocket of a plate; the pocket is `under` mm wider below than at its mouth, which is 5 mm in radius. The post has the floor of the pocket. */
  const plate = (under: number): { mesh: TriMesh; of: Int32Array } => {
    const solid = Manifold.cylinder(6, 20, 20, 48).subtract(Manifold.cylinder(4.001, 5 + under, 5, 48).translate([0, 0, 2])).add(Manifold.cylinder(10, 3, 3, 32).translate([0, 0, 2])).refineToLength(fine), m = solid.getMesh(), p = new Float32Array((m.vertProperties.length / m.numProp) * 3);
    for (let v = 0; v < p.length / 3; v++) for (let k = 0; k < 3; k++) p[3 * v + k] = m.vertProperties[m.numProp * v + k]!;
    const x = Uint32Array.from(m.triVerts), of = new Int32Array(x.length / 3);
    for (let t = 0; t < of.length; t++) { const c = [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3), r = Math.hypot(c[0]!, c[1]!); of[t] = c[2]! > 6.01 || r < 3.02 || (Math.abs(c[2]! - 2) < 1e-3 && r < 5 + under) ? (c[2]! > 1 ? 1 : 0) : 0; }
    return { mesh: { positions: p, indices: x }, of };
  };
  const round = (line: readonly (readonly number[])[]): number => line.reduce((s, q) => s + Math.hypot(q[0]!, q[1]!), 0) / line.length, joint = (under: number) => { const { mesh, of: its } = plate(under); return naturalJoints(mesh, neighboursOf(mesh.indices, mesh.positions.length / 3), its, [false, false], D.naturalJoints); };
  const [hung] = joint(1.5), [open] = joint(0);
  expect(hung!.members).toEqual([1]);
  expect(round(hung!.line)).toBeCloseTo(6.5, 0);
  // To the mouth of the pocket, to about one triangle.
  expect(Math.abs(round(hung!.clear!.line) - 5)).toBeLessThan(fine);
  expect(hung!.clear!.way[2]).toBeGreaterThan(0.99);
  expect(open!.members).toEqual([1]);
  expect(open!.clear).toBeUndefined();
}, 60_000);

it('tells two places of a thing apart, and follows the collar also where the rim of an earlier cut is longer', () => {
  const face = SIMPLE_PARTS.indexOf('face'), each = byPlace(one.mesh, one.near, of, SIMPLE_PARTS.length, D.naturalJoints.placeMm2);
  // The ears touch only the hair: two more places of the face.
  expect(each.thing.slice(SIMPLE_PARTS.length)).toEqual([face, face]);
  const upper = new Set(['shirt', 'hands', 'face', 'hair', 'mouth']), gone = Int32Array.from(each.of, (i) => (upper.has(SIMPLE_PARTS[each.thing[i]!]!) ? i : -1));
  const joints = naturalJoints(one.mesh, one.near, gone, each.thing.map((i) => small[i]!), D.naturalJoints), shirt = SIMPLE_PARTS.indexOf('shirt'), hands = SIMPLE_PARTS.indexOf('hands');
  const collar = joints.find((j) => j.members.length === 2 && j.members.includes(shirt) && j.members.includes(hands));
  expect(collar).toBeDefined();
  const high = collar!.line.reduce((s, q) => s + q[2], 0) / collar!.line.length;
  expect(high).toBeGreaterThan(32);
});

describe('the groups a figure can come apart in', () => {
  /** All ways to part `n` things in two groups that each hang together, by trying every one: each told by the group without thing `hub`. */
  const every = (n: number, beside: readonly ReadonlySet<number>[], hub: number): string[] => {
    const whole = (list: number[]): boolean => { const seen = new Set([list[0]!]); for (const i of seen) for (const j of beside[i]!) if (list.includes(j)) seen.add(j); return seen.size === list.length; };
    const out: string[] = [];
    for (let bits = 1; bits < 2 ** n - 1; bits++) { const a = Array.from({ length: n }, (_, i) => i).filter((i) => bits & (1 << i)), b = Array.from({ length: n }, (_, i) => i).filter((i) => !(bits & (1 << i))); if (!a.includes(hub) && whole(a) && whole(b)) out.push(a.join()); }
    return out.sort();
  };
  it('finds the same ones as trying all of them, on made-up figures', () => {
    let at = 7;
    const chance = (): number => (at = (at * 16807) % 2147483647) / 2147483647;
    for (let round = 0; round < 30; round++) {
      const n = 3 + Math.floor(chance() * 6), beside = Array.from({ length: n }, () => new Set<number>()), join = (i: number, j: number): void => { beside[i]!.add(j); beside[j]!.add(i); };
      for (let i = 1; i < n; i++) { join(i, Math.floor(chance() * i)); if (chance() < 0.4) { const j = Math.floor(chance() * n); if (j !== i) join(i, j); } }
      const things = Array.from({ length: n }, (_, i) => i), hub = things.reduce((a, b) => (beside[b]!.size > beside[a]!.size ? b : a)), found = groupsBeside(things, (i) => [...beside[i]!], 4000);
      const wholeRest = (g: ReadonlySet<number>): boolean => { const rest = things.filter((i) => !g.has(i)), seen = new Set([rest[0]!]); for (const i of seen) for (const j of beside[i]!) if (rest.includes(j)) seen.add(j); return seen.size === rest.length; };
      expect(found.filter(wholeRest).map((g) => [...g].sort((a, b) => a - b).join()).sort()).toEqual(every(n, beside, hub));
    }
  });
  it('looks at few where a body has many limbs, and never at more than allowed', () => {
    expect(groupsBeside(Array.from({ length: 30 }, (_, i) => i), (i) => (i ? [0] : Array.from({ length: 29 }, (_, k) => k + 1)), 4000)).toHaveLength(29);
    const row = Array.from({ length: 40 }, (_, i) => i), all = (i: number): number[] => row.filter((j) => j !== i);
    expect(groupsBeside(row, all, 500).length).toBeLessThanOrEqual(500);
  });
});
