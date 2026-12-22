/** The cutting library's memory, read without changing anything global (CX-35g). */
import { expect, it } from 'vitest';
import { engineBytes, loadEngine } from '../src/index';

it('reads the memory of each engine, several loaded at once, and leaves WebAssembly as it was', async () => {
  const { instantiate, instantiateStreaming } = WebAssembly;
  const engines = await Promise.all([loadEngine(), loadEngine(), loadEngine()]);
  expect(WebAssembly.instantiate).toBe(instantiate);
  expect(WebAssembly.instantiateStreaming).toBe(instantiateStreaming);
  const before = engines.map(engineBytes);
  for (const b of before) expect(b).toBeGreaterThan(0);
  // One engine grows: only its own memory says so.
  const big = engines[1]!.Manifold.sphere(50, 256).refineToLength(0.5);
  const after = engines.map(engineBytes);
  big.delete();
  expect(after[1]).toBeGreaterThan(before[1]! + 50 * 2 ** 20);
  expect(after[0]).toBe(before[0]);
  expect(after[2]).toBe(before[2]);
  // Each still works.
  for (const e of engines) {
    const s = e.Manifold.cube([1, 2, 3]);
    expect(s.volume()).toBeCloseTo(6);
    s.delete();
  }
});
