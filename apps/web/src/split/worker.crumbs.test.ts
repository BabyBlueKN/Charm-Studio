/** No crumb becomes a part (CX-67), also where a cut is made without filling, and a cut kept from before comes out as it was. */
import { expect, it, vi } from 'vitest';
import { packChoice } from '@charm-studio/mesh';
import type { ModelWorkerApi } from './worker';

let api!: ModelWorkerApi;
vi.mock('comlink', () => ({ expose: (a: ModelWorkerApi) => { api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
await import('./worker');

/** A square rod, 3 mm wide and 30 high, with rings of corners at these heights: the middle ring of skin is chosen, and 2.5 mm stay above it. */
function rod(): { obj: string; on: Uint8Array } {
  const at = [0, 10, 25, 27.5, 30], v: string[] = [], f: string[] = [], on: number[] = [];
  // OBJ has y up.
  for (const h of at) for (const [x, z] of [[0, 0], [3, 0], [3, 3], [0, 3]]) v.push(`v ${x} ${h} ${-z!}`);
  for (let k = 0; k + 1 < at.length; k++) for (let i = 0; i < 4; i++) {
    const a = 4 * k + i + 1, b = 4 * k + ((i + 1) % 4) + 1;
    f.push(`f ${a} ${b} ${b + 4}`, `f ${a} ${b + 4} ${a + 4}`);
    on.push(+(k === 2), +(k === 2));
  }
  f.push('f 1 3 2', 'f 1 4 3', 'f 17 18 19', 'f 17 19 20');
  return { obj: [...v, ...f].join('\n'), on: Uint8Array.from([...on, 0, 0, 0, 0]) };
}

it('leaves out a crumb of a cut without filling, before the parts are counted, but not of one kept from before', async () => {
  const { obj, on } = rod();
  const open = async (): Promise<string> => {
    const o = await api.open('rod.obj', new TextEncoder().encode(obj).buffer as ArrayBuffer);
    api.settle(30 / o.size[1]!, 1);
    await api.check();
    // A choice goes by the triangles of the file, so any skin of as many triangles will do.
    return packChoice({ positions: Float32Array.of(0, 0, 0, 1, 0, 0, 0, 1, 0), indices: Uint32Array.from({ length: 3 * on.length }, (_, i) => i % 3), source: Int32Array.from(on, (_, t) => t) }, on);
  };
  const high = (parts: readonly { min: ArrayLike<number>; max: ArrayLike<number> }[]): number[] => parts.map((p) => Math.round(p.max[2]! - p.min[2]!)).sort((a, b) => a - b);
  let object = await open();
  expect(high((await api.cutOut('0', object, null, 2, null, false, undefined, 15)).parts)).toEqual([3, 25]);
  object = await open();
  expect(high((await api.cutOut('0', object, null, undefined, null, false, undefined, 14)).parts)).toEqual([3, 3, 25]);
});
