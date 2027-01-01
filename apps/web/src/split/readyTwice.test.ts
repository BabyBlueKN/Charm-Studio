/** Prepare in two presses, by the app's own worker: the second one starts from the numbers that the model had before the first lent any (`numbersBack`), so that a plan finds the skin where it lies. */
import { beforeAll, expect, it, vi } from 'vitest';
import { connect, likeOf, numbersBack, stretches, type MadeReady, type Vec3 } from '@charm-studio/mesh';
import { sphere } from '../../../../packages/mesh/test/shapes';
import { guardOf } from './keptDesk';
import type { MakeAsk } from './readyJob';
import { readySizes } from './readyWords';
import type { ModelWorkerApi } from './worker';

const run = vi.hoisted(() => ({ api: null as unknown, made: [] as MadeReady[] }));
vi.mock('comlink', () => ({ expose: (jobs: unknown) => { run.api = jobs; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v, /* The worker beside it that makes a model ready runs here too. */ wrap: () => ({ make: async (ask: MakeAsk) => { const r = await (await import('./readyJob')).makeJob(ask); run.made.push(r); return r; } }) }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
vi.mock('../state/app', () => ({ toast: () => undefined }));
vi.stubGlobal('window', globalThis);
vi.stubGlobal('Worker', class { terminate(): void { /* it does not run apart */ } });
await import('./worker');
const api = run.api as ModelWorkerApi, { numbers, ...before } = readySizes(), few = { simplifyFrom: 1000 };

beforeAll(async () => {
  // A ball, red above and blue below, with specks of the other color on both.
  const { positions: p, indices: x } = connect(sphere(20, 64)), points: string[] = [], faces: string[] = [];
  for (let t = 0; t < x.length / 3; t++) {
    const q = [0, 1, 2].map((k) => [0, 1, 2].map((a) => p[3 * x[3 * t + k]! + a]!) as Vec3), [a, b, c] = [0, 1, 2].map((k) => (q[0]![k]! + q[1]![k]! + q[2]![k]!) / 3) as Vec3, rgb = c > 0 !== Math.sin(2.3 * a) * Math.sin(2.1 * b) * Math.sin(1.9 * c) > 0.55 ? [200, 30, 40] : [30, 60, 190];
    for (const v of q) points.push(`v ${v.join(' ')} ${rgb.map((k) => k / 255).join(' ')}`);
    faces.push(`f ${3 * t + 1} ${3 * t + 2} ${3 * t + 3}`);
  }
  await api.open('ball.obj', new TextEncoder().encode([...points, ...faces].join('\n')).buffer as ArrayBuffer);
  api.settle(1, 0);
  await api.check();
}, 60_000);

let own: number[] = [];
/** Both presses, and the numbers in the end as `carryChoice` reads them: each made triangle with the one that its color comes from. */
async function presses(sizes: typeof before, protect: boolean): Promise<{ first: Int32Array; faces: Uint32Array; from: Int32Array; held: Uint8Array }> {
  run.made.length = 0;
  const ask = { sizes: { ...sizes, ...few }, done: undefined as never }, one = (await api.makeReady('0', { jobs: ['colours'], ...ask }))!.part!, { mesh, lent } = run.made[0]!;
  // Some of what got a number of its own is protected between the two: the same places with the old numbers.
  if (lent) own = stretches(mesh!.source.map((s) => (s < -1 && lent.has(likeOf(s)) && lent.get(likeOf(s)) !== likeOf(s) ? 1 : 0))).slice(0, 20);
  const faces = protect ? own : [];
  expect(faces.length > 0).toBe(protect);
  expect((await api.makeReady(one.key, { jobs: ['simplify'], ...ask, ...(protect && { protect: { faces } }) }))!.part).not.toBeNull();
  const two = run.made[1]!;
  expect(two.mesh!.source.length).toBeLessThan(mesh!.source.length);
  const guard = guardOf(mesh!, { faces });
  expect(guard?.heldBy(two.mesh!) ?? false).toBe(protect);
  expect(!!lent?.size).toBe('numbers' in sizes);
  return { first: mesh!.source, faces: two.mesh!.indices, from: numbersBack(two.mesh!, two.lent ?? new Map<number, number>()).source, held: guard?.faces(two.mesh!) ?? new Uint8Array(two.mesh!.source.length) };
}
it.each([['colors, then fewer triangles', false], ['the same with a place protected between the two', true]])('%s: each triangle still tells where its color comes from', async (_, protect) => {
  expect(numbers).toBe(1);
  const now = await presses(readySizes(), protect), old = await presses(before, protect);
  expect(now.first).not.toEqual(old.first);
  expect(now.faces).toEqual(old.faces);
  // Skin made anew beside a protected place can have the number of that, and asks where it does.
  const other = [...now.from].flatMap((s, t) => (s === old.from[t] ? [] : [t]));
  expect(other.filter((t) => now.held[t])).toEqual([]);
  expect(other.length).toBeLessThanOrEqual(now.held.filter(Boolean).length);
}, 200_000);
