/** The first layer and our own support against how they were drawn: made-up shapes, sliced the way Bambu Studio writes. */
import { describe, expect, it } from 'vitest';
import { readLayers } from '@charm-studio/bambu3mf/layers';
import { holdsUp, looksOf } from '../print/looks';
import { lookParts, type PrintPlate } from '../print/plates';
import { lookFor, type Fault, type LookPart } from './lookFor';
import { HIGH, madeCode, WIDE, type Body, type Made } from './madeCode';
import type { ShownPlate } from './shownLayers';

const NEW = new Set(['joined', 'stuck-foot', 'loose', 'low-support', 'fused']);
const all = (m: Made, parts: LookPart[] = []): Fault[] => lookFor(readLayers(new TextEncoder().encode(madeCode(m))), parts).faults.filter((f) => NEW.has(f.kind)), kinds = (m: Made, parts?: LookPart[]): string[] => all(m, parts).map((f) => f.kind);
const rect = (x0: number, y0: number, x1: number, y1: number, more: Partial<Body> = {}): Body => ({ x0, y0, x1, y1, ...more });
type Block = [x0: number, y0: number, z0: number, x1: number, y1: number, z1: number];
/** Blocks as one shape, as the page has it. */
function solid(blocks: Block[]): { positions: Float32Array; indices: Uint32Array; by: [number, number, number] } {
  const f = [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5];
  return { positions: Float32Array.from(blocks.flatMap((b) => [0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [b[i & 1 ? 3 : 0], b[i & 2 ? 4 : 1], b[i & 4 ? 5 : 2]]))), indices: Uint32Array.from(blocks.flatMap((_, n) => f.map((i) => i + 8 * n))), by: [0, 0, 0] };
}
const part = (name: string, blocks: Block[], own?: Block[]): LookPart => ({ id: name, name, ...solid(blocks), ...(own && { own: solid(own) }) });
/** A ring of brim round a rectangle, `gap` from it: so many lines. */
const ring = (x0: number, y0: number, x1: number, y1: number, gap: number, lines: number, id = 10): Body[] => {
  const w = lines * WIDE, [a, b, c, d] = [x0 - gap, y0 - gap, x1 + gap, y1 + gap];
  return [rect(a - w, b - w, c + w, b, { kind: 'brim', id, along: 'x', open: true }), rect(a - w, d, c + w, d + w, { kind: 'brim', id, along: 'x', open: true }), rect(a - w, b, a, d, { kind: 'brim', id, along: 'y', open: true }), rect(c, b, c + w, d, { kind: 'brim', id, along: 'y', open: true })];
};

describe('the first layer', () => {
  /** Two blocks of 8 mm, so far apart, each with a brim of six lines, 2.5 mm. */
  const two = (apart: number, brim = true): Made => ({ layers: 30, at: (_, k) => [rect(50, 50, 58, 58), rect(58 + apart, 50, 66 + apart, 58, { id: 11 }), ...(k === 1 && brim ? [...ring(50, 50, 58, 58, 0, 6), ...ring(58 + apart, 50, 66 + apart, 58, 0, 6, 11)] : [])] }), pair = (apart: number): LookPart[] => [part('Left', [[50, 50, 0, 58, 58, 6]]), part('Right', [[58 + apart, 50, 0, 66 + apart, 58, 6]])];
  it('says which parts a brim joins, and where', () => {
    const f = all(two(4), pair(4));
    expect(f).toMatchObject([{ kind: 'joined', part: { name: 'Left' }, others: ['Right'], ring: true }]);
    const [x, y, z] = f[0]!.places[0]!.at;
    expect([f[0]!.places[0]!.layer, x > 57 && x < 63, y > 46 && y < 62, z]).toEqual([0, true, true, HIGH]);
  });
  it('is quiet where each brim has room of its own, and without one', () => {
    expect(kinds(two(7), pair(7))).toEqual([]);
    expect(kinds(two(1, false), pair(1))).toEqual([]);
  });
  it('says when the parts themselves run into each other, in one row for many', () => {
    const made: Made = { layers: 20, at: () => [0, 1, 2, 3].map((k) => rect(50 + 8 * k, 50, 58 + 8 * k, 58, { id: 10 + k })) }, f = all(made, [0, 1, 2, 3].map((k) => part(`Part ${k}`, [[50 + 8 * k, 50, 0, 58 + 8 * k, 58, 4]])));
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ kind: 'joined', much: 4 });
    expect(f[0]!.ring).toBeUndefined();
  });
  it('is quiet where only the support of the slicer lies between: that breaks away', () => {
    const between = (kind: Body['kind']): Made => ({ layers: 30, at: (_, k) => [rect(50, 50, 58, 58), rect(62, 50, 70, 58, { id: 11 }), ...(k === 1 ? [rect(58, 50, 62, 58, { kind, along: 'x', open: true })] : [])] });
    expect(kinds(between('support'), pair(4))).toEqual([]);
    expect(kinds(between('brim'), pair(4))).toEqual(['joined']);
  });
  it('a brim that joins a part and our support that was drawn beside it', () => {
    const rib: Block = [62, 50, 0, 64, 58, 5], body: Block = [50, 50, 0, 60, 58, 6], made = (brim: boolean): Made => ({ layers: 30, at: (z, k) => [rect(50, 50, 60, 58), ...(z <= 5 ? [rect(62, 50, 64, 58)] : []), ...(k === 1 && brim ? ring(50, 50, 60, 58, 0, 6) : [])] });
    expect(all(made(true), [part('Hand', [body], [rib])])).toMatchObject([{ kind: 'stuck-foot', part: { name: 'Hand' }, ring: true }]);
    expect(kinds(made(false), [part('Hand', [body], [rib])])).toEqual([]);
  });
  it('but not where the part hardly stands by itself: there the brim that joins them is what holds it', () => {
    const made: Made = { layers: 30, at: (z, k) => [k < 10 ? rect(54, 52, 57, 55) : rect(50, 50, 60, 58), ...(z <= 5 ? [rect(59, 50, 61, 58)] : []), ...(k === 1 ? ring(54, 52, 57, 55, 0, 6) : [])] };
    expect(kinds(made, [part('Hand', [[54, 52, 0, 57, 55, 1.9], [50, 50, 1.9, 60, 58, 6]], [[59, 50, 0, 61, 58, 1.5]])]).filter((k) => k === 'stuck-foot')).toEqual([]);
  });
  it('but not a joined foot, which is drawn against the part', () => {
    const made: Made = { layers: 30, at: (_, k) => [rect(50, 50, 60, 58), ...(k === 1 ? [rect(60, 48, 64, 60)] : [])] };
    expect(kinds(made, [part('Hand', [[50, 50, 0, 60, 58, 6]], [[60, 48, 0, 64, 60, 0.2]])])).toEqual([]);
  });
  it('a brim beside a small foot that does not touch it: this one came off in a print, so it holds up the file', () => {
    const made = (gap: number, size: number): Made => ({ layers: 30, at: (_, k) => [rect(50, 50, 50 + size, 50 + size), ...(k === 1 ? ring(50, 50, 50 + size, 50 + size, gap, 6) : [])] }), bud = (size: number): LookPart[] => [part('Bud', [[50, 50, 0, 50 + size, 50 + size, 6]])];
    const f = all(made(0.15, 3), bud(3));
    expect(f).toMatchObject([{ kind: 'loose', part: { name: 'Bud' }, places: [{ layer: 0, at: [expect.closeTo(51.5, 1), expect.closeTo(51.5, 1), 0] }] }]);
    expect(f[0]!.much).toBeLessThan(12);
    expect(kinds(made(0, 3), bud(3))).toEqual([]);
    // Feet of this size with a loose brim printed fine.
    expect(kinds(made(0.15, 5), bud(5))).toEqual([]);
    const on = (faults: Fault[]) => ({ key: '1', name: '1', sliced: { faults, words: [], changes: 0, grams: 1, thrown: {}, sinks: false } as unknown as ShownPlate });
    expect(holdsUp([on(f)])).toHaveLength(1);
    // The others are told, but no print has failed of them yet.
    const joined = on(all(two(4), pair(4)));
    expect([looksOf(joined.sliced).length, holdsUp([joined]).length]).toEqual([1, 0]);
  });
});

describe('our own support', () => {
  /** A table 20 mm long on two legs, its underside at 6 mm, and a wall below it. `top`: how high that is printed at x. */
  const table: Block[] = [[50, 50, 0, 53, 60, 8], [67, 50, 0, 70, 60, 8], [53, 50, 6, 67, 60, 8]], wall: Block = [55, 54, 0, 65, 56, 5.8];
  const made = (top: (x: number) => number): Made => ({ layers: 40, at: (z) => (z > 6.01 ? [rect(50, 50, 70, 60)] : [rect(50, 50, 53, 60), rect(67, 50, 70, 60), ...[55, 57.5, 60, 62.5].flatMap((x) => (z <= top(x + 1) + 1e-6 ? [rect(x, 54, x + 2.5, 56)] : []))]) }), parts = [part('Table', table, [wall])];
  it('is quiet when it is printed as it was drawn, one empty layer below', () => {
    expect(kinds(made(() => 5.8), parts)).toEqual([]);
    // A layer or two lower is rounding, or a crest too narrow for a line.
    for (const z of [5.6, 5.4]) expect(kinds(made(() => z), parts)).toEqual([]);
  });
  it('says where a stretch was left out: three layers or more', () => {
    const f = all(made((x) => (x > 60 && x < 62 ? 5 : 5.8)), parts);
    expect(f).toMatchObject([{ kind: 'low-support', part: { name: 'Table' } }]);
    expect(f[0]!.places).toHaveLength(1);
    expect(f[0]!.places[0]!.at[0]).toBeCloseTo(61.25, 0);
    expect(f[0]!.much).toBeGreaterThan(3);
  });
  it('says where it is one with the part, unless it was drawn to touch', () => {
    const f = all(made((x) => (x < 57 ? 6 : 5.8)), parts);
    expect(f).toMatchObject([{ kind: 'fused', part: { name: 'Table' } }]);
    expect(f[0]!.places[0]!.at[0]).toBeCloseTo(56.25, 0);
    expect(kinds(made(() => 6), [part('Table', table, [[55, 54, 0, 65, 56, 6]])])).toEqual([]);
  });
  it('also on a plate that is printed one part after another, in the layers of that part', () => {
    const one = made((x) => (x > 60 && x < 62 ? 5 : 5.8)), both: Made = { layers: 80, at: (z, k) => (k <= 40 ? [rect(100, 50, 110, 60, { id: 11 })] : one.at(z - 8, k - 40)) };
    // The heights start again with the second one.
    let code = madeCode(both).split('\n');
    code = code.map((l) => { const m = /^; Z_HEIGHT: ([\d.]+)$/.exec(l); return m && +m[1]! > 8.01 ? `; Z_HEIGHT: ${(+m[1]! - 8).toFixed(2)}` : l; }).map((l) => { const m = /^G1 Z([\d.]+) F6000$/.exec(l); return m && +m[1]! > 8.01 ? `G1 Z${(+m[1]! - 8).toFixed(2)} F6000` : l; });
    const f = lookFor(readLayers(new TextEncoder().encode(code.join('\n'))), [part('Block', [[100, 50, 0, 110, 60, 8]]), ...parts]).faults.filter((q) => NEW.has(q.kind));
    expect(f).toMatchObject([{ kind: 'low-support', part: { name: 'Table' } }]);
    expect(f[0]!.places[0]!.layer).toBeGreaterThan(40);
  });
  it('a rib beside the part may end where it likes', () => {
    const rib: Block = [72, 50, 0, 74, 60, 5], low: Made = { layers: 40, at: (z) => [...(z > 6.01 ? [rect(50, 50, 70, 60)] : [rect(50, 50, 53, 60), rect(67, 50, 70, 60)]), ...(z < 3 ? [rect(72, 50, 74, 60)] : [])] };
    expect(kinds(low, [part('Table', table, [rib])])).toEqual([]);
  });
});
it('the page hands its own support on with the part it is for, both measured from the corner of the plate', () => {
  const shape = { positions: new Float32Array(9), indices: Uint32Array.of(0, 1, 2) }, plate = { parts: [{ id: 'a', name: 'A', shape, at: [1, 2, 0] }, { id: 'b', name: 'B', shape, at: [9, 9, 0] }], feet: [{ id: 'a', shape, at: [3, 4, 0] }] } as unknown as PrintPlate;
  const [a, b] = lookParts(plate, { widthMm: 200, depthMm: 100 });
  expect([a!.by, a!.own?.by, b!.own]).toEqual([[101, 52, 0], [103, 54, 0], undefined]);
});
