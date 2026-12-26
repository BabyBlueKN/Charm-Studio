/** What stays on a part and would catch on its way out (`caught`), on boxes, with the cutter given: no part and nothing of the rest falls apart. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { splitterDefaults } from '@charm-studio/defaults';
import { loadEngine, type Engine, type Vec3 } from '../src/index';
import { withSolids } from '../src/engine';
import { caught } from '../src/object';

let engine!: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const sizes = { ...splitterDefaults.pull, pegGapMm: splitterDefaults.pegs.gapMm };
const box = (a: Vec3, b: Vec3): Manifold => engine.Manifold.cube([b[0] - a[0], b[1] - a[1], b[2] - a[2]]).translate(a);
/** The part goes up. All of its skin and of the rest's has one colour, and none of it shows. */
const run = (partOf: () => Manifold[], restOf: () => Manifold[]) => withSolids((own) => {
  const union = (list: Manifold[]): Manifold => own(engine.Manifold.union(list)), part = union(partOf()), rest = union(restOf()), whole = own(union([part, rest]).asOriginal());
  const { off, gives, drops, scrapes } = caught(engine, own, whole, { cutter: part, rest: part }, [0, 0, 1], sizes, () => ({ seenMm2: 0, otherMm2: 0, from: [] }), () => true);
  const gone = [...(off ? [off] : []), ...scrapes.map((s) => s.path)], after = gone.length ? own(part.subtract(union(gone))) : part, left = gives.length ? own(rest.subtract(union(gives.map((g) => g.path)))) : rest;
  const volumes = (m: Manifold): number[] => m.decompose().map((q) => own(q).volume()).sort((a, b) => b - a), inTheWay = Math.max(...[0.3, 0.6, 1, 2, 3, 4, 5, 7, 9, 12, 16, 20, 30].map((s) => own(own(after.translate([0, 0, s])).intersect(left)).volume()));
  return { part: volumes(after), rest: volumes(left), inTheWay, drops: drops.length, gives: gives.length };
});
const strand = (x: number): Manifold[] => [box([x, 0, -7], [x + 2, 2, 0]), box([x, 0, -7], [x + 2, 4, -6]), box([x, 2, -14], [x + 2, 4, -7])];
const bar = (x: number): Manifold => box([x - 0.5, 1.9, -5], [x + 2.5, 12.5, -4]);
const block = (): Manifold => box([-20, 12, -30], [40, 30, 10]), plate = (): Manifold => box([-20, -15, 0], [40, 4, 6]), lump = (): Manifold => box([-2, 0, -22], [16, 4, -14]);
const crumbs = (list: number[]): number => list.slice(1).reduce((a, b) => a + b, 0);

describe('what would catch on its way out', () => {
  it('a lump that hangs on two strands keeps at least one of them, and nothing falls off', () => {
    const r = run(() => [plate(), ...strand(0), ...strand(10), lump()], () => [block(), bar(0), bar(10)]);
    expect(crumbs(r.part)).toBeLessThan(0.35);
    expect(crumbs(r.rest)).toBeLessThan(0.35);
    expect(r.inTheWay).toBeLessThan(0.1);
  });
  it.each([['', 0], [', also with a crumb lying loose elsewhere', 0.1]])('nothing gives way that holds a piece of the rest%s', (_, crumb) => {
    const r = run(() => [plate(), ...strand(0), lump()], () => [block(), bar(0), box([-7, 2, -6], [-0.2, 3.5, -3]), ...(crumb ? [box([60, 0, 0], [60.4, 0.5, 0.5])] : [])]);
    expect(crumbs(r.rest)).toBeLessThan(crumb + 0.35);
    expect(crumbs(r.part)).toBeLessThan(0.35);
  });
  it('two that may give way one by one, but not both, do not both', () => {
    // A bridge on two feet, a loose hook under each.
    const r = run(() => [box([-20, -40, -10], [60, -20, 10])], () => [box([-20, 5, -30], [60, 20, 10]), box([0, 0, 0], [2, 6, 1]), box([10, 0, 0], [12, 6, 1]), box([0, -2, 0], [12, 0, 1]), box([3, -6, 0], [9, -2, 2.4]), box([-0.2, 1, -3], [2.2, 2.5, -1.5]), box([9.8, 1, -3], [12.2, 2.5, -1.5])]);
    // The hooks themselves are loose; nothing else is.
    expect(r.rest.slice(1).every((v) => Math.abs(v - 5.4) < 0.1)).toBe(true);
  });
});
