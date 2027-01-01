/**
 * What the list tells after a cut on a made-up doll whose colors have ragged edges: nothing where a part came off well with the usual settings,
 * and the place where a seam lies off the line that was asked for. The cuts are made by the model worker's own code, run here.
 */
import { beforeAll, expect, it, vi } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { cutCheck, cutPull, loadEngine, packChoice, type Vec3 } from '@charm-studio/mesh';
import { DOLL_PARTS, makeDoll, type Doll, type DollPart } from '../../../../packages/mesh/test/doll';
import { cutFindings, type ModelPart } from './model';
import { CLEANUP, cleanAsk, type ObjectStep } from './recipe';
import type { CutReport, ModelWorkerApi } from './worker';

let api!: ModelWorkerApi;
vi.mock('../state/app', () => ({ toast: vi.fn() }));
vi.mock('comlink', () => ({ expose: (a: ModelWorkerApi) => { api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
vi.mock('@charm-studio/mesh', async (load) => {
  const real = await load<typeof import('@charm-studio/mesh')>();
  return { ...real, cutCheck: vi.fn(real.cutCheck), cutPull: vi.fn(real.cutPull) };
});
await import('./worker');

let doll: Doll, bytes: ArrayBuffer;
beforeAll(async () => {
  doll = makeDoll(await loadEngine(), 'tall', { edgeMm: 1.2 });
  const { mesh: { positions: p, indices: x }, rgb } = doll, lines: string[] = [];
  x.forEach((c, i) => lines.push(`v ${p[3 * c]} ${p[3 * c + 1]} ${p[3 * c + 2]} ${[0, 1, 2].map((k) => rgb[3 * Math.floor(i / 3) + k]! / 255).join(' ')}`));
  for (let i = 1; i <= x.length; i += 3) lines.push(`f ${i} ${i + 1} ${i + 2}`);
  bytes = new TextEncoder().encode(lines.join('\n')).buffer as ArrayBuffer;
}, 300_000);

async function takenOff(name: DollPart) {
  await api.open('doll.obj', bytes.slice(0));
  api.settle(1, 0);
  await api.check();
  const object = packChoice(doll.mesh, Uint8Array.from(doll.truth, (t) => Number(t === DOLL_PARTS.indexOf(name))));
  vi.mocked(cutCheck).mockClear();
  const step: ObjectStep = { part: '0', object, fill: true, connector: { kind: 'auto', gapMm: 0.15 }, cleanup: CLEANUP };
  return api.cutOut('0', object, null, undefined, cleanAsk(step), false);
}
const words = (r: CutReport): string[] => {
  const parts = r.keys.map((key, i) => ({ key, number: i + 1, cutCheck: r }) as ModelPart);
  return cutFindings({ names: {}, now: { parts, cuts: [] } }).map((f) => f.message ?? '');
};

it.each(['eye left', 'sleeve left', 'arms', 'flower'] as const)('says nothing of the %s, which came off well', async (name) => {
  const { cutCheck: report } = await takenOff(name);
  expect(report!.max).toBeTruthy();
  expect(words(report!)).toEqual([]);
}, 300_000);

it('tells it when the line ran 0.6 mm further aside for a few millimeters', async () => {
  const r = await takenOff('sleeve left'), [before, parts, request, sizes] = vi.mocked(cutCheck).mock.calls[0]!, area = request.areas![0]!, at = r.cutCheck!.max!.centre;
  // The same cut, had the line run 0.6 mm aside for 6 mm: the skin that the line is on is moved along itself there.
  const { mesh, on } = area, moved = mesh.positions.slice();
  let way: Vec3 = [0, 0, 0];
  const middle = (t: number): Vec3 => [0, 1, 2].map((k) => (mesh.positions[3 * mesh.indices[3 * t]! + k]! + mesh.positions[3 * mesh.indices[3 * t + 1]! + k]! + mesh.positions[3 * mesh.indices[3 * t + 2]! + k]!) / 3) as Vec3;
  for (let t = 0; t < mesh.source.length; t++) { const c = middle(t), near = Math.hypot(...c.map((v, k) => v - at[k]!)); if (near < 3) way = way.map((v, k) => v + (on[t] ? 1 : -1) * (c[k]! - at[k]!)) as Vec3; }
  const long = Math.hypot(...way);
  for (let i = 0; i < moved.length; i += 3) if (Math.hypot(...at.map((v, k) => moved[i + k]! - v)) < 3) for (let k = 0; k < 3; k++) moved[i + k]! += (0.6 * way[k]!) / long;
  const report = { ...cutCheck(before, parts, { ...request, areas: [{ ...area, mesh: { ...mesh, positions: moved } }] }, sizes), keys: r.cutCheck!.keys, groups: r.cutCheck!.groups };
  expect(words(r.cutCheck!)).toEqual([]);
  expect(report.off!.lengthMm).toBeGreaterThan(splitterDefaults.cutCheck.runMm);
  expect(Math.hypot(...report.off!.centre.map((v, k) => v - at[k]!))).toBeLessThan(4);
  expect(words(report)[0]).toMatch(/^The cut strayed [\d.]+ mm from the line, over [3-9] mm of the seam on Part 2\.$/);
}, 300_000);

it('asks only once how a part comes off, for the try with a connector and the one without, and makes the same of it', async () => {
  const object = packChoice(doll.mesh, Uint8Array.from(doll.truth, (t) => Number(t === DOLL_PARTS.indexOf('sleeve left'))));
  const cut = (kind: 'auto' | 'none') => api.cutOut('0', object, null, undefined, cleanAsk({ part: '0', object, fill: true, connector: { kind, gapMm: 0.15 }, cleanup: CLEANUP }), false);
  const seen = ({ parts }: Awaited<ReturnType<typeof cut>>): unknown => parts.map(({ key, picture, chosen, volumeMm3, clean }) => ({ key, picture, chosen, volumeMm3, clean })), pulls = (): number => vi.mocked(cutPull).mock.calls.length;
  await takenOff('hair');
  vi.mocked(cutPull).mockClear();
  const alone = seen(await cut('none')), asked = pulls();
  expect(asked).toBeGreaterThan(0);
  await cut('auto');
  const both = pulls();
  expect(seen(await cut('none'))).toEqual(alone);
  expect(pulls()).toBe(both);
  // Once used it is gone: nothing large is kept for longer than it is of use.
  await cut('none');
  expect(pulls()).toBe(both + asked);
}, 300_000);
