import { describe, expect, it } from 'vitest';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { slotFor } from '@charm-studio/catalog';
import { lessChangingDefaults as D } from '@charm-studio/defaults';
import { buildFigureProject, wasteOf, type FigureInput, type FigurePart } from '../src';
import { shares } from '../src/estimate';

const basic = catalog.filaments.find((p) => p.name === 'Bambu PLA Basic')!, filaments = basic.colours.slice(0, 4).map((c) => slotFor(basic, c));
/** A post of 20 x 20 mm with a face of its own on every side every 2 mm up. `front`: the filament of its front between two heights; all else is in filament `main`. */
function post(name: string, high: number, main: number, front: { of: number; from: number; to: number } | null): FigurePart {
  const n = high / 2, positions: number[] = [], indices: number[] = [], paint: number[] = [], quad = (a: number, b: number, c: number, d: number, f: number): void => { indices.push(a, b, c, a, c, d); paint.push(f, f); };
  for (let k = 0; k <= n; k++) positions.push(0, 0, 2 * k, 20, 0, 2 * k, 20, 20, 2 * k, 0, 20, 2 * k);
  for (let k = 0; k < n; k++) for (let i = 0; i < 4; i++) { const a = 4 * k + i, b = 4 * k + ((i + 1) % 4); quad(a, b, b + 4, a + 4, !i && front && 2 * k >= front.from && 2 * k < front.to ? front.of : main); }
  quad(3, 2, 1, 0, main);
  quad(4 * n, 4 * n + 1, 4 * n + 2, 4 * n + 3, main);
  return { name, filament: main, positions, indices, paint: Uint8Array.from(paint), support: false };
}
const made = (parts: FigurePart[], more: Partial<FigureInput> = {}) => { const r = buildFigureProject({ title: '', catalog, presets, printerId: 'N2S', filaments, parts, estimate: true, layoutOnly: true, ...more }); if (!r.ok) throw new Error(r.issues[0]!.message); return r; };
const waste = (parts: FigurePart[], more: Partial<FigureInput> = {}) => wasteOf(made(parts, more).estimate!, D.band);
const seconds = (r: ReturnType<typeof made>): number => r.estimate!.reduce((n, e) => n + e.seconds, 0), changes = (r: ReturnType<typeof made>): number => r.estimate!.reduce((n, e) => n + e.changes, 0);

describe('what the changes of color cost', () => {
  const plain = post('Plain', 40, 1, null), badge = post('Badge', 40, 1, { of: 2, from: 10, to: 16 });
  it('is about what the same part takes less in one color', () => {
    const one = made([plain]).estimate![0]!, two = made([badge]).estimate![0]!, w = waste([badge])!;
    expect(wasteOf([one], D.band)).toBeNull();
    expect(w.time * two.seconds / (two.seconds - one.seconds)).toBeGreaterThan(0.85);
    expect(w.time * two.seconds / (two.seconds - one.seconds)).toBeLessThan(1.15);
    expect(Math.abs(w.weight * two.grams - (two.grams - one.grams))).toBeLessThan(1);
    // Nothing is counted twice, and nothing is left out.
    expect(two.causes.reduce((n, c) => n + c.changes, 0)).toBeCloseTo(two.changes, 6);
  });
  it('counts for a part what it adds to the filaments of a layer', () => {
    const near = (list: number[]) => list.map((v) => expect.closeTo(v, 6));
    // Two of two colors each: alike. One color that the other part needs too: nothing. Three of a color each: alike.
    expect(shares([0b110, 0b11000])).toEqual(near([0.5, 0.5]));
    expect(shares([0b110, 0b10])).toEqual(near([1, 0]));
    expect(shares([0b10, 0b100, 0b1000])).toEqual(near([1 / 3, 1 / 3, 1 / 3]));
    // One filament on the layer, after another one below it.
    expect(shares([0b10, 0b10])).toEqual(near([0.5, 0.5]));
    const two = waste([post('A', 30, 1, { of: 2, from: 0, to: 30 }), post('B', 30, 3, { of: 4, from: 0, to: 30 })])!;
    expect(two.parts.map((p) => p.share)).toEqual([expect.closeTo(0.5, 1), expect.closeTo(0.5, 1)]);
  });
  it('names the height that most of it is for', () => {
    const { band, parts } = waste([badge])!;
    expect(parts).toEqual([{ part: 0, changes: expect.closeTo(30, -1), share: 1 }]);
    expect(band!.from).toBeGreaterThanOrEqual(9);
    expect(band!.to).toBeLessThanOrEqual(17);
    // Two colors all the way up: no height is to blame.
    expect(waste([post('Stripe', 40, 1, { of: 2, from: 0, to: 40 })])!.band).toBeNull();
  });
  it.each([['together', {}], ['one after another', { inTurn: true }], ['one on each plate', { alone: true }]] as const)('names the part that most of it is for, as it was given: %s', (_, more) => {
    // The high one is given first and has few changes; one after another it is printed last.
    const parts = [post('Low band', 30, 1, { of: 2, from: 4, to: 8 }), post('All the way', 20, 1, { of: 2, from: 0, to: 20 })], w = waste(parts, more)!;
    expect(w.parts.map((p) => p.part)).toEqual([1, 0]);
    expect(w.parts[0]!.share).toBeGreaterThan(D.most);
    expect(w.parts.reduce((n, p) => n + p.share, 0)).toBeCloseTo(1, 6);
  });
});

describe('a color on a plate of its own', () => {
  const a = post('A', 30, 1, { of: 2, from: 0, to: 30 }), b = post('B', 30, 3, { of: 4, from: 0, to: 30 }), near = post('Near', 30, 1, { of: 3, from: 0, to: 30 }), c = post('C', 30, 1, { of: 2, from: 0, to: 30 });
  it('puts the painted parts that have it on another plate, and saves changes', () => {
    const now = made([a, b, c]), then = made([a, b, c], { away: 4 });
    expect(now.places!.map((p) => p.plate)).toEqual([0, 0, 0]);
    expect(then.places!.map((p) => p.plate)).toEqual([0, 1, 0]);
    expect(then.plates).toEqual([[1, 2], [3, 4]]);
    expect(changes(then)).toBeLessThan(changes(now));
    expect(seconds(then)).toBeLessThan(seconds(now));
    // With a color that both plates need, nothing is won.
    expect(changes(made([a, near, c], { away: 3 }))).toBe(changes(made([a, near, c])));
    // Not said to be for lack of room in the AMS.
    expect(then.parted).toBeUndefined();
  });
  it('changes nothing for a color that all of them have, or none, or when they are printed one after another', () => {
    for (const more of [{ away: 1 }, { away: 4 }, { away: 3, inTurn: true }]) expect(made([a, near, c], more).places!.map((p) => p.plate)).toEqual(made([a, near, c], { ...more, away: 0 }).places!.map((p) => p.plate));
  });
});
