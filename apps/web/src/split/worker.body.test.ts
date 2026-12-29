/** The model worker's own code, run here: a figure whose limbs have the colour of its body keeps them on, and only its colours come off (owner, 2026-12-22). */
import { expect, it, vi } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { loadEngine } from '@charm-studio/mesh';
import { paintedFigure } from '../../../../packages/mesh/test/figure';
import { cleanAsk, planTries } from './recipe';
import type { ModelWorkerApi } from './worker';

let api!: ModelWorkerApi;
vi.mock('comlink', () => ({ expose: (a: ModelWorkerApi) => { api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v }));
// The cutting library loads from its own package here, not from the address the bundler gives it.
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
await import('./worker');

it('takes flame, belly, eyes and the claws of each foot as one piece, and keeps the body with its limbs and soles in one piece', async () => {
  await api.open('figure.obj', new TextEncoder().encode(paintedFigure(await loadEngine(), 1.5, 'body')).buffer as ArrayBuffer);
  // It comes with y up: one quarter turn stands it on its feet.
  api.settle(1, 1);
  expect(await api.check()).toMatchObject({ ready: true });
  const { items } = await api.plan('0', { widthMm: 256, depthMm: 256, heightMm: 256 }, 16);
  const named = (on: boolean): string[] => items.filter((i) => i.chosen === on).map((i) => i.name).sort();
  const claws = ['Claws, left foot', 'Claws, right foot'];
  expect(named(false)).toEqual(['Head', 'Left arm', 'Left leg', 'Right arm', 'Right leg', 'Tail']);
  expect(items.filter((i) => !i.chosen).every((i) => i.why === 'same')).toBe(true);
  // The two that are left are the eyes, and are called so.
  expect(named(true).filter((n) => !/ eye$/.test(n))).toEqual(['Belly', ...claws, 'Tail tip'].sort());
  expect(named(true)).toHaveLength(6);

  // Cut as the app cuts them: the claws of each foot as one piece, straight down; each eye on its seat.
  let from = '0', all = 0;
  for (const i of items.filter((q) => q.chosen && !q.plane)) {
    const step = planTries(from, i.object, 'auto', 0.15, undefined, i.stand, i.end)[0]!, { parts } = await api.cutOut(from, i.object, null, undefined, cleanAsk(step), false), piece = parts.find((p) => p.chosen)!, big = parts.reduce((a, b) => (a.volumeMm3 > b.volumeMm3 ? a : b));
    expect(parts, i.name).toHaveLength(2);
    expect(piece.clean!.connectors.map((c) => c.kind), i.name).toEqual(['seat']);
    expect(piece.clean!.supportMm3, i.name).toBeLessThan(1);
    if (i.stand) {
      expect(i.stand).toEqual({ way: [0, 0, -1], at: expect.closeTo(splitterDefaults.oneBody.shelfMm, 3) });
      expect(piece.min[2], i.name).toBeCloseTo(0, 3);
      expect(api.ways([piece.key], false)[0]!.best.down[2]).toBeCloseTo(-1, 6);
    }
    from = big.key;
    // The body keeps its feet on the ground.
    all = big.min[2]!;
  }
  expect(all).toBeCloseTo(0, 3);
}, 300_000);
