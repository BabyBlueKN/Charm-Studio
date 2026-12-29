import { describe, expect, it } from 'vitest';
import { asPainted, fitOf, greenSeen, shapeIdOf } from './partMarks';
import { markWords, seenWords } from '../print/splitPaintWords';
import { marksOf, setMarks } from '../printing/splitMarks';

/** A plate of 40 x 40 x 4 mm, 20 mm up; triangles 0 and 1 look down. */
const positions = Float32Array.from([0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [i & 1 ? 20 : -20, i & 2 ? 20 : -20, i & 4 ? 24 : 20])), indices = Uint32Array.from([[0, 2, 3], [0, 3, 1], [4, 5, 7], [4, 7, 6], [0, 1, 5], [0, 5, 4], [2, 6, 7], [2, 7, 3], [0, 4, 6], [0, 6, 2], [1, 3, 7], [1, 7, 5]].flat());
type Part = { positions: Float32Array; indices: Uint32Array; support?: false; marks?: ReadonlyMap<string, ReadonlyMap<number, string>>; painted?: ReadonlyMap<number, string> };
const part: Part = { positions, indices }, id = shapeIdOf(part), at = (f: (p: number, i: number, all: Float32Array) => number) => shapeIdOf({ positions: Float32Array.from(positions, (p, i) => f(p, i, positions)), indices });

describe('what was painted on a part of a split figure', () => {
  it('stays as the part is made anew, also at another place on the plate', () => {
    expect(fitOf(id, shapeIdOf({ positions: Float32Array.from(positions), indices: Uint32Array.from(indices) }))).toBe('same');
    expect(fitOf(id, at((p, i) => p + [100, -30, 0][i % 3]!))).toBe('same');
    expect(fitOf(id, at((p) => p + 1e-4))).toBe('same');
  });
  it('is looked at again when the part is turned or another size, and does not fit one that was cut anew', () => {
    // A quarter turn round x.
    expect(fitOf(id, at((p, i, all) => (i % 3 === 1 ? -all[i + 1]! : i % 3 === 2 ? all[i - 1]! : p)))).toBe('turned');
    expect(fitOf(id, at((p) => 1.2 * p))).toBe('turned');
    expect(fitOf(id, shapeIdOf({ positions, indices: indices.slice(3) }))).toBe('other');
    expect(fitOf(id, shapeIdOf({ positions, indices: Uint32Array.from([...indices.slice(3), ...indices.slice(0, 3)]) }))).toBe('other');
  });
  it('goes into the part, which without support by itself gets it only where it is green', () => {
    const marks = new Map([[0, '4'], [1, '8']]), of = (p: Omit<Part, 'painted'>) => p.marks?.get('paint_supports');
    expect(asPainted(part)).toEqual(part);
    expect(asPainted<Part>({ ...part, painted: marks })).not.toHaveProperty('painted');
    expect(of(asPainted<Part>({ ...part, painted: marks }))).toEqual(marks);
    const none = asPainted<Part>({ ...part, support: false, painted: marks });
    expect(none).not.toHaveProperty('support');
    expect(of(none)!.size).toBe(12);
    expect([of(none)!.get(0), of(none)!.get(5)]).toEqual(['4', '8']);
    // Only red: it had none anyway.
    expect(asPainted<Part>({ ...part, support: false, painted: new Map([[1, '8']]) })).toMatchObject({ support: false });
  });
  it('says how much green is on what shows, and nothing about a speck', () => {
    const hidden = Uint8Array.from({ length: 12 }, (_, t) => (t === 0 ? 1 : 0));
    expect(greenSeen(part, hidden, new Map([[0, '4'], [1, '8']]))).toBe(0);
    expect(greenSeen(part, hidden, new Map([[0, '4'], [1, '4']]))).toBeCloseTo(800, 3);
    // Cut in four, one of them green.
    expect(greenSeen(part, hidden, new Map([[1, '40003']]))).toBeCloseTo(200, 3);
    expect(greenSeen(part, undefined, new Map([[1, '4']]))).toBe(0);
    expect(seenWords(0.5)).toBeNull();
    expect(seenWords(200)).toContain('200 mm² that shows later');
  });
  it('is kept by part until it is cleared, and says when to look again', () => {
    const marks = new Map([[0, '4']]);
    setMarks('a', 'head', { marks, of: id });
    setMarks('a', 'hat', { marks, of: id });
    expect(Object.keys(marksOf('a'))).toEqual(['head', 'hat']);
    expect(marksOf('b')).toEqual({});
    setMarks('a', 'head', null);
    // Nothing painted is the same as cleared.
    setMarks('a', 'hat', { marks: new Map(), of: id });
    expect(marksOf('a')).toEqual({});
    expect([markWords('same', true), markWords('turned', true), markWords('other', false), markWords(undefined, false)]).toEqual(['Support as you painted it.', expect.stringContaining('Look at it again'), expect.stringContaining('Paint it again'), 'No support where you painted it red.']);
  });
});
