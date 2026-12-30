import { describe, expect, it } from 'vitest';
import { coloursOfPart, paletteOf, triangleArea, withoutSpecks } from '../src/index';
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
  it('keeps a small solid spot of its own colour, gives up scattered shade for it, but no large colour', () => {
    const details = { least: 0.0001, solid: 0.8, patches: 3, far: 22, under: 0.005 }, whites = { light: 90, grey: 6, coloured: 9, stays: 4 };
    const area = (t: number): number => { const v = [0, 1, 2].map((j) => [0, 1, 2].map((k) => m.positions[3 * m.indices[3 * t + j]! + k]!)), a = v[1]!.map((x, k) => x - v[0]![k]!), b = v[2]!.map((x, k) => x - v[0]![k]!); return Math.hypot(a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!) / 2; };
    // Hair, dress and skin; a flower with a yellow middle on the hair; and specks of shade far apart on the skin that together are more than the middle.
    const many = new Uint8Array(3 * n), kinds = Array.from({ length: n }, (_, t) => (height(t) > 9.97 ? 3 : height(t) > 3 ? 0 : height(t) > -3 ? 1 : 2)), skin = kinds.flatMap((k, t) => (k === 1 && Math.abs(height(t)) < 2 ? [t] : [])), specks = new Set(Array.from({ length: 24 }, (_, i) => skin[Math.floor((i * skin.length) / 24)]!));
    kinds.forEach((k, t) => many.set(specks.has(t) ? [150, 105, 90] : [[220, 30, 40], [250, 205, 180], [70, 200, 180], [250, 200, 30]][k]!, 3 * t));
    const total = kinds.reduce<number>((s, _, t) => s + area(t), 0), of = (on: (t: number) => boolean): number => kinds.reduce<number>((s, _, t) => s + (on(t) ? area(t) : 0), 0) / total;
    expect(of((t) => specks.has(t))).toBeGreaterThan(of((t) => kinds[t] === 3));
    expect(of((t) => specks.has(t))).toBeLessThan(details.under);
    const has = (most: number, d: typeof details | null): boolean => paletteOf(m, many, most, undefined, whites, d).colours.some((c) => c.rgb[0] > 240 && c.rgb[1] > 190 && c.rgb[2] < 40);
    expect([has(4, null), has(4, details)]).toEqual([false, true]);
    expect(paletteOf(m, many, 4, undefined, whites, details).colours).toHaveLength(4);
    // With three wanted the three large ones stay, and the detail goes.
    expect(has(3, details)).toBe(false);
  });
  it('gives a detail far smaller than that a free place only, tells of one that finds none, and finds it in a file without shared corners (CX-86)', () => {
    const area = (t: number): number => triangleArea(m.positions, m.indices, t), all = kind.reduce<number>((s, _, t) => s + area(t), 0), dot = kind.findIndex((_, t) => height(t) > 5), details = { seenMm2: 0.9 * area(dot), least: 0.01, solid: 0.8, patches: 3, far: 22, under: 0.02 };
    expect(area(dot) / all).toBeLessThan(details.least);
    const spotted = new Uint8Array(3 * n), black = (p: ReturnType<typeof paletteOf>): boolean => p.colours.some((c) => Math.max(...c.rgb) < 40);
    for (let t = 0; t < n; t++) spotted.set(t === dot ? [20, 20, 20] : height(t) < -5 ? [40, 90, 200] : height(t) < 0 ? [220, 30, 40] : [250, 210, 60], 3 * t);
    const free = paletteOf(m, spotted, 4, undefined, null, details), full = paletteOf(m, spotted, 3, undefined, null, details), apart = { positions: Float32Array.from({ length: 3 * m.indices.length }, (_, i) => m.positions[3 * m.indices[Math.floor(i / 3)]! + (i % 3)]!), indices: Uint32Array.from(m.indices, (_, i) => i) };
    expect([black(free), free.rare]).toEqual([true, undefined]);
    expect([full.colours.length, black(full), full.rare]).toEqual([3, false, [{ rgb: [20, 20, 20], mm2: expect.closeTo(area(dot), 5) }]]);
    expect(black(paletteOf(m, spotted, 4, undefined, null, { ...details, seenMm2: 1.1 * area(dot) }))).toBe(false);
    expect(paletteOf(apart, spotted, 4, undefined, null, details)).toEqual(free);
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
