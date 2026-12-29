/**
 * Parts of a plan cut off by the model worker's own code, run here. Until 2026-12-22 Split it for me kept its cuts without a cleanup:
 * `fixtures/planned-no-cleanup.json` is what main (14d69bf4) kept for the generated figure, as it was kept.
 */
import { readFileSync } from 'node:fs';
import { beforeAll, expect, it, vi } from 'vitest';
import { loadEngine } from '@charm-studio/mesh';
import { paintedFigure } from '../../../../packages/mesh/test/figure';
import { cleanAsk, planTries, readRecipe, sameMade, type CutStep, type ObjectStep } from './recipe';
import type { ModelWorkerApi } from './worker';

let api!: ModelWorkerApi;
vi.mock('comlink', () => ({ expose: (a: ModelWorkerApi) => { api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
await import('./worker');

const kept = readRecipe(JSON.parse(readFileSync(new URL('./fixtures/planned-no-cleanup.json', import.meta.url), 'utf8')))!;
let bytes: ArrayBuffer;
beforeAll(async () => { bytes = new TextEncoder().encode(paintedFigure(await loadEngine(), 2, 'limbs')).buffer as ArrayBuffer; }, 120_000);
const fresh = async (): Promise<void> => {
  const o = await api.open('figure.obj', bytes.slice(0));
  api.settle(kept.tallMm / o.size[1]!, kept.turns);
  await api.check();
};
const cut = (step: ObjectStep) => api.cutOut(step.part, step.object, null, undefined, cleanAsk(step), false);
/** The pieces the plan cut out of the figure as one object each, before its flat cuts. */
const pieces = (kept?.cuts ?? []).slice(0, 5) as (ObjectStep & Pick<CutStep, 'made'>)[];

it('makes the cuts of a model kept without a cleanup again as they were kept', async () => {
  expect(kept).not.toBeNull();
  await fresh();
  for (const step of pieces) {
    expect('cleanup' in step).toBe(false);
    const volumes = (await cut(step)).parts.map((p) => p.volumeMm3);
    expect(sameMade(step.made!, volumes), `${step.part}: ${volumes.join(', ')} for ${step.made!.join(', ')}`).toBe(true);
  }
}, 300_000);

it('gives the eyes and the mouth of a new plan their deep flat back', async () => {
  await fresh();
  const connectors: string[][] = [];
  for (const step of pieces) {
    const { parts } = await cut(planTries(step.part, step.object as string, 'auto', 0.15)[0]!), piece = parts.find((p) => p.chosen)!;
    connectors.push(piece.clean!.connectors.map((c) => ('flat' in c && c.flat ? `${c.kind} ${c.flat}` : c.kind)));
    // Laid on its flat back it needs no support, by the estimate.
    if (connectors.length > 2) expect(piece.clean!.supportMm3).toBe(0);
  }
  // Two strips of the shell's band first, which are no inlays: the second one lies flat in a shallow seat, for which there is room as no peg of the first one is sunk into the body (cleanup 26; it was glued on with 25). Then both eyes and the mouth.
  expect(connectors).toEqual([['peg'], ['seat seat'], ['seat deep'], ['seat deep'], ['seat deep']]);
}, 300_000);
