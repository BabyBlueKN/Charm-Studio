/** Where a figure comes apart, on a plain one made in code: the head at the collar before its face comes off its hair, each along one closed line. */
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults as D } from '@charm-studio/defaults';
import { loadEngine, naturalJoints, withoutCrumbs, type NaturalJoint } from '../src/index';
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
