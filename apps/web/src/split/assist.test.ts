import { describe, expect, it, vi } from 'vitest';

vi.mock('../state/app', () => ({ toast: vi.fn() }));

import { assistDefaults as D } from '@charm-studio/defaults';
import { faultsOf, inHalf, labelPlaces, lostOf, readStep, worse, type Measured, type Origin } from './assist';
import { assistSeams, assistSeen } from './assistJob';
import { packChoice } from '@charm-studio/mesh';
import type { PlanItem } from './model';

const item = (id: string, more: Partial<PlanItem> = {}): PlanItem => ({ id, name: id, kind: 'colour', chosen: true, on: true, connector: 'auto', why: 'support', object: `o${id}`, rgb: [200, 20, 20], suggested: 'peg', supportSavedMm3: 0, changesSaved: 0, gainMm3: 0, ...more }) as PlanItem;
const origin = (items: PlanItem[], joined: [string, string][] = []): Origin => ({ items, joined: new Map(joined) });
const measured = (faults: number, plainMm = 0): Measured => ({ faults: Array.from({ length: faults }, (_, i) => ({ kind: 'thin' as const, id: `${i}`, words: `Fault ${i}.` })), plainMm, plain: new Map(), areaMm2: new Map() });

describe('what makes a plan worse', () => {
  it('a part that was worth it is lost, unless it went to one of its own color', () => {
    const a = item('a'), b = item('b'), c = item('c', { rgb: [20, 20, 200] }), was = [a, b, c], off = { ...a, on: false };
    expect(lostOf([off, b, c], origin(was))).toEqual([a]);
    expect(lostOf([b, c], origin(was, [['a', 'b']]))).toEqual([]);
    expect(lostOf([b, c], origin(was, [['a', 'c']]))).toEqual([a]);
    expect(lostOf([{ ...b, chosen: false }], origin([item('b', { chosen: false })]))).toEqual([]);
    // Joined with one that was joined itself.
    expect(lostOf([b], origin([a, b], [['a', 'x'], ['x', 'b']]))).toEqual([]);
  });
  it('more faults, or much more seam in plain skin; not fewer', () => {
    expect(worse(measured(2), measured(1))).toBe('Fault 1.');
    expect(worse(measured(1, 30), measured(1, 10))).toContain('20 mm more seam');
    expect(worse(measured(1, 10 + D.seam.slackMm), measured(1, 10))).toBeNull();
    expect(worse(measured(0, 90), measured(1, 10))).toBeNull();
    // An eye with a patch beside it is not left on the face to be rid of the patch; one that catches may be left on.
    const of = (...faults: [Measured['faults'][number]['kind'], string][]): Measured => ({ ...measured(0), faults: faults.map(([kind, id]) => ({ kind, id, words: kind })) });
    expect(worse(of(['lost', 'eye']), of(['patch', 'eye'], ['patch', 'eye']))).toBe('lost');
    expect(worse(of(['lost', 'eye']), of(['catches', 'eye']))).toBeNull();
  });
  it('tells each fault at its part', () => {
    const at = { at: [0, 0, 0] as [number, number, number], way: [0, 0, 1] as [number, number, number], radiusMm: 2 }, items = [item('a'), item('b')];
    const m = faultsOf(items, { parts: [{ ...at, mm2: 9, thin: true }, { ...at, mm2: 400, thin: false }], strays: [{ ...at, from: -1, to: 1, loose: true, mm2: 3, triangle: 0 }] }, [0, 0.9], [1, 2, 3], origin(items));
    expect(m.faults.map((f) => [f.kind, f.id])).toEqual([['loose', null], ['thin', 'a'], ['catches', 'b']]);
    expect([m.plainMm, m.plain.get('b'), m.areaMm2.get('a')]).toEqual([3, 2, 9]);
  });
});

describe('numbers and points', () => {
  const items = [item('a'), item('b')], ids = ['a', 'b'], ray = { from: [0, 0, 9] as [number, number, number], way: [0, 0, -1] as [number, number, number] };
  it('stand for parts as they were when the pictures were taken', () => {
    expect(readStep({ step: 'join', part: 2, to: 1, why: '' }, items, ids, null, null)).toEqual({ step: 'join', id: 'b', to: 'a' });
    expect(readStep({ step: 'join', part: 2, to: 0, why: '' }, items, ids, null, null)).toEqual({ step: 'join', id: 'b', to: null });
    expect(readStep({ step: 'give', picture: 1, x: 0, y: 0, to: 2, why: '' }, items, ids, ray, { triangle: 4, part: 0 })).toEqual({ step: 'give', ...ray, to: 'b', seen: 'a' });
    for (const s of [readStep({ step: 'join', part: 1, to: 1, why: '' }, items, ids, null, null), readStep({ step: 'take', part: 3, why: '' }, items, ids, null, null), readStep({ step: 'add', picture: 1, x: 0, y: 0, name: 'Bow', why: '' }, items, ids, ray, null)]) expect(typeof s).toBe('string');
  });
  it('are read in either half of a picture, and not in its title', () => {
    const y = (0.5 + 0.06) / 1.06;
    expect(inHalf(0.25, y)!.x).toBeCloseTo(0.5); expect(inHalf(0.75, y)!.x).toBeCloseTo(0.5); expect(inHalf(0.75, y)!.y).toBeCloseTo(0.5);
    expect(inHalf(0.5, 0.01)).toBeNull();
  });
  it('a number is put well inside its part', () => {
    const n = 7, cells = Array.from({ length: n * n }, (_, c) => { const x = c % n, y = Math.floor(c / n); return x < 5 && y < 5 ? 0 : x === 6 ? 1 : null; });
    expect(labelPlaces(cells, n).get(0)).toBe(2 * n + 2);
    expect(cells[labelPlaces(cells, n).get(1)!]).toBe(1);
  });
});

describe('the edge across plain skin', () => {
  // A strip of ten squares along x; `fold`: from the middle on it goes up.
  const strip = (fold: boolean) => {
    const positions: number[] = [], indices: number[] = [];
    for (let i = 0; i <= 10; i++) for (const y of [0, 1]) positions.push(i, y, fold && i > 5 ? i - 5 : 0);
    for (let i = 0; i < 10; i++) { const a = 2 * i; indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices), source: Int32Array.from({ length: 20 }, (_, t) => t) };
  };
  const half = Uint8Array.from({ length: 20 }, (_, t) => (t < 10 ? 1 : 0)), seams = (fold: boolean, paint: Uint8Array | null) => { const m = strip(fold); return assistSeams(m, [packChoice(m, half)], paint, D.seam); };
  it('counts where the color and the skin go on, and not at a fold or a color line', () => {
    expect(seams(false, null)).toEqual([1, 1]);
    expect(seams(false, half)).toEqual([0, 0]);
    expect(seams(true, null)).toEqual([0, 0]);
  });
  it('finds what a ray meets', () => {
    const m = strip(false), down = (x: number) => ({ from: [x, 0.3, 5] as [number, number, number], way: [0, 0, -1] as [number, number, number] });
    expect(assistSeen(m, [packChoice(m, half)], [down(1.2), down(8.2), down(20)]).map((s) => s && s.part)).toEqual([0, -1, null]);
  });
});
