import { describe, expect, it } from 'vitest';
import { supportPaintDefaults as D } from '@charm-studio/defaults';
import { Painting, withPainted, type ToPaint } from './painting';
import type { Marks } from './supportPaint';

/** A plate of 40 x 40 x 4 mm, 20 mm up. */
const positions = Float32Array.from([0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [i & 1 ? 20 : -20, i & 2 ? 20 : -20, i & 4 ? 24 : 20])), indices = Uint32Array.from([[0, 2, 3], [0, 3, 1], [4, 5, 7], [4, 7, 6], [0, 1, 5], [0, 5, 4], [2, 6, 7], [2, 7, 3], [0, 4, 6], [0, 6, 2], [1, 3, 7], [1, 7, 5]].flat()), part: ToPaint = { positions, indices };
const cost = (marks: Marks | undefined) => ({ seconds: 60, grams: marks?.size ?? -1, binGrams: 0, changes: 0, plates: 1, about: true, uses: [] });

describe('painting the support of a part', () => {
  it('draws the part as it lies, by its points or by the side that is said', () => {
    const highest = (p: ToPaint): number => { const { positions: q } = new Painting(p).opened().shape; let z = -Infinity; for (let i = 2; i < q.length; i += 3) z = Math.max(z, q[i]!); return z; };
    expect(highest(part)).toBeCloseTo(24, 4);
    // On its side it is 40 mm high and stands on the plate.
    expect(highest({ ...part, down: [1, 0, 0] })).toBeCloseTo(40, 4);
  });
  it('paints, goes back, and tells what it takes with and without', () => {
    const p = new Painting(part);
    expect(p.stroke([0, 0, -50], [[0, 0, 1]], 5, 'none')!.indices.length).toBeGreaterThan(0);
    expect(p.costs(cost)).toMatchObject({ now: { grams: p.marks.size }, plain: { grams: -1 } });
    expect(p.stroke([0, 0, -50], [[0, 0, -1]], 5, 'none')).toBeNull();
    expect(p.step('undo').indices).toHaveLength(0);
    // Begun again with what was kept.
    p.stroke([0, 0, -50], [[0, 0, 1]], 5, 'here');
    expect(new Painting({ ...part, marks: p.marks }).opened().painted.indices.length).toBeGreaterThan(0);
  });
  it('shows what hangs and gets support by itself in another colour than what shows and gets none', () => {
    // The plate of 40 mm with something thin that reaches down, so that it does not lie on the plate itself.
    const up = { positions: Float32Array.from([...positions, 0, 0, 0, 1, 0, 0, 0, 0, 1]), indices: Uint32Array.from([...indices, 8, 9, 10]) }, hidden = Uint8Array.from({ length: 13 }, (_, t) => (t === 0 ? 1 : 0)), colourOf = (p: Partial<ToPaint>, t: number): number[] => [...new Painting({ ...up, ...p }).opened().shape.colours!.slice(9 * t, 9 * t + 3)];
    expect([colourOf({ hidden }, 0), colourOf({ hidden }, 1), colourOf({ hidden }, 2)]).toEqual([[...D.hangs], [...D.bare], [...D.rest]]);
    // It may have support there too, or nothing is known of its faces.
    expect([colourOf({ hidden, seen: true }, 1), colourOf({}, 1)]).toEqual([[...D.hangs], [...D.hangs]]);
  });
  it('keeps support to hidden faces only where these are known', () => {
    expect(new Painting(part).step('hidden').indices).toHaveLength(0);
    const p = new Painting({ ...part, hidden: Uint8Array.from({ length: 12 }, (_, t) => (t === 0 ? 1 : 0)) });
    p.step('hidden');
    expect(p.marks.has(0)).toBe(false);
  });
  it('gives a part its marks for the file, beside those it has', () => {
    const seam: Marks = new Map([[3, '4']]), own = { indices, marks: new Map([['paint_seam', seam]]) };
    expect([...withPainted(own, new Map([[1, '8']]), false).marks!.keys()]).toEqual(['paint_seam', 'paint_supports']);
    expect(withPainted(own, undefined, false)).toEqual(own);
    expect(withPainted(own, new Map([[1, '8']]), true)).toEqual({ ...own, support: false });
    expect(withPainted(own, new Map([[1, '4']]), true).marks!.get('paint_supports')!.size).toBe(12);
  });
});
