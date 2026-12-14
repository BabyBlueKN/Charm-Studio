import { expect, it } from 'vitest';
import { isWasmFault } from '../src/occt/fault';

it('recognises WebAssembly faults (never cached as a part error) and nothing else', () => {
  expect(isWasmFault(new WebAssembly.RuntimeError('memory access out of bounds'))).toBe(true);
  expect(isWasmFault(new Error('memory access out of bounds'))).toBe(true); // as seen in Chrome on the jumpsuit, 2026-12-14
  expect(isWasmFault(new Error('unreachable'))).toBe(true);
  expect(isWasmFault(new Error('Aborted(OOM)'))).toBe(true);
  expect(isWasmFault(new Error('Cannot enlarge memory arrays'))).toBe(true);
  expect(isWasmFault(new Error('Result is empty (zero volume)'))).toBe(false);
  expect(isWasmFault(new Error('Artwork pieces with different heights overlap.'))).toBe(false);
  expect(isWasmFault(null)).toBe(false);
});
