/** Free what touches in the model's worker: places that were protected with a brush stay as they are. The work itself is in `free.test.ts`. */
import { beforeEach, expect, it, vi } from 'vitest';
import type { TriMesh } from '@charm-studio/mesh';
import { box } from '../../../../packages/mesh/test/shapes';

const made = vi.hoisted(() => ({ it: null as unknown }));
vi.mock('comlink', () => ({ transfer: <T>(v: T) => v, proxy: <T>(v: T) => v, wrap: () => ({ free: async () => made.it }) }));
vi.stubGlobal('Worker', class { terminate(): void { /* it does not run apart */ } });
import { freeDesk } from './freeDesk';
import { KeptDesk } from './keptDesk';
import { freeSizes } from './recipe';

type Mesh = TriMesh & { source: Int32Array };
const block = box(40, 40, 10), mesh: Mesh = { ...block, source: Int32Array.from({ length: block.indices.length / 3 }, (_, i) => i) };
const step = { things: [{ name: 'Arm', object: 'x', joined: 'y' }], sizes: freeSizes(0.4) };
let kept: KeptDesk;
const desk = () => freeDesk({ part: () => mesh, dataOf: () => ({}) as never, buffersOf: () => [], colours: async () => null, against: (from, to) => (kept.holds(from, to) ? null : 'protected'), keep: () => undefined });
beforeEach(() => {
  kept = new KeptDesk(() => 1);
  // Only the highest points move.
  const top = Math.max(...Array.from(mesh.positions).filter((_, i) => i % 3 === 2));
  made.it = { mesh: { ...mesh, positions: mesh.positions.map((v, i) => (i % 3 === 2 && v === top ? v + 0.4 : v)) }, health: { ready: true, issues: [] }, results: [null], slits: [null] };
});
const facing = (up: number): number[] => Array.from(mesh.source, (t) => Number([0, 1, 2].every((k) => { const zs = Array.from(mesh.positions).filter((_, i) => i % 3 === 2); return mesh.positions[3 * mesh.indices[3 * t + k]! + 2] === (up > 0 ? Math.max(...zs) : Math.min(...zs)); })));

it('is refused, with the reason, when a protected place would move', async () => {
  kept.set(mesh, facing(1));
  expect(await desk().freeTry('0', step as never)).toMatchObject({ results: ['protected'], part: null });
});
it('goes on beside protected places that stay, and without any', async () => {
  expect(await desk().freeTry('0', step as never)).toMatchObject({ results: [null], part: {} });
  kept.set(mesh, facing(-1));
  expect(await desk().freeTry('0', step as never)).toMatchObject({ results: [null], part: {} });
});
it('kept, it tells how many places of an older fault can be shown', async () => {
  made.it = { ...(made.it as object), health: { ready: true, shells: 1, issues: [{ kind: 'self-intersecting', count: 3, at: [[0, 0, 0], [1, 0, 0]] }] } };
  expect((await desk().free('0', step as never))!.health.issues).toEqual([{ kind: 'self-intersecting', count: 3, shown: 2 }]);
});
