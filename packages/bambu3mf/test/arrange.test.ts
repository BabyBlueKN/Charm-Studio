import { describe, expect, it } from 'vitest';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { slotFor } from '@charm-studio/catalog';
import { arrangeDefaults } from '@charm-studio/defaults';
import { buildFigureProject, platemates, type Arrange, type FigurePart } from '../src';

const basic = cat.filaments.find((f) => f.name === 'Bambu PLA Basic')!, filaments = basic.colours.slice(0, 6).map((c) => slotFor(basic, c));
const block = (name: string, [w, d, h]: [number, number, number], filament: number, from: string, more: Partial<FigurePart> = {}): FigurePart => ({
  name, filament, from, positions: [0, 0, 0, w, 0, 0, w, d, 0, 0, d, 0, 0, 0, h, w, 0, h, w, d, h, 0, d, h],
  indices: [0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7], ...more,
});
const make = (parts: FigurePart[], arrange?: Arrange) => { const r = buildFigureProject({ title: 'Parts', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments, parts, byColour: true, contactOnly: true, layoutOnly: true, estimate: true, ...(arrange && { arrange }) }); if (!r.ok) throw new Error(r.issues.map((i) => i.message).join()); return r; };
/** The names on each plate. */
const on = (parts: FigurePart[], arrange?: Arrange): string[] => { const r = make(parts, arrange), plates = r.places!.map((p) => p.plate); return r.plates.map((_, k) => parts.flatMap((p, i) => (plates[i] === k ? [p.name] : [])).join(' ')); };

const PARTS = [block('hat', [30, 30, 10], 1, 'a'), block('eye', [6, 6, 3], 2, 'a'), block('dress', [40, 40, 45], 1, 'b'), block('shoe', [20, 20, 20], 2, 'b'), block('nose', [5, 5, 4], 1, 'b')];
describe('ways to arrange parts', () => {
  it('says which parts may share a plate', () => {
    const list = PARTS.map((p) => ({ filament: p.filament, heightMm: p.positions[14]!, longMm: Math.max(...p.positions as number[]), from: p.from })), of = (by: Arrange): number[] => platemates(list, by, arrangeDefaults);
    expect(of('plates')).toEqual([0, 0, 0, 0, 0]);
    expect(of('colour')).toEqual([0, 1, 0, 1, 0]);
    expect(of('small')).toEqual([0, 1, 0, 0, 1]);
    expect(of('height')).toEqual([0, 0, 2, 1, 0]);
    expect(of('figure')).toEqual([0, 0, 1, 1, 1]);
  });
  it('puts them on plates like that, and takes the fewest plates when nobody chose', () => {
    expect(on(PARTS)).toEqual(['hat eye dress shoe nose']);
    expect(on(PARTS, 'plates')).toEqual(on(PARTS));
    expect(on(PARTS, 'colour')).toEqual(['hat dress nose', 'eye shoe']);
    expect(on(PARTS, 'small')).toEqual(['hat dress shoe', 'eye nose']);
    expect(on(PARTS, 'height')).toEqual(['hat eye nose', 'shoe', 'dress']);
    expect(on(PARTS, 'figure')).toEqual(['hat eye', 'dress shoe nose']);
  });
  it('changes no filament on plates of one colour', () => {
    const changes = (by: Arrange): number => make(PARTS, by).estimate!.reduce((n, e) => n + e.changes, 0);
    expect(changes('colour')).toBe(0);
    expect(changes('plates')).toBeGreaterThan(0);
  });
  it('counts every part of an object as printed, also one taller than the first, and none of them as waste', () => {
    const low = block('low', [30, 30, 6], 1, 'a', { support: false }), tall = block('tall', [30, 30, 40], 1, 'b', { support: false }), sum = (r: ReturnType<typeof make>, of: 'grams' | 'binGrams' | 'seconds'): number => r.estimate!.reduce((n, e) => n + e[of], 0);
    const both = make([low, tall]), alone = [make([low]), make([tall])], grams = alone.reduce((n, r) => n + sum(r, 'grams'), 0);
    expect(sum(both, 'grams')).toBeCloseTo(grams, 1);
    expect(sum(both, 'binGrams')).toBeCloseTo(0, 1);
    expect(sum(both, 'seconds')).toBeGreaterThan(0.95 * sum(alone[1]!, 'seconds'));
    expect(sum(make([tall, low]), 'grams')).toBeCloseTo(grams, 1);
    // The way they lie does not change what they weigh.
    const ways = (['plates', 'colour', 'height', 'figure'] as const).map((w) => sum(make([low, tall], w), 'grams'));
    for (const g of ways) expect(g).toBeCloseTo(grams, 1);
  });
  it('leaves a held part where it is and puts only what belongs together beside it', () => {
    const parts = PARTS.map((p, i) => (i === 0 ? { ...p, stay: { plate: 0, at: { x: -50, y: -50, spin: 0 } } } : p)), r = make(parts, 'figure');
    expect(r.places!.map((p) => p.plate)).toEqual([0, 0, 1, 1, 1]);
    expect(r.places![0]!.by.slice(0, 2)).toEqual([expect.closeTo(-65, 6), expect.closeTo(-65, 6)]);
    // What somebody put together stays together, whatever the way.
    const both = make(PARTS.map((p, i) => (i === 0 || i === 2 ? { ...p, stay: { plate: 0, at: { x: i ? 50 : -50, y: 0, spin: 0 } } } : p)), 'figure');
    expect(both.clashes ?? []).toEqual([]);
    expect([both.places![0]!.plate, both.places![2]!.plate]).toEqual([0, 0]);
  });
  it('names a part that fits on no plate', () => {
    const r = buildFigureProject({ title: 'Parts', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments, parts: [...PARTS, block('wall', [400, 10, 10], 3, 'c')], byColour: true, arrange: 'figure', layoutOnly: true });
    expect(r.ok ? '' : r.issues[0]!.message).toContain('wall');
  });
});
