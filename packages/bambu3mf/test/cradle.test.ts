import { describe, expect, it } from 'vitest';
import { cradleDefaults as R, holdDefaults as H } from '@charm-studio/defaults';
import { cradleFor, hangingHidden, holdOf, TOUCHES } from '../src';

type M = { positions: number[]; indices: number[]; filament: number; hidden: number[] };
const quads = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
/** Boxes; `hide`: which of their sides are hidden (0 below, 1 above, 2 front, 3 right, 4 back, 5 left). */
const boxes = (...all: { from: number[]; to: number[]; hide: number[] }[]): M => ({
  filament: 1,
  positions: all.flatMap(({ from: [x, y, z], to: [u, v, w] }) => [x, y, z, u, y, z, u, v, z, x, v, z, x, y, w, u, y, w, u, v, w, x, v, w] as number[]),
  indices: all.flatMap((_, b) => quads.flatMap(([a, c, d, e]) => [a!, c!, d!, a!, d!, e!].map((i) => i + 8 * b))),
  hidden: all.flatMap(({ hide }) => quads.flatMap((_, k) => [Number(hide.includes(k)), Number(hide.includes(k))])),
});
/** What goes round each edge one way goes round it the other way as often. */
function closed({ positions: p, indices: t }: { positions: ArrayLike<number>; indices: ArrayLike<number> }): number {
  const edges = new Map<string, number>();
  let v = 0;
  for (let q = 0; q < t.length; q += 3) {
    const at = [t[q]!, t[q + 1]!, t[q + 2]!], c = at.map((i) => [p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!] as const);
    at.forEach((a, k) => { const b = at[(k + 1) % 3]!, key = a < b ? `${a} ${b}` : `${b} ${a}`; edges.set(key, (edges.get(key) ?? 0) + (a < b ? 1 : -1)); });
    v += (c[0]![0] * (c[1]![1] * c[2]![2] - c[1]![2] * c[2]![1]) - c[0]![1] * (c[1]![0] * c[2]![2] - c[1]![2] * c[2]![0]) + c[0]![2] * (c[1]![0] * c[2]![1] - c[1]![1] * c[2]![0])) / 6;
  }
  expect([...edges.values()].every((n) => n === 0)).toBe(true);
  return v;
}
/** The least distance of a point from a box. */
const off = (x: number, y: number, z: number, from: number[], to: number[]): number => Math.hypot(...[x, y, z].map((v, k) => Math.max(from[k]! - v, 0, v - to[k]!)));

describe('a cradle of our own', () => {
  // A slab 21 mm above the plate, hidden below, on a leg that stands.
  const slab = boxes({ from: [0, 0, 0], to: [6, 16, 24], hide: [0] }, { from: [6, 0, 18], to: [26, 16, 24], hide: [0] });
  it('is asked for only where hidden faces hang', () => {
    expect(hangingHidden(slab, slab.hidden, R)).toBeCloseTo(320, 0);
    expect(hangingHidden(slab, slab.hidden.map(() => 0), R)).toBe(0);
    // Nothing hidden, and it stands: no reason to touch what shows.
    const cube = boxes({ from: [0, 0, 0], to: [20, 16, 24], hide: [] }, { from: [20, 0, 18], to: [26, 16, 24], hide: [] });
    expect(cradleFor(cube, cube.hidden, { lift: false }, R, H)).toBeNull();
  });
  it('fills what is under them from the plate up, ends a gap below, holds on by necks, and stays clear of what shows', () => {
    const c = cradleFor(slab, slab.hidden, { lift: false }, R, H)!, p = c.parts[0]!.mesh.positions;
    expect(closed(c.parts[0]!.mesh)).toBeGreaterThan(0.7 * 320 * 18);
    closed(c.foot.part.mesh);
    expect(c.liftMm).toBe(0);
    expect(c.necks).toBeGreaterThanOrEqual(R.neck.least);
    expect(c.leftMm2).toBeLessThan(0.15 * 320);
    expect(c.clearMm).toBeGreaterThanOrEqual(R.clearMm);
    let tops = 0;
    for (let i = 0; i < p.length; i += 3) {
      const [x, y, z] = [p[i]!, p[i + 1]!, p[i + 2]!];
      expect(z).toBeGreaterThanOrEqual(0);
      // The leg shows on its side.
      expect(off(x, y, z, [0, 0, 0], [6, 16, 24])).toBeGreaterThan(R.clearMm);
      if (z > 18) { expect(z).toBeCloseTo(18 + R.neck.intoMm, 5); tops++; } else expect(z).toBeLessThanOrEqual(18 - R.gapMm + 1e-6);
    }
    expect(tops).toBe(4 * c.necks);
  });
  it('lifts a part that would hold badly, on one wide foot that passes the rule', () => {
    // Two thin parts of 21 mm, hidden below, as in the print that came off.
    const arms = boxes({ from: [0, 0, 0], to: [5.2, 10, 21], hide: [0] }, { from: [20, 0, 0], to: [25.2, 10, 21], hide: [0] }), c = cradleFor(arms, arms.hidden, { lift: true }, R, H)!;
    expect(c.liftMm).toBe(R.liftMm);
    expect(closed(c.foot.part.mesh)).toBeGreaterThan(400 * R.footMm);
    const mesh = [arms, c.parts[0]!.mesh, c.foot.part.mesh], h = holdOf(mesh, { brimMm: H.brimMm, foot: true }, H);
    expect(h.places).toBe(1);
    expect(h.areaMm2 / h.heightMm).toBeGreaterThan(H.brimBelow);
  });
  it('does not lift what the necks could not carry', () => {
    // The hidden face lies at one end of a long arm.
    const long = boxes({ from: [0, 0, 0], to: [8, 8, 8], hide: [0] }, { from: [8, 0, 4], to: [80, 8, 8], hide: [] });
    expect(cradleFor(long, long.hidden, { lift: true }, R, H)).toBeNull();
  });
  it('leans in from beside the part where skin that shows lies below', () => {
    // A rim, hidden below, 20 mm over a base that shows on top.
    const rim = boxes({ from: [-12, -12, 0], to: [12, 12, 10], hide: [0] }, { from: [-4, -4, 10], to: [4, 4, 34], hide: [] }, { from: [4, -4, 34], to: [10, 4, 38], hide: [0] }, { from: [-10, -4, 34], to: [-4, 4, 38], hide: [0] }), c = cradleFor(rim, rim.hidden, { lift: false }, R, H)!, m = c.parts[0]!.mesh, p = m.positions;
    expect(c.buttresses).toBeGreaterThan(0);
    closed(m);
    expect(c.clearMm).toBeGreaterThanOrEqual(R.clearMm);
    for (let i = 0; i < p.length; i += 3) { expect(off(p[i]!, p[i + 1]!, p[i + 2]!, [-12, -12, 0], [12, 12, 10])).toBeGreaterThan(R.clearMm); expect(off(p[i]!, p[i + 1]!, p[i + 2]!, [-4, -4, 10], [4, 4, 34])).toBeGreaterThan(R.clearMm); }
    expect(p[2]).toBeGreaterThanOrEqual(0);
  });
  it('touches what shows only when the part would tip over, with tips of their own that end at the face, and does not count on them', () => {
    // A foot at one end of a long arm; nothing is hidden but the sole.
    const arm = boxes({ from: [0, 0, 0], to: [6, 8, 20], hide: [0] }, { from: [6, 0, 15], to: [50, 8, 20], hide: [] }), c = cradleFor(arm, arm.hidden, { lift: false, weak: true }, R, H)!, tip = c.parts[1]!;
    expect(c.touches).toBeGreaterThan(0);
    expect(c.touches).toBeLessThanOrEqual(R.seen.most);
    expect(c.necks).toBe(0);
    expect(c.sure).toBe(false);
    expect(tip.settings).toEqual(TOUCHES);
    closed(tip.mesh);
    const z = Array.from(tip.mesh.positions).filter((_, i) => i % 3 === 2);
    expect(Math.max(...z)).toBeCloseTo(15, 5);
    // The post below ends the short way under it.
    expect(Math.max(...Array.from(c.parts[0]!.mesh.positions).filter((_, i) => i % 3 === 2))).toBeCloseTo(15 - R.seen.offMm, 5);
    // One foot for the part and its posts.
    expect(holdOf([arm, c.parts[0]!.mesh, c.foot.part.mesh], { brimMm: H.brimMm, foot: true }, H).places).toBe(1);
  });
  it('keeps those off the line between two colours, and gives up where there is no other place', () => {
    const arm = boxes({ from: [0, 0, 0], to: [6, 8, 20], hide: [0] }, { from: [6, 0, 15], to: [50, 8, 20], hide: [] });
    expect(cradleFor({ ...arm, paint: Uint8Array.from(arm.hidden, (_, t) => (t < 12 ? 1 : 2)) } as never, arm.hidden, { lift: false }, { ...R, seen: { ...R.seen, borderMm: 60 } }, H)).toBeNull();
    expect(cradleFor({ ...arm, paint: Uint8Array.from(arm.hidden, (_, t) => (t < 12 ? 1 : 2)) } as never, arm.hidden, { lift: false }, R, H)).not.toBeNull();
  });
});
