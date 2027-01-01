import { describe, expect, it } from 'vitest';
import { LAYER_LIMITS, readLayers } from '@charm-studio/bambu3mf/layers';
import type { Fault, Place } from '../printing/lookFor';
import { sampleCode } from '../printing/layersSample';
import { showPlate, SLICER_WORDS, type ShownPlate } from '../printing/shownLayers';
import { savedApart } from './fewer';
import { holdsUp, looksOf, partOf, wastes } from './looks';

const real = showPlate(readLayers(new TextEncoder().encode(sampleCode({ layers: 10 })), LAYER_LIMITS)), NONE = { flushed: 0, tower: 0, piece: 0, support: 0, brim: 0 };
const spot = (mm = 3): Place => ({ layer: 4, at: [100, 100, 1], mm }), body = { id: '0', name: 'Body' };
const fault = (f: Partial<Fault>): Fault => ({ kind: 'air', part: body, places: [spot()], much: 30, ...f });
const plate = (p: Partial<ShownPlate>): ShownPlate => ({ ...real, grams: 100, changes: 0, thrown: NONE, faults: [], words: [], ...p });

describe('what is done about them', () => {
  it('to the very part, also where two have one name', () => {
    const parts = [{ key: 'left', name: 'Eye' }, { key: 'right', name: 'Eye' }], keyOf = (n: string) => ['right', 'left'][Number(n)], at = (id: string) => partOf({ fault: fault({ part: { id, name: 'Eye' } }) }, parts, keyOf)?.key;
    expect([at('0'), at('1'), at('7')]).toEqual(['right', 'left', undefined]);
    expect(partOf({ fault: fault({ part: null }) }, parts, keyOf)).toBeUndefined();
    // The file's own name for something the page does not have: no part, and not the first one.
    expect(at('')).toBeUndefined();
  });
  it('a file waits for what may spoil the print or a place, on any plate, the worst first; not for a blemish', () => {
    const on = (key: string, ...faults: Fault[]) => ({ key, name: key, sliced: plate({ faults }) });
    expect(holdsUp([on('1', fault({ kind: 'skin' }), fault({ kind: 'hot' }))])).toEqual([]);
    expect(holdsUp([on('1', fault({ kind: 'sags' })), on('2', fault({ much: 90 }), fault({ kind: 'hot' }))]).map((h) => [h.key, h.row.kind])).toEqual([['2', 'air'], ['1', 'sags']]);
  });
});
describe('the rows of "Look at these"', () => {
  it('nothing found is an empty list', () => expect(looksOf(plate({}))).toEqual([]));
  it('tines of fins that end in the gap are told, and that the fins do not hold it where too few are left; neither holds up the file', () => {
    const of = (f: Partial<Fault>) => looksOf(plate({ faults: [fault({ kind: 'tine', much: 3, of: 32, ...f })] }))[0]!;
    expect(of({})).toMatchObject({ grade: 2, line: 'Its fins hold less than drawn: Body', tells: true });
    expect(of({}).help[0]).toBe('3 of 32 small bridges between the fins and the part end in the gap.');
    expect(of({ much: 20, bad: true })).toMatchObject({ grade: 3, line: 'Its fins do not hold it: Body', tells: true });
  });
  it('one line for each, the worst first, equal ones counted', () => {
    const rows = looksOf(plate({ changes: 90, thrown: { ...NONE, flushed: 60 }, faults: [fault({ kind: 'hot', much: 2 }), fault({ kind: 'skin', much: 240, places: [spot(), spot(), spot(), spot()] }), fault({ kind: 'air', places: [spot(), spot(), spot(), spot()], much: 60 }), fault({ kind: 'wobbles', part: null }), fault({ kind: 'falls', part: { id: '1', name: 'Tail' }, much: 9 })] }));
    expect(rows.map((r) => [r.grade, r.line])).toEqual([[3, '4 places start in the air: Body'], [3, 'May be knocked over: Tail'], [2, 'May wobble'], [1, '60 of 100 g is thrown away'], [1, 'Support marks what shows: Body'], [1, 'Tip may stay soft: Body']]);
    expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length);
    // What is worked out here says so.
    for (const r of rows) expect(r.help.join(' ')).toMatch(/Our estimate|worked out here/);
  });
  it('a warning of Bambu Studio is not said again when the layers show the place', () => {
    expect(looksOf(plate({ words: ['floating', 'leans-out'], faults: [fault({})] })).map((r) => r.kind)).toEqual(['air']);
    const rows = looksOf(plate({ words: [...SLICER_WORDS], faults: [fault({ kind: 'skin' })] }));
    expect(rows.map((r) => r.kind)).toEqual(['empty-layer', 'floating', 'leans-out', 'other', 'skin', 'unsupported']);
    expect(rows.filter((r) => r.places.length === 0 && r.kind !== 'other').every((r) => r.help.at(-1) === 'Bambu Studio says so. It does not say where.')).toBe(true);
  });
  it('a speck on support does not silence what Bambu Studio says floats', () => {
    expect(looksOf(plate({ words: ['floating'], faults: [fault({ kind: 'perch', piece: true })] })).map((r) => r.kind)).toEqual(['floating', 'perch']);
    expect(looksOf(plate({ words: ['floating'], faults: [fault({ piece: true })] })).map((r) => r.kind)).toEqual(['air']);
  });
  it('a speck on support is worth knowing on a large part, and holds up a small one only', () => {
    const on = (f: Partial<Fault>) => plate({ faults: [fault({ kind: 'perch', piece: true, much: 0.3, ...f })] });
    expect([looksOf(on({}))[0]!.grade, looksOf(on({ small: true }))[0]!.grade]).toEqual([1, 3]);
    expect([on({}), on({ small: true })].map((sliced) => holdsUp([{ key: '1', name: '1', sliced }]).length)).toEqual([0, 1]);
  });
  it('names the small part of which pieces begin in the air, and what to do', () => {
    const rows = looksOf(plate({ words: ['floating'], faults: [fault({ kind: 'perch', piece: true, small: true, much: 0.3 }), fault({ piece: true, small: true, much: 2, places: [spot(), spot()] }), fault({ piece: true, part: null, much: 2 })] }));
    expect(rows.map((r) => [r.grade, r.line])).toEqual([[3, 'Body starts in the air: lay it flat or hold it'], [3, 'Body starts on a speck of support: lay it flat or hold it'], [2, 'A part starts in the air: lay it flat or hold it']]);
    expect(rows[0]!.help[0]).toBe('2 pieces of it begin with nothing below. The nozzle can pull it along, and so small a part is spoilt then.');
    expect(rows[1]!.help[0]).toContain('the smallest with less than 1 mm²');
  });
  it('what floats over our own support is not said', () => {
    const floats = (sinks: boolean, own: boolean) => looksOf(plate({ words: ['floating', 'unsupported'], sinks }), own).map((r) => r.kind);
    expect(floats(true, true)).toEqual(['unsupported']);
    // Without support of ours it is a warning like the others.
    expect([floats(false, true), floats(true, false)]).toEqual([['floating', 'unsupported'], ['floating', 'unsupported']]);
  });
  it('a waste is one only when it is much', () => {
    const w = (flushed: number, grams: number, changes = 50) => wastes(plate({ grams, changes, thrown: { ...NONE, flushed } }));
    expect([w(51, 100), w(49, 100), w(60, 170), w(60, 200), w(51, 100, 0)]).toEqual([true, false, true, false, false]);
  });
});
it('what each part on a plate of its own would save', () => {
  const changing = { order: Array.from({ length: 10 }, () => [0, 1]), parts: [Array.from({ length: 10 }, () => [0]), Array.from({ length: 10 }, () => [1])], flushes: [{ from: 0, to: 1, count: 5, grams: 2 }, { from: 1, to: 0, count: 5, grams: 2 }], changeSeconds: 60, binSeconds: 100 }, p = plate({ changes: 10, thrown: { ...NONE, flushed: 20, tower: 5 }, changing });
  // One filament each: no change is left.
  expect(savedApart(p)).toEqual({ changes: 10, grams: 25, seconds: 700 });
  // Both filaments in every layer of one of them: nothing is saved.
  expect(savedApart({ ...p, changing: { ...changing, parts: [changing.order, changing.parts[1]!] } }).grams).toBeCloseTo(0);
  expect(savedApart({ ...p, changing: { ...changing, parts: [changing.order] } })).toEqual({ changes: 0, grams: 0, seconds: 0 });
});
