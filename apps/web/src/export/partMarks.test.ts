import { describe, expect, it } from 'vitest';
import { asPainted, bareOf, fitOf, greenSeen, redOn, shapeIdOf } from './partMarks';
import { marksOnto } from './marksOnto';
import { markWords, seenWords } from '../print/splitPaintWords';
import { marksOf, setMarks } from '../printing/splitMarks';

/** A plate of 40 x 40 x 4 mm, 20 mm up; triangles 0 and 1 look down. */
const positions = Float32Array.from([0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [i & 1 ? 20 : -20, i & 2 ? 20 : -20, i & 4 ? 24 : 20])), indices = Uint32Array.from([[0, 2, 3], [0, 3, 1], [4, 5, 7], [4, 7, 6], [0, 1, 5], [0, 5, 4], [2, 6, 7], [2, 7, 3], [0, 4, 6], [0, 6, 2], [1, 3, 7], [1, 7, 5]].flat());
type Part = { positions: Float32Array; indices: Uint32Array; support?: false; marks?: ReadonlyMap<string, ReadonlyMap<number, string>>; painted?: ReadonlyMap<number, string> };
const part: Part = { positions, indices }, id = shapeIdOf(part), at = (f: (p: number, i: number, all: Float32Array) => number) => ({ positions: Float32Array.from(positions, (p, i) => f(p, i, positions)), indices });

describe('what was painted on a part of a split figure', () => {
  it('stays as the part is made anew, also at another place on the plate', () => {
    expect(fitOf(id, { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) })).toBe('same');
    expect(fitOf(id, at((p, i) => p + [100, -30, 0][i % 3]!))).toBe('same');
    expect(fitOf(id, at((p) => p + 1e-4))).toBe('same');
  });
  it('goes along when the part is turned as a whole, and is to be looked at again', () => {
    // A quarter turn round x, and an odd one with a shift.
    expect(fitOf(id, at((p, i, all) => (i % 3 === 1 ? -all[i + 1]! : i % 3 === 2 ? all[i - 1]! : p)))).toBe('turned');
    const [c, s] = [Math.cos(0.7), Math.sin(0.7)];
    expect(fitOf(id, at((p, i, all) => 13 + (i % 3 === 0 ? c * p - s * all[i + 2]! : i % 3 === 2 ? s * all[i - 2]! + c * p : p)))).toBe('turned');
  });
  it('does not fit a part that was cut anew, though it has the same triangles', () => {
    // The cut below moved up by a tenth of a millimetre: as many triangles, joined as before.
    expect(fitOf(id, at((p, i) => (i % 3 === 2 && p === 20 ? 20.1 : p)))).toBe('other');
    // One corner of it moved, another size, and its mirror image.
    expect(fitOf(id, at((p, i) => (i === 3 ? p + 0.1 : p)))).toBe('other');
    expect(fitOf(id, at((p) => 1.2 * p))).toBe('other');
    expect(fitOf(id, at((p, i) => (i % 3 === 0 ? -p : p)))).toBe('other');
    expect(fitOf(id, { positions, indices: indices.slice(3) })).toBe('other');
    expect(fitOf(id, { positions, indices: Uint32Array.from([...indices.slice(3), ...indices.slice(0, 3)]) })).toBe('other');
  });
  it('finds a small change on a large part, and takes no turn for one', () => {
    // 90,000 corners on a wavy sheet, 100 mm wide.
    const n = 300, sheet = Float32Array.from({ length: 3 * n * n }, (_, i) => { const v = Math.floor(i / 3), x = (v % n) / 3, y = Math.floor(v / n) / 3; return i % 3 === 0 ? x : i % 3 === 1 ? y : 5 * Math.sin(x / 7) * Math.cos(y / 9); }), mesh = { positions: sheet, indices: Uint32Array.from({ length: 6 * (n - 1) ** 2 }, (_, i) => { const q = Math.floor(i / 6), a = Math.floor(q / (n - 1)) * n + (q % (n - 1)); return a + [0, 1, n + 1, 0, n + 1, n][i % 6]!; }) }, was = shapeIdOf(mesh);
    const [c, s] = [Math.cos(1.1), Math.sin(1.1)], turned = sheet.map((p, i) => (i % 3 === 0 ? c * p - s * sheet[i + 2]! : i % 3 === 2 ? s * sheet[i - 2]! + c * p : p));
    expect(fitOf(was, { ...mesh, positions: turned })).toBe('turned');
    // Its edge moved by 0.05 mm.
    expect(fitOf(was, { ...mesh, positions: turned.map((p, i) => (i % 3 === 1 && Math.floor(i / 3) < n ? p - 0.05 : p)) })).toBe('other');
  });
  it('is painted on the part without support of ours, and the file gets the same on the finished one', () => {
    const bare = { positions, indices, hidden: new Uint8Array(12), beside: { positions, indices } }, low = { ...part, positions: positions.map((p) => 2 * p), paint: new Uint8Array(12), painted: new Map([[3, '8']]), onBare: new Map([[1, '8']]), bare, lost: 'some' as const };
    expect(bareOf(low)).toMatchObject({ positions, painted: new Map([[1, '8']]) });
    expect(bareOf(low)).not.toHaveProperty('paint');
    expect(bareOf(part)).toBe(part);
    expect(Object.keys(asPainted<typeof low & Part>(low))).toEqual(expect.not.arrayContaining(['bare', 'onBare', 'lost', 'painted']));
    expect(redOn(part, new Map([[0, '8'], [1, '4']]))).toHaveLength(1);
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
    expect([markWords('same', false, 'some'), markWords('same', false, 'all')]).toEqual([expect.stringContaining('is gone below red'), expect.stringContaining('it has none now')]);
  });
  it('is carried onto the same part with other triangles', () => {
    // A square of 40 mm that looks down, its first half red; the other one is cut along the other diagonal and lies 0.2 mm higher.
    const square = (high: number, t: number[]) => ({ positions: Float32Array.from([0, 0, high, 40, 0, high, 0, 40, high, 40, 40, high]), indices: Uint32Array.from(t) }), from = square(20, [0, 2, 3, 0, 3, 1]), to = square(20.2, [0, 2, 1, 1, 2, 3]), marks = marksOnto(from, new Map([[0, '8']]), to), areas = (mesh: typeof from, m: ReadonlyMap<number, string>): number => redOn(mesh, m).reduce((s, [a, b, c]) => s + Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2, 0);
    expect(areas(to, marks)).toBeGreaterThan(780);
    expect(areas(to, marks)).toBeLessThan(850);
    // On the side where y is larger than x.
    for (const t of redOn(to, marks)) expect((t[0][1] + t[1][1] + t[2][1] - t[0][0] - t[1][0] - t[2][0]) / 3).toBeGreaterThan(-0.6);
    // Not onto the other side of a thin wall.
    expect(marksOnto(from, new Map([[0, '8']]), square(20.2, [0, 1, 2, 1, 3, 2])).size).toBe(0);
  });
});
