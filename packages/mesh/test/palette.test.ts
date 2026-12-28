import { describe, expect, it } from 'vitest';
import { coloursOfPart, paletteOf, withoutSpecks } from '../src/index';
import { sphere } from './shapes';

describe('paletteOf', () => {
  const m = sphere(10, 60), n = m.indices.length / 3, height = (t: number): number => [0, 1, 2].reduce((s, k) => s + m.positions[3 * m.indices[3 * t + k]! + 2]! / 3, 0);
  // Yellow with light and shade over it, a red cap, and a small green spot at the bottom.
  const rgb = new Uint8Array(3 * n), kind = Array.from({ length: n }, (_, t) => (height(t) > 6 ? 1 : height(t) < -9.6 ? 2 : 0));
  kind.forEach((k, t) => rgb.set(k === 1 ? [220, 30, 40] : k === 2 ? [40, 140, 60] : [200 + (t % 50), 160 + (t % 50), 60 + (t % 20)], 3 * t));

  it('takes light and shade of one colour as one, and gives the shares', () => {
    const p = paletteOf(m, rgb, 12);
    expect(p.colours).toHaveLength(3);
    // A cap of a ball has the share of its height, give or take a row of triangles.
    [0.78, 0.2, 0.02].forEach((v, i) => expect(Math.abs(p.colours[i]!.share - v)).toBeLessThan(0.015));
    expect(p.colours.reduce((s, c) => s + c.share, 0)).toBeCloseTo(1, 6);
    expect(p.colours[1]!.rgb).toEqual([220, 30, 40]);
    expect([...p.of]).toEqual(kind);
  });
  it('joins the smallest to what looks nearest when fewer are wanted, and leaves the others as they were', () => {
    const p = paletteOf(m, rgb, 2);
    expect(p.colours).toHaveLength(2);
    expect(p.colours[1]!.rgb).toEqual([220, 30, 40]);
    expect(paletteOf(m, rgb, 1).colours).toHaveLength(1);
    expect(paletteOf(m, new Uint8Array(3 * n).fill(90), 5).colours).toEqual([{ rgb: [90, 90, 90], share: 1 }]);
  });
  it('keeps white apart from a pale colour when asked, and its shade with it', () => {
    // A pale blue dress, white gloves with a little shade, as in a picture on a model.
    const pale = new Uint8Array(3 * n), whites = { light: 90, grey: 6, coloured: 9, stays: 4 };
    kind.forEach((k, t) => pale.set(k === 1 ? [238 + (t % 14), 240 + (t % 14), 244 + (t % 10)] : [199, 230, 252], 3 * t));
    expect(paletteOf(m, pale, 12).colours).toHaveLength(1);
    const p = paletteOf(m, pale, 12, undefined, whites);
    expect(p.colours).toHaveLength(2);
    expect([...p.of]).toEqual(kind.map((k) => (k === 1 ? 1 : 0)));
    expect(p.colours[0]!.rgb).toEqual([199, 230, 252]);
    expect(paletteOf(m, rgb, 12, undefined, whites)).toEqual(paletteOf(m, rgb, 12));
    // Five colours in rings and a little white: with four wanted, a larger colour goes and white stays; with two it goes.
    const rings = [[220, 30, 40], [40, 140, 60], [30, 60, 200], [240, 200, 40]], many = new Uint8Array(3 * n), ring = (t: number): number => (height(t) < -9 ? 4 : Math.min(3, Math.floor((height(t) + 9) / 4.8)));
    for (let t = 0; t < n; t++) many.set(ring(t) === 4 ? [250, 250, 250] : rings[ring(t)]!, 3 * t);
    const has = (most: number): boolean => paletteOf(m, many, most, undefined, whites).colours.some((c) => Math.min(...c.rgb) > 240);
    expect(paletteOf(m, many, 4).colours.some((c) => Math.min(...c.rgb) > 240)).toBe(false);
    expect([has(5), has(4), has(2)]).toEqual([true, true, false]);
  });
  it('tells what a part of it has, without its cut faces', () => {
    const p = paletteOf(m, rgb, 12), share = coloursOfPart(m, (t) => (kind[t] === 0 ? -1 : t), p);
    expect(share[0]).toBe(0);
    expect(share[1]! + share[2]!).toBeCloseTo(1, 6);
    expect(coloursOfPart(m, () => -1, p)).toEqual([0, 0, 0]);
  });
});

describe('withoutSpecks', () => {
  it('gives specks the colour around them and leaves larger patches alone', () => {
    const m = sphere(10, 60), n = m.indices.length / 3, high = (t: number): number => [0, 1, 2].reduce((s, k) => s + m.positions[3 * m.indices[3 * t + k]! + 2]! / 3, 0);
    const clean = Uint8Array.from({ length: n }, (_, t) => (high(t) > 6 ? 2 : 1)), dirty = clean.slice();
    // Specks of a third colour far apart, and two that touch.
    const first = clean.indexOf(1), other = Array.from({ length: n }, (_, t) => t).filter((t) => Math.abs(high(t)) < 0.5);
    for (const t of [first, other[0]!, other[Math.floor(other.length / 2)]!]) dirty[t] = 3;
    dirty[other[1]!] = 4;
    const got = withoutSpecks(m, dirty, 2);
    expect([...new Set(got)].sort()).toEqual([1, 2]);
    expect(got.filter((v, t) => v !== clean[t]).length).toBeLessThanOrEqual(1);
  });
  it('leaves a small piece that touches nothing else', () => {
    const m = sphere(0.2, 12), paint = new Uint8Array(m.indices.length / 3).fill(5);
    expect(new Set(withoutSpecks(m, paint, 2))).toEqual(new Set([5]));
  });
});
