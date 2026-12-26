import { beforeAll, describe, expect, it } from 'vitest';
import { loadEngine, withSolids, type Engine } from '../src/engine';
import { cameLoose, leftOf, piecesOf } from '../src/pieces';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const volumesOf = (v: Float64Array): number[] => [...v].map((q) => +q.toFixed(6)).sort((a, b) => a - b);

describe('the pieces of a solid', () => {
  it('are the same as when the library takes it apart, also where two solids were joined', () => {
    withSolids((own) => {
      const cube = (x: number, side: number) => own(own(engine.Manifold.cube(side)).translate([x, 0, 0])), all = own(engine.Manifold.union([cube(0, 4), cube(2, 3), cube(10, 1), cube(20, 2)]));
      expect(volumesOf(piecesOf(all).mm3)).toEqual(volumesOf(Float64Array.from(all.decompose().map((q) => own(q).volume()))));
    });
  });
  it('are found again after a cut, also a slice that keeps no corner', () => {
    withSolids((own) => {
      const bar = (y: number) => own(own(engine.Manifold.cube([30, 1, 1])).translate([0, y, 0])), was = own(engine.Manifold.union([bar(0), bar(5)]));
      const slab = (x: number) => own(own(engine.Manifold.cube([1, 2, 4])).translate([x, -0.5, -1])), now = own(was.subtract(own(engine.Manifold.union([slab(10), slab(20)])))), a = piecesOf(was), b = piecesOf(now), of = leftOf(a, b);
      expect(b.mm3).toHaveLength(4);
      // Three of the first bar, and the second as it was.
      const whole = b.mm3.findIndex((v) => v > 29);
      expect([...of].filter((q) => q !== of[whole])).toHaveLength(3);
      // 10 and 9 and 9 are left of the first: all but the largest hangs on nothing.
      expect(cameLoose(a, b)).toBeCloseTo(18, 5);
      expect(cameLoose(a, a)).toBe(0);
    });
  });
});
