/** The plan of a painted figure of one body colour, through the model worker's own code: a short list with real names. */
import { expect, it, vi } from 'vitest';
import { loadEngine } from '@charm-studio/mesh';
import { paintedFigure } from '../../../../packages/mesh/test/figure';
import type { ModelWorkerApi } from './worker';

let api!: ModelWorkerApi;
vi.mock('comlink', () => ({ expose: (a: ModelWorkerApi) => { api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v }));
// The cutting library loads from its own package here, not from the address the bundler gives it.
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
await import('./worker');

const limbs = ['Head', 'Left arm', 'Left leg', 'Right arm', 'Right leg', 'Tail'];

it.each(['plain', 'limbs'] as const)('a figure with a shell, a belly and two eyes gives those and its limbs, each once, however many parts are allowed (%s)', async (look) => {
  const { size } = await api.open('figure.obj', new TextEncoder().encode(paintedFigure(await loadEngine(), 2, look)).buffer as ArrayBuffer);
  // Standing up, 100 mm high.
  api.settle(100 / size[1], 1);
  const { items } = await api.plan('0', { widthMm: 256, depthMm: 256, heightMm: 256 }, 20), taken = items.filter((i) => i.chosen).map((i) => i.name);
  // The end of the tail has a colour of its own; it may come off where that pays. The painted mouth of `limbs` is under `leastAreaMm2`: it stays on the head.
  expect(taken.filter((n) => n !== 'Tail tip').sort()).toEqual([...limbs, 'Belly', 'Left eye', 'Right eye', 'Shell'].sort());
  expect(new Set(items.map((i) => i.name)).size).toBe(items.length);
  // Beside them only what is another way to cut the same: the rim of the shell.
  expect(items.filter((i) => !i.chosen).map((i) => i.name)).toEqual(['Shell rim']);
}, 300_000);
