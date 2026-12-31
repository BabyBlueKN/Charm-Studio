/** Printed layers against the list a part was given: what Bambu Studio does with a list that it does not take. */
import { describe, expect, it } from 'vitest';
import { topsOfProfile } from '@charm-studio/bambu3mf';
import { readLayers, type SlicedPlate } from '@charm-studio/bambu3mf/layers';
import { looksOf } from '../print/looks';
import { lookParts, type PrintPlate } from '../print/plates';
import { lookFor, type LookPart } from './lookFor';
import { otherLayers } from './lookLayers';
import { madeCode } from './madeCode';
import type { ShownPlate } from './shownLayers';

/** Even up to 20 mm, then thin ones to the top at 30 mm. */
const FINE = '0;0.2;0.2;0.2;20;0.2;20.001;0.08;30;0.08', said = { id: 'a', name: 'Body' };
const plate = (tops: readonly number[]): SlicedPlate => ({ layers: tops.map((z) => ({ z })), set: { layerMm: 0.2 } }) as unknown as SlicedPlate;
const even = Array.from({ length: 150 }, (_, k) => 0.2 * (k + 1)), all = (n: number): number[] => Array.from({ length: n }, (_, k) => k);
const look = (tops: readonly number[], layers = FINE, mine = all(tops.length)) => otherLayers(plate(tops), mine, { layers }, said, [5, 6]);

describe('layers other than those that were asked for', () => {
  it('are told, with the place, when the list was dropped', () => {
    const f = look(even)!;
    expect(f).toMatchObject({ kind: 'layers', part: said });
    expect(f.much).toBeCloseTo(10, 0);
    expect(f.places[0]!.at.slice(0, 2)).toEqual([5, 6]);
    expect(f.places[0]!.at[2]).toBeGreaterThan(20);
  });
  it('are not where the list was printed, with its tops written rounded', () => {
    expect(look(topsOfProfile(FINE, 0.2, 30).map((z) => Math.round(100 * z) / 100))).toBeNull();
    const slope = '0;0.2;0.2;0.2;10;0.28;20;0.08;30;0.2';
    expect(look(topsOfProfile(slope, 0.2, 30).map((z) => Math.round(100 * z) / 100), slope)).toBeNull();
    expect(look(even, slope)).not.toBeNull();
  });
  it('nor where a raft lifts the part, but still when the list was dropped there', () => {
    const right = topsOfProfile(FINE, 0.2, 30);
    for (const up of [1.3, 2.5]) {
      expect(look(right.map((z) => z + up))).toBeNull();
      expect(look(even.map((z) => z + up))!.much).toBeCloseTo(10, 0);
    }
  });
  it('nor for a part held by a support of ours, whose list counts from the plate', () => {
    const right = topsOfProfile(FINE, 0.2, 30);
    expect(look(right, FINE, all(right.length).slice(40))).toBeNull();
  });
  it('nor for even layers, a part that begins again higher up, or without a list', () => {
    expect(look(even, '0;0.2;0.2;0.2;30;0.2')).toBeNull();
    expect(look(even, '0;0.2;0.2;0.2;30;0.2', all(150).filter((k) => k < 40 || k > 90))).toBeNull();
    expect(otherLayers(plate(even), all(150), {}, said, [0, 0])).toBeNull();
  });
});
it('reach the page as one line that holds nothing up', () => {
  const box = (x0: number, x1: number): Pick<LookPart, 'positions' | 'indices'> => ({ positions: Float32Array.from([x0, 50, 0, x1, 50, 0, x1, 60, 0, x0, 60, 0, x0, 50, 6, x1, 50, 6, x1, 60, 6, x0, 60, 6]), indices: Uint32Array.from([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]) });
  const sliced = readLayers(new TextEncoder().encode(madeCode({ layers: 30, at: () => [{ x0: 50, y0: 50, x1: 60, y1: 60 }, { x0: 80, y0: 50, x1: 90, y1: 60, id: 11 }] })));
  const shown = { parts: [{ id: 'a', name: 'Left', shape: box(50, 60), at: [-100, -100, 0], layers: '0;0.2;0.2;0.2;3;0.2;3.001;0.08;6;0.08' }, { id: 'b', name: 'Right', shape: box(80, 90), at: [-100, -100, 0], layers: '0;0.2;0.2;0.2;6;0.2' }] } as unknown as Pick<PrintPlate, 'parts' | 'feet'>;
  const faults = lookFor(sliced, lookParts(shown, { widthMm: 200, depthMm: 200 })).faults.filter((f) => f.kind === 'layers');
  expect(faults.map((f) => f.part?.id)).toEqual(['a']);
  const row = looksOf({ ...sliced, faults, sinks: false, words: [], changes: 0, grams: 0, thrown: { flushed: 0, tower: 0, pieces: 0 } } as unknown as ShownPlate)[0]!;
  expect(row).toMatchObject({ line: 'Printed in other layers than asked: Left', tells: true, grade: 2 });
});
