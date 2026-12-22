/**
 * Memory of the model worker's own code on a large painted figure (CX-35g): split by colour with filling and connectors, then at the
 * joints, each twice. Takes minutes, so it runs only with CHARM_MEMORY=1. The figure is made here, never an owner's file.
 */
import { describe, expect, it, vi } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { loadEngine } from '@charm-studio/mesh';
import { paintedFigure } from '../../../../packages/mesh/test/figure';
import type { ModelWorkerApi } from './worker';

let api!: ModelWorkerApi;
vi.mock('comlink', () => ({ expose: (a: ModelWorkerApi) => { api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));

const MiB = 2 ** 20;
// As a new split is made: filled, connected and with flat seats.
const clean = { fill: true, kind: splitterDefaults.clean.connector, gapMm: splitterDefaults.pegs.gapMm, cleanup: 3, seatMm: splitterDefaults.pegs.wallMm };
async function opened(edgeMm: number, look?: 'limbs'): Promise<number> {
  await import('./worker');
  const { triangles } = await api.open('figure.obj', new TextEncoder().encode(paintedFigure(await loadEngine(), edgeMm, look)).buffer as ArrayBuffer);
  api.settle(1, 0);
  expect((await api.check()).ready).toBe(true);
  return triangles;
}

describe.skipIf(!process.env.CHARM_MEMORY)('memory of a large painted figure in the worker', () => {
  it('split by colour, then at the joints: what the library holds stays under the limit and does not grow from step to step', async () => {
    // With arms, legs, tail and head in the colour of the body, so that it has joints to find once its other colours are off.
    const triangles = await opened(0.48, 'limbs'), most = 6, held: number[] = [];
    expect(triangles).toBeGreaterThan(350_000);
    const { groups = [] } = await api.byColour('0', most);
    expect(groups.length).toBeGreaterThanOrEqual(4);
    let made!: Awaited<ReturnType<ModelWorkerApi['cutOut']>>;
    for (let i = 0; i < 2; i++) {
      made = await api.cutOut('0', groups.slice(1).map((g) => g.object), null, most, clean, true);
      held.push(await api.memory());
    }
    const body = made.parts.filter((p) => !p.chosen).sort((a, b) => b.volumeMm3 - a.volumeMm3)[0]!.key, { picks } = await api.choose(body, [], { joints: most - 1 });
    expect(picks.length).toBeGreaterThan(2);
    const text = await api.choiceText(body, picks);
    for (let i = 0; i < 2; i++) {
      await api.cutOut(body, text, null, most, clean, false);
      held.push(await api.memory());
    }
    console.log(`${triangles} triangles; ${picks.length} joints; held after each step: ${held.map((b) => `${(b / MiB).toFixed(0)} MiB`).join(', ')}`);
    expect(Math.max(...held)).toBeLessThan(splitterDefaults.memory.mostBytes);
    // Nothing is kept from one step to the next: a step done again, or a smaller one after it, reuses what the library holds.
    expect(new Set(held).size).toBe(1);
  }, 1_800_000);

  it('refuses in words to split a figure of 697,000 triangles by colour, and the library holds no more for it', async () => {
    const triangles = await opened(0.33);
    expect(triangles).toBeGreaterThan(650_000);
    const { groups = [] } = await api.byColour('0', 6), before = await api.memory();
    await expect(api.cutOut('0', groups.slice(1).map((g) => g.object), null, 6, clean, true)).rejects.toThrow('This model is too large to split by colour in the browser. Try cutting it straight into smaller parts first, or use a simpler copy of the model with less detail.');
    expect(await api.memory()).toBe(before);
  }, 600_000);
});
