/** What makes a cut faster must not change it: the same numbers as the plain way, and a choice without a way says so at once the second time. */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { connect, cutPull, loadEngine, MeshError, type Engine, type TriMesh, type Vec3 } from '../src';
import * as pull from '../src/pull';

vi.mock('../src/pull', async (original) => { const real = await original<typeof pull>(); return { ...real, planPulls: vi.fn(real.planPulls) }; });
const sizes = { ...splitterDefaults.pull, pegGapMm: splitterDefaults.pegs.gapMm };
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });

describe('how far each point of a grid is from the nearest 0', () => {
  /** Each point asks all the points before it, forth and back. */
  const plain = ([X, Y, Z]: Vec3, far: Float32Array): void => {
    for (const q of [1, -1]) for (let n = 0; n < far.length; n++) {
      const i = q > 0 ? n : far.length - 1 - n, h = i % X, j = Math.floor(i / X) % Y, k = Math.floor(i / (X * Y));
      if (!far[i]) continue;
      for (const c of [-1, 0]) for (const b of [-1, 0, 1]) for (const a of [-1, 0, 1]) {
        if (!(c < 0 || b < 0 || (b === 0 && a < 0))) continue;
        const [x, y, z] = [h + a * q, j + b * q, k + c * q];
        if (x < 0 || x >= X || y < 0 || y >= Y || z < 0 || z >= Z) continue;
        far[i] = Math.min(far[i]!, far[(z * Y + y) * X + x]! + Math.hypot(a, b, c));
      }
    }
  };
  it.each([[[1, 1, 1]], [[6, 1, 1]], [[1, 7, 3]], [[2, 2, 2]], [[31, 23, 1]], [[17, 14, 12]]] as [Vec3][])('is the same to the last digit on %j', (n) => {
    for (const share of [0, 0.01, 0.4]) {
      let seed = 7;
      const start = Float32Array.from({ length: n[0] * n[1] * n[2] }, () => ((seed = (seed * 48271) % 2147483647) / 2147483647 < share ? 0 : 1e6)), was = start.slice(), now = start.slice();
      plain(n, was);
      pull.farFrom(n, now);
      expect(now).toEqual(was);
    }
  });
});

describe('a choice that has no way', () => {
  const boxes = (list: readonly (readonly [Vec3, Vec3])[]): TriMesh => { const { Manifold: M } = engine, q = M.union(list.map(([a, b]) => M.cube([b[0] - a[0], b[1] - a[1], b[2] - a[2]]).translate(a))).refineToLength(1.5).getMesh(); return connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts }); };
  const pick = (m: TriMesh, yes: (c: Vec3) => boolean): Uint8Array => Uint8Array.from({ length: m.indices.length / 3 }, (_, t) => Number(yes([0, 1, 2].map((k) => [0, 1, 2].reduce((s, c) => s + m.positions[3 * m.indices[3 * t + c]! + k]! / 3, 0)) as Vec3)));
  const says = (run: () => unknown): string => { try { run(); } catch (e) { return (e as MeshError).code ?? String((e as Error).stack); } return 'cut'; }, planned = (): number => vi.mocked(pull.planPulls).mock.calls.length;
  it('is told so again without working the ways out once more, and only where all is the same', () => {
    // A slab between two others: taken out, the upper one hangs on nothing.
    const m = boxes([[[-15, -10, 0], [15, 10, 10]], [[-12, -8, 10], [12, 8, 16]], [[-15, -10, 16], [15, 10, 26]]]), middle = pick(m, ([x, y, z]) => z > 10.01 && z < 15.99 && Math.abs(x) < 12.5 && Math.abs(y) < 8.5), before = planned();
    const first = says(() => cutPull(engine, m, middle, sizes));
    expect(['falls-apart', 'held']).toContain(first);
    expect(planned()).toBe(before + 1);
    expect(says(() => cutPull(engine, { ...m, positions: m.positions.slice() }, middle.slice(), sizes))).toBe(first);
    expect(says(() => cutPull(engine, m, middle, sizes, undefined, false, new Set()))).toBe(first);
    expect(planned()).toBe(before + 1);
    // One corner a little elsewhere, one triangle more, another size: asked anew.
    const moved = m.positions.slice();
    moved[0]! += 0.01;
    says(() => cutPull(engine, { ...m, positions: moved }, middle, sizes));
    says(() => cutPull(engine, m, middle.map((v, t) => (t === middle.indexOf(0) ? 1 : v)), sizes));
    says(() => cutPull(engine, m, middle, { ...sizes, looseSkin: sizes.looseSkin * 1.01 }));
    expect(planned()).toBe(before + 4);
  });
});
