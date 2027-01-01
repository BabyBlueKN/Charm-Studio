import { describe, expect, it } from 'vitest';
import { bedLayerDefaults as D, belowDefaults as B, holdDefaults } from '@charm-studio/defaults';
import { bedFor, lidFor, type BedMade, type LidMade, type LidRules, type Mesh } from '../src';

const R: LidRules = { ...B, stand: { ...B.stand, barFrom: holdDefaults.lever.brimFrom } }, LAYER = 0.2, FIRST = 0.2;
const quads = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
const boxes = (...all: [number[], number[]][]): Mesh => ({
  positions: all.flatMap(([[x, y, z], [u, v, w]]) => [x, y, z, u, y, z, u, v, z, x, v, z, x, y, w, u, y, w, u, v, w, x, v, w] as number[]),
  indices: all.flatMap((_, b) => quads.flatMap(([a, c, d, e]) => [a!, c!, d!, a!, d!, e!].map((i) => i + 8 * b))),
});
/** A flat underside `wide` by `deep` mm, `up` mm above the plate, between two legs. */
const arch = (wide: number, deep = wide, up = 5): Mesh => boxes([[0, 0, 0], [3, deep, up + 2]], [[3 + wide, 0, 0], [6 + wide, deep, up + 2]], [[3, 0, up], [3 + wide, deep, up + 2]]);
/** The same with its underside rising by `rise` mm from one leg to the other. */
const sloped = (wide: number, rise: number, up = 5): Mesh => { const m = arch(wide, wide, up), p = Array.from(m.positions); for (const i of [16, 19]) p[3 * i + 2] = up + rise; return { positions: p, indices: m.indices }; };
const lid = (part: Mesh, more = {}): LidMade => { const l = lidFor(part, { layerMm: LAYER, firstMm: FIRST, ...more }, R); if (!l) throw new Error('No lid.'); return l; };
const bed = (part: Mesh, more = {}): BedMade | null => bedFor(part, lid(part, more), { layerMm: LAYER, firstMm: FIRST, ...more }, D);
const span = ({ positions: p }: Mesh, k: number): [number, number] => { let lo = Infinity, hi = -Infinity; for (let i = k; i < p.length; i += 3) { lo = Math.min(lo, p[i]!); hi = Math.max(hi, p[i]!); } return [lo, hi]; };
const closed = ({ indices: t }: Mesh): boolean => {
  const edges = new Map<string, number>();
  for (let q = 0; q < t.length; q += 3) [0, 1, 2].forEach((k) => { const i = t[q + k]!, j = t[q + ((k + 1) % 3)]!, key = i < j ? `${i} ${j}` : `${j} ${i}`; edges.set(key, (edges.get(key) ?? 0) + (i < j ? 1 : -1)); });
  return [...edges.values()].every((n) => n === 0);
};

describe('one layer of another material on the smooth support', () => {
  it('fills the one empty layer under a flat underside: one layer thick, closed, between the support and the part', () => {
    const part = arch(30), l = lid(part), b = bed(part)!;
    expect(b).not.toBeNull();
    expect(closed(b.mesh)).toBe(true);
    expect(b.layers).toEqual([{ fromMm: 4.8, toMm: 5, mm2: b.mm2 }]);
    const [z0, z1] = span(b.mesh, 2);
    expect(z0).toBeCloseTo(4.8, 4); expect(z1).toBeCloseTo(5, 4);
    // It begins where the support ends and ends where the part begins.
    expect(span(l.mesh, 2)[1]).toBeCloseTo(4.8, 4);
    expect(b.mm3).toBeCloseTo(b.mm2 * LAYER, 3);
    // Nearly all of the underside, a little wider on the two open sides (as far as the support reaches), clear of the legs.
    expect(b.mm2).toBeGreaterThan(0.93 * 30 * 30); expect(b.mm2).toBeLessThan(30 * (30 + 2 * D.widerMm + 1));
    const [x0, x1] = span(b.mesh, 0), [y0, y1] = span(b.mesh, 1);
    expect(x0).toBeGreaterThan(3); expect(x1).toBeLessThan(33);
    expect(y0).toBeLessThan(-0.2); expect(y0).toBeGreaterThan(-D.widerMm - 0.6); expect(y1).toBeGreaterThan(30.2);
  });

  it('comes from 10 by 10 mm and not below', () => {
    // The size is that of the underside: between two legs the support is a millimetre narrower, and the bed with it.
    const small = bed(arch(10))!;
    expect(small).not.toBeNull();
    expect(small.mm2).toBeGreaterThan(0.85 * 10 * 10);
    expect(bed(arch(15))!.mm2).toBeGreaterThan(0.9 * 15 * 15);
    expect(bed(arch(8))).toBeNull();
    // Long and narrow: 30 by 6 mm has the area, but no circle of 10 mm fits.
    expect(bed(arch(30, 6))).toBeNull();
  });

  it('leaves an underside that slopes alone: there the empty layer stays', () => {
    expect(bed(sloped(30, 2))).toBeNull();
    // One degree over 30 mm is half a millimetre: not level either.
    expect(bed(sloped(30, 0.5))).toBeNull();
  });

  it('lies in the layer below the first one the part prints there, also when the underside is not on a layer', () => {
    // The underside at 5.07 mm: the layer from 5.0 to 5.2 has its middle above it and prints the part, so the bed is the layer below.
    const b = bed(arch(30, 30, 5.07))!;
    expect(b.layers).toEqual([{ fromMm: 4.8, toMm: 5, mm2: b.mm2 }]);
  });

  it('puts two undersides less than a layer apart into one layer, and two further apart into two', () => {
    const two = (a: number, b: number): Mesh => { const p = arch(20, 20, a), q = arch(20, 20, b), n = p.positions.length / 3; return { positions: [...Array.from(p.positions), ...Array.from(q.positions, (v, i) => (i % 3 === 0 ? v + 40 : v))], indices: [...Array.from(p.indices), ...Array.from(q.indices, (i) => i + n)] }; };
    expect(bed(two(5, 5.1))!.layers.map((l) => [l.fromMm, l.toMm])).toEqual([[4.8, 5]]);
    expect(bed(two(5, 9))!.layers.map((l) => [l.fromMm, l.toMm])).toEqual([[4.8, 5], [8.8, 9]]);
  });

  it('takes its thickness from the list of layers where they change, and is left out where they are not known', () => {
    const part = arch(30), tops = [0.2, 0.4, 0.6, 0.8, 1, 1.2, 1.4, 1.6, 1.8, 2, 2.2, 2.4, 2.6, 2.8, 3, 3.2, 3.4, 3.6, 3.8, 4, 4.2, 4.4, 4.6, 4.72, 4.88, 5, 5.2, 5.4, 5.6, 5.8, 6, 6.2, 6.4, 6.6, 6.8, 7];
    const b = bed(part, { tops })!;
    // The part prints from 5.0 on; the layer before it is 4.88 to 5.0.
    expect(b.layers.map((l) => [l.fromMm, l.toMm])).toEqual([[4.88, 5]]);
    expect(bed(part, { vary: true })).toBeNull();
  });
});
