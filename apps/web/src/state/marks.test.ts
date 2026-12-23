import { deflateSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { toBase64 } from '@charm-studio/document';
import { marksAfterRepair, packMarks, unpackMarks, type Marks } from './marks';

const raw = (text: string) => toBase64(deflateSync(new TextEncoder().encode(text)));

describe('painted places in the project file', () => {
  it('come back as they were, in little room', () => {
    const marks: Marks = new Map([[3, '4'], [4, '4'], [5, '88803'], [900000, '0C']]);
    for (let t = 100; t < 50000; t++) marks.set(t, '8');
    const text = packMarks(marks);
    expect(text.length).toBeLessThan(100);
    expect(unpackMarks('colour', text, 900001)).toEqual(marks);
  });
  it('are checked again: triangles that are not there, other marks, too much, and what is no list', () => {
    const wrong = (text: string, kind: 'colour' | 'support' = 'support') => expect(() => unpackMarks(kind, raw(text), 10), text.slice(0, 30)).toThrow();
    for (const text of ['0:4*11', '10:4', '0:4,9:4', '0:0C', '0:"/><x', '0:4;1:4', '', '-1:4', '0:3', '0:44']) wrong(text);
    wrong('0:EC', 'colour');
    expect(() => unpackMarks('support', 'AAAA', 10)).toThrow();
    // Repeating one long mark must not fill the memory.
    expect(() => unpackMarks('support', raw(`0:${'8'.repeat(3 * 40000)}${'3'}*4000000`), 4_000_000)).toThrow();
    // Text that unpacks to far more than any painting.
    expect(() => unpackMarks('support', raw('0'.repeat(70_000_000)), 10)).toThrow();
  }, 30_000);

  const old = { positions: Float32Array.of(0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0), indices: Uint32Array.of(0, 1, 2, 1, 3, 2), from: { marks: { support: new Map([[0, '4'], [1, '88803']]) } } };
  it('stay on a triangle a repair left alone, which begins at the same corner again', () => {
    const fixed = { positions: Float32Array.of(1, 1, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0), indices: Uint32Array.of(0, 1, 2, 2, 1, 3) };
    const r = marksAfterRepair(old, fixed, [1, 0]);
    expect(r).toEqual({ marks: { support: new Map([[0, '88803'], [1, '4']]) }, mirrored: undefined, marksLost: undefined });
    // 1,0 → 1,1 → 0,1 is where the painting of the second triangle begins.
    expect([...fixed.indices]).toEqual([2, 0, 1, 3, 2, 1]);
  });
  it('are told apart when a repair turns the shape inside out', () => {
    const fixed = { positions: old.positions, indices: Uint32Array.of(2, 3, 1, 2, 1, 0) };
    expect(marksAfterRepair(old, fixed, [1, 0])).toEqual({ marks: { support: new Map([[0, '88803'], [1, '4']]) }, mirrored: true, marksLost: undefined });
  });
  it('go with a triangle that was cut, and that is said', () => {
    const fixed = { positions: Float32Array.of(0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0, 0.5, 0.5, 0), indices: Uint32Array.of(0, 1, 2, 1, 3, 4, 3, 2, 4) };
    expect(marksAfterRepair(old, fixed, [0, 1, 1])).toEqual({ marks: { support: new Map([[0, '4']]) }, mirrored: undefined, marksLost: true });
  });
});
