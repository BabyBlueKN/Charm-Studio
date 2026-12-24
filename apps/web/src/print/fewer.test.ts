import { describe, expect, it } from 'vitest';
import { LAYER_LIMITS, readLayers } from '@charm-studio/bambu3mf/layers';
import { sampleCode } from '../printing/layersSample';
import { showPlate, type ShownPlate } from '../printing/shownLayers';
import { aboutWords, fewerFilaments, fewerWords, savedBy, spoolNames, wasteful } from './fewer';

const real = showPlate(readLayers(new TextEncoder().encode(sampleCode({ layers: 10 })), LAYER_LIMITS));
/** `order`: the filaments of each layer. 2 g for each change, 60 s, and a tower of 20 g and 1000 s. */
function plate(order: number[][], changes: number): ShownPlate {
  const pairs = [0, 1, 2, 3].flatMap((from) => [0, 1, 2, 3].flatMap((to) => (from === to ? [] : [{ from, to, count: 1, grams: 2 }])));
  return { ...real, grams: 100, changes, thrown: { flushed: 2 * changes, tower: 20, piece: 0, support: 0, brim: 0 }, changing: { order, parts: [], flushes: pairs, changeSeconds: 60, binSeconds: 1000 } };
}
const ORANGE = '#FF6A13', RUST = '#B15533', BLUE = '#0A2989', AMBER = '#FF9016';

describe('what fewer filaments save', () => {
  it('goes through the filaments of the layers again', () => {
    // Three filaments in each of 10 layers: 0 1 2, 2 0 1, ... two changes in each.
    const p = plate(Array.from({ length: 10 }, () => [0, 1, 2]), 20), s = savedBy(p, [1], 0);
    // One change in each is left.
    expect([s.changes, s.grams, s.seconds]).toEqual([10, expect.closeTo(20 + 10), expect.closeTo(10 * 60 + 500)]);
    expect(savedBy(p, [1, 2], 0)).toEqual({ changes: 20, grams: expect.closeTo(60), seconds: expect.closeTo(2200) });
    expect(savedBy(p, [3], 0)).toEqual({ changes: 0, grams: 0, seconds: 0 });
    expect(savedBy(plate([[0]], 0), [1], 0)).toEqual({ changes: 0, grams: 0, seconds: 0 });
  });
  it('offers only shades that are alike, keeps the one that covers more, and gives up a further one only when that is worth it', () => {
    const p = plate(Array.from({ length: 10 }, () => [0, 1, 2]), 20), spools = [ORANGE, RUST, BLUE, AMBER].map((hex) => ({ hex }));
    expect(fewerFilaments(p, [p, p], spools, [0.6, 0.2, 0.2, 0])).toEqual({ from: [1], into: 0, changes: 20, grams: expect.closeTo(60), seconds: expect.closeTo(2200) });
    expect(fewerFilaments(p, [p], spools, [0.2, 0.6, 0.2, 0])).toMatchObject({ from: [0], into: 1 });
    expect(fewerFilaments(p, [p], [ORANGE, BLUE, '#FFFFFF'].map((hex) => ({ hex })), [0.6, 0.2, 0.2])).toBeNull();
    // A yellow belly does not turn brown to save filament.
    expect(fewerFilaments(p, [p], ['#E4BD68', '#847D48', '#0A2989'].map((hex) => ({ hex })), [0.6, 0.2, 0.2])).toBeNull();
    // Grey is near to blue by the numbers, and still another colour.
    expect(fewerFilaments(p, [p], ['#56B7E6', '#A6A9AA', '#FF6A13'].map((hex) => ({ hex })), [0.6, 0.2, 0.2])).toBeNull();
    // Amber is in one layer only.
    const q = plate([[0, 1, 2, 3], ...Array.from({ length: 9 }, () => [0, 1, 2])], 21);
    expect(fewerFilaments(q, [q], spools, [0.6, 0.2, 0.1, 0.1])?.from).toEqual([1]);
  });
  it('is asked for where more is thrown away than printed', () => {
    expect([wasteful({ ...plate([[0]], 20), grams: 119 }), wasteful({ ...plate([[0]], 20), grams: 121 }), wasteful({ ...plate([[0]], 0), grams: 1 })]).toEqual([true, false, false]);
  });
  it('says it in one sentence, no more exact than it is', () => {
    expect([aboutWords({ grams: 92, seconds: 21_000 }), aboutWords({ grams: 134, seconds: 50_000 }), aboutWords({ grams: 12.4, seconds: 1500 })]).toEqual(['about 90 g and 6 hours', 'about 130 g and 14 hours', 'about 12 g and 30 minutes']);
    expect(fewerWords({ from: [1, 2], into: 0, grams: 92, seconds: 21_000, changes: 9 }, ['Orange', 'Brown', 'Rust'], 1)).toBe('Print Brown and Rust in Orange too: saves about 90 g and 6 hours.');
    expect(spoolNames([{ product: 'Bambu PLA Basic', colour: 'Black' }, { product: 'Bambu PLA Matte', colour: 'Black' }, { product: 'Bambu PLA Matte', colour: 'Plum' }])).toEqual(['PLA Basic Black', 'PLA Matte Black', 'Plum']);
  });
  it('reads from the file which filaments a layer has and what a change takes', () => {
    expect(real.changing.order[0]).toEqual([0, 1]);
    expect(real.changing.order[1]).toEqual([1, 0]);
    expect(real.changing.flushes.map((f) => [f.from, f.to, f.count])).toEqual([[0, 1, 5], [1, 0, 5]]);
    expect(real.changing.flushes.reduce((s, f) => s + f.count * f.grams, 0)).toBeCloseTo(real.thrown.flushed, 6);
    // 8 mm at 500 mm/min; the time to load is not in this file.
    expect(real.changing.changeSeconds).toBeCloseTo(0.96, 1);
    expect(real.changing.binSeconds).toBeGreaterThan(0);
  });
});
