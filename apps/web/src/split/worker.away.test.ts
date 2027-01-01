/**
 * A cap on a post under a roof with posts on one side, split off by the model worker's own code, run here. Its joint opens, the roof is in the way further up, and it gets out to the
 * open side. Whether it does is asked by the check alone: the cuts choose their ways without that, so that a kept split comes out as it was. The check itself: packages/mesh/test/partsCheck.test.ts.
 */
import { expect, it, vi } from 'vitest';
import { connect, loadEngine, packChoice, type PartsCheckSizes, type Vec3 } from '@charm-studio/mesh';
import { CLEANUP, cleanAsk, type ObjectStep } from './recipe';
import type { ModelWorkerApi } from './worker';

let api!: ModelWorkerApi;
vi.mock('comlink', () => ({ expose: (a: ModelWorkerApi) => { api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
const asked = vi.hoisted(() => ({ check: [] as PartsCheckSizes[], cut: [] as (PartsCheckSizes | undefined)[], away: false }));
vi.mock('@charm-studio/mesh', async (load) => {
  const real = await load<typeof import('@charm-studio/mesh')>();
  return {
    ...real,
    cutPull: (...a: Parameters<typeof real.cutPull>) => { asked.cut.push(a[3].comesOff); return real.cutPull(...a); },
    *checkParts(...a: Parameters<typeof real.checkParts>) {
      asked.check.push(a[2]);
      const found = yield* real.checkParts(...a);
      return asked.away ? [{ kind: 'stuck' as const, part: 1, on: 0, other: 0, away: true as const, mm: 1, areaMm2: 1, face: { positions: new Float32Array(9), indices: Uint32Array.of(0, 1, 2) }, centre: [0, 0, 0] as Vec3, look: [0, 0, 1] as Vec3 }] : found;
    },
  };
});
await import('./worker');

/** The cap split off. */
async function split() {
  const { Manifold } = await loadEngine(), flat = (r: number, low: number, high: number) => Manifold.cylinder(high - low, r, r, 64).translate([0, 0, low]);
  let solid = flat(10, -15, 12).add(flat(20, -18, -14)).add(flat(20, 20, 24));
  for (let i = 0; i < 3; i++) solid = solid.add(Manifold.cylinder(36, 2, 2, 16).translate([17, 0, -15]).rotate([0, 0, (360 * i) / 8]));
  const g = solid.refineToLength(1.5).getMesh(), c = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }), { positions: p, indices: x } = c, lines: string[] = [];
  for (let i = 0; i < p.length; i += 3) lines.push(`v ${p[i]} ${p[i + 1]} ${p[i + 2]}`);
  for (let i = 0; i < x.length; i += 3) lines.push(`f ${x[i]! + 1} ${x[i + 1]! + 1} ${x[i + 2]! + 1}`);
  await api.open('roof.obj', new TextEncoder().encode(lines.join('\n')).buffer as ArrayBuffer);
  api.settle(1, 0);
  await api.check();
  const on = Uint8Array.from({ length: x.length / 3 }, (_, t) => { const [a, b, z] = [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as Vec3; return Number(z > 0 && z < 15 && Math.hypot(a, b) < 10.5); });
  const object = packChoice({ ...c, source: Int32Array.from({ length: x.length / 3 }, (_, t) => t) }, on), step: ObjectStep = { part: '0', object, fill: true, connector: { kind: 'auto', gapMm: 0.15 }, cleanup: CLEANUP };
  const { parts } = await api.cutOut('0', object, null, undefined, cleanAsk(step), false);
  expect(parts).toHaveLength(2);
  return parts.map((q) => ({ key: q.key, ways: q.chosen ? [q.out!] : [] }));
}

it('asks whether a part also gets past the others, and only in the check: under a roof with one side open it does', async () => {
  const parts = await split(), before = asked.check.length;
  expect((await api.checkParts(parts, false))!.filter((f) => f.kind === 'stuck')).toEqual([]);
  expect(asked.check.slice(before).map((z) => !!z.leaves)).toEqual([true]);
  expect(asked.cut.length).toBeGreaterThan(0);
  expect(asked.cut.some((z) => z?.leaves)).toBe(false);
  // And what it finds of that is told.
  asked.away = true;
  expect(await api.checkParts(parts, false)).toMatchObject([{ kind: 'stuck', part: parts[1]!.key, other: parts[0]!.key, away: true }]);
}, 120_000);
