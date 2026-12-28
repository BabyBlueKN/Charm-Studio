/** The same split at another size: the app's own code with a model worker for each size. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ballObj } from './testBall';
import type { ModelWorkerApi } from './worker';
import type { ObjectStep } from './recipe';

const made = vi.hoisted(() => ({ api: null as unknown, free: [] as unknown[], open: new Map<object, unknown>(), said: [] as string[] }));
vi.mock('../state/app', () => ({ toast: (t: string) => { made.said.push(t); } }));
vi.mock('comlink', () => ({ expose: (a: unknown) => { made.api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v, wrap: (w: object) => { const api = made.free.shift(); if (!api) throw new Error('Too many workers at once'); made.open.set(w, api); return api; } }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
type Job = (...a: unknown[]) => unknown;
/** What happens right before a job of a worker, once. */
const first: Record<string, () => void> = {};
const jobs = (api: Record<string, Job>): Record<string, Job> => Object.fromEntries(Object.keys(api).map((name) => [name, async (...a: unknown[]) => { const then = first[name]; delete first[name]; then?.(); return api[name]!(...a); }]));
for (let n = 0; n < 3; n++) { vi.resetModules(); await import('./worker'); made.free.push(jobs(made.api as Record<string, Job>)); }
const { closeModel, cutPlan, cutPlanOf, fixPlan, modelLibrary, openKeptModel, openModelFile, planParts, recutPlan, redoModel, renamePart, reopenPlan, resizeSplit, setPlanItem, stopStep, undoModel, useModel } = await import('./model');
const { recipeAt, sizeTries, stepAt, tallNow } = await import('./newSize');
const s = useModel.getState;

let file: { data: ArrayBuffer; recipe: unknown };
beforeEach(() => {
  vi.stubGlobal('window', { setTimeout: () => 0, clearTimeout: () => undefined });
  vi.stubGlobal('Worker', class { terminate(): void { const api = made.open.get(this); made.open.delete(this); if (api) made.free.push(api); } });
  vi.spyOn(modelLibrary, 'add').mockImplementation(async (_, data, __, recipe) => { file = { data, recipe: structuredClone(recipe) }; return 'id'; });
  vi.spyOn(modelLibrary, 'keep').mockImplementation(async (_, recipe) => { file.recipe = structuredClone(recipe); return true; });
  vi.spyOn(modelLibrary, 'open').mockImplementation(async () => ({ data: file.data, fileName: 'ball.obj', card: { name: 'ball' }, recipe: structuredClone(file.recipe) }) as never);
});
afterEach(() => { closeModel(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const high = (): number => Math.max(...s().now.parts.map((p) => p.max[2])) - Math.min(...s().now.parts.map((p) => p.min[2]));
const volumes = (): number[] => s().now.parts.map((p) => p.volumeMm3), keys = (): string[] => s().now.parts.map((p) => p.key), kept = (): Promise<void> => vi.waitFor(() => expect(s().keeping).toBe(false));
const gaps = (): (number | undefined)[] => s().now.cuts.map((c) => (c as ObjectStep).connector?.gapMm);
const desk = (): ModelWorkerApi => [...made.open.values()].at(-1) as ModelWorkerApi;
/** Two knobs cut off a ball, one with its edge moved by hand and a name of its own. */
async function split(): Promise<void> {
  await openModelFile(new File([ballObj(1, 30)], 'ball.obj'));
  await vi.waitFor(() => { expect(s().id).toBe('id'); expect(s().rough).not.toBeNull(); }, { timeout: 60_000 });
  await planParts(8, { name: 'plate', widthMm: 256, depthMm: 256, heightMm: 256 });
  const plan = s().plan!, { parts } = await desk().planLook(plan.part, plan.items.map((i) => (i.kind === 'plane' ? '' : i.object))), taken: number[] = [], far = 25 * (s().tallMm / 75);
  parts.forEach((p, k) => { if (p && taken.length < 2 && taken.every((o) => Math.hypot(...parts[o]!.at.map((v, d) => v - p.at[d]!)) > far)) taken.push(k); });
  s().plan!.items.forEach((_, k) => setPlanItem(k, { name: `knob ${k + 1}`, on: taken.includes(k) }));
  await cutPlan();
  expect(reopenPlan()).toBe(true);
  const drawn = s().plan!.items[taken[0]!]!.object;
  await fixPlan({ kind: 'edge', part: taken[0]!, mm: 2.5 });
  expect(s().plan!.items[taken[0]!]!.object).not.toBe(drawn);
  await recutPlan();
  expect(s().problem).toBeNull();
  renamePart(s().now.parts.at(-1)!.key, 'my own name');
}

it('smaller and larger: exact, with the corrections, the names and the gaps in mm; one step back, one forward, and the same when opened again', async () => {
  await split();
  const was = s().now, names = s().names, room = gaps(), old = volumes(), tall = tallNow({ tallMm: s().tallMm, cuts: was.cuts }), whole = high(), past = s().past.length;
  expect(was.cuts.some((c) => 'rejoin' in c)).toBe(true);
  for (const k of [2 / 3, 1.5]) {
    await resizeSplit(tall * k);
    expect(s().problem).toBeNull();
    expect(s().busy).toBeNull();
    expect(tallNow({ tallMm: s().tallMm, cuts: s().now.cuts })).toBeCloseTo(tall * k, 6);
    expect(Math.abs(high() - whole * k)).toBeLessThan(0.01);
    expect(keys()).toEqual(was.parts.map((p) => p.key));
    expect(s().names).toEqual(names);
    expect(gaps().slice(-room.length)).toEqual(room);
    volumes().forEach((v, i) => expect(Math.abs(v / (old[i]! * k ** 3) - 1), `part ${i} at ${k}`).toBeLessThan(0.25));
    expect(cutPlanOf(s())!.plan.items.filter((i) => i.on)).toHaveLength(2);
    // One step back to the very same parts, one forward, and back again.
    const now = s().now;
    undoModel();
    expect(s().now).toBe(was);
    expect(s().past).toHaveLength(past);
    redoModel();
    expect(s().now).toBe(now);
    await kept();
    const parts = volumes();
    if (k > 1) {
      closeModel();
      await openKeptModel('id');
      await vi.waitFor(() => expect(s().busy).toBeNull());
      expect(s().problem).toBeNull();
      expect(s().rest).toEqual([]);
      volumes().forEach((v, i) => expect(v).toBeCloseTo(parts[i]!, 2));
      expect(s().names).toEqual(names);
    } else undoModel();
  }
  // No more than the two sizes were ever held, and none is left behind.
  closeModel();
  expect(made.open.size).toBe(0);
}, 900_000);

it('stopped or failed: the split is as it was, and only that is stored', async () => {
  await split();
  await kept();
  const was = s().now, stored = structuredClone(file.recipe), tall = tallNow({ tallMm: s().tallMm, cuts: was.cuts });
  first.cutOut = stopStep;
  await resizeSplit(tall / 2);
  expect(s()).toMatchObject({ busy: null, problem: null, stoppable: false });
  expect(s().now).toBe(was);
  first.rejoin = () => { throw new Error('No room for this.'); };
  await resizeSplit(tall / 2);
  expect(s().now).toBe(was);
  expect(s().problem).toMatch(/^No room for this\..*as it was/);
  await kept();
  expect(file.recipe).toEqual(stored);
  expect(made.open.size).toBe(1);
  // It still works on.
  await resizeSplit(tall * 1.2);
  expect(s().problem).toBeNull();
  expect(s().now).not.toBe(was);
  // Closed half way: the split from before is what is stored.
  await kept();
  const last = structuredClone(file.recipe);
  first.cutOut = closeModel;
  await resizeSplit(tall);
  expect(s().phase).toBe('none');
  expect(file.recipe).toEqual(last);
  expect(made.open.size).toBe(0);
}, 900_000);

it('what is for the printer keeps its mm, places and lines go with the figure', () => {
  const at: [number, number, number] = [2, 4, 6], step = { part: '0', object: 'x', fill: true, connector: { kind: 'peg', gapMm: 0.15 }, plug: { share: 0.7, deepMm: 2 }, end: { normal: [0, 0, 1], point: at }, made: [1] } as unknown as ObjectStep;
  expect(stepAt(step, 0.5)).toEqual({ part: '0', object: 'x', fill: true, connector: { kind: 'peg', gapMm: 0.15 }, plug: { share: 0.7, deepMm: 2 }, end: { normal: [0, 0, 1], point: [1, 2, 3] } });
  expect(sizeTries(step).map((q) => (q as ObjectStep).connector?.kind)).toEqual(['peg', 'auto', 'none']);
  // Made ready first: that stays at the size it was done at, and the size is a step after it; back at the old size there is none.
  const ready = { version: 1 as const, tallMm: 100, turns: 0, names: {}, cuts: [{ part: '0', smooth: { spots: [], triangles: [1], keepColours: true } }, { ...step, part: '0.1' }] }, half = recipeAt(ready, 0.5);
  expect(half).toMatchObject({ tail: 1, recipe: { tallMm: 100, cuts: [ready.cuts[0], { part: '0.1', size: { factor: 0.5 } }, { part: '0.1' }] } });
  expect(tallNow(half.recipe)).toBe(50);
  expect(recipeAt(half.recipe, 2).recipe.cuts).toHaveLength(2);
});
