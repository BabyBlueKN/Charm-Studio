/** The model worker's own code, run here (CX-35g): a split that would need more memory than a browser has is refused in words. */
import { describe, expect, it, vi } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { sphere } from '../../../../packages/mesh/test/shapes';
import type { ModelWorkerApi } from './worker';

const held = vi.hoisted(() => ({ bytes: null as number | null }));
let api!: ModelWorkerApi;
vi.mock('comlink', () => ({ expose: (a: ModelWorkerApi) => { api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v }));
// The cutting library loads from its own package here, not from the address the bundler gives it.
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
// What the library holds can be made to look large, as after a heavy step on a large model.
vi.mock('@charm-studio/mesh', async (original) => {
  const m = await original<typeof import('@charm-studio/mesh')>();
  return { ...m, engineBytes: (e: Parameters<typeof m.engineBytes>[0]) => held.bytes ?? m.engineBytes(e) };
});

const { roomFor } = await import('./worker');
const GiB = 2 ** 30, { mostBytes, bytesPerTriangle } = splitterDefaults.memory;

/** A ball, red on top and blue below, as an OBJ with a colour at each point. */
function ballObj(): string {
  const m = sphere(20, 48), v: string[] = [], f: string[] = [];
  for (let i = 0; i < m.positions.length; i += 3) v.push(`v ${m.positions[i]} ${m.positions[i + 2]} ${-m.positions[i + 1]!} ${m.positions[i + 2]! > 8 ? '0.9 0.1 0.1' : '0.2 0.3 0.8'}`);
  for (let t = 0; t < m.indices.length; t += 3) f.push(`f ${m.indices[t]! + 1} ${m.indices[t + 1]! + 1} ${m.indices[t + 2]! + 1}`);
  return [...v, ...f].join('\n');
}

describe('room in the browser for a split', () => {
  it('lets a split go on while what is held and what it needs stay under the limit, and refuses it in words beyond', () => {
    expect(mostBytes).toBe(3.5 * GiB);
    // 400,000 triangles in a fresh library, as the owner's figure: room (2.1 GiB).
    expect(() => roomFor(16 * 2 ** 20, 400_000, true)).not.toThrow();
    // The same after a split by colour left 1.65 GiB held: that is reused, so there is room still.
    expect(() => roomFor(1.65 * GiB, 400_000, false)).not.toThrow();
    // A library that already holds more than is safe takes on nothing more.
    expect(() => roomFor(3.6 * GiB, 1000, false)).toThrow('This part is too large to split this way in the browser. Try cutting it straight into smaller parts first, or making the model smaller.');
    // 700,000 triangles split by colour need 3.6 GiB on their own.
    expect(() => roomFor(16 * 2 ** 20, 700_000, true)).toThrow('This model is too large to split by colour in the browser. Try splitting it at the joints first, or making it smaller.');
    // The words name no memory, so that the page says them as they are (its words for a library out of memory are others).
    expect(() => roomFor(0, 1e6, true)).toThrow(/^(?!.*memory)/i);
    expect(bytesPerTriangle * 700_000).toBeGreaterThan(mostBytes);
  });

  it('is checked by the worker before it splits by colour, and the split is made where there is room', async () => {
    const opened = await api.open('ball.obj', new TextEncoder().encode(ballObj()).buffer as ArrayBuffer);
    expect(opened.triangles).toBeGreaterThan(4000);
    api.settle(1, 0);
    expect(await api.check()).toMatchObject({ ready: true });
    const { groups = [] } = await api.byColour('0', 6);
    expect(groups).toHaveLength(2);
    const masks = groups.slice(1).map((g) => g.object);
    // The library is really measured: it holds some memory once loaded.
    expect(await api.memory()).toBeGreaterThan(0);
    held.bytes = 3.6 * GiB;
    await expect(api.cutOut('0', masks, null, 6, null, false)).rejects.toThrow(/too large to split by colour in the browser/);
    held.bytes = null;
    const made = await api.cutOut('0', masks, null, 6, null, false);
    expect(made.parts).toHaveLength(2);
  });
});
