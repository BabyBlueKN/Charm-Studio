import { describe, expect, it } from 'vitest';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { buildFigureProject, type FigurePart } from '../src';
import { box } from '../src/purge';

const basic = catalog.filaments.find((f) => f.name === 'Bambu PLA Basic')!, filaments = ['Orange', 'Black', 'White'].map((c) => slotFor(basic, basic.colours.find((q) => q.name.includes(c))!));
/** Blocks side by side in one part, each in its filament on every layer. */
function part(...inks: number[]): FigurePart {
  const positions: number[] = [], indices: number[] = [], paint: number[] = [];
  inks.forEach((f, k) => {
    const b = box(10 * k, 0, 0, 10 * k + 10, 20, 20), n = positions.length / 3;
    positions.push(...Array.from(b.positions));
    indices.push(...Array.from(b.indices, (i) => i + n));
    paint.push(...Array<number>(12).fill(f));
  });
  return { name: 'Blocks', positions, indices, paint: Uint8Array.from(paint), filament: inks[0]! };
}
function made(parts: FigurePart[], printerId: string, way: { inTurn?: true; alone?: true } = {}) {
  const r = buildFigureProject({ title: '', catalog, presets, printerId, filaments, parts, ...way, ...(way.inTurn && { noPiece: true as const }), layoutOnly: true, estimate: true });
  if (!r.ok) throw new Error(r.issues[0]!.message);
  return { grams: r.estimate!.reduce((n, e) => n + e.grams, 0), changes: r.estimate!.reduce((n, e) => n + e.changes, 0), each: filaments.map((_, i) => r.estimate!.reduce((n, e) => n + e.each[i]!, 0)) };
}

describe('what a print takes on a printer with two nozzles', () => {
  it('gives the grams of each filament, which add up to the whole', () => {
    for (const printer of ['N2S', 'N6']) for (const way of [{}, { inTurn: true as const }, { alone: true as const }]) { const r = made([part(1, 2), part(1, 3)], printer, way); expect(r.each.reduce((a, b) => a + b, 0)).toBeCloseTo(r.grams, 6); }
  });
  it('counts what Bambu Studio flushes for nothing in every part after the first, when they are printed one after another', () => {
    // Sliced, a figure of three plain shapes took 307 g so and 91 g with one part on each plate: white was flushed after black on every layer, 175 times.
    const parts = [part(1, 2), part(1, 3)], turns = made(parts, 'N6', { inTurn: true }), alone = made(parts, 'N6', { alone: true });
    expect(Math.abs(turns.changes - alone.changes)).toBeLessThanOrEqual(2);
    expect(turns.each[2]).toBeGreaterThan(alone.each[2]! + 25);
    // Only the filament that shares a nozzle with one from before; and in two colours nothing.
    expect(turns.each[0]).toBeLessThan(alone.each[0]! + 5);
    const two = [part(1, 2), part(1, 2)];
    expect(made(two, 'N6', { inTurn: true }).grams).toBeLessThan(made(two, 'N6', { alone: true }).grams + 5);
  });
});
