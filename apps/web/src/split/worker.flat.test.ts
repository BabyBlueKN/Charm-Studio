/**
 * A flower on a head, split off by the model worker's own code, run here. From cleanup 19 it has a flat back in a shallow seat. A split kept
 * before is made again exactly as it was: what it gave then (main at 94f27571) is told by a number made of every point of its parts.
 */
import { createHash } from 'node:crypto';
import { beforeAll, expect, it, vi } from 'vitest';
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

it('gives a new flower a flat back in a shallow seat, on which it prints with next to no support', async () => {
  expect(CLEANUP).toBeGreaterThanOrEqual(19);
  const { clean } = (await split(CLEANUP)).flower, [back] = clean!.connectors;
  expect(clean!.connectors).toHaveLength(1);
  expect(back).toMatchObject({ kind: 'seat', flat: 'seat' });
  expect(back!.depthMm).toBeLessThan(1);
  expect(back!.areaMm2).toBeGreaterThan(30);
  expect(clean!.supportMm3).toBeLessThan(4);
}, 120_000);

it('cuts a flower kept with cleanup 18 as it was', async () => {
  expect((await split(18)).told).toBe('plug/ 12b0a7dab971075e');
}, 120_000);
