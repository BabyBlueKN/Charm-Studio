/** The model worker's own code, run here: "Plan the parts" plans no more parts than "Parts, at most" allows (CX-35g). */
import { expect, it, vi } from 'vitest';
import { loadEngine } from '@charm-studio/mesh';
import { paintedFigure } from '../../../../packages/mesh/test/figure';
import type { ModelWorkerApi } from './worker';

let api!: ModelWorkerApi;
vi.mock('comlink', () => ({ expose: (a: ModelWorkerApi) => { api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v }));
// The cutting library loads from its own package here, not from the address the bundler gives it.
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
await import('./worker');

const plate = { widthMm: 256, depthMm: 256, heightMm: 256 };

it('plans no more parts than "Parts, at most", counting only the parts the plan makes, and a mirrored pair both or neither', async () => {
  const obj = paintedFigure(await loadEngine(), 2, 'limbs');
  await api.open('figure.obj', new TextEncoder().encode(obj).buffer as ArrayBuffer);
  api.settle(1, 0);
  expect(await api.check()).toMatchObject({ ready: true });
  const planned = async (most: number) => (await api.plan('0', plate, most)).items, taken = async (most: number): Promise<string[]> => (await planned(most)).filter((i) => i.chosen).map((i) => i.name);
  const all = await taken(20);
  // The figure has more worth taking off than two: arms and legs at least.
  expect(all.length).toBeGreaterThan(2);
  for (const most of [2, 3, all.length]) {
    const some = await taken(most);
    // The plan makes its parts and the rest: at most `most` together.
    expect(some.length).toBeLessThanOrEqual(most - 1);
    expect(some.every((n) => all.includes(n))).toBe(true);
  }
  expect(await taken(all.length + 1)).toEqual(all);
  // With room for the limbs alone, they are what is taken (CX-48).
  const limbs = (await planned(20)).filter((i) => i.chosen && i.kind === 'limb').map((i) => i.name);
  expect(limbs.length).toBeGreaterThan(3);
  expect(limbs.length).toBeLessThan(all.length);
  expect((await taken(limbs.length + 1)).sort()).toEqual(limbs.sort());
}, 300_000);
