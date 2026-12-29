import { describe, expect, it } from 'vitest';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { printerById, slotFor } from '@charm-studio/catalog';
import { buildFigureProject, type FigurePart, type Stay } from '../src';
import { headRoom } from '../src/order';

const basic = cat.filaments.find((f) => f.name === 'Bambu PLA Basic')!, filaments = basic.colours.slice(0, 6).map((c) => slotFor(basic, c));
const room = headRoom(bambuPresets, printerById(cat, 'N2S')!.presets.find((p) => p.nozzleMm === 0.4)!.name);
const block = (name: string, [w, d, h]: [number, number, number], filament: number, stay?: { plate?: number } & Partial<NonNullable<Stay['at']>>): FigurePart => ({
  name, filament, positions: [0, 0, 0, w, 0, 0, w, d, 0, 0, d, 0, 0, 0, h, w, 0, h, w, d, h, 0, d, h],
  indices: [0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7], ...(stay && { stay: { plate: stay.plate ?? 0, ...(stay.x !== undefined && { at: { y: 0, spin: 0, ...stay, x: stay.x } }) } }),
});
const make = (parts: FigurePart[]) => { const r = buildFigureProject({ title: 'Parts', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments, parts, byColour: true, contactOnly: true, layoutOnly: true }); if (!r.ok) throw new Error(r.issues.map((i) => i.message).join()); return r; };
/** The box of each part from above, from the middle of its plate. */
const boxes = (parts: readonly FigurePart[], r: ReturnType<typeof make>) => parts.map((p, i) => {
  const { by, spin = 0, plate } = r.places![i]!, a = (spin * Math.PI) / 180, xs: number[] = [], ys: number[] = [];
  for (let k = 0; k < p.positions.length; k += 3) { const x = p.positions[k]!, y = p.positions[k + 1]!; xs.push(x * Math.cos(a) - y * Math.sin(a) + by[0]); ys.push(x * Math.sin(a) + y * Math.cos(a) + by[1]); }
  return { plate, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
});
type Box = ReturnType<typeof boxes>[number];
const gap = (a: Box, b: Box): number => Math.max(a.x0 - b.x1, b.x0 - a.x1, a.y0 - b.y1, b.y0 - a.y1);

describe('parts that stay where they were put', () => {
  it('keeps a part at its place and turn, and puts the others round it with room for the head', () => {
    const parts = [block('a', [40, 20, 20], 1, { x: 30, y: -40, spin: 90 }), block('b', [30, 30, 20], 2), block('c', [30, 30, 24], 3)], r = make(parts), [a, b, c] = boxes(parts, r);
    expect([(a!.x0 + a!.x1) / 2, (a!.y0 + a!.y1) / 2]).toEqual([expect.closeTo(30, 6), expect.closeTo(-40, 6)]);
    expect([a!.x1 - a!.x0, a!.y1 - a!.y0]).toEqual([expect.closeTo(20, 6), expect.closeTo(40, 6)]);
    expect(r.plates).toHaveLength(1);
    for (const g of [gap(a!, b!), gap(a!, c!), gap(b!, c!)]) expect(g).toBeGreaterThanOrEqual(room.aroundMm - 1e-6);
    expect(r.clashes).toBeUndefined();
  });
  it('puts a part of the same colour close beside the one that stays, as one object', () => {
    const parts = [block('a', [30, 30, 20], 1, { x: -50, y: 50 }), block('b', [20, 20, 20], 1), block('c', [30, 30, 20], 2)], r = make(parts), [a, b] = boxes(parts, r);
    expect(gap(a!, b!)).toBeLessThan(room.aroundMm);
    expect(gap(a!, b!)).toBeGreaterThan(0);
  });
  it('keeps plates apart that were made by hand, and uses another where there is no room', () => {
    const parts = [block('a', [20, 20, 20], 1, { plate: 0, x: 0 }), block('b', [20, 20, 20], 2, { plate: 3, x: 0 }), block('c', [230, 230, 20], 3)], r = make(parts);
    // The one that was the fourth is as far back as there are plates.
    expect(boxes(parts, r).map((b) => b.plate)).toEqual([0, 2, 1]);
  });
  it('says which two were put too close, and moves neither', () => {
    const parts = [block('a', [20, 20, 20], 1, { x: 0 }), block('b', [20, 20, 20], 2, { x: 30 }), block('c', [20, 20, 20], 3)], r = make(parts), b = boxes(parts, r);
    expect(r.clashes).toEqual([{ parts: [0, 1], why: 'close' }]);
    expect(b[1]!.x0 - b[0]!.x1).toBeCloseTo(10, 6);
    // The third is not put between them.
    expect(b[2]!.plate).toBe(1);
  });
  it('brings a part over the edge back onto the plate, and says when two are too tall for one row', () => {
    const over = [block('a', [20, 20, 20], 1, { x: 125 }), block('b', [20, 20, 20], 2)], r = make(over), [a] = boxes(over, r);
    expect(r.clashes).toBeUndefined();
    expect(a!.x1).toBeLessThanOrEqual(128);
    expect(a!.x1).toBeGreaterThan(120);
    const high = room.underRodMm + 5, w = room.aroundMm + 30;
    expect(make([block('a', [20, 20, high], 1, { x: -w / 2 }), block('b', [20, 20, high], 2, { x: w / 2 })]).clashes).toEqual([{ parts: [0, 1], why: 'tall' }]);
  });
  it('finds a place on the plate that was asked for, and says so when it has no room', () => {
    const at = (last: [number, number, number]): FigurePart[] => [block('a', [20, 20, 20], 1, { plate: 0, x: 0 }), block('b', [20, 20, 20], 2, { plate: 1, x: 0 }), block('c', last, 3, { plate: 1 })], small = at([20, 20, 20]), large = at([220, 220, 20]), r = make(large);
    expect(boxes(small, make(small)).map((b) => b.plate)).toEqual([0, 1, 1]);
    expect(make(small).clashes).toBeUndefined();
    expect(boxes(large, r).map((b) => b.plate)).toEqual([0, 1, 2]);
    expect(r.clashes).toEqual([{ parts: [2, 2], why: 'room' }]);
    // A plate of its own.
    const alone = [block('a', [20, 20, 20], 1, { plate: 0, x: 0 }), block('b', [20, 20, 20], 1, { plate: 5 })];
    expect(boxes(alone, make(alone)).map((b) => b.plate)).toEqual([0, 1]);
  });
  it('puts nothing onto a finished plate but what was sent there', () => {
    const on = (last?: { plate: number }): FigurePart[] => { const [a, b] = [block('a', [20, 20, 20], 1, { plate: 0, x: 0 }), block('b', [20, 20, 20], 2, last)]; return [{ ...a!, stay: { ...a!.stay!, full: true } }, b!]; };
    expect(boxes(on(), make(on())).map((b) => b.plate)).toEqual([0, 1]);
    expect(boxes(on({ plate: 0 }), make(on({ plate: 0 }))).map((b) => b.plate)).toEqual([0, 0]);
    // The second plate stays the second one.
    const second = on().map((p) => (p.stay ? { ...p, stay: { ...p.stay, plate: 1 } } : p));
    expect(boxes(second, make(second)).map((b) => b.plate)).toEqual([1, 0]);
  });
  it('lays all as before when nothing stays', () => {
    const parts = [block('a', [40, 20, 20], 1), block('b', [30, 30, 20], 2)];
    expect(make(parts).clashes).toBeUndefined();
    expect(make(parts).plates).toHaveLength(1);
  });
});
