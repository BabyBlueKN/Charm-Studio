/**
 * A band that goes half round a ball, split off by the model worker's own code, run here. From cleanup 36 a part with a flat back that leaves much skin on the wrong side
 * is cut a second time as a long narrow one, and keeps that cut where it leaves clearly less there (`splitterDefaults.pullStrip`). One kept before is made as it was.
 */
import { expect, it, vi } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { connect, loadEngine, packChoice, wrongSkin, type Vec3 } from '@charm-studio/mesh';
import { CLEANUP, cleanAsk, type ObjectStep } from './recipe';
import type { ModelWorkerApi } from './worker';

let api!: ModelWorkerApi;
vi.mock('comlink', () => ({ expose: (a: ModelWorkerApi) => { api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
const cuts = vi.hoisted(() => ({ list: [] as { strip: boolean; wrongMm2: number }[] }));
vi.mock('@charm-studio/mesh', async (load) => {
  const real = await load<typeof import('@charm-studio/mesh')>();
  return { ...real, cutPull: (...a: Parameters<typeof real.cutPull>) => { const r = real.cutPull(...a), m = a[1] as Parameters<typeof wrongSkin>[0]; cuts.list.push({ strip: !!a[3].strip, wrongMm2: real.wrongSkin(m, a[2], r.parts, null, r.along, true) }); return r; } };
});
await import('./worker');

async function split(thing: (c: Vec3) => boolean, shape: 'band' | 'cap', cleanup: number) {
  const { Manifold } = await loadEngine(), add = shape === 'band' ? Manifold.cylinder(6, 20, 20, 128, true).rotate([90, 0, 0]).translate([0, 0, 1.5]) : Manifold.sphere(21.5, 96).trimByPlane([0, 0, 1], 12);
  const g = Manifold.sphere(20, 96).add(add).refineToLength(1).getMesh(), c = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }), { positions: p, indices: x } = c, lines: string[] = [];
  for (let i = 0; i < p.length; i += 3) lines.push(`v ${p[i]} ${p[i + 1]} ${p[i + 2]}`);
  for (let i = 0; i < x.length; i += 3) lines.push(`f ${x[i]! + 1} ${x[i + 1]! + 1} ${x[i + 2]! + 1}`);
  const on = Uint8Array.from({ length: x.length / 3 }, (_, t) => { const m = [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as Vec3; return Number(thing(m) && Math.hypot(...m) > 20.05); });
  await api.open('ball.obj', new TextEncoder().encode(lines.join('\n')).buffer as ArrayBuffer);
  api.settle(1, 0);
  await api.check();
  cuts.list = [];
  const object = packChoice({ ...c, source: Int32Array.from({ length: x.length / 3 }, (_, t) => t) }, on), step: ObjectStep = { part: '0', object, fill: true, connector: { kind: 'auto', gapMm: 0.15 }, cleanup };
  return api.cutOut('0', object, null, undefined, cleanAsk(step), false);
}
const volumes = (r: Awaited<ReturnType<typeof split>>): number[] => r.parts.map((p) => p.volumeMm3);

it('cuts a band the second way, which leaves clearly less skin on the wrong side, and one kept before as it was', async () => {
  const top = (c: Vec3): boolean => c[2] > 0, before = await split(top, 'band', 35), [was] = cuts.list;
  expect(cuts.list).toEqual([{ strip: false, wrongMm2: was!.wrongMm2 }]);
  const now = await split(top, 'band', CLEANUP), { leastMm2, share } = splitterDefaults.pullStrip;
  const [usual] = cuts.list;
  expect(cuts.list.map((c) => c.strip)).toEqual([false, true]);
  // With its flat face level the usual cut is better than it was, and still not as good.
  expect(usual!.wrongMm2).toBeLessThan(was!.wrongMm2);
  expect(usual!.wrongMm2).toBeGreaterThan(leastMm2);
  expect(cuts.list[1]!.wrongMm2).toBeLessThan(share * usual!.wrongMm2);
  expect(now.parts).toHaveLength(2);
  expect(volumes(now)).not.toEqual(volumes(before));
  expect(now.parts[0]!.clean).toMatchObject({ connectors: [], why: 'apart' });
}, 300_000);

it('leaves a round part as it was: its joint is no long narrow one', async () => {
  const top = (c: Vec3): boolean => c[2] > 12, before = await split(top, 'cap', 35), now = await split(top, 'cap', 36);
  expect(cuts.list.some((c) => c.strip)).toBe(false);
  expect(volumes(now)).toEqual(volumes(before));
}, 300_000);
