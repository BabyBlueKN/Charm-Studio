/**
 * Going over the parts with two models whose parts have the same keys: opened, corrected, locked, made another size, stopped, undone, closed and opened again in any
 * order. After every step what is shown is what is stored, and it belongs to the model in view. The app's own code and two model workers.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ballObj } from './testBall';
import type { ModelWorkerApi } from './worker';

const made = vi.hoisted(() => ({ api: null as unknown, desks: [] as unknown[], opened: 0 }));
vi.mock('../state/app', () => ({ toast: () => undefined }));
vi.mock('comlink', () => ({ expose: (a: unknown) => { made.api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v, wrap: () => made.desks[made.opened++ % 2] }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
type Job = (...a: unknown[]) => unknown;
/** What happens right before a job of the worker, once. */
const first: Record<string, () => void> = {};
const jobs = (api: Record<string, Job>): Record<string, Job> => Object.fromEntries(Object.keys(api).map((name) => [name, async (...a: unknown[]) => { const then = first[name]; delete first[name]; then?.(); return api[name]!(...a); }]));
// Each opened model has a worker of its own, so that the one before is still there when another does not open.
await import('./worker');
made.desks.push(jobs(made.api as Record<string, Job>));
vi.resetModules();
await import('./worker');
made.desks.push(jobs(made.api as Record<string, Job>));
const { closeModel, cutPlan, cutPlanOf, dropPlan, fixPlan, lockPlanItem, modelLibrary, openKeptModel, openModelFile, planFixed, planParts, recutPlan, redoModel, renamePart, reopenPlan, resizeModel, setPlanItem, stepPlan, stopSplitting, undoModel, useModel } = await import('./model');
const s = useModel.getState;

interface Stored { cuts: unknown[]; tallMm: number; turns: number; names: Record<string, string> }
const files = new Map<string, { data: ArrayBuffer; name: string; fileName: string; recipe: Stored }>(), plain = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
beforeEach(() => {
  vi.stubGlobal('window', { setTimeout: () => 0, clearTimeout: () => undefined });
  vi.stubGlobal('Worker', class { terminate(): void { /* nothing runs */ } });
  vi.spyOn(modelLibrary, 'add').mockImplementation(async (fileName, data, name, recipe) => { const id = `id of ${name}`; files.set(id, { data, name, fileName, recipe: plain(recipe) as never }); return id; });
  vi.spyOn(modelLibrary, 'keep').mockImplementation(async (id, recipe) => { files.get(id)!.recipe = plain(recipe) as never; return true; });
  vi.spyOn(modelLibrary, 'open').mockImplementation(async (id) => { const f = files.get(id)!; return { data: f.data, fileName: f.fileName, card: { name: f.name }, recipe: plain(f.recipe) } as never; });
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const plate = { name: 'plate', widthMm: 256, depthMm: 256, heightMm: 256 }, models = [{ name: 'one', size: 1 }, { name: 'two', size: 0.7 }] as const, idOf = (name: string): string => `id of ${name}`;
const knobs = (): string[] => s().plan!.items.filter((i) => i.on).map((i) => i.id), at = (id: string): number => s().plan!.items.findIndex((i) => i.id === id);
/** What each model was when its parts were last in view, not its plan. */
const truth = new Map<string, string>(), done: string[] = [];
const goingOver = (): boolean => !!s().plan?.cut, told = (r: Stored): string => JSON.stringify(plain([r.cuts, r.tallMm, r.turns, r.names]));
async function check(): Promise<void> {
  const say = done.join(' > ');
  await vi.waitFor(() => expect(s().keeping, say).toBe(false));
  expect(s().busy, say).toBeNull();
  if (s().phase === 'open') {
    expect(s().id, say).toBe(idOf(s().name));
    // Also with the plan that Undo brings back: the parts are those from before the cut.
    if (!goingOver()) truth.set(s().id!, told({ cuts: s().now.cuts, tallMm: s().tallMm, turns: s().turns, names: s().names }));
    // Its own parts: called after it, and as wide as it is but for a knob that the plan made smoother.
    const { size } = models.find((m) => m.name === s().name)!, k = s().tallMm / s().info!.size[s().turns % 2 ? 1 : 2]!;
    for (const name of [...Object.values(s().names), ...(goingOver() ? s().plan!.items.map((i) => i.name) : [])].filter((n) => n.includes('knob'))) expect(name.startsWith(s().name), `${name}: ${say}`).toBe(true);
    const wide = Math.max(...s().now.parts.map((p) => p.max[0]!)) - Math.min(...s().now.parts.map((p) => p.min[0]!));
    expect(Math.abs(wide / (s().info!.size[0]! * k) - 1), say).toBeLessThan(0.15);
    expect(s().info!.size[0]! / size, say).toBeCloseTo(whole, 1);
  }
  for (const [id, was] of truth) expect(told(files.get(id)!.recipe) === was, `${id} is stored as it was shown: ${say}`).toBe(true);
}
let whole = 0, again = 0;
/** Two of its knobs cut off, called after the model. */
async function cutKnobs(): Promise<void> {
  await vi.waitFor(() => expect(s().rough).not.toBeNull(), { timeout: 60_000 });
  await planParts(8, plate);
  const plan = s().plan!, { parts } = await (made.desks[(made.opened - 1) % 2] as ModelWorkerApi).planLook(plan.part, plan.items.map((i) => (i.kind === 'plane' ? '' : i.object))), taken: number[] = [], far = 25 * (s().tallMm / 75);
  parts.forEach((p, k) => { if (p && taken.length < 2 && taken.every((o) => Math.hypot(...parts[o]!.at.map((v, d) => v - p.at[d]!)) > far)) taken.push(k); });
  s().plan!.items.forEach((_, k) => setPlanItem(k, { name: `${s().name} knob ${k + 1}`, on: taken.includes(k) }));
  await cutPlan();
  expect(s().problem, done.join(' > ')).toBeNull();
  expect(cutPlanOf(s())).not.toBeNull();
}
async function open(name: string): Promise<void> {
  if (files.has(idOf(name))) await openKeptModel(idOf(name));
  else {
    const m = models.find((q) => q.name === name)!;
    await openModelFile(new File([ballObj(m.size, 30)], `${name}.obj`));
    await vi.waitFor(() => expect(s().id).toBe(idOf(name)));
    whole ||= s().info!.size[0]! / m.size;
  }
}
const other = (): string => (s().name === 'one' ? 'two' : 'one');

it('two models, whatever is done: what is shown is stored, and belongs to the model in view', async () => {
  let seed = 20261228;
  const dice = (n: number): number => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return Math.floor((seed / 2 ** 32) * n); };
  const does: Record<string, () => unknown> = {
    async another() { await open(other()); },
    async reload() { const { name } = s(); closeModel(); await check(); await open(name); },
    // The other file cannot be read: the model from before is there again, with its corrections.
    async broken() { const { name } = s(), had = s().plan?.items; await openModelFile(new File(['no model'], 'bad.obj')); expect(s().name).toBe(name); expect(s().plan?.items).toBe(had); },
    size() { return resizeModel(s().tallMm === 40 ? 50 : 40, 0); },
    undo() { undoModel(); }, redo() { redoModel(); },
    cut: () => cutKnobs(),
    /** Back to the model before its cuts: then it can be planned again. */
    anew() { for (let n = 0; s().past.length && s().now.cuts.length && n < 50; n++) undoModel(); },
    over() { reopenPlan(); },
    async edge() { const ids = goingOver() ? knobs() : []; if (ids.length) await fixPlan({ kind: 'edge', part: at(ids[dice(ids.length)]!), mm: [0.6, -0.4][dice(2)]! }); },
    /** Undo while a correction is worked out. */
    async quick() { const ids = goingOver() ? knobs() : []; if (!ids.length) return; const had = s().plan!.items.map((i) => i.object), job = fixPlan({ kind: 'edge', part: at(ids[0]!), mm: 0.5 }); await Promise.resolve(); stepPlan('back'); await job; expect(s().plan!.items.map((i) => i.object)).toEqual(had); },
    lock() { const ids = goingOver() ? knobs() : []; if (ids.length) { const i = s().plan!.items[at(ids[dice(ids.length)]!)]!; lockPlanItem(i.id, !i.locked); } },
    back() { if (goingOver()) stepPlan('back'); }, forth() { if (goingOver()) stepPlan('forth'); },
    async again() { if (goingOver()) { const { cutPlans } = s(); await planFixed(); await recutPlan(); if (s().cutPlans > cutPlans) again++; else if (s().problem?.includes('is locked')) { reopenPlan(); for (const id of knobs()) lockPlanItem(id, false); } } },
    /** Stopped at the first cut: the parts are as before, and the corrections wait. */
    async stop() { if (!goingOver()) return; await planFixed(); const parts = s().now.parts, fixed = s().plan!.items.map((i) => i.object); first.cutOut = stopSplitting; await recutPlan(); delete first.cutOut; expect(s().now.parts).not.toBe(parts); if (s().problem?.startsWith('Stopped')) { expect(reopenPlan()).toBe(true); expect(s().plan!.items.map((i) => i.object)).toEqual(fixed); expect(s().plan!.cut).toBe(true); } },
    leave() { if (goingOver()) dropPlan(); },
    name() { const p = s().now.parts[0]; if (p && !s().plan) renamePart(p.key, `${s().name} knob ${dice(90) + 10}`); },
  };
  const go = async (what: string): Promise<void> => { done.push(`${s().name}: ${what}`); await does[what]!(); await check(); };
  await open('one');
  await check();
  // What went wrong before, first; then at random.
  for (const what of ['cut', 'over', 'edge', 'size', 'another', 'cut', 'over', 'edge', 'broken', 'stop', 'again', 'undo', 'redo', 'another', 'undo', 'reload']) await go(what);
  const over = ['edge', 'edge', 'edge', 'quick', 'lock', 'back', 'forth', 'again', 'again', 'again', 'stop', 'leave', 'size', 'another', 'broken'], cut = ['over', 'over', 'over', 'over', 'undo', 'redo', 'name', 'another', 'reload'], bare = ['cut', 'cut', 'cut', 'size'], some = ['undo', 'redo', 'anew', 'anew', 'another'];
  for (let n = 0; n < 40; n++) {
    const list = goingOver() ? over : cutPlanOf(s()) ? cut : s().now.cuts.length ? some : bare;
    await go(list[dice(list.length)]!);
  }
  expect(truth.size).toBe(2);
  // It did cut again, more than once, or it would say nothing.
  expect(again, done.join(' > ')).toBeGreaterThan(1);
}, 1_200_000);
