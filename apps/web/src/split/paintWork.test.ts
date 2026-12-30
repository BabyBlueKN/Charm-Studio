import { describe, expect, it } from 'vitest';
import { coatWhole, packCoats, type Palette, type TriMesh } from '@charm-studio/mesh';
import type { FilamentCoat } from './handPaint';
import { areaAt, coatsAsSaved, coatsOfPart, coatsOnFinished, coatsOnRoomy, coatsOnto, coloursWorn, filamentsOn, inkOn, placesOf, putOn, sharesOf } from './paintWork';

const red: FilamentCoat = { productId: 'p', colour: 'Red', hex: '#cc0000' }, blue: FilamentCoat = { productId: 'p', colour: 'Blue', hex: '#0000cc' };
/** A strip of 40 squares of 2 mm, two triangles each: the left half has the first colour, the right half the second. */
const n = 40, strip = (cut = false): TriMesh & { source: Int32Array } => ({
  positions: Float32Array.from({ length: 6 * (n + 1) }, (_, i) => { const at = Math.floor(i / 6), k = i % 6; return k === 0 || k === 3 ? 2 * at : k === 4 ? 2 : 0; }),
  indices: Uint32Array.from(Array.from({ length: n }, (_, i) => [2 * i, 2 * i + 2, 2 * i + 1, 2 * i + 1, 2 * i + 2, 2 * i + 3]).flat()),
  source: Int32Array.from({ length: 2 * n }, (_, t) => (cut && t >= 2 * n - 4 ? -1 : t)),
});
const palette = { of: Uint8Array.from({ length: 2 * n }, (_, t) => (t < n ? 0 : 1)), colours: [{ rgb: [255, 0, 0] }, { rgb: [0, 0, 255] }] } as unknown as Palette;
const some = (test: (t: number) => boolean): Uint8Array => Uint8Array.from({ length: 2 * n }, (_, t) => (test(t) ? 1 : 0));

describe('the filament of every triangle', () => {
  it('stays with the picture of an eye that became a ball, however far its front lies from where the eye was', () => {
    const eye = strip(true), ball = strip(), coated = { of: some((t) => t < 10), coats: [red], lost: false };
    // Another shape, 3 mm higher, its triangles the other way round: each looks like one of the eye, the last ones like nothing.
    ball.positions = ball.positions.map((v, i) => (i % 3 === 2 ? v + 3 : v));
    ball.source = Int32Array.from({ length: 2 * n }, (_, t) => (t >= 2 * n - 4 ? -1 : -2 - (2 * n - 5 - t)));
    expect([...coatsOnFinished(eye, coated, ball, true)!].flatMap((c, t) => (c ? [t] : []))).toEqual(Array.from({ length: 10 }, (_, i) => 2 * n - 14 + i));
    expect(coatsOnFinished(eye, { ...coated }, ball)!.some(Boolean)).toBe(false);
  });
  it('is that of its colour, and over it what was put on by hand', () => {
    const r = filamentsOn(strip(), { palette, filamentOf: [1, 2], coat: { of: some((t) => t < 10), to: [3] } }, true, 0);
    expect([...r.paint!]).toEqual(Array.from({ length: 2 * n }, (_, t) => (t < 10 ? 3 : t < n ? 1 : 2)));
  });
  it('keeps a small detail of the file in its filament, and says how wide it is; a hair of a colour and one that hardly differs go (CX-86)', () => {
    const mesh = strip(), at = (rgb: [number, number, number], size = 1): ReturnType<typeof filamentsOn> => filamentsOn({ ...mesh, positions: mesh.positions.map((v) => v * size) }, { palette: { of: palette.of.map((v, t) => (t === 60 || t === 61 ? 2 : v)), colours: [...palette.colours, { rgb }] } as unknown as Palette, filamentOf: [1, 2, 3], coat: null }, true, 2 * 2 * size * size + 0.1), spot = (r: ReturnType<typeof filamentsOn>): number[] => [...r.paint!.slice(59, 63)];
    // 0.5 mm2: a button of 0.7 mm. It had gone, as all below 2 mm2 did.
    const button = at([20, 20, 20], 0.35);
    expect(spot(button)).toEqual([2, 3, 3, 2]);
    expect(button.fine).toEqual([expect.closeTo(0.7, 2)]);
    expect(spot(at([20, 20, 20], 0.05))).toEqual([2, 2, 2, 2]);
    expect(spot(at([10, 5, 245], 0.35))).toEqual([2, 2, 2, 2]);
  });
  it('keeps a black dot of 0.4 mm that touches the face of a cut, which has no colour in the file (CX-86)', () => {
    const YELLOW = [250, 210, 60], BLACK = [20, 20, 20], cut = strip(true), mesh = { ...cut, positions: cut.positions.map((v) => v * 0.2) }, dot = (t: number): boolean => t === 74 || t === 75;
    const kinds = { of: some(dot), colours: [{ rgb: YELLOW }, { rgb: BLACK }], rgb: Uint8Array.from(Array.from({ length: 2 * n }, (_, t) => (dot(t) ? BLACK : YELLOW)).flat()) } as unknown as Palette, from = { palette: kinds, filamentOf: [1, 2], coat: null };
    // The strip ends in the cut face, 0.32 mm2 of it: more than what counts as small here.
    const r = filamentsOn(mesh, from, true, 0.3);
    expect([...r.paint!.slice(72)]).toEqual([1, 1, 2, 2, 1, 1, 1, 1]);
    expect(r.fine).toEqual([expect.closeTo(0.4, 2)]);
    // In the yellow of the skin beside it, it is none, at a cut or not.
    const same = { ...from, palette: { ...kinds, rgb: Uint8Array.from(Array.from({ length: 2 * n }, () => YELLOW).flat()) } };
    expect([...filamentsOn(mesh, same, true, 0.3).paint!.slice(72)]).toEqual([1, 1, 1, 1, 1, 1, 1, 1]);
    // And a bit of a cut face is no detail to tell of.
    expect(filamentsOn(mesh, from, true, 0.4).fine).toEqual([expect.closeTo(0.4, 2)]);
  });
  it('keeps a small patch painted by hand, while a hair of a colour of the file takes the one round it', () => {
    const spotted = { ...palette, of: palette.of.map((v, t) => (t === 60 || t === 61 ? 0 : v)) } as Palette, r = filamentsOn({ ...strip(), positions: strip().positions.map((v) => v / 20) }, { palette: spotted, filamentOf: [1, 2], coat: { of: some((t) => t === 70), to: [3] } }, true, 5);
    expect(r.paint![60]).toBe(2);
    expect(r.paint![70]).toBe(3);
  });
  it('gives a colour without a filament the one round it, and not the one that covers most (CX-86)', () => {
    // The second colour covers less, and four triangles in it have a colour that nobody gave a filament.
    const mesh = strip(true), kinds = { ...palette, of: palette.of.map((v, t) => (t < 50 ? 0 : t >= 60 && t < 64 ? 2 : v)), colours: [...palette.colours, { rgb: [20, 20, 20], share: 0 }] } as Palette, from = { palette: kinds, filamentOf: [1, 2, 0], coat: null };
    for (const paint of [filamentsOn(mesh, from, true, 0).paint!, inkOn(mesh, from)]) expect([...paint.slice(58, 66), ...paint.slice(-4)]).toEqual([2, 2, 2, 2, 2, 2, 2, 2, 1, 1, 1, 1]);
  });
  it('names a colour that only a small detail has, but not what is left of one that was touched up (CX-86)', () => {
    const mesh = strip(), kinds = { ...palette, of: palette.of.map((v, t) => (t === 60 || t === 61 ? 2 : v)), colours: [...palette.colours, { rgb: [20, 20, 20], share: 0 }] } as Palette, small = (size: number): TriMesh & { source: Int32Array } => ({ ...mesh, positions: mesh.positions.map((v) => v * size) });
    const worn = (size: number, coat: Uint8Array | null = null): number[] => [...coloursWorn(small(size), kinds, [0.5, 0.4999, 0.0001], coat, 0.0002)].sort();
    expect([worn(0.35), worn(0.05), worn(0.35, some((t) => t === 60 || t === 61))]).toEqual([[0, 1, 2], [0, 1], [0, 1]]);
  });
  it('gives the faces of cuts the filament the part has most of, also a part painted whole', () => {
    const mesh = strip(true), r = filamentsOn(mesh, { palette, filamentOf: [1, 2], coat: null }, true, 0);
    expect(r.filament).toBe(1);
    expect([...r.paint!.slice(-4)]).toEqual([1, 1, 1, 1]);
    expect(filamentsOn(mesh, { palette, filamentOf: [1, 2], coat: { of: some(() => true), to: [3] } }, false, 0)).toMatchObject({ filament: 3, paint: null });
  });
});
describe('painting by hand', () => {
  it('puts a filament on, another over it, and takes it off again', () => {
    const mesh = strip(), one = putOn(mesh, null, some((t) => t < 10), red)!, on = (p: typeof one) => coatsOfPart(mesh, [{ key: 'a', paint: p }], () => mesh);
    const two = putOn(mesh, on(one), some((t) => t < 4), blue)!;
    expect(two.coats.map((c) => c.colour)).toEqual(['Red', 'Blue']);
    expect([...on(two)!.of].filter(Boolean)).toHaveLength(10);
    expect(putOn(mesh, on(two), some((t) => t < 4), blue)).toBeNull();
    expect(putOn(mesh, on(two), some(() => true), null)).toEqual({ triangles: 2 * n, coats: [] });
    expect(putOn(mesh, on(two), some(() => true), red)!.coats).toEqual(coatWhole(2 * n, red).coats.map((c) => expect.objectContaining({ colour: c.colour })));
  });
  it('is found on what the part was cut from, and says when it is lost', () => {
    const mesh = strip(), whole = strip(), paint = packCoats<FilamentCoat>(some((t) => t < 10), [red]);
    expect([...coatsOfPart(mesh, [{ key: 'gone', paint }, { key: 'whole', paint }], (k) => (k === 'whole' ? whole : undefined))!.of].filter(Boolean)).toHaveLength(10);
    expect(coatsOfPart(strip(), [{ key: 'gone', paint }], () => undefined)).toMatchObject({ lost: true, coats: [] });
  });
  it('fills an area of one colour, up to another colour or to paint', () => {
    expect([...areaAt(strip(), palette, null, 5)]).toEqual([...some((t) => t < n)]);
    expect([...areaAt(strip(), palette, some((t) => t >= 20 && t < 30), 5)]).toEqual([...some((t) => t < 20)]);
  });
  it('counts how much of a part each colour and each filament has', () => {
    const { shares } = sharesOf(strip(), palette, { of: some((t) => t < 20), to: placesOf([blue], [{ id: 'x', spool: red }, { id: 'y', spool: blue }]) }, 2);
    expect(shares.map((v) => Math.round(100 * v))).toEqual([25, 50, 0, 25]);
  });
});
describe('paint on a part with room behind its seams', () => {
  it('stays where it is, though its triangles come in another order and pieces of one triangle have different paint', () => {
    // All pieces of a few triangles of the file, ten each; the part with room has them the other way round.
    const base = { ...strip(true), source: strip(true).source.map((s) => (s < 0 ? s : Math.floor(s / 10))) }, back = <T extends Int32Array | Uint8Array>(of: T, to: T): T => { of.forEach((_, t) => { to[t] = of[of.length - 1 - t]!; }); return to; };
    const roomy = { ...base, indices: Uint32Array.from(base.indices, (_, i) => base.indices[3 * (2 * n - 1 - Math.floor(i / 3)) + (i % 3)]!), source: back(base.source, new Int32Array(2 * n)) }, of = some((t) => t % 10 < 4 && base.source[t] !== -1);
    expect([...coatsOnRoomy(base, of, roomy)!]).toEqual([...back(of, new Uint8Array(2 * n))]);
    // By the triangle of the file alone it would be somewhere else.
    expect([...coatsAsSaved(base, of, roomy)!]).not.toEqual([...back(of, new Uint8Array(2 * n))]);
    expect(coatsOnRoomy(base, null, roomy)).toBeNull();
  });
});
describe('paint on parts that were cut again', () => {
  /** One triangle of 12 mm, cut across `at` mm from its left corner: the left tip and the rest, which is two triangles. */
  const halves = (at: number): (TriMesh & { source: Int32Array })[] => { const y = (12 - at) / 2; return [
    { positions: Float32Array.from([0, 0, 0, at, 0, 0, at, at / 2, 0]), indices: Uint32Array.from([0, 1, 2]), source: Int32Array.of(0) },
    { positions: Float32Array.from([at, 0, 0, 12, 0, 0, 12, 6, 0, at, 6 - y, 0]), indices: Uint32Array.from([0, 1, 2, 0, 2, 3]), source: Int32Array.of(0, 0) },
  ]; };
  const names = (p: ReturnType<typeof coatsOnto>): string[][] => p.map((h) => h.coats.map((c) => c.colour));
  it('has on each side of the cut what was there, though it was one triangle in between', () => {
    let parts = halves(4), paint = [coatWhole(1, red), coatWhole(2, blue)] as ReturnType<typeof coatsOnto>;
    for (const at of [4.5, 5, 4]) {
      const next = halves(at), was = parts, on = paint;
      paint = coatsOnto(next, was.map((mesh, i) => ({ mesh, coated: coatsOfPart(mesh, [{ key: 'a', paint: on[i]! }], () => mesh) })));
      parts = next;
      expect(names(paint)).toEqual([['Red'], ['Blue']]);
    }
  });
  it('keeps every triangle that was there before just as it was painted, however small', () => {
    // 0.02 mm2 each: finer than what is tidied up beside a cut.
    const mesh = strip(), fine = { ...mesh, positions: mesh.positions.map((v) => v / 10) }, one = packCoats<FilamentCoat>(some((t) => t === 17), [red]), but = packCoats<FilamentCoat>(some((t) => t !== 17), [red]);
    for (const paint of [one, but]) expect(coatsOnto([{ ...fine }], [{ mesh: fine, coated: coatsOfPart(fine, [{ key: 'a', paint }], () => fine) }])).toEqual([paint]);
  });
  it('leaves what had no paint without, also beside the face of a cut', () => {
    const [tip, rest] = halves(4) as [TriMesh & { source: Int32Array }, TriMesh & { source: Int32Array }];
    expect(names(coatsOnto([tip, rest], [{ mesh: tip, coated: coatsOfPart(tip, [{ key: 'a', paint: coatWhole(1, red) }], () => tip) }, { mesh: rest, coated: null }]))).toEqual([['Red'], []]);
  });
});
