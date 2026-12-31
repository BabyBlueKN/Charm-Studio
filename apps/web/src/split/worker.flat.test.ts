/**
 * A flower on a head, split off by the model worker's own code, run here. From cleanup 27 it has a flat back in a shallow seat, from 35 a raised one, from 36 with even walls. A split kept
 * before is made again exactly as it was: what it gave then (main at 94f27571) is told by a number made of every point of its parts.
 */
import { createHash } from 'node:crypto';
import { beforeAll, expect, it, vi } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { connect, loadEngine, packChoice } from '@charm-studio/mesh';
import { CLEANUP, cleanAsk, type ObjectStep } from './recipe';
import type { ModelWorkerApi, ObjectCutData } from './worker';

let api!: ModelWorkerApi;
vi.mock('comlink', () => ({ expose: (a: ModelWorkerApi) => { api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
await import('./worker');

const HEAD = 20;
let bytes!: ArrayBuffer, object!: string;
beforeAll(async () => {
  const { Manifold } = await loadEngine(), petals = Array.from({ length: 5 }, (_, i) => Manifold.sphere(1.7, 24).translate([2.8 * Math.cos((2 * Math.PI * i) / 5), 2.8 * Math.sin((2 * Math.PI * i) / 5), HEAD + 1.4]));
  const g = Manifold.union([Manifold.sphere(HEAD, 64), ...petals, Manifold.sphere(1.9, 24).translate([0, 0, HEAD + 1.4])]).getMesh(), c = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) });
  const mesh = { ...c, source: Int32Array.from({ length: c.indices.length / 3 }, (_, t) => t) }, { positions: p, indices: x } = mesh, lines: string[] = [];
  for (let i = 0; i < p.length; i += 3) lines.push(`v ${p[i]} ${p[i + 1]} ${p[i + 2]}`);
  for (let i = 0; i < x.length; i += 3) lines.push(`f ${x[i]! + 1} ${x[i + 1]! + 1} ${x[i + 2]! + 1}`);
  bytes = new TextEncoder().encode(lines.join('\n')).buffer as ArrayBuffer;
  object = packChoice(mesh, Uint8Array.from(mesh.source, (t) => Number(Math.hypot(...[0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3)) > HEAD + 0.02)));
}, 60_000);

async function split(cleanup: number): Promise<{ flower: ObjectCutData['parts'][number]; told: string }> {
  await api.open('head.obj', bytes.slice(0));
  api.settle(1, 0);
  await api.check();
  const step: ObjectStep = { part: '0', object, fill: true, connector: { kind: 'auto', gapMm: 0.15 }, cleanup }, { parts } = await api.cutOut('0', object, null, undefined, cleanAsk(step), false), h = createHash('sha256');
  for (const p of parts) h.update(JSON.stringify([p.volumeMm3, p.min, p.max, p.chosen, p.clean])).update(Buffer.from(p.picture.positions.slice().buffer));
  expect(parts).toHaveLength(2);
  return { flower: parts.find((p) => p.chosen)!, told: `${parts.map((p) => p.clean?.connectors.map((c) => c.kind).join()).join('/')} ${h.digest('hex').slice(0, 16)}` };
}

it.each([['from cleanup 35 raised, and glued on flat', CLEANUP, 'glue'], ['before that in a shallow seat', 31, 'seat'], ['with 33 in a shallow seat too', 33, 'seat']] as const)('gives a flower a flat back, on which it prints with next to no support: %s', async (_, cleanup, flat) => {
  expect(CLEANUP).toBeGreaterThanOrEqual(35);
  const { clean } = (await split(cleanup)).flower, [back] = clean!.connectors;
  expect(clean!.connectors).toHaveLength(1);
  expect(back).toMatchObject({ kind: 'seat', flat });
  expect(back!.depthMm).toBeLessThan(1);
  expect(back!.areaMm2).toBeGreaterThan(20);
  expect(clean!.supportMm3).toBeLessThan(splitterDefaults.flatEnough.littleMm3);
}, 120_000);

it('cuts a flower kept with cleanup 18 as it was', async () => {
  expect((await split(18)).told).toBe('plug/ 50f47860f4418488');
}, 120_000);

it('cuts a flower kept with cleanup 35, before its walls were made even, as it was', async () => {
  expect((await split(35)).told).toBe('seat/ 72d6622a090c08e7');
}, 120_000);

it('gives a flower with a color of its own a flat back too, though its edge is found like that of an eye', async () => {
  const { Manifold } = await loadEngine(), petals = Array.from({ length: 5 }, (_, i) => Manifold.sphere(1.7, 24).translate([2.8 * Math.cos((2 * Math.PI * i) / 5), 2.8 * Math.sin((2 * Math.PI * i) / 5), 51.4]));
  const g = Manifold.union([Manifold.sphere(50, 96), ...petals, Manifold.sphere(1.9, 24).translate([0, 0, 51.4])]).refineToLength(1.2).getMesh(), p = g.vertProperties, x = g.triVerts, lines: string[] = [];
  const out = (v: number): boolean => Math.hypot(p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!) > 50.05;
  for (let i = 0; i < p.length; i += 3) lines.push(`v ${p[i]} ${p[i + 1]} ${p[i + 2]} ${out(i / 3) ? '0.9 0.1 0.1' : '0.2 0.3 0.8'}`);
  for (let i = 0; i < x.length; i += 3) lines.push(`f ${x[i]! + 1} ${x[i + 1]! + 1} ${x[i + 2]! + 1}`);
  await api.open('ball.obj', new TextEncoder().encode(lines.join('\n')).buffer as ArrayBuffer);
  api.settle(1, 0);
  await api.check();
  const c = connect({ positions: p, indices: x }), mesh = { ...c, source: Int32Array.from({ length: c.indices.length / 3 }, (_, t) => t) }, on = Uint8Array.from(mesh.source, (t) => Number([0, 1, 2].some((k) => { const v = 3 * c.indices[3 * t + k]!; return Math.hypot(c.positions[v]!, c.positions[v + 1]!, c.positions[v + 2]!) > 50.05; })));
  const chosen = packChoice(mesh, on), step: ObjectStep = { part: '0', object: chosen, fill: true, connector: { kind: 'auto', gapMm: 0.15 }, cleanup: CLEANUP }, { parts } = await api.cutOut('0', chosen, null, undefined, cleanAsk(step), false);
  expect(parts.find((q) => q.chosen)!.clean!.connectors).toMatchObject([{ kind: 'seat', flat: 'glue' }]);
}, 120_000);

it('is laid on its flat back, whatever way would leave fewer marks; a part that has lost that back is laid like any other', async () => {
  const { flower } = await split(CLEANUP), down = flower.clean!.down!, off = (d: readonly number[]): number => (Math.acos(Math.min(1, d[0]! * down[0] + d[1]! * down[1] + d[2]! * down[2])) * 180) / Math.PI;
  const [free] = api.ways([flower.key], false), [flat] = api.ways([flower.key], false, false, undefined, [down]), again = api.ways([flower.key], false)[0]!;
  expect(flat!.now).toEqual(free!.now);
  expect(off(flat!.best.down)).toBeLessThan(0.1);
  expect(flat!.best.contactMm2).toBeGreaterThan(20);
  expect(flat!.turned.size[2]).toBeCloseTo(flat!.best.heightMm, 1);
  expect(again).toBe(flat);
  // Nothing flat lies that way: the estimate decides.
  const side = [-down[1], down[2], down[0]] as [number, number, number], [other] = api.ways([flower.key], false, false, undefined, [side]);
  expect(other!.best).toEqual(free!.best);
}, 60_000);
