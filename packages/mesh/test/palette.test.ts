import { describe, expect, it } from 'vitest';
import { coloursOfPart, paletteOf } from '../src/index';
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
  it('tells what a part of it has, without its cut faces', () => {
    const p = paletteOf(m, rgb, 12), share = coloursOfPart(m, (t) => (kind[t] === 0 ? -1 : t), p);
    expect(share[0]).toBe(0);
    expect(share[1]! + share[2]!).toBeCloseTo(1, 6);
    expect(coloursOfPart(m, () => -1, p)).toEqual([0, 0, 0]);
  });
});
