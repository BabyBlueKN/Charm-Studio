import { describe, expect, it } from 'vitest';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { buildFigureProject, type FigurePart } from '../src';
import { estimatePlates, outsideFilaments, type EstimateFilament } from '../src/estimate';
import { box } from '../src/purge';
import { printEstimateDefaults } from '@charm-studio/defaults';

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
    // Sliced, a figure of three plain shapes took 307 g so with orange on the second nozzle, and 91 g with one part on each plate: white was flushed after black on every layer, 175 times.
    const parts = [part(1, 2), part(1, 3)], turns = made(parts, 'N6', { inTurn: true }), alone = made(parts, 'N6', { alone: true });
    expect(Math.abs(turns.changes - alone.changes)).toBeLessThanOrEqual(2);
    expect(turns.each[2]).toBeGreaterThan(alone.each[2]! + 25);
    // Only the filament that shares a nozzle with one from before; and in two colours nothing.
    expect(turns.each[0]).toBeLessThan(alone.each[0]! + 5);
    const two = [part(1, 2), part(1, 2)];
    expect(made(two, 'N6', { inTurn: true }).grams).toBeLessThan(made(two, 'N6', { alone: true }).grams + 5);
  });
});

describe('the filament for the second nozzle', () => {
  const inks = (...hex: string[]): EstimateFilament[] => hex.map((h) => ({ hex: h, gramsPerCm3: 1, flow: 12, coolSeconds: 0, primeMm3: 0 })), bitsOf = (...f: number[]): number => f.reduce((n, x) => n | (1 << x), 0);
  /** Objects of nothing but their layers, so that all that is thrown away is what was flushed. */
  const worksOf = (objects: readonly (readonly number[])[], count: number) => objects.map((uses) => ({ uses: Uint32Array.from(uses), high: 0.2 * uses.length, part: { tops: uses.map((_, k) => 0.2 * (k + 1)), uses: Uint32Array.from(uses), seconds: [new Float64Array(uses.length), new Float64Array(uses.length)] as const, starts: [new Float64Array(uses.length), new Float64Array(uses.length)] as const, between: new Float64Array(uses.length), detour: new Float64Array(uses.length), detourOne: 0, long: new Float64Array(uses.length), heldAt: new Float64Array(uses.length), brimMm2: 0, ink: Array.from({ length: count + 1 }, () => new Float64Array(uses.length)), mm3: new Float64Array(uses.length), sparseMm3: new Float64Array(uses.length), byFilament: new Float64Array(count + 1), supportMm3: 0, supportMm2: 0, supportEvenMm3: 0, supportOwnMm3: 0 }, piece: null }));
  const settings = { nozzle_diameter: ['0.4', '0.4'], enable_prime_tower: '0' };
  /** Of every filament on the second nozzle, what the estimate says is flushed, mm³. */
  const flushedWith = (objects: number[], turns: boolean, works: ReturnType<typeof worksOf>, filaments: EstimateFilament[]): number[] => filaments.map((_, i) => 1000 * estimatePlates({ objects: [], settings, filaments, plates: [{ name: '', objects, ...(turns && { printSequence: 'by object' }), filamentMapMode: 'Manual', filamentMaps: filaments.map((_f, k) => (k === i ? 2 : 1)) }] as never }, works)[0]!.binGrams);
  it('is the one with which the estimate flushes least, also one part after another', () => {
    const filaments = inks('#000000', '#FFFFFF', '#C12E1F'), all = Array.from({ length: 50 }, () => bitsOf(1, 2, 3)), works = worksOf([all, all], 3);
    const costs = flushedWith([0, 1], true, works, filaments), [chosen] = outsideFilaments([{ name: '', objects: [0, 1], printSequence: 'by object' }] as never, filaments, works);
    expect(costs[chosen! - 1]).toBeCloseTo(Math.min(...costs), 6);
    expect(new Set(costs.map(Math.round)).size).toBeGreaterThan(1);
  });
  it('keeps the other material off the nozzle that is shared, when the file says that change takes most', () => {
    // Three whites, PLA, PLA and PETG: by their colours alone every pair costs the same.
    const filaments = inks('#FFFFFF', '#FFFFFF', '#FFFFFF'), works = worksOf([Array.from({ length: 20 }, () => bitsOf(1, 2, 3))], 3), plates = [{ name: '', objects: [0] }] as never;
    const one = ['0', '165', '650', '165', '0', '650', '650', '650', '0'], said = { ...settings, flush_volumes_matrix: [...one, ...one], flush_multiplier: ['1', '1'] };
    expect(outsideFilaments(plates, filaments, works, said)).toEqual([3]);
    const bin = (matrix: object): number => estimatePlates({ objects: [], settings: { ...settings, ...matrix }, filaments, plates: [{ name: '', objects: [0], filamentMapMode: 'Manual', filamentMaps: [1, 1, 2] }] as never }, works)[0]!.binGrams;
    expect(bin({ flush_volumes_matrix: said.flush_volumes_matrix, flush_multiplier: ['2', '2'] })).toBeCloseTo(2 * bin(said), 6);
  });
  it('counts with the amounts and the multiplier of the nozzle that changes, and never with none', () => {
    const filaments = inks('#FFFFFF', '#000000'), works = worksOf([Array.from({ length: 20 }, () => bitsOf(1, 2))], 2);
    const bin = (nozzle: number, matrix: string[], times: string[]): number => estimatePlates({ objects: [], settings: { ...settings, flush_volumes_matrix: matrix, flush_multiplier: times }, filaments, plates: [{ name: '', objects: [0], filamentMapMode: 'Manual', filamentMaps: [nozzle, nozzle] }] as never }, works)[0]!.binGrams;
    const said = ['0', '100', '100', '0', '0', '700', '700', '0'];
    expect(bin(2, said, ['1', '2'])).toBeCloseTo(14 * bin(1, said, ['1', '2']), 6);
    expect(bin(1, ['0', '0', '0', '0', '0', '0', '0', '0'], ['0', '0'])).toBeCloseTo(bin(1, [], ['1']), 6);
  });
  it('knows the last of 32 filaments', () => {
    const filaments = inks(...Array.from({ length: 32 }, (_, i) => (i % 2 ? '#000000' : '#FFFFFF'))), works = worksOf([Array.from({ length: 20 }, () => bitsOf(1, 32))], 32);
    const [plate] = estimatePlates({ objects: [], settings: { nozzle_diameter: ['0.4'], enable_prime_tower: '0' }, filaments, plates: [{ name: '', objects: [0] }] as never }, works);
    expect(plate!.binGrams).toBeGreaterThan(0);
  });
  it('is never worse than the best by more than what lets a roll stay, on any of many small plates', () => {
    let seed = 7;
    const rnd = (n: number): number => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return Math.floor((seed / 2 ** 32) * n); }, COLOURS = ['#000000', '#FFFFFF', '#C12E1F', '#0A2989', '#FEC600', '#00AE42'];
    for (let k = 0; k < 150; k++) {
      const count = 2 + rnd(3), filaments = inks(...Array.from({ length: count }, () => COLOURS[rnd(COLOURS.length)]!));
      const objects = Array.from({ length: 2 + rnd(3) }, () => { const bands = Array.from({ length: 1 + rnd(3) }, () => 1 + rnd(2 ** count - 1)); return Array.from({ length: 4 + rnd(12) }, (_, z) => bands[Math.floor(z / 5) % bands.length]! << 1); });
      const works = worksOf(objects, count), plates = [[0], objects.map((_, i) => i), [1]].map((on) => ({ name: '', objects: on, ...(rnd(3) > 0 && { printSequence: 'by object' }) }));
      let had: number | null = null;
      outsideFilaments(plates as never, filaments, works).forEach((chosen, i) => {
        const p = plates[i]!;
        if (chosen === null) return;
        const costs = flushedWith(p.objects, 'printSequence' in p, works, filaments), used = p.objects.flatMap((o) => objects[o]!).reduce((a, b) => a | b, 0), least = Math.min(...costs.filter((_, f) => used & (2 << f)));
        // The allowance is only for a roll that hangs there already.
        expect(costs[chosen - 1]! - least, `${k} ${i}`).toBeLessThanOrEqual((chosen === had ? printEstimateDefaults.flush.two.lighter : 0) + 1e-3);
        had = chosen;
      });
    }
  });
});
