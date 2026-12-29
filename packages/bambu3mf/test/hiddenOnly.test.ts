/** Support by itself only on faces that are hidden later: what is kept free, what is named, and what comes into the file. */
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { hiddenOnlyDefaults as D } from '@charm-studio/defaults';
import { buildFigureProject, type FigurePart } from '../src';
import { hiddenOnly } from '../src/hiddenOnly';

type M = { positions: number[]; indices: number[] };
/** Triangles 0 and 1 are its underside. */
const block = (w: number, d: number, h: number, [x, y, z] = [0, 0, 0] as [number, number, number]): M => ({ positions: [0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [x + (i & 1 ? w : 0), y + (i & 2 ? d : 0), z + (i & 4 ? h : 0)]), indices: [[0, 2, 3], [0, 3, 1], [4, 5, 7], [4, 7, 6], [0, 1, 5], [0, 5, 4], [2, 6, 7], [2, 7, 3], [0, 4, 6], [0, 6, 2], [1, 3, 7], [1, 7, 5]].flat() });
const all = (...list: M[]): M => list.reduce((a, b) => ({ positions: [...a.positions, ...b.positions], indices: [...a.indices, ...b.indices.map((i) => i + a.positions.length / 3)] }));
/** A post of 20 x 20 x 20 mm with a shelf of 10 mm to each side: the left one is triangle 12 and 13 below, the right one 24 and 25. */
const shelves = all(block(20, 20, 20), block(10.5, 20, 4, [-10, 0, 14]), block(10.5, 20, 4, [19.5, 0, 14]));
const hidden = (...of: number[]): Uint8Array => Uint8Array.from({ length: 36 }, (_, t) => Number(of.includes(t)));
const only = (h: Uint8Array, marks?: Map<number, string>) => hiddenOnly(shelves, h, marks, D);

describe('support only where it is hidden', () => {
  it('keeps what shows free of it, and says how much hangs there', () => {
    const r = only(hidden(12, 13))!;
    expect(r.support).toBe(true);
    expect([...r.marks.keys()].filter((t) => t > 11 && t < 36).sort((a, b) => a - b)).toEqual([24, 25]);
    expect(r.bare).toEqual({ mm2: expect.closeTo(210, 0) as number, tips: 1 });
  });
  it('leaves a part alone where nothing that shows hangs, and gives none where nothing hidden does', () => {
    expect(only(hidden(12, 13, 24, 25))).toBeNull();
    expect(only(hidden())).toMatchObject({ support: false, bare: { mm2: expect.closeTo(420, 0) as number } });
  });
  it('keeps what a person painted: green gets support, red is not named', () => {
    const r = only(hidden(), new Map([[12, '4'], [13, '4'], [24, '8'], [25, '8']]))!;
    expect([r.support, r.bare, r.marks.get(12), r.marks.get(24)]).toEqual([true, null, '4', '8']);
    // Painted green in part: the rest of that triangle stays free. '3' cuts it into four pieces.
    expect(only(hidden(), new Map([[12, '40003']]))!.marks.get(12)).toBe('48883');
  });
  it('names a point that begins in the air, however steep it is', () => {
    const N = 16, ring = Array.from({ length: N }, (_, j) => { const b = (2 * Math.PI * j) / N; return [30 + 1.5 * Math.cos(b), 10 + 1.5 * Math.sin(b), 18]; }).flat(), lock: M = { positions: [...ring, 30, 10, 4, 30, 10, 18], indices: Array.from({ length: N }, (_, j) => [N, (j + 1) % N, j, N + 1, j, (j + 1) % N]).flat() }, part = all(shelves, lock);
    const r = hiddenOnly(part, Uint8Array.from({ length: part.indices.length / 3 }, (_, t) => Number(t < 36)), undefined, D)!;
    expect(r.bare).toEqual({ mm2: 0, tips: 1 });
    // Its flat end hidden: support can go there, and nothing is to be named.
    expect(hiddenOnly(part, new Uint8Array(part.indices.length / 3).fill(1), undefined, D)).toBeNull();
    // It is kept free of support by itself as well.
    expect([...r.marks.keys()].filter((t) => t >= 36)).toHaveLength(N);
  });
});

describe('support only where it is hidden, in the file', () => {
  const basic = cat.filaments.find((f) => f.name === 'PLA Basic' || f.name === 'Bambu PLA Basic')!, make = (more: Partial<FigurePart>) => {
    const r = buildFigureProject({ title: '', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments: [slotFor(basic, basic.colours[0]!)], parts: [{ name: 'shelves', filament: 1, positions: Float64Array.from(shelves.positions), indices: Uint32Array.from(shelves.indices), ...more }] });
    if (!r.ok) throw new Error(r.issues[0]!.message);
    const files = unzipSync(r.bytes), text = (end: RegExp): string => Object.keys(files).filter((n) => end.test(n)).map((n) => strFromU8(files[n]!)).join('');
    return { bares: r.bares, off: text(/model_settings\.config$/).includes('key="enable_support" value="0"'), marked: text(/\.model$/).match(/paint_supports="8"/g)?.length ?? 0 };
  };
  it('goes there by itself, and everywhere where that was allowed or nothing is known', () => {
    const one = make({ hidden: hidden(12, 13) });
    expect(one).toMatchObject({ bares: [{ mm2: expect.closeTo(210, 0) as number }], off: false });
    expect(one.marked).toBeGreaterThan(1);
    expect(make({ hidden: hidden(12, 13), seen: true })).toEqual({ bares: undefined, off: false, marked: 0 });
    expect(make({})).toEqual({ bares: undefined, off: false, marked: 0 });
  });
  it('leaves a figure that was never cut as it was: it hides nothing', () => {
    expect(make({ hidden: hidden() })).toEqual({ bares: undefined, off: false, marked: 0 });
  });
  it('turns it off for a part of which nothing hidden hangs', () => {
    expect(make({ hidden: hidden(0, 1) })).toMatchObject({ bares: [{ mm2: expect.closeTo(420, 0) as number }], off: true });
    // Chosen off: that is no news.
    expect(make({ hidden: hidden(0, 1), support: false }).bares).toBeUndefined();
  });
});
