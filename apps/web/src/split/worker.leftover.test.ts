/** Check before printing, in the worker's own code: a piece of another color counts only when it is printed in another color. */
import { beforeAll, expect, it, vi } from 'vitest';
import type { HandNow, HandPaint } from './handPaint';
import type { CheckColors, InFilaments, ModelWorkerApi } from './worker';

let api!: ModelWorkerApi;
vi.stubGlobal('Worker', class { terminate(): void { /* none */ } });
vi.mock('comlink', () => ({ expose: (a: ModelWorkerApi) => { api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v, wrap: () => ({}) }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
await import('./worker');

/** A blue block with a red kite on its front, whose tip reaches 0.1 mm over the height of the cut. */
function block(): string {
  const wall = [[-10, 0, 0], [10, 0, 0], [10, 0, 20], [-10, 0, 20], [-10, 20, 0], [10, 20, 0], [10, 20, 20], [-10, 20, 20]], kite = [[0, 0, 5], [0.5, 0, 8], [0, 0, 10.1], [-0.5, 0, 8]];
  const row = (v: number[], rgb: string): string => `v ${v[0]} ${v[1]} ${v[2]} ${rgb}`, f = (list: number[][]): string[] => list.map((t) => `f ${t.map((i) => i + 1).join(' ')}`);
  // 0 to 7 the block, 8 to 11 the kite as the wall round it has it, 12 to 15 the kite itself.
  return [...[...wall, ...kite].map((v) => row(v, '0.2 0.3 0.8')), ...kite.map((v) => row(v, '0.9 0.1 0.1')),
    ...f([[0, 1, 8], [1, 9, 8], [1, 2, 9], [2, 10, 9], [2, 3, 10], [3, 11, 10], [3, 0, 11], [0, 8, 11], [12, 13, 14], [12, 14, 15]]),
    ...f([[1, 5, 6], [1, 6, 2], [5, 4, 7], [5, 7, 6], [4, 0, 3], [4, 3, 7], [3, 2, 6], [3, 6, 7], [4, 5, 1], [4, 1, 0]])].join('\n');
}
let keys: string[] = [], high = '';
beforeAll(async () => {
  await api.open('block.obj', new TextEncoder().encode(block()).buffer as ArrayBuffer);
  api.settle(1, 0);
  expect(await api.check()).toMatchObject({ ready: true });
  const { parts } = await api.cut('0', { normal: [0, 0, 1], point: [0, 0, 10] }, null);
  keys = parts!.map((p) => p.key);
  high = parts!.find((p) => p.min[2]! > 5)!.key;
}, 60_000);
const left = async (...colors: [CheckColors?]): Promise<string[]> => (await api.checkParts(keys.map((key) => ({ key, ways: [] })), false, undefined, [], null, false, ...colors))!.filter((f) => f.kind === 'leftover').map((f) => f.part);
/** Every color in the filament that `to` gives for its place. */
const print = async (to: (i: number) => number, hand: HandNow = {}): Promise<InFilaments> => {
  const colours = (await api.inks(keys, 6, hand))!.map((i) => i.hex);
  return { most: 6, to: colours.map((_, i) => to(i)), colours, painted: true, hand, hexes: [] };
};

it('goes by the colors of the file as long as no filament is chosen', async () => {
  expect(keys).toHaveLength(2);
  expect(await left()).toEqual([high]);
  expect(await left({ clean: null, print: null })).toEqual([high]);
});
it('says nothing where both colors get one filament, and still does where they get two', async () => {
  expect(await left({ clean: null, print: await print((i) => i + 1) })).toEqual([high]);
  expect(await left({ clean: null, print: await print(() => 1) })).toEqual([]);
});
it('says nothing of a part that was painted in one filament by hand', async () => {
  const paint = await api.paintPut(high, { tool: 'part' }, { productId: 'p', colour: 'Green', hex: '#00aa00' }, {}) as HandPaint;
  expect(await left({ clean: null, print: await print((i) => i + 1, { [high]: [{ key: high, paint }] }) })).toEqual([]);
});
it('says nothing where each part is printed in one filament, or the piece already took the color round it', async () => {
  expect(await left(null)).toEqual([]);
  expect(await left({ clean: { on: true, one: [high], keys }, print: null })).toEqual([]);
});
