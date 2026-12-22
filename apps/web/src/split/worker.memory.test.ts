/**
 * Memory of the model worker's own code on a large painted figure (CX-35g): split by colour with filling and connectors, then at the
 * joints, each twice. Takes minutes, so it runs only with CHARM_MEMORY=1. The figure is made here, never an owner's file.
 */
import { describe, expect, it, vi } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { engineBytes, loadEngine, type Engine } from '@charm-studio/mesh';
import { paintedFigure } from '../../../../packages/mesh/test/figure';
import type { ModelWorkerApi } from './worker';

let api!: ModelWorkerApi;
// Make lighter runs here instead of in a worker of its own.
vi.stubGlobal('Worker', class { terminate(): void { /* nothing runs */ } });
vi.mock('comlink', () => ({ expose: (a: ModelWorkerApi) => { api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v, wrap: () => ({ make: (...a: Parameters<typeof lightenJob>) => lightenJob(...a) }) }));
// The library that Make lighter loaded for itself last, as it does in its own worker.
const own = vi.hoisted(() => ({ engines: [] as unknown[] }));
vi.mock('@charm-studio/mesh', async (original) => {
  const m = await original<typeof import('@charm-studio/mesh')>();
  return { ...m, loadEngine: async (...a: Parameters<typeof m.loadEngine>) => { const e = await m.loadEngine(...a); own.engines.push(e); return e; } };
});
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));

const { lightenJob } = await import('./lightenJob');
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

  it('makes a figure of 697,000 triangles lighter, and then there is room to split it by colour (CX-45d)', async () => {
    const triangles = await opened(0.33), { moveMm, colour } = splitterDefaults.lighten, before = await api.memory(), start = performance.now();
    const was = await api.inks(['0'], 6), { part, done } = (await api.lighten('0', { moveMm, colour }))!, ms = performance.now() - start, held = engineBytes(own.engines.at(-1) as Engine);
    console.log(`${triangles} triangles became ${done.after}, moved ${done.movedMm.toFixed(4)} mm at tolerance ${done.toleranceMm}, ${(ms / 1000).toFixed(1)} s; held ${(before / MiB).toFixed(0)} to ${(held / MiB).toFixed(0)} MiB, ${(held / triangles).toFixed(0)} B a triangle`);
    expect(held / triangles).toBeLessThan(splitterDefaults.memory.bytesPerTriangle.lighten);
    const now = await api.inks([part.key], 6);
    console.log(JSON.stringify([was, now].map((l) => l!.map((i) => [i.hex, Object.values(i.parts)[0]!.toFixed(4)]))));
    expect(now!.map((i) => i.hex)).toEqual(was!.map((i) => i.hex));
    const { groups = [] } = await api.byColour(part.key, 6);
    const made = await api.cutOut(part.key, groups.slice(1).map((g) => g.object), null, 6, clean, true);
    expect(made.parts.length).toBeGreaterThanOrEqual(4);
    console.log(`split by colour after it: ${made.parts.length} parts, held ${((await api.memory()) / MiB).toFixed(0)} MiB`);
  }, 1_800_000);
});
