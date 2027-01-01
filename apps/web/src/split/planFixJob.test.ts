import { expect, it } from 'vitest';
import { connect, madeLike, packChoice, type TriMesh } from '@charm-studio/mesh';
import { sphere } from '../../../../packages/mesh/test/shapes';
import { maskOf } from './planShape';
import { planChanged, planFix, planLook, planMerge } from './planFixJob';

const R = 30, m = connect(sphere(R, 64)), n = m.indices.length / 3, ball = { ...m, source: Int32Array.from({ length: n }, (_, t) => t) } as TriMesh & { source: Int32Array };
const middle = (t: number): number[] => [0, 1, 2].map((k) => [0, 1, 2].reduce((s, c) => s + m.positions[3 * m.indices[3 * t + c]! + k]! / 3, 0));
const about = (at: readonly number[], r: number): string => packChoice(ball, Uint8Array.from({ length: n }, (_, t) => (Math.hypot(...middle(t).map((v, k) => v - at[k]!)) < r ? 1 : 0)));
const top = about([0, 0, R], 14), front = about([0, -R, 0], 10), right = about([R, 0, 0], 10), none = (): never => { throw new Error('not asked for'); };
const count = (o: string): number => maskOf(ball, o).reduce((a, v) => a + v, 0);

it('leaves the text of parts that did not change as it was', () => {
  const { objects } = planFix(ball, [top, front, right], { kind: 'edge', part: 0, mm: 1 }, null, none);
  expect(count(objects[0]!)).toBeGreaterThan(count(top));
  expect(objects.slice(1)).toEqual([front, right]);
  expect(planChanged(ball, [top, front, right], objects)).toEqual([0]);
  expect(planChanged(ball, [top, front, right], [top, front, right])).toEqual([]);
});
it('lets nothing change a locked part, and none disappear', () => {
  const wide = about([0, -R, 0], 38);
  // Out over the front one: that is locked, so the edge stops there.
  const { objects } = planFix(ball, [top, front], { kind: 'edge', part: 0, mm: 30 }, null, none, [1]);
  expect(objects[1]).toBe(front);
  expect(maskOf(ball, objects[0]!).some((v, t) => v && maskOf(ball, front)[t])).toBe(false);
  expect(() => planFix(ball, [top, front], { kind: 'join', part: 0, to: 1 }, null, none, [1])).toThrow(/locked/);
  // Nor may it be joined to another, or get the skin that a part over it gives back.
  expect(() => planFix(ball, [top, front], { kind: 'join', part: 1, to: 0 }, null, none, [1])).toThrow(/locked/);
  expect(() => planFix(ball, [front, wide], { kind: 'edge', part: 0, mm: -1 }, null, none, [1])).toThrow(/locked/);
  expect(() => planFix(ball, [front, wide], { kind: 'join', part: 0, to: -1 }, null, none, [1])).toThrow(/locked/);
  expect(() => planFix(ball, [front, wide], { kind: 'edge', part: 0, mm: -20 }, null, none)).toThrow(/Nothing would be left/);
});
it('keeps locked parts to the letter when the rest is planned anew', () => {
  const again = about([0, 0, R], 11), all = planMerge(ball, [top], [front, again, right]);
  // The new top is the locked one, found again; the others are there as they came.
  expect(all.order).toEqual([-1, 0, -3]);
  expect(all.objects).toEqual([front, top, right]);
  // One that was not found again comes in before what it lies on.
  const large = about([0, 0, R], 30), small = planMerge(ball, [top], [large]);
  expect(small.order).toEqual([0, -1]);
  expect(small.objects[0]).toBe(top);
});
it('tells where each part is looked at from, and that a strip is thin', () => {
  const strip = packChoice(ball, Uint8Array.from({ length: n }, (_, t) => (Math.abs(middle(t)[2]!) < 0.8 ? 1 : 0))), { parts } = planLook(ball, [top, strip, ''], null, { leastMm2: 3, mostShare: 0.2, besideShare: 0.3, thinMm: 6 });
  expect(parts[0]).toMatchObject({ thin: false });
  expect(parts[0]!.way[2]).toBeGreaterThan(0.9);
  expect(parts[1]).toMatchObject({ thin: true });
  expect(parts[2]).toBeNull();
});
it('tells of a loose bit only when it can go over, and says so when it cannot', () => {
  const sizes = { leastMm2: 3, mostShare: 0.2, besideShare: 0.3, thinMm: 1 }, on = (o: string): Uint8Array => maskOf(ball, o), bit = about([0, 0, -R], 4), t = on(bit).indexOf(1);
  // A bit of the top one lies far away from it, in the right one.
  const both = packChoice(ball, Uint8Array.from(on(top), (v, k) => v || on(bit)[k]!)), low = about([0, 0, -R], 10), parts = [both, low];
  const { strays } = planLook(ball, parts, null, sizes);
  expect(strays).toMatchObject([{ from: 0, to: 1, loose: true }]);
  expect(planFix(ball, parts, { kind: 'bit', from: 0, to: 1, triangle: t, loose: true }, null, none).objects[0]).toBe(top);
  // The same model with all of the top one, and the bit, painted anew: one number for all of them, and the larger share decides.
  const same = { ...ball, source: ball.source.map((s, k) => (on(both)[k] ? madeLike(0) : s)) }, as = (o: string): string => packChoice(same, on(o)), painted = [as(both), as(low)];
  expect(planLook(same, painted, null, sizes).strays).toEqual([]);
  expect(() => planFix(same, painted, { kind: 'bit', from: 0, to: 1, triangle: t, loose: true }, null, none)).toThrow(/cannot be moved by itself/);
});
