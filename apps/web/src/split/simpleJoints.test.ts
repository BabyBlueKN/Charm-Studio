/** A plain figure taken apart along its joints by the model worker's own code, run here: every joint a taper, one after the other, with nothing of an earlier cut in the way of the next. */
import { beforeAll, expect, it, vi } from 'vitest';
import { loadEngine, packChoice } from '@charm-studio/mesh';
import { splitterDefaults as D } from '@charm-studio/defaults';
import { inColors, makeSimple, SIMPLE_LOOKS, SIMPLE_PARTS, type SimpleFigure } from '../../../../packages/mesh/test/simpleFigure';
import { CLEANUP, taperShape, taperSizes } from './recipe';
import type { JointThings, ModelWorkerApi } from './worker';

let api!: ModelWorkerApi;
vi.mock('comlink', () => ({ expose: (a: ModelWorkerApi) => { api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
await import('./worker');

let one: SimpleFigure, objects: string[];
/** All but the trousers, which are the body. */
const things = SIMPLE_PARTS.filter((p) => p !== 'trousers');
beforeAll(async () => {
  one = makeSimple(await loadEngine(), { edgeMm: 1.1 });
  const rgb = inColors(one, Object.values(SIMPLE_LOOKS)[0]!), { positions: p, indices: x } = one.mesh, points: string[] = [], faces: string[] = [];
  for (let t = 0; t < x.length / 3; t++) {
    for (let k = 0; k < 3; k++) points.push(`v ${[0, 1, 2].map((a) => p[3 * x[3 * t + k]! + a]!).join(' ')} ${[0, 1, 2].map((a) => rgb[3 * t + a]! / 255).join(' ')}`);
    faces.push(`f ${3 * t + 1} ${3 * t + 2} ${3 * t + 3}`);
  }
  await api.open('figure.obj', new TextEncoder().encode([...points, ...faces].join('\n')).buffer as ArrayBuffer);
  api.settle(1, 0);
  await api.check();
  objects = things.map((n) => packChoice(one.mesh, Uint8Array.from(one.truth, (i) => Number(SIMPLE_PARTS[i] === n))));
}, 120_000);

it('comes apart along its joints, each a taper with one flat face, and every part in the end is one thing', async () => {
  const parts = ['0'], done: string[] = [], cuts: { off: number; flatMm2: number }[] = [];
  let whole: JointThings | null = null;
  while (parts.length) {
    const key = parts.shift()!, { joints, on, things: told }: ReturnType<ModelWorkerApi['joints']> = api.joints(key, objects, whole), small = (whole ??= told).small;
    expect(small.map((i) => things[i])).toEqual(['mouth']);
    // The flattest first, as long as one can be cut.
    let made = false;
    for (const joint of joints) for (const side of ['part', 'body'] as const) for (const at of [joint, joint.clear]) {
      if (made || !at) continue;
      const r = await api.taperCut(key, { line: at.line, way: at.way, on: side, shape: taperShape(), sizes: taperSizes() }, CLEANUP).catch(() => null), off = r?.cutCheck?.off?.mm ?? 0;
      if (!r?.parts) continue;
      if (off > D.naturalJoints.mostOffMm) continue;
      made = true;
      cuts.push({ off, flatMm2: r.floorMm2 });
      parts.push(...r.parts.map((p) => p.key));
    }
    if (!made) done.push(on.filter((i) => !small.includes(i)).map((i) => things[i] ?? 'trousers').join(' and '));
  }
  // Each ear touches only the hair, so it is a piece of its own. The shoes touch each other below two legs: two lines at once are no joint, and they go the usual way.
  expect(done.sort()).toEqual(['face', 'face', 'face', 'hair', 'hands', 'shirt', 'shoes and trousers']);
  for (const c of cuts) expect(c.flatMm2).toBeGreaterThan(D.taperCut.leastFloorMm2);
  expect(Math.max(...cuts.map((c) => c.off))).toBeLessThan(1);
}, 300_000);
