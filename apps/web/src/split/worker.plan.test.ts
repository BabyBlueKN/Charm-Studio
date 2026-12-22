/** The model worker's own code, run here: "Plan the parts" plans no more parts than "Parts, at most" allows (CX-35g). */
import { expect, it, vi } from 'vitest';
import { loadEngine } from '@charm-studio/mesh';
import { paintedFigure } from '../../../../packages/mesh/test/figure';
import type { ModelWorkerApi } from './worker';

let api!: ModelWorkerApi;
vi.mock('comlink', () => ({ expose: (a: ModelWorkerApi) => { api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v }));
// The cutting library loads from its own package here, not from the address the bundler gives it.
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
await import('./worker');

const plate = { widthMm: 256, depthMm: 256, heightMm: 256 };

it('plans no more parts than "Parts, at most", counting only the parts the plan makes, and a mirrored pair both or neither', async () => {
  const obj = paintedFigure(await loadEngine(), 2, 'limbs');
  await api.open('figure.obj', new TextEncoder().encode(obj).buffer as ArrayBuffer);
  api.settle(1, 0);
  expect(await api.check()).toMatchObject({ ready: true });
  const planned = async (most: number) => (await api.plan('0', plate, most)).items, taken = async (most: number): Promise<string[]> => (await planned(most)).filter((i) => i.chosen).map((i) => i.name);
  const all = await taken(20);
  // The figure has more worth taking off than two: arms and legs at least.
  expect(all.length).toBeGreaterThan(2);
  for (const most of [2, 3, all.length]) {
    const some = await taken(most);
    // The plan makes its parts and the rest: at most `most` together.
    expect(some.length).toBeLessThanOrEqual(most - 1);
    expect(some.every((n) => all.includes(n))).toBe(true);
  }
  expect(await taken(all.length + 1)).toEqual(all);
  // With room for the limbs alone, they are what is taken (CX-48).
  const limbs = (await planned(20)).filter((i) => i.chosen && i.kind === 'limb').map((i) => i.name);
  expect(limbs.length).toBeGreaterThan(3);
  expect(limbs.length).toBeLessThan(all.length);
  expect((await taken(limbs.length + 1)).sort()).toEqual(limbs.sort());
}, 300_000);

it('puts few dots on the line of each planned limb, close to that line, and the limb still comes off along them (CX-45b)', async () => {
  const { items } = await api.plan('0', plate, 20), limbs = items.filter((i) => i.plane && i.kind !== 'plane');
  expect(limbs.length).toBeGreaterThan(3);
  for (const i of limbs) {
    const { dots, offMm } = api.planDots('0', { plane: i.plane, edge: i.edge });
    expect(dots.length, i.name).toBeLessThanOrEqual(28);
    expect(offMm, i.name).toBeLessThan(1);
    const seam = api.seam('0', dots, true, false);
    expect((await seam).closed).toBe(true);
    if (!i.edge) expect((await seam).flat, i.name).toBe(true);
  }
  const arm = limbs.find((i) => i.kind === 'limb' && !i.edge) ?? limbs[0]!, { dots } = api.planDots('0', { plane: arm.plane, edge: arm.edge }), { line, plane } = await api.seam('0', dots, true, false);
  const points = Array.from({ length: line.length / 3 }, (_, k) => [line[3 * k]!, line[3 * k + 1]!, line[3 * k + 2]!] as [number, number, number]), side = plane!.normal.reduce((s, v, k) => s + v * arm.plane!.normal[k]!, 0) < 0 ? -1 : 1;
  const cut = await api.loopCut('0', points, plane!.normal.map((v) => side * v) as [number, number, number]);
  expect(cut.parts).toHaveLength(2);
  expect(api.locate(arm.object, cut.parts!.map((q) => q.key))).toBe(cut.piece);
}, 300_000);
