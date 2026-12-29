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

/** The figure standing up, 100 mm high, with what `red` says painted red; the rows of its plan. */
async function rows(look: 'plain' | 'limbs', red?: (x: number, up: number) => boolean, most = 20) {
  const obj = paintedFigure(await loadEngine(), 2, look).replace(/^v (\S+) (\S+) (\S+) .*$/gm, (line, x: string, up: string, z: string) => (red?.(Number(x), Number(up)) ? `v ${x} ${up} ${z} 0.8 0.1 0.1` : line));
  const { size } = await api.open('figure.obj', new TextEncoder().encode(obj).buffer as ArrayBuffer);
  api.settle(100 / size[1], 1);
  return (await api.plan('0', { widthMm: 256, depthMm: 256, heightMm: 256 }, most)).items;
}

// Lead review of the names, 2026-12-29: a boot that covers more than half of a leg is the main colour of that leg, and was no longer offered.
it.each([['boots', (_: number, up: number) => up < -44, 'foot'], ['high boots', (_: number, up: number) => up < -36, 'foot'], ['shoes', (_: number, up: number) => up < -50, 'foot'], ['gloves', (x: number) => Math.abs(x) > 40, 'hand']] as const)('%s in another colour than the limb are offered, each in one piece, and both or neither are in the plan', async (_, red, name) => {
  const items = await rows('limbs', red), two = items.filter((i) => i.name === `Left ${name}` || i.name === `Right ${name}`);
  expect(two.map((i) => i.name).sort()).toEqual([`Left ${name}`, `Right ${name}`]);
  expect(two[0]!.chosen).toBe(two[1]!.chosen);
  expect(two.every((i) => i.rgb[0] > 150 && i.rgb[1] < 80)).toBe(true);
  // No other row for them.
  expect(items.filter((i) => /^Part/.test(i.name))).toEqual([]);
}, 300_000);

// Second look at the names, 2026-12-29: with few parts allowed the eyes were gone from the list, and a sock was never in it.
it('with few parts allowed the eyes and all that is left out stay in the list without a tick, and say why', async () => {
  const all = (await rows('limbs')).filter((i) => i.chosen).map((i) => i.name), few = await rows('limbs', undefined, 6);
  expect(few.filter((i) => i.chosen).length).toBeLessThanOrEqual(5);
  expect(few.map((i) => i.name)).toEqual(expect.arrayContaining(all));
  expect(new Set(few.map((i) => i.name)).size).toBe(few.length);
  for (const eye of few.filter((i) => / eye$/.test(i.name) && !i.chosen)) expect(eye.limited).toBe(true);
}, 300_000);

// The second band also goes under the body, where the two meet.
it.each([[-46, -38], [-42, -34]])('a band of colour in the middle of each leg is offered by its leg and colour, and not in the plan by itself (%i to %i)', async (low, high) => {
  const items = await rows('limbs', (_, up) => up > low && up < high), socks = items.filter((i) => /leg, red/.test(i.name));
  expect(socks.map((i) => [i.name, i.chosen]).sort()).toEqual([['Left leg, red', false], ['Right leg, red', false]]);
  expect(items.filter((i) => / leg$/.test(i.name) && i.chosen)).toHaveLength(2);
}, 300_000);

it('gloves as long as the arms are the arms, and not two rows more', async () => {
  const names = (await rows('limbs', (x) => Math.abs(x) > 30)).map((i) => i.name);
  expect(names.filter((n) => /arm|hand|Part/.test(n)).sort()).toEqual(['Left arm', 'Right arm']);
}, 300_000);

it.each(['plain', 'limbs'] as const)('a figure with a shell, a belly and two eyes gives those and its limbs, each once, however many parts are allowed (%s)', async (look) => {
  const items = await rows(look), taken = items.filter((i) => i.chosen).map((i) => i.name);
  const ends = ['Tail tip', ...(look === 'plain' ? ['Left foot', 'Left hand', 'Right foot', 'Right hand'] : [])];
  // Those have a colour of their own, and come off only where that pays. The painted mouth of `limbs` is under `leastAreaMm2`: it stays on the head.
  expect(taken.filter((n) => !ends.includes(n)).sort()).toEqual([...limbs, 'Belly', 'Left eye', 'Right eye', 'Shell'].sort());
  expect(new Set(items.map((i) => i.name)).size).toBe(items.length);
  // Beside them only the rim of the shell, another way to cut the same.
  expect(items.filter((i) => !ends.includes(i.name) && !i.chosen).map((i) => i.name)).toEqual(['Shell rim']);
  expect(items.map((i) => i.name)).toEqual(expect.arrayContaining(ends));
}, 300_000);
