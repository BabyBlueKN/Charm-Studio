/** What a hem takes along that its plan does not show: only when it does not come straight off, and only near the foot. */
import { beforeAll, expect, it } from 'vitest';
import { splitterDefaults as D } from '@charm-studio/defaults';
import { loadEngine } from '../src/index';
import type { TriMesh } from '../src/types';
import { undersideWith } from '../src/underside';

const pull = { ...D.pull, pegGapMm: 0.15 }, sizes = D.shapeParts.under;
let bell: TriMesh, hem: Uint8Array;
const mid = (m: TriMesh, t: number, k: number): number => [0, 1, 2].reduce((s, c) => s + m.positions[3 * m.indices[3 * t + c]! + k]! / 3, 0);
beforeAll(async () => {
  // A skirt, hollow from below, that stands out over the hem under it; of the hem only its outside was chosen, not its edges.
  const { Manifold: Solid } = await loadEngine(), q = Solid.cylinder(52, 42, 12, 96).translate([0, 0, 8]).add(Solid.cylinder(9, 36, 36, 96)).subtract(Solid.cylinder(40, 33, 6, 96).translate([0, 0, -0.01])).refineToLength(2).getMesh();
  bell = { positions: Float32Array.from(q.vertProperties), indices: q.triVerts };
  hem = Uint8Array.from({ length: bell.indices.length / 3 }, (_, t) => { const [x, y, z] = [0, 1, 2].map((k) => mid(bell, t, k)) as [number, number, number]; return Number(z > 3 && z < 5.5 && Math.hypot(x, y) > 35.5); });
}, 60_000);

it('says how much of the underside comes with a hem that is held on both sides', () => {
  expect(undersideWith(bell, hem, pull, D.unseen, sizes)).toBeGreaterThan(500);
});
it('says nothing of a part higher up, nor of one that comes straight off', () => {
  const up = { positions: bell.positions, indices: bell.indices }, high = Uint8Array.from(hem, (_, t) => Number(mid(up, t, 2) > 45 && mid(up, t, 2) < 50 && Math.hypot(mid(up, t, 0), mid(up, t, 1)) > 18));
  expect(high.includes(1)).toBe(true);
  expect(undersideWith(up, high, pull, D.unseen, sizes)).toBe(0);
  const patch = Uint8Array.from(hem, (on, t) => Number(on && mid(bell, t, 0) > 30));
  expect(patch.includes(1)).toBe(true);
  expect(undersideWith(bell, patch, pull, D.unseen, sizes)).toBe(0);
});
