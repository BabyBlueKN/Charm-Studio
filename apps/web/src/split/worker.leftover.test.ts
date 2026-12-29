/** Check before printing, in the worker's own code: a piece of another color counts only when it is printed in another color. */
import { beforeAll, expect, it, vi } from 'vitest';
import type { HandNow, HandPaint } from './handPaint';
import type { CheckColors, InFilaments, ModelWorkerApi } from './worker';

let api!: ModelWorkerApi;
vi.stubGlobal('Worker', class { terminate(): void { /* none */ } });
vi.mock('comlink', () => ({ expose: (a: ModelWorkerApi) => { api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v, wrap: () => ({}) }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
await import('./worker');

/** A blue block with a red tab on its front, wider at its end. The cut takes off the top of the tab, which then hangs on the wall by 0.3 mm. */
function block(): string {
  const wall = [[-10, 0, 0], [10, 0, 0], [10, 0, 20], [-10, 0, 20], [-10, 20, 0], [10, 20, 0], [10, 20, 20], [-10, 20, 20]];
  const neck = [[-0.075, 0, 9], [0.075, 0, 9], [0.075, 0, 10.075], [-0.075, 0, 10.075]], end = [[-0.25, -2, 9], [0.25, -2, 9], [0.25, -2, 10.25], [-0.25, -2, 10.25]];
  const row = (v: number[], rgb: string): string => `v ${v[0]} ${v[1]} ${v[2]} ${rgb}`, f = (list: number[][]): string[] => list.map((t) => `f ${t.map((i) => i + 1).join(' ')}`);
  // 0 to 7 the block, 8 to 11 the neck as the wall round it has it, 12 to 15 the neck of the tab, 16 to 19 its end.
  return [...[...wall, ...neck].map((v) => row(v, '0.2 0.3 0.8')), ...[...neck, ...end].map((v) => row(v, '0.9 0.1 0.1')),
    ...[0, 1, 2, 3].flatMap((i) => { const j = (i + 1) % 4; return f([[i, j, 8 + j], [i, 8 + j, 8 + i], [12 + i, 12 + j, 16 + j], [12 + i, 16 + j, 16 + i]]); }), ...f([[16, 17, 18], [16, 18, 19]]),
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
