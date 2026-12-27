/** Cutting again is all or nothing: what is shown, what is stored and what is saved as files are the same parts, whatever goes wrong. The app's own code and the model worker's. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ballObj } from './testBall';
import type { ModelWorkerApi, PartData } from './worker';

const made = vi.hoisted(() => ({ api: null as unknown, said: [] as string[] }));
vi.mock('../state/app', () => ({ toast: (t: string) => { made.said.push(t); } }));
vi.mock('comlink', () => ({ expose: (a: unknown) => { made.api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
await import('./worker');
const { cutPlan, cutPlanOf, dropPlan, editPlanItem, fixPlan, lockPlanItem, modelLibrary, planFixed, planParts, recutPlan, redoModel, reopenPlan, resizeModel, setPlanItem, stepPlan, undoModel, useModel, workerForTest } = await import('./model');
const { cleanAsk, readRecipe, seamsOf } = await import('./recipe');

type Job = (...a: unknown[]) => unknown;
type Asked = Record<string, Job>;
const s = useModel.getState, real = made.api as Asked, api = made.api as ModelWorkerApi;
/** What takes the place of a job of the worker, given the job itself. */
let instead: Record<string, (own: Job, ...a: unknown[]) => unknown> = {}, calls: string[] = [];
const stored: { cuts: { part: string }[]; names: Record<string, string> }[] = [];
beforeEach(() => {
  instead = {};
  vi.stubGlobal('window', { setTimeout: () => 0, clearTimeout: () => undefined });
  vi.spyOn(modelLibrary, 'keep').mockImplementation(async (_, recipe) => { stored.push(JSON.parse(JSON.stringify(recipe)) as never); return true; });
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const at = (name: string): number => s().plan!.items.findIndex((i) => i.name === name), id = (name: string): string => s().plan!.items[at(name)]!.id;
/** The ball with three of its knobs cut off. */
async function cutBall(): Promise<string[]> {
  workerForTest(Object.fromEntries(Object.keys(real).map((name) => [name, async (...a: unknown[]) => { calls.push(name); return instead[name] ? instead[name](real[name]!, ...a) : real[name]!(...a); }])) as never);
  const info = (await real.open!('ball.obj', ballObj())) as { size: number[] };
  useModel.setState({ id: 'ball', phase: 'open', inView: true, busy: null, finding: null, plan: null, problem: null, health: null, rough: null, tallMm: 60, turns: 0, info: info as never, now: { parts: [], cuts: [] }, past: [], future: [], rest: [], hidden: [], names: {}, selected: null });
  await resizeModel(info.size[2]!, 0);
  await vi.waitFor(() => expect(s().rough).not.toBeNull(), { timeout: 20_000 });
  await planParts(8, { name: 'plate', widthMm: 256, depthMm: 256, heightMm: 256 });
  const { parts } = await api.planLook(s().plan!.part, s().plan!.items.map((i) => (i.kind === 'plane' ? '' : i.object))), taken: number[] = [];
  parts.forEach((p, k) => { if (p && taken.length < 4 && taken.every((o) => Math.hypot(...parts[o]!.at.map((v, d) => v - p.at[d]!)) > 25)) taken.push(k); });
  // One of each knob: three are cut off, the fourth is one that can be asked for later.
  s().plan!.items.forEach((_, k) => setPlanItem(k, { name: k === taken[3] ? 'Fourth' : `Knob ${k + 1}`, on: taken.slice(0, 3).includes(k) }));
  await cutPlan();
  expect(s()).toMatchObject({ busy: null, problem: null });
  return taken.slice(0, 3).map((k) => `Knob ${k + 1}`);
}
/** Each part as it is drawn, skin and cut faces, and as its file has it: its triangles corner by corner, in any order. */
type Shape = PartData['picture'];
const corners = (positions: Float32Array, indices: Uint32Array): string[] => Array.from({ length: indices.length / 3 }, (_, t) => [0, 1, 2].map((k) => positions.subarray(3 * indices[3 * t + k]!, 3 * indices[3 * t + k]! + 3).join()).join(' '));
const drawn = (shape: Shape): string => [...corners(shape.positions, shape.indices), ...corners(shape.cut.positions, shape.cut.indices)].sort().join('\n');
async function inFile(key: string): Promise<string> {
  const { bytes } = await api.save([{ key, name: 'one' } as never], 'one', false), view = new DataView(bytes.buffer, bytes.byteOffset), out: string[] = [];
  for (let t = 0; t < view.getUint32(80, true); t++) out.push([0, 1, 2].map((k) => Float32Array.from([0, 1, 2], (c) => view.getFloat32(84 + 50 * t + 12 + 12 * k + 4 * c, true)).join()).join(' '));
  return out.sort().join('\n');
}
const looks = (): string[] => s().now.parts.map((p) => `${p.key} ${drawn(p.shape)}`);
/** Shown, stored and saved: the same. */
async function agrees(): Promise<void> {
  for (const p of s().now.parts) expect((await inFile(p.key)) === drawn(p.shape), `the file of ${p.key} is what is shown`).toBe(true);
  await vi.waitFor(() => expect(s().keeping).toBe(false));
  expect(stored.at(-1)!.cuts.map((c) => JSON.stringify(c))).toEqual(s().now.cuts.map((c) => JSON.stringify(c)));
}
const wider = async (name: string, mm = 1): Promise<void> => { expect(await fixPlan({ kind: 'edge', part: at(name), mm })).toBeTruthy(); };

describe('cutting again', () => {
  it('stores nothing until all of it is cut, and Undo gives the parts back as they were, also after all was cut anew', async () => {
    const [one] = await cutBall(), was = looks();
    await agrees();
    instead.rejoin = (own, ...a) => ((a[2] as unknown[]).length ? { part: null, why: 'unsound' } : own(...a));
    reopenPlan();
    await wider(one!);
    const before = stored.length;
    let during = 0;
    instead.cutOut = (own, ...a) => { during = Math.max(during, stored.length - before); return own(...a); };
    made.said.length = 0;
    await recutPlan();
    expect(s()).toMatchObject({ busy: null, problem: null });
    expect(during).toBe(0);
    // One message, not one for each cut.
    expect(made.said).toEqual(['Cut again from the start, as the other parts could not be left as they are.']);
    expect(looks()).not.toEqual(was);
    await agrees();
    undoModel();
    expect(looks()).toEqual(was);
    await agrees();
    redoModel();
    await agrees();
  }, 300_000);

  it('leaves everything as it was when it fails, says why, and keeps the corrections', async () => {
    const [one, two] = await cutBall(), was = looks();
    await agrees();
    const store = stored.length;
    // A fault in the program is not a reason to cut all of it anew.
    instead.rejoin = () => { throw new TypeError('Cannot read properties of undefined'); };
    reopenPlan();
    await wider(one!);
    calls = [];
    await recutPlan();
    expect(calls).not.toContain('cutOut');
    expect(s().problem).toContain('Cannot read properties');
    expect(looks()).toEqual(was);
    expect(s().now.cuts).toHaveLength(stored.at(-1)!.cuts.length);
    expect(stored).toHaveLength(store);
    await agrees();

    // The corrections are still there. A locked part is not cut again because of another.
    reopenPlan();
    expect(s().plan!.back).toHaveLength(1);
    lockPlanItem(id(two!), true);
    instead.rejoin = () => ({ part: null, why: 'unsound' });
    calls = [];
    await recutPlan();
    expect(calls).not.toContain('cutOut');
    expect(s().problem).toContain(`“${two}” is locked`);
    expect(looks()).toEqual(was);

    // A new part that does not come off is not said to be cut.
    instead = { cutOut: (own, ...a) => { if (s().busy?.includes('Fourth')) throw new Error('It is held in.'); return own(...a); } };
    reopenPlan();
    lockPlanItem(id(two!), false);
    setPlanItem(at('Fourth'), { on: true });
    await recutPlan();
    expect(s().problem).toContain('Fourth');
    expect(looks()).toEqual(was);
    await agrees();
    dropPlan();
  }, 300_000);

  it('is of the parts in view only: another model whose parts are called the same has no plan of this one', async () => {
    await cutBall();
    expect(cutPlanOf(s())).not.toBeNull();
    useModel.setState({ now: { ...s().now, parts: s().now.parts.map((p) => ({ ...p })) } });
    expect(cutPlanOf(s())).toBeNull();
  }, 120_000);
});

describe('a plan that is put right', () => {
  it('Undo during a stroke takes back that stroke only, and a lock set meanwhile stays', async () => {
    const [one, two] = await cutBall();
    reopenPlan();
    await wider(one!);
    const items = s().plan!.items.map((i) => i.object), slow = fixPlan({ kind: 'edge', part: at(two!), mm: 1 });
    await Promise.resolve();
    expect(stepPlan('back')).toBe(true);
    expect(await slow).toBeNull();
    expect(s().plan!.items.map((i) => i.object)).toEqual(items);
    expect(s().plan!.back).toHaveLength(1);

    const other = fixPlan({ kind: 'edge', part: at(two!), mm: 0.5 });
    await Promise.resolve();
    lockPlanItem(id(one!), true);
    expect(await other).toBeTruthy();
    expect(s().plan!.items[at(one!)]!.locked).toBe(true);
    expect(s().plan!.items[at(two!)]!.object).not.toBe(items[at(two!)]);
    // Undo and redo leave the lock too.
    stepPlan('back');
    stepPlan('forth');
    expect(s().plan!.items[at(one!)]!.locked).toBe(true);
  }, 120_000);

  it('a locked part keeps its connector, its seam and its area from everywhere, and can be renamed', async () => {
    const [one] = await cutBall();
    reopenPlan();
    lockPlanItem(id(one!), true);
    const was = s().plan!.items[at(one!)]!, k = at(one!);
    setPlanItem(k, { connector: 'pin' });
    setPlanItem(k, { tune: { gapMm: 0.3 } });
    setPlanItem(k, { on: false });
    expect(s().plan!.items[k]).toBe(was);
    expect(() => editPlanItem(k)).toThrow(/locked/);
    setPlanItem(k, { name: 'Nose' });
    expect(s().plan!.items[k]).toMatchObject({ name: 'Nose', locked: true, object: was.object });
  }, 120_000);
});

it('whatever is done, in any order: shown, stored and saved parts are the same', async () => {
  const names = await cutBall();
  let seed = 20261227;
  const dice = (n: number): number => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return Math.floor((seed / 2 ** 32) * n); }, done: string[] = [];
  /** While the plan is open, the parts are put aside. */
  let cuts = 0, was = s().now.parts;
  for (let n = 0; n < 80 && cuts < 3; n++) {
    if (!s().plan) {
      was = s().now.parts;
      const what = dice(4);
      if (what === 0 && s().past.length > 4) { undoModel(); done.push('undo'); }
      else if (what === 1 && s().future.length) { redoModel(); done.push('redo'); }
      else if (reopenPlan()) done.push('open');
      else { redoModel(); done.push('redo, no plan'); }
    } else {
      const on = s().plan!.items.filter((i) => i.on), one = on[dice(on.length)], what = dice(8);
      if (!one) stepPlan('back');
      else if (what < 3) { await fixPlan({ kind: 'edge', part: at(one.name), mm: [0.6, -0.4, 1][dice(3)]! }); done.push(`edge ${one.name}`); }
      else if (what === 3) { lockPlanItem(one.id, !one.locked); done.push(`lock ${one.name}`); }
      else if (what === 4) { stepPlan('back'); done.push('back'); }
      else if (what === 5) { stepPlan('forth'); done.push('forth'); }
      else if (what === 6 && on.length > 2) { await fixPlan({ kind: 'join', part: at(one.name), to: -1 }); done.push(`join ${one.name}`); }
      else {
        await planFixed();
        await recutPlan();
        if (s().now.parts !== was) cuts++;
        done.push(`cut again: ${s().problem ?? 'yes'}`);
        dropPlan();
        if (s().now.parts !== was) {
          await agrees();
          undoModel();
          expect(s().now.parts).toBe(was);
          done.push('undo');
          // The first time it goes on from the parts as they were.
          if (cuts > 1) { await agrees(); redoModel(); done.push('redo'); }
        }
      }
    }
    expect(s().busy, done.join(' > ')).toBeNull();
    if (!s().plan) await agrees();
  }
  expect(cuts, done.join(' > ')).toBe(3);
  if (s().plan) dropPlan();
  expect(names).toHaveLength(3);
  // Read again and made from the start, it is what is shown.
  const shown = new Map(s().now.parts.map((p) => [p.key, drawn(p.shape)])), kept = readRecipe(stored.at(-1))!, again = new Map<string, PartData>(), there = (d: PartData): void => { again.set(d.key, d); };
  await api.open('ball.obj', ballObj());
  api.settle(1, 0);
  await api.check();
  for (const c of kept.cuts) {
    if ('object' in c) (await api.cutOut(c.part, c.object, null, undefined, cleanAsk(c), false, undefined, seamsOf(c))).parts.forEach(there);
    else if ('smooth' in c) there((await api.smooth(c.part, c.smooth.spots, c.smooth.keepColours, c.smooth.area, c.smooth.triangles)).part);
    else if ('rejoin' in c) there((await api.rejoin(c.part, c.rejoin.whole, c.rejoin.gaps, c.rejoin.sizes)).part!);
    else throw new Error('another kind of step');
  }
  for (const [key, look] of shown) expect(drawn(again.get(key)!.picture) === look, `${key} after ${done.join(' > ')}`).toBe(true);
}, 600_000);
