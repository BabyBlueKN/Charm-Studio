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
    // Three plain shapes, sliced for the X2D: 307 g in turns and 138 g together (tools/bambu/estimate-check.ts); it said 107 g in turns once.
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
  it('flushes nothing when each of two nozzles keeps its filament, and only the shared one with three', () => {
    // Sliced for the X2D, a cookie set in two colours had 43 changes and nothing flushed (tools/bambu/check-cookie-set.ts).
    const [a, x] = [made(2, 'N2S'), made(2, 'N6')], [a3, x3] = [made(3, 'N2S'), made(3, 'N6')];
    expect(x.changes).toBe(a.changes);
    expect(x.binGrams).toBeLessThan(a.binGrams / 3);
    expect(x.seconds).toBeLessThan(a.seconds);
    expect(x3.binGrams).toBeGreaterThan(x.binGrams);
    expect(x3.binGrams).toBeLessThan(a3.binGrams);
  });
});
