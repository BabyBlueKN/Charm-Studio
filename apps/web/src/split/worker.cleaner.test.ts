/**
 * A cap on a ball, split off by the model worker's own code, run here. From cleanup 36 a planned part with a flat back that leaves much of what shows on the wrong side is
 * also cut along its other ways (`splitterDefaults.pullCleaner`). The first way is spoiled here: its cut has a tongue down the ball below the cap. A split kept before stays as it was.
 */
import { beforeEach, expect, it, vi } from 'vitest';
import { connect, loadEngine, packChoice, type Vec3 } from '@charm-studio/mesh';
import { CLEANUP, cleanAsk, type MayWait, type ObjectStep } from './recipe';
import type { ModelWorkerApi } from './worker';

let api!: ModelWorkerApi;
vi.mock('comlink', () => ({ expose: (a: ModelWorkerApi) => { api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
const ways = vi.hoisted(() => ({ others: 'clean' as 'clean' | 'spoiled' | 'leaned', asked: [] as (readonly number[] | 'first' | 'strip' | 'leaned')[] }));
vi.mock('@charm-studio/mesh', async (load) => {
  const real = await load<typeof import('@charm-studio/mesh')>();
  return { ...real, cutPull: (...a: Parameters<typeof real.cutPull>) => {
    const [engine, mesh, on, { notWays, along, ...sizes }, ...more] = a, { positions: p, indices: x } = mesh;
    ways.asked.push(along ? 'leaned' : notWays ?? (sizes.strip ? 'strip' : 'first'));
    // A tongue down the ball, a little narrower along the next ways where leaning one of them is to help.
    const at = (t: number, k: number): number => [0, 1, 2].reduce((sum, c) => sum + p[3 * x[3 * t + c]! + k]! / 3, 0), low = (t: number): boolean => at(t, 2) > 10.5 && at(t, 0) > 0 && Math.abs(at(t, 1)) < (notWays && ways.others === 'leaned' ? 1.5 : 2);
    const r = real.cutPull(engine, mesh, (notWays && ways.others === 'clean') || (along && ways.others === 'leaned') ? on : on.map((v, t) => Number(v || low(t))), sizes, ...more);
    // Each is one way further on than the last.
    return { ...r, at: notWays?.length ?? 0, flat: true as const };
  } };
});
await import('./worker');
/** Between the lower end of the cap and that of the spoiled cut, mm. */
const EDGE = 11;
/** What was asked for, each once: this cut is made along two lines. */
const asked = (): typeof ways.asked => ways.asked.filter((a, i) => ways.asked.findIndex((b) => String(a) === String(b)) === i);
beforeEach(() => { ways.asked = []; });

async function split(cleanup: number, mayWait: MayWait = false): Promise<number> {
  const { Manifold } = await loadEngine(), g = Manifold.sphere(20, 96).add(Manifold.sphere(21.5, 96).trimByPlane([0, 0, 1], 12)).refineToLength(1).getMesh();
  const c = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }), { positions: p, indices: x } = c, lines: string[] = [];
  for (let i = 0; i < p.length; i += 3) lines.push(`v ${p[i]} ${p[i + 1]} ${p[i + 2]}`);
  for (let i = 0; i < x.length; i += 3) lines.push(`f ${x[i]! + 1} ${x[i + 1]! + 1} ${x[i + 2]! + 1}`);
  const on = Uint8Array.from({ length: x.length / 3 }, (_, t) => { const m = [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as Vec3; return Number(m[2] > 12 && Math.hypot(...m) > 20.05); });
  await api.open('ball.obj', new TextEncoder().encode(lines.join('\n')).buffer as ArrayBuffer);
  api.settle(1, 0);
  await api.check();
  const object = packChoice({ ...c, source: Int32Array.from({ length: x.length / 3 }, (_, t) => t) }, on), step: ObjectStep = { part: '0', object, fill: true, connector: { kind: 'auto', gapMm: 0.15 }, cleanup };
  const { parts } = await api.cutOut('0', object, null, undefined, cleanAsk(step), false, undefined, 0, mayWait);
  expect(parts).toHaveLength(2);
  return parts.find((q) => q.chosen)!.min[2];
}

it('takes the next way where the one with the flat back leaves much on the wrong side, and not for a split kept before', async () => {
  ways.others = 'clean';
  expect(await split(35)).toBeLessThan(EDGE);
  expect(asked()).toEqual(['first']);
  ways.asked = [];
  expect(await split(CLEANUP)).toBeGreaterThan(EDGE);
  expect(asked()).toEqual(['first', 'strip', [0], [0, 1], 'leaned']);
}, 300_000);

it('leans the best way where none of them is clean', async () => {
  ways.others = 'leaned';
  expect(await split(CLEANUP)).toBeGreaterThan(EDGE);
  expect(asked()).toEqual(['first', 'strip', [0], [0, 1], 'leaned']);
}, 300_000);

it('cuts along the edge of the part when no way is clearly cleaner, and not while it may wait for other parts, or for a split kept before', async () => {
  ways.others = 'spoiled';
  expect(await split(CLEANUP)).toBeGreaterThan(EDGE);
  expect(asked()).toEqual(['first', 'strip', [0], [0, 1]]);
  await expect(split(CLEANUP, 'along')).rejects.toThrow('It waits');
  expect(await split(35)).toBeLessThan(EDGE);
}, 300_000);
