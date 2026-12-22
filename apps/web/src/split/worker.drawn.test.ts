/**
 * Cuts along drawn dots, by the model worker's own code, run here. A cut kept before 2026-12-22 is made again exactly as it was: what it
 * gave then (main at b80c4328) is told by a number made of every point and triangle of its parts.
 */
import { createHash } from 'node:crypto';
import { beforeAll, expect, it, vi } from 'vitest';
import { loadEngine, type Vec3 } from '@charm-studio/mesh';
import { DRAWN_CLEANUP, readRecipe, type SeamStep } from './recipe';
import type { ModelWorkerApi } from './worker';

let api!: ModelWorkerApi;
vi.mock('comlink', () => ({ expose: (a: ModelWorkerApi) => { api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
await import('./worker');

let bytes: ArrayBuffer;
/** A post 60 mm tall, radius 10, with a groove round it at 30 mm. */
beforeAll(async () => {
  const M = (await loadEngine()).Manifold, post = (r: number, z0: number, h: number) => M.cylinder(h, r, r, 64).translate([0, 0, z0]);
  const g = M.union([post(10, 0, 29), post(8.5, 28.9, 2.2), post(10, 31, 29)]).refineToLength(1.5).getMesh(), { vertProperties: p, triVerts: x } = g;
  let obj = '';
  for (let i = 0; i < p.length; i += 3) obj += `v ${p[i]} ${p[i + 1]} ${p[i + 2]}\n`;
  for (let i = 0; i < x.length; i += 3) obj += `f ${x[i]! + 1} ${x[i + 1]! + 1} ${x[i + 2]! + 1}\n`;
  bytes = new TextEncoder().encode(obj).buffer as ArrayBuffer;
}, 120_000);
/** Dots up and down round the upper half, where the line turns sharply at each. */
const ZIGZAG = [0, 1, 2, 3, 4, 5].map((i): Vec3 => [10 * Math.cos((i * Math.PI) / 3), 10 * Math.sin((i * Math.PI) / 3), i % 2 ? 42 : 52]);
/** Dots in a gentle wave above the groove, as drawn with Follow grooves on. */
const WAVY = [0, 1, 2, 3, 4, 5].map((i): Vec3 => [10 * Math.cos((i * Math.PI) / 3), 10 * Math.sin((i * Math.PI) / 3), 46 + 3 * Math.sin((2 * i * Math.PI) / 3)]);
async function cut(dots: Vec3[], groove: boolean, corners: boolean): Promise<string> {
  await api.open('post.obj', bytes.slice(0));
  api.settle(1, 0);
  await api.check();
  const r = await api.seamCut('0', dots, groove, corners), h = createHash('sha256');
  for (const p of r.parts!) h.update(JSON.stringify([p.volumeMm3, p.min, p.max])).update(Buffer.from(p.picture.positions.slice().buffer));
  return `${r.parts!.length} parts, ${r.floorMm2.toFixed(4)} mm², ${h.digest('hex').slice(0, 16)}`;
}

it('makes a drawn cut kept before corners stayed again exactly as it was', async () => {
  expect(await cut(ZIGZAG, false, false)).toBe('2 parts, 213.6841 mm², cb994bebcb82dc41');
  expect(await cut(WAVY, true, false)).toBe('2 parts, 189.4808 mm², 2371ab58f85c7a38');
}, 120_000);

it('cuts a new one with its corners kept, which is another cut, and the same again after its project is saved and read', async () => {
  const step: SeamStep = { part: '0', seam: { dots: ZIGZAG, groove: false }, cleanup: DRAWN_CLEANUP }, first = await cut(ZIGZAG, false, true);
  const read = readRecipe(JSON.parse(JSON.stringify({ version: 1, tallMm: 60, turns: 0, cuts: [step], names: {} })))!.cuts[0] as SeamStep;
  expect(await cut(read.seam.dots, read.seam.groove, read.cleanup !== undefined)).toBe(first);
  expect(await cut(ZIGZAG, false, true)).not.toBe(await cut(ZIGZAG, false, false));
}, 120_000);
