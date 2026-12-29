import { describe, expect, it } from 'vitest';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { slotFor } from '@charm-studio/catalog';
import { box } from '../src/purge';
import { buildFigureProject, type FigurePart } from '../src';

const basic = cat.filaments.find((f) => f.name === 'Bambu PLA Basic')!, filaments = basic.colours.slice(0, 3).map((c) => slotFor(basic, c));
/** Blocks side by side in one part, each in its filament: a change on every layer for each. */
function part(count: number, h = 20): FigurePart {
  const positions: number[] = [], indices: number[] = [], paint: number[] = [];
  for (let f = 0; f < count; f++) {
    const b = box(10 * f, 0, 0, 10 * f + 10, 20, h), n = positions.length / 3;
    positions.push(...Array.from(b.positions));
    indices.push(...Array.from(b.indices, (i) => i + n));
    paint.push(...Array<number>(12).fill(f + 1));
  }
  return { name: 'Blocks', positions, indices, paint: Uint8Array.from(paint), filament: 1 };
}
function made(count: number, printerId: string) {
  const r = buildFigureProject({ title: 'Blocks', catalog: cat, presets: bambuPresets, printerId, filaments: filaments.slice(0, count), parts: [part(count)], layoutOnly: true, estimate: true });
  if (!r.ok) throw new Error(r.issues[0]!.message);
  return { ...r.estimate![0]!, needs: r.needs! };
}

describe('what each filament gives', () => {
  it('adds up to the whole, with what is thrown away, in the order of the filaments', () => {
    const one = made(1, 'N2S'), three = made(3, 'N2S');
    expect(one.needs.map((n) => n.of.colourName)).toEqual([filaments[0]!.colourName]);
    expect(three.needs.map((n) => n.of.colourName)).toEqual(filaments.map((f) => f.colourName));
    for (const e of [one, three]) expect(e.needs.reduce((n, u) => n + u.grams, 0)).toBeCloseTo(e.grams, 6);
    expect(three.each).toEqual(three.needs.map((n) => n.grams));
  });
  it('counts what the slicer flushes for three filaments, one part after another, on two nozzles', () => {
    // Three plain shapes, sliced for the X2D: 138 g together; in turns 113 g with the best filament on the second nozzle and 307 g with another (tools/bambu/estimate-check.ts).
    const of = (count: number, inTurn: boolean) => {
      const r = buildFigureProject({ title: 'Blocks', catalog: cat, presets: bambuPresets, printerId: 'N6', filaments: filaments.slice(0, count), parts: [part(count), part(count), part(count)], inTurn, layoutOnly: true, estimate: true });
      if (!r.ok) throw new Error(r.issues[0]!.message);
      return { grams: r.estimate!.reduce((n, e) => n + e.grams, 0), needs: r.needs! };
    };
    // During the first part it flushes nothing, during every later one at each change.
    const turns = of(3, true);
    expect(turns.grams).toBeGreaterThan(1.3 * of(3, false).grams);
    for (const n of turns.needs) expect(n.most! - n.grams).toBeGreaterThanOrEqual(16 - 1e-6);
    // A plate without a change is nearer.
    const [one] = of(1, true).needs;
    expect(one!.most! - one!.grams).toBeCloseTo(Math.max(3, one!.grams / 4), 6);
  });
  it('counts a purge piece once, for the filaments it is made of', () => {
    for (const printerId of ['N2S', 'N6']) {
      const of = (noPiece: boolean) => {
        const r = buildFigureProject({ title: 'Blocks', catalog: cat, presets: bambuPresets, printerId, filaments: filaments.slice(0, 2), parts: [part(2), part(2)], inTurn: true, noPiece, layoutOnly: true, estimate: true });
        if (!r.ok) throw new Error(r.issues[0]!.message);
        const [e] = r.estimate!;
        expect(r.estimate).toHaveLength(1);
        expect(e!.each.reduce((n, g) => n + g, 0)).toBeCloseTo(e!.grams, 6);
        expect(r.needs!.map((n) => n.grams)).toEqual(e!.each);
        return { e: e!, mm3: (r.blocks ?? []).reduce((n, b) => n + b.mm3, 0) };
      };
      const plain = of(true), piece = of(false), more = piece.e.grams - plain.e.grams;
      expect([plain.mm3, piece.mm3 > 0]).toEqual([0, true]);
      // All of it is thrown away, and flushing stays what it was.
      expect(more, printerId).toBeCloseTo(piece.e.binGrams - plain.e.binGrams, 6);
      expect(piece.e.changes).toBe(plain.e.changes);
      const whole = (piece.mm3 / 1000) * 1.24;
      expect(more / whole, printerId).toBeGreaterThan(0.6);
      expect(more / whole, printerId).toBeLessThan(1.3);
    }
  });
  it('flushes nothing when each of two nozzles keeps its filament, and only the shared one with three', () => {
    // Sliced for the X2D, a cookie set in two colours had 43 changes and nothing flushed (tools/bambu/check-cookie-set.ts).
    const [a, x] = [made(2, 'N2S'), made(2, 'N6')], [a3, x3] = [made(3, 'N2S'), made(3, 'N6')];
    expect(x.changes).toBe(a.changes);
    expect(x.binGrams).toBeLessThan(a.binGrams / 3);
    expect(x.seconds).toBeLessThan(a.seconds);
    expect(x3.binGrams).toBeGreaterThan(x.binGrams);
    expect(x3.binGrams).toBeLessThan(a3.binGrams);
  });
  it('counts support where it is painted, and none where it may not come', () => {
    // A top of 40 x 40 mm, 20 mm up on a leg: its first two triangles look down.
    const top = box(-20, -20, 20, 20, 20, 24), leg = box(-3, -3, 0, 3, 3, 20), n = top.positions.length / 3, positions = [...Array.from(top.positions), ...Array.from(leg.positions)], indices = [...Array.from(top.indices), ...Array.from(leg.indices, (i) => i + n)];
    const under = indices.flatMap((_, i) => (i % 3 === 0 && [0, 1, 2].every((k) => positions[3 * indices[i + k]! + 2] === 20) && i / 3 < 12 ? [i / 3] : [])), of = (marks: [number, string][], support?: false) => {
      const r = buildFigureProject({ title: 'Table', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments: filaments.slice(0, 1), parts: [{ name: 'Table', positions, indices, filament: 1, ...(support === false && { support }), ...(marks.length && { marks: new Map([['paint_supports', new Map(marks)]]) }) }], layoutOnly: true, estimate: true });
      if (!r.ok) throw new Error(r.issues[0]!.message);
      return r.estimate![0]!.grams;
    };
    expect(under).toHaveLength(2);
    const [a, b] = under as [number, number], all = of([]), bare = of([], false);
    expect(all - bare).toBeGreaterThan(3);
    expect(of([[a, '8'], [b, '8']])).toBeCloseTo(bare, 6);
    expect(of([[a, '4'], [b, '4']])).toBeCloseTo(all, 6);
    expect(of([[a, '8']]) - bare).toBeCloseTo((all - bare) / 2, 6);
    // A quarter of one half is free of it.
    expect(of([[a, '8003']]) - bare).toBeCloseTo(((all - bare) * 7) / 8, 6);
  });
});
