/** A large piece that hung on the body by the part being cut alone stays on that part, and is never handed over without a word. */
import { beforeAll, expect, it, vi } from 'vitest';
import { loadEngine, MeshError, neighboursOf, packChoice, volume, type TriMesh } from '@charm-studio/mesh';
import { splitterDefaults } from '@charm-studio/defaults';
import { cleanAsk, planTries } from './recipe';
import type { ModelWorkerApi } from './worker';

let api!: ModelWorkerApi;
vi.mock('comlink', () => ({ expose: (a: ModelWorkerApi) => { api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
// Nothing comes straight off, so that the cut along the edge is made: that one tells nobody of loose pieces.
vi.mock('@charm-studio/mesh', async (load) => ({ ...(await load<typeof import('@charm-studio/mesh')>()), cutPull: () => { throw new MeshError('cut-failed', 'not here'); } }));
const { withLoose } = await import('./worker');

/** A body with a head on a neck; the neck, all round, is what is chosen. */
let whole: TriMesh, on: Uint8Array;
const open = async (r: number): Promise<void> => {
  const { Manifold: Solid } = await loadEngine(), q = Solid.union([Solid.cylinder(30, 15, 15, 48), Solid.cylinder(12, 6, 6, 48).translate([0, 0, 28]), Solid.sphere(r, 48).translate([0, 0, 37 + r])]).refineToLength(1.5).getMesh();
  whole = { positions: Float32Array.from(q.vertProperties), indices: q.triVerts };
  const z = (t: number): number => [0, 1, 2].reduce((s, k) => s + whole.positions[3 * whole.indices[3 * t + k]! + 2]! / 3, 0);
  on = Uint8Array.from({ length: whole.indices.length / 3 }, (_, t) => Number(z(t) > 30.01 && z(t) < 38));
  const lines = [...Array.from({ length: whole.positions.length / 3 }, (_, i) => `v ${whole.positions[3 * i]} ${whole.positions[3 * i + 1]} ${whole.positions[3 * i + 2]}`), ...Array.from({ length: on.length }, (_, t) => `f ${[0, 1, 2].map((k) => whole.indices[3 * t + k]! + 1).join(' ')}`)];
  await api.open('body.obj', new TextEncoder().encode(lines.join('\n')).buffer as ArrayBuffer);
  api.settle(1, 0);
  await api.check();
};
beforeAll(() => open(6.5), 120_000);

it('takes the skin of the loose piece along, and none of the body', () => {
  const near = neighboursOf(whole.indices, whole.positions.length / 3), z = (t: number): number => whole.positions[3 * whole.indices[3 * t]! + 2]!, pick = (yes: (t: number) => boolean): TriMesh => ({ positions: whole.positions.slice(), indices: Uint32Array.from(on, (_, t) => t).filter(yes) });
  const list = (yes: (t: number) => boolean): TriMesh => { const own = [...pick(yes).indices], positions = Float32Array.from(own.flatMap((t) => [0, 1, 2].flatMap((k) => [...whole.positions.slice(3 * whole.indices[3 * t + k]!, 3 * whole.indices[3 * t + k]! + 3)]))); return { positions, indices: Uint32Array.from({ length: 3 * own.length }, (_, i) => i) }; };
  const more = withLoose(whole, on, near, [list((t) => !on[t] && z(t) > 36)])!;
  more.forEach((yes, t) => { if (!yes !== (!on[t] && z(t) < 36)) throw new Error(`triangle ${t} at ${z(t)}`); });
  expect(withLoose(whole, on, near, [])).toBeNull();
});
const cut = (cleanup?: number) => { const ask = planTries('0', packChoice({ ...whole, source: Int32Array.from(on, (_, t) => t) }, on), 'none', 0.15)[0]!; return api.cutOut('0', ask.object, null, undefined, { ...cleanAsk(ask)!, ...(cleanup && { cleanup }) }, false); };
const large = (r: Awaited<ReturnType<typeof cut>>, chosen: boolean): number[] => r.parts.filter((p) => p.chosen === chosen && p.volumeMm3 >= splitterDefaults.strayPiece.leastMm3).map((p) => p.volumeMm3);
it('cuts the head off with the neck, and as before for a step kept from an older version', async () => {
  const old = await cut(18), now = await cut();
  expect(large(old, false)).toHaveLength(2);
  expect(large(now, false)).toHaveLength(1);
  expect(large(now, true)).toHaveLength(1);
  // Nothing is lost: head and neck are one solid now.
  expect(large(now, true)[0]!).toBeGreaterThan(0.98 * (large(old, true)[0]! + Math.min(...large(old, false))));
  expect(now.parts.reduce((s, p) => s + p.volumeMm3, 0) / volume(whole)).toBeCloseTo(1, 1);
}, 120_000);
it('leaves a piece much larger than the part as one of its own, for the plan to name', async () => {
  await open(10);
  const now = await cut();
  expect(large(now, false)).toHaveLength(2);
}, 120_000);
