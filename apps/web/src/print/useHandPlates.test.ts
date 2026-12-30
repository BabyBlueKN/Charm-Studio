import { expect, it, vi } from 'vitest';

vi.hoisted(() => { globalThis.Worker = class { addEventListener() {} postMessage() {} terminate() {} } as unknown as typeof Worker; });
import 'fake-indexeddb/auto';
import type { PlatesShown } from './plates';
import { PEGS } from '../printing/handPlaces';
import { clashesNow, movedWords, partsNow, plateIn, withTakes, type HandFile } from './useHandPlates';

const part = (plate: number, mid?: [number, number], filaments = [1]) => ({ name: 'x', plate, by: [10, 20, 0], filaments, ...(mid && { mid }), shape: { positions: new Float32Array([0, 0, 0, 4, 2, 1]) } });
const file = (n: 0 | 1, only: number[], parts: unknown[], clashes?: unknown[]): HandFile => ({ file: n, only, look: { parts, ...(clashes && { clashes }) } as unknown as HandFile['look'] });

it('knows where each part is, by its key and in its file', () => {
  const files = [file(0, [0, 2, 3], [part(0), part(1, [7, 8]), part(1), part(0)]), file(1, [1], [part(0)])], now = partsNow(files, ['a', 'eye', 'c']);
  // The fourth one is of another figure; the loose pegs come after the parts.
  expect(Object.keys(now)).toEqual(['a', 'c', PEGS, 'eye']);
  expect(now.a).toEqual({ file: 0, plate: 0, at: { x: 12, y: 21, spin: 0 } });
  // With all that is printed with it, where that is told.
  expect(now.c!.at).toEqual({ x: 7, y: 8, spin: 0 });
  expect(now.eye!.file).toBe(1);
  expect(partsNow([file(0, [0], [part(0, undefined, [1, 2])])], ['a'])).toEqual({});
});
it('names what was found by the parts it is about', () => {
  expect(clashesNow([file(0, [0, 2], [part(0), part(0)], [{ parts: [1, 0], why: 'tall' }])], ['a', 'b', 'c'])).toEqual([{ why: 'tall', file: 0, keys: ['c', 'a'] }]);
});
it('gives each plate what it takes, in its own file, and only when all of them are known', () => {
  expect([plateIn('2'), plateIn('1 0')]).toEqual([{ file: 0, plate: 2 }, { file: 1, plate: 0 }]);
  const shown = { widthMm: 1, depthMm: 1, plates: ['0 0', '0 1', '1 0'].map((key) => ({ key })) } as unknown as PlatesShown, cost = (n: number) => ({ seconds: 0, grams: 0, binGrams: 0, changes: 0, plates: n, about: true, uses: [], each: Array.from({ length: n }, (_, i) => ({ seconds: i + 1, grams: 1 })) });
  expect(withTakes(shown, { 0: cost(2), 1: cost(1) }).plates.map((p) => p.takes?.seconds)).toEqual([1, 2, 1]);
  expect(withTakes(shown, { 0: cost(3), 1: { problem: 'No.' } }).plates.map((p) => p.takes)).toEqual([undefined, undefined, undefined]);
});
it('says in one line what was moved and held', () => {
  const p = { file: 0 as const, plate: 0 }, name = (k: string): string => k.toUpperCase();
  expect(movedWords(null, name, 0)).toBeNull();
  expect(movedWords({ parts: { a: { ...p, by: 'plate' }, b: { ...p, by: 'app' }, c: { ...p, by: 'spot' } }, held: [] }, name, 0)).toBe('You moved A and C.');
  expect(movedWords({ parts: { a: { ...p, by: 'app' } }, held: ['a'] }, name, 1)).toBe('One plate is held.');
});
