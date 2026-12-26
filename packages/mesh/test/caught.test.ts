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
type Seen = (volume: number) => { seenMm2?: number; otherMm2?: number };
/** The part goes up. All of its skin and of the rest's has one colour, and none of it shows, unless `seen` says otherwise of a piece this large. */
const run = (partOf: () => Manifold[], restOf: () => Manifold[], seen: Seen = () => ({}), its = sizes) => withSolids((own) => {
  const union = (list: Manifold[]): Manifold => own(engine.Manifold.union(list)), part = union(partOf()), rest = union(restOf()), whole = own(union([part, rest]).asOriginal());
  const { off, gives, drops, scrapes } = caught(engine, own, whole, { cutter: part, rest: part }, [0, 0, 1], its, (m) => ({ seenMm2: 0, otherMm2: 0, from: [], ...seen(m.volume()) }), () => true);
  const gone = [...(off ? [off] : []), ...scrapes.map((s) => s.path)], after = gone.length ? own(part.subtract(union(gone))) : part, kept = off ? union([rest, own(off.intersect(whole))]) : rest, left = gives.length ? own(kept.subtract(union(gives.map((g) => g.path)))) : kept;
  const volumes = (m: Manifold): number[] => m.decompose().map((q) => own(q).volume()).sort((a, b) => b - a), inTheWay = Math.max(...[0.3, 0.6, 1, 2, 3, 4, 5, 7, 9, 12, 16, 20, 30].map((s) => own(own(after.translate([0, 0, s])).intersect(left)).volume()));
  // What neither of them has: what gave way, what was scraped off and what was dropped.
  const lost = own(whole.subtract(union([after, left, ...drops]))).volume();
  return { lost, part: volumes(after), rest: volumes(left), inTheWay, drops: drops.length, gives: gives.length };
});
const strand = (x: number): Manifold[] => [box([x, 0, -7], [x + 2, 2, 0]), box([x, 0, -7], [x + 2, 4, -6]), box([x, 2, -14], [x + 2, 4, -7])];
const bar = (x: number): Manifold => box([x - 0.5, 1.9, -5], [x + 2.5, 12.5, -4]);
const block = (): Manifold => box([-20, 12, -30], [40, 30, 10]), plate = (): Manifold => box([-20, -15, 0], [40, 4, 6]), lump = (): Manifold => box([-2, 0, -22], [16, 4, -14]);
/** A block with something taken out of it. */
const own2 = (from: Manifold, out: Manifold): Manifold => { const left = from.subtract(out); left.volume(); from.delete(); out.delete(); return left; };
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
  it('a closed hollow in the rest does not hide that a piece of it falls off', () => {
    const r = run(() => [plate(), ...strand(0), lump()], () => [own2(block(), box([20, 18, -20], [30, 25, 0])), bar(0), box([-7, 2, -6], [-0.2, 3.5, -3])]);
    expect(crumbs(r.rest)).toBeLessThan(0.35);
  });
  it('two that may give way one by one, but not both, do not both', () => {
    // A bridge on two feet, a loose hook under each.
    const r = run(() => [box([-20, -40, -10], [60, -20, 10])], () => [box([-20, 5, -30], [60, 20, 10]), box([0, 0, 0], [2, 6, 1]), box([10, 0, 0], [12, 6, 1]), box([0, -2, 0], [12, 0, 1]), box([3, -6, 0], [9, -2, 2.4]), box([-0.2, 1, -3], [2.2, 2.5, -1.5]), box([9.8, 1, -3], [12.2, 2.5, -1.5])], (v) => (Math.abs(v - 5.4) < 0.1 ? { seenMm2: 25 } : {}));
    expect(r.gives).toBe(1);
    // The hooks themselves are loose; nothing else is.
    expect(r.rest.slice(1).every((v) => Math.abs(v - 5.4) < 0.1)).toBe(true);
  });
  it('what stays behind with the rest does not give way unseen', () => {
    const r = run(() => [box([-40, -40, 2], [60, 0, 30]), box([-6, -3, -30], [-1, 0, 2.5]), box([-1.5, 0, -20], [12, 2, 0]), box([-1.5, -3, -28], [2, 1.5, -24]), box([2, 0, -28], [10, 2, -24]), box([10, -10, -34], [30, 8, -24])], () => [box([-40, 8.5, -60], [60, 40, 40]), box([0, 0, 0], [12, 9, 1.5])]);
    // So much may give way, and so much may be scraped off.
    expect(r.lost).toBeLessThan(2 * sizes.givesMm3);
  });
  it('what is dropped is not counted again as something that gives way', () => {
    const r = run(() => [box([-40, -40, 2], [60, 0, 30]), box([-6, -3, -30], [-1, 0, 2.5]), box([-1.5, 0, -5], [12, 2, 0]), box([-1.5, -3, -13], [2, 1.5, -9]), box([2, 0, -13], [10, 2, -9]), box([10, -10, -19], [30, 8, -9])], () => [box([-40, 8.5, -60], [60, 40, 40]), box([0, 0, 1], [12, 9, 2.5])]);
    expect(r.drops).toBeGreaterThan(0);
    expect(r.inTheWay).toBeLessThan(0.1);
  });
  it('a part with nothing of the rest beside it is left as it is', () => {
    const r = run(() => [box([0, 0, 0], [5, 5, 5])], () => []);
    expect([r.part, r.drops, r.gives]).toEqual([[expect.closeTo(125, 3)], 0, 0]);
  });
  it('a piece of the part that goes whole does not make up for another that is cut in two', () => {
    const r = run(() => [plate(), ...strand(0), lump(), box([24, 0, -20], [30, 4, -14])], () => [block(), bar(0), box([23, -1, -12], [31, 12.5, -10])]);
    expect(r.part.filter((v) => v > 300)).toHaveLength(1);
    expect(r.rest.filter((v) => v > 300)).toHaveLength(1);
  });
  it('a split saved before that comes out as it did', () => {
    const r = run(() => [plate(), ...strand(0), lump(), box([24, 0, -20], [30, 4, -14])], () => [block(), bar(0), box([23, -1, -12], [31, 12.5, -10])], undefined, { ...sizes, givesMm3: 0 } as unknown as typeof sizes);
    expect(r.part.filter((v) => v > 300).map(Math.round)).toEqual([6867, 526]);
  });
  // Two hooks 40 mm apart, each under a tongue of the rest of 5 x 5 x 4 mm that is in its way.
  const hook = (x: number, deep = 3): Manifold => box([x, 0, -5 - deep], [x + 5, 5, -5]), tongue = (x: number): Manifold => box([x - 1, -1, -3], [x + 6, 12.5, 1]);
  const pair = (seen?: Seen, deep?: number) => run(() => [box([-20, -30, -40], [80, -10, 30])], () => [box([-20, 12, -40], [80, 30, 10]), hook(0, deep), hook(40, deep), tongue(0), tongue(40)], seen);
  it('all that gives way counts together', () => {
    // A hook that shows may not go; its tongue is 100 mm3, and two of them are more than may give way.
    const r = pair((v) => (Math.abs(v - 75) < 1 ? { seenMm2: 25 } : {}));
    expect(r.gives).toBe(1);
  });
  it('crumbs that come loose count together as well', () => {
    // Of each tongue a sliver of 0.2 mm3 is left over in front of the hook, on nothing.
    const thin = (x: number): Manifold => box([x, -0.02, -3], [x + 5, 12.5, -1]);
    const r = run(() => [box([-20, -30, -40], [80, -10, 30])], () => [box([-20, 12, -40], [80, 30, 10]), hook(0), hook(40), thin(0), thin(40)], (v) => (Math.abs(v - 75) < 1 ? { seenMm2: 25 } : {}));
    expect(r.gives).toBe(1);
  });
  it('what is taken off the part and stays with the rest counts as rest', () => {
    // A slab of the part under a tongue stays behind. Below it lies a loose hook that shows: its way out goes through both.
    const r = run(() => [box([-20, -30, -40], [80, -10, 30]), box([0, 0, -20], [5, 12, -8])], () => [box([-20, 12, -40], [80, 30, 10]), box([-1, -1, -6], [6, 12.5, -2]), box([0, 0, -30], [5, 5, -27])], (v) => (Math.abs(v - 75) < 1 ? { seenMm2: 25 } : {}));
    expect([r.gives, r.drops]).toEqual([0, 0]);
    expect(r.lost).toBeLessThan(1);
  });
  it('lumps that are dropped are no more than so many mm3 together', () => {
    // 100 mm3 each.
    expect(pair(undefined, 4).drops).toBe(1);
  });
  it.each([['mm3', {}], ['colour', { otherMm2: 1 }], ['skin that shows', { seenMm2: 15 }]])('all that is dropped counts together: %s', (what, one) => {
    // Here a tongue shows too much to give way.
    const r = pair((v) => (Math.abs(v - 75) < 1 ? one : { seenMm2: 30 }));
    expect(r.gives).toBe(0);
    expect(r.drops).toBe(what === 'mm3' ? 2 : 1);
  });
});
