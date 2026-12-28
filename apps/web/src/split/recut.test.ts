/** After a plan was cut: one part is put right on the plan, and only that is cut again. The app's own code and the model worker's, run here. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { pairsNow } from './rooms';
import { ballObj } from './testBall';
import type { ModelWorkerApi, PartData } from './worker';

const made = vi.hoisted(() => ({ api: null as unknown, said: [] as string[] }));
vi.mock('../state/app', () => ({ toast: (t: string) => { made.said.push(t); } }));
vi.mock('comlink', () => ({ expose: (a: unknown) => { made.api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
await import('./worker');
// The skin of the ball is as rough as sand. These tests are about cutting again, so all of it is made smooth, however far that moves it; what may stay rough has tests of its own (evenOut).
Object.assign(splitterDefaults.even, { overMm: 5, mostMm: 5 });
const { cutPlan, cutPlanOf, dropPlan, fixPlan, modelLibrary, planParts, recutPlan, redoModel, reopenPlan, resizeModel, setPlanItem, stopSplitting, toRecut, undoModel, useModel, workerForTest } = await import('./model');
const { cleanAsk, readRecipe, seamsOf } = await import('./recipe');

type Asked = Record<string, (...a: unknown[]) => unknown>;
beforeEach(() => { vi.stubGlobal('window', { setTimeout: () => 0, clearTimeout: () => undefined }); });
afterEach(() => { vi.unstubAllGlobals(); });

const seen = new Map<string, PartData>();
const corners = (key: string): string => { const { positions, indices } = seen.get(key)!.picture; return Array.from(indices, (i) => positions.subarray(3 * i, 3 * i + 3).join()).join(' '); };
const s = useModel.getState, keys = (): string[] => s().now.parts.map((p) => p.key);
const named = (name: string): string => { const k = keys().find((q) => s().names[q] === name); if (!k) throw new Error(`no ${name} in ${JSON.stringify(s().names)}`); return k; };
/** The hidden faces of a part: the middle and the area of each triangle. */
function hiddenOf(key: string): { at: number[]; mm2: number }[] {
  const { positions: p, indices: x } = seen.get(key)!.picture.cut;
  return Array.from({ length: x.length / 3 }, (_, t) => {
    const [a, b, c] = [0, 1, 2].map((k) => p.subarray(3 * x[3 * t + k]!, 3 * x[3 * t + k]! + 3)) as [Float32Array, Float32Array, Float32Array], u = [0, 1, 2].map((k) => b[k]! - a[k]!), w = [0, 1, 2].map((k) => c[k]! - a[k]!);
    return { at: [0, 1, 2].map((k) => (a[k]! + b[k]! + c[k]!) / 3), mm2: Math.hypot(u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!) / 2 };
  });
}
/** Every knob has its joint with the body, by which the room behind its seam is made. Of each: its hidden faces, and those of the body across from it. */
function jointsKept(names: readonly string[]): Record<string, { knob: number; body: number }> {
  const all = keys(), body = all.find((k) => !names.some((n) => named(n) === k))!, pairs = pairsNow(all, s().now.seats ?? []), sum = (l: { mm2: number }[]): number => l.reduce((n, f) => n + f.mm2, 0);
  const knobs = names.map((n) => { const faces = hiddenOf(named(n)), mm2 = sum(faces); return { n, mm2, mid: [0, 1, 2].map((k) => faces.reduce((v, f) => v + f.at[k]! * f.mm2, 0) / mm2), of: [] as { mm2: number }[] }; });
  for (const n of names) expect(pairs.some((q) => all[q.goes] === named(n) && all[q.stays] === body), n).toBe(true);
  const far = (a: number[], b: number[]): number => Math.hypot(...a.map((v, k) => v - b[k]!));
  for (const f of hiddenOf(body)) knobs.reduce((a, b) => (far(f.at, b.mid) < far(f.at, a.mid) ? b : a)).of.push(f);
  return Object.fromEntries(knobs.map((k) => [k.n, { knob: k.mm2, body: sum(k.of) }]));
}
/** A part of the plan cut from the body, by the way it looks. */
/** Tidying up and the preview's own calls, which no cut waits for and which may fail without harm. */
const ASIDE = new Set(['forget', 'prepare', 'planPieces', 'planPiecesDone']);
/** `moments`: how many calls the cut waited for. `chosen`: which places of the plan were cut. */
async function cutBall(): Promise<{ names: string[]; calls: string[]; moments: number; chosen: number[] }> {
  let moments = 0;
  const real = made.api as Asked, calls: string[] = [], bytes = ballObj();
  const desk = Object.fromEntries(Object.keys(real).map((name) => [name, async (...a: unknown[]) => {
    if (s().splitting === 'on' && !ASIDE.has(name)) moments++;
    const r = await real[name]!(...a);
    calls.push(name);
    for (const p of [r, (r as { part?: unknown })?.part, ...((r as { parts?: unknown[] })?.parts ?? [])] as (PartData | undefined)[]) if (p?.picture) seen.set(p.key, p);
    return r;
  }]));
  const info = (await real.open!('ball.obj', bytes)) as { size: number[] };
  useModel.setState({ phase: 'open', inView: true, busy: null, finding: null, plan: null, problem: null, health: null, rough: null, tallMm: 60, turns: 0, info: info as never, now: { parts: [], cuts: [] }, past: [], future: [], rest: [], hidden: [], names: {}, selected: null });
  workerForTest(desk as never);
  await resizeModel(info.size[2]!, 0);
  await vi.waitFor(() => expect(s().rough).not.toBeNull(), { timeout: 20_000 });
  await planParts(8, { name: 'plate', widthMm: 256, depthMm: 256, heightMm: 256 });
  // The three largest: enough to see that the others stay.
  const { parts } = (await real.planLook!(s().plan!.part, s().plan!.items.map((i) => (i.kind === 'plane' ? '' : i.object)))) as { parts: ({ at: number[] } | null)[] };
  // One of each knob, three of them: enough to see that the others stay.
  const taken: number[] = [];
  parts.forEach((p, k) => { if (p && taken.length < 3 && taken.every((o) => Math.hypot(...parts[o]!.at.map((v, d) => v - p.at[d]!)) > 25)) taken.push(k); });
  s().plan!.items.forEach((_, k) => setPlanItem(k, { name: `Knob ${k + 1}`, on: taken.includes(k) }));
  await cutPlan();
  const names = Object.values(s().names).filter((n, i, l) => n.startsWith('Knob') && l.indexOf(n) === i && keys().some((k) => s().names[k] === n));
  expect(s()).toMatchObject({ busy: null, problem: null });
  return { names, calls, moments, chosen: taken };
}

it('cuts only the changed part again, keeps the others to the last corner, and Undo brings all of it back', async () => {
  const { names, calls } = await cutBall(), was = keys(), before = s().now, sides = (n: string): number => { const p = s().now.parts.find((q) => q.key === named(n))!; return p.max.reduce((a, v, k) => a + v - p.min[k]!, 0); }, small = sides(names[0]!);
  expect(names.length).toBeGreaterThanOrEqual(3);
  const hidden = jointsKept(names);
  const [one, ...others] = names as [string, ...string[]], stays = others.map((n) => [n, named(n), corners(named(n))] as const);
  // Opened and left: as it was.
  expect(reopenPlan()).toBe(true);
  expect(keys()).toEqual([s().plan!.part]);
  expect(await toRecut()).toMatchObject({ again: 0 });
  dropPlan();
  expect(keys()).toEqual(was);
  expect(s().now).toBe(before);

  reopenPlan();
  const part = s().plan!.items.findIndex((i) => i.name === one);
  expect(await fixPlan({ kind: 'edge', part, mm: 1 })).toBeTruthy();
  expect(await toRecut()).toMatchObject({ again: 1 });
  calls.length = 0;
  await recutPlan();
  expect(s()).toMatchObject({ busy: null, problem: null, plan: null });
  expect(calls.filter((c) => ['cut', 'cutOut', 'loopCut', 'bandCut'].includes(c)).length).toBeLessThanOrEqual(3);
  expect(calls).toContain('rejoin');
  expect(keys()).toHaveLength(was.length);
  for (const [n, key, look] of stays) { expect(named(n)).toBe(key); expect(corners(key)).toBe(look); }
  // Across from the others the body has the same hidden faces still; across from the changed one as much as that one has, as its taper is new.
  const first = jointsKept(names);
  for (const n of others) expect(Math.abs(first[n]!.body - hidden[n]!.body), n).toBeLessThan(1);
  expect(first[one]!.body).toBeGreaterThan(first[one]!.knob);
  // The changed one is larger, by about its edge: its volume says little, as the taper behind it is worked out anew.
  expect(sides(one) - small).toBeGreaterThan(2);
  // Nothing is lost or there twice: only the play round the parts is missing.
  const sum = (l: typeof before.parts): number => l.reduce((n, p) => n + p.volumeMm3, 0);
  expect(Math.abs(sum(s().now.parts) / sum(before.parts) - 1)).toBeLessThan(0.02);

  // Again, another one: on what was cut again.
  const two = others[0]!, mid = keys(), rest = names.filter((n) => n !== two).map((n) => [n, named(n), corners(named(n))] as const);
  expect(cutPlanOf(s())).not.toBeNull();
  reopenPlan();
  expect(await fixPlan({ kind: 'edge', part: s().plan!.items.findIndex((i) => i.name === two), mm: 0.8 })).toBeTruthy();
  await recutPlan();
  expect(s()).toMatchObject({ busy: null, problem: null });
  for (const [n, key, look] of rest) { expect(named(n)).toBe(key); expect(corners(key)).toBe(look); }
  expect(Math.abs(sum(s().now.parts) / sum(before.parts) - 1)).toBeLessThan(0.02);
  const second = jointsKept(names);
  for (const n of names) if (n !== two) expect(Math.abs(second[n]!.body - first[n]!.body), n).toBeLessThan(1);
  expect(second[two]!.body).toBeGreaterThan(second[two]!.knob);
  const last = keys();

  // One step back each, and forth.
  await undoModel();
  expect(keys()).toEqual(mid);
  await undoModel();
  expect(keys()).toEqual(was);
  expect(jointsKept(names)).toEqual(hidden);
  expect(cutPlanOf(s())).not.toBeNull();
  await redoModel();
  await redoModel();
  expect(keys()).toEqual(last);
  expect(jointsKept(names)).toEqual(second);

  // Kept and read again, all steps make the same parts.
  const kept = readRecipe(JSON.parse(JSON.stringify({ version: 1, checked: 1, tallMm: s().tallMm, turns: 0, cuts: s().now.cuts })));
  expect(kept?.cuts.some((c) => 'rejoin' in c)).toBe(true);
  const looks = new Map(last.map((k) => [k, corners(k)])), api = made.api as ModelWorkerApi, there = (d: PartData): void => { seen.set(d.key, d); };
  seen.clear();
  await api.open('ball.obj', ballObj());
  api.settle(1, kept!.turns);
  await api.check();
  for (const c of kept!.cuts) {
    if ('object' in c) (await api.cutOut(c.part, c.object, null, undefined, cleanAsk(c), false, undefined, seamsOf(c))).parts.forEach(there);
    else if ('smooth' in c) there((await api.smooth(c.part, c.smooth.spots, c.smooth.keepColours, c.smooth.area, c.smooth.triangles)).part);
    else if ('rejoin' in c) there((await api.rejoin(c.part, c.rejoin.whole, c.rejoin.gaps, c.rejoin.sizes)).part!);
    else throw new Error('another kind of step');
  }
  for (const k of last) expect(corners(k), k).toBe(looks.get(k));
}, 300_000);

it('joins a part with the body: its cut goes, the others stay', async () => {
  const { names } = await cutBall(), was = keys(), [one, ...others] = names as [string, ...string[]], stays = others.map((n) => [named(n), corners(named(n))] as const);
  reopenPlan();
  await fixPlan({ kind: 'join', part: s().plan!.items.findIndex((i) => i.name === one), to: -1 });
  await recutPlan();
  expect(s()).toMatchObject({ busy: null, problem: null });
  expect(keys()).toHaveLength(was.length - 1);
  for (const [key, look] of stays) expect(corners(key)).toBe(look);
}, 300_000);

it('Stop leaves the plan and its quick preview, and nothing cut; stopped while cutting again, the corrections stay too', async () => {
  const { quickReady, quickShown } = await import('./quick'), pieces = (): string[] => (quickShown(s())?.pieces ?? []).map((p) => p.id).sort();
  const { names } = await cutBall(), was = keys();
  /** Stops as soon as the first part is ready. */
  const stopSoon = (): (() => void) => useModel.subscribe((n) => { if (n.splitting === 'on' && Object.keys(n.cutSoFar?.ready ?? {}).length) stopSplitting(); });
  reopenPlan();
  await fixPlan({ kind: 'edge', part: s().plan!.items.findIndex((i) => i.name === names[0]), mm: 0.7 });
  await fixPlan({ kind: 'edge', part: s().plan!.items.findIndex((i) => i.name === names[1]), mm: 0.7 });
  const fixed = s().plan!.items;
  let off = stopSoon();
  await recutPlan();
  off();
  // The parts are there as before, and the corrections wait: they come when the parts are gone over again.
  expect(s().plan).toBeNull();
  expect(keys()).toEqual(was);
  reopenPlan();
  expect(s().plan).toMatchObject({ cut: true, items: fixed });
  dropPlan();
  expect(keys()).toEqual(was);

  // The same plan cut from the start: as it was before it was cut at all.
  const { before, plan: old } = cutPlanOf(s())!, plan = { ...old }, whole = [plan.part];
  useModel.setState({ now: before, past: [], future: [], names: {}, joined: null, selected: plan.part, plan });
  await quickReady();
  const shown = pieces();
  expect(shown).toEqual([...plan.items.filter((i) => i.on && i.object).map((i) => i.id), 'body'].sort());
  const ready: number[] = [];
  off = useModel.subscribe((n) => { if (n.cutSoFar) { expect(n.quick).not.toBeNull(); ready.push(Object.keys(n.cutSoFar.ready).length); } });
  const stop = stopSoon();
  expect(await cutPlan()).toBeNull();
  stop();
  off();
  expect(Math.max(...ready)).toBe(1);
  expect(s()).toMatchObject({ busy: null, splitting: null, cutSoFar: null, problem: null });
  expect(s().plan!.items).toBe(plan.items);
  expect(keys()).toEqual(whole);
  await quickReady();
  expect(pieces()).toEqual(shown);
  // Cut to the end after that, the preview goes.
  await cutPlan();
  await quickReady();
  expect(s()).toMatchObject({ plan: null, quick: null, problem: null });
  expect(keys().length).toBe(was.length);
}, 300_000);

it('cutting a plan is one operation: stopped, failed or closed at any moment, nothing is stored, lost or left behind', async () => {
  const { quickReady } = await import('./quick');
  const { moments, chosen } = await cutBall(), taken = s().now.parts.map((p) => p.key).sort();
  let seed = 7;
  const dice = (n: number): number => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return Math.floor((seed / 0x7fffffff) * n) % n; };
  const real = made.api as Asked, kept: unknown[] = [];
  vi.spyOn(modelLibrary, 'keep').mockImplementation((_, recipe) => { kept.push(structuredClone(recipe)); return Promise.resolve(true as never); });
  // Every call the cut waits for is a moment at which something can happen.
  let calls = 0, at = Infinity, then: () => void = () => undefined;
  workerForTest(Object.fromEntries(Object.keys(real).map((name) => [name, async (...a: unknown[]) => {
    if (s().splitting === 'on' && !ASIDE.has(name) && calls++ === at) then();
    const r = await real[name]!(...a);
    for (const p of [r, (r as { part?: unknown })?.part, ...((r as { parts?: unknown[] })?.parts ?? [])] as (PartData | undefined)[]) if (p?.picture && p.key !== 'body') seen.set(p.key, p);
    return r;
  }])) as never);
  useModel.setState({ id: 'ball' });
  /** All that is there, with what the worker has under each name. */
  const all = async (): Promise<Record<string, unknown>> => {
    const lists = [...s().past, s().now, ...s().future], names = [...new Set(lists.flatMap((l) => l.parts.map((p) => p.key)))].sort(), sizes: Record<string, number> = {};
    for (const k of names) sizes[k] = ((await real.planPieces!(k, [], [], true)) as { pieces: { volumeMm3: number }[] }).pieces[0]!.volumeMm3;
    // Undone and made again, a part of the same name is another one: each step knows its own size of it.
    return { lists: lists.map((l) => l.parts.map((p) => p.key).join()), now: s().past.length, sizes, names: { ...s().names }, held: ((await real.partKeys!()) as string[]).sort() };
  };
  const plate = { name: 'plate', widthMm: 256, depthMm: 256, heightMm: 256 } as const;
  expect(moments).toBeGreaterThan(8);
  while (s().past.length) await undoModel();
  // All cuts of the plan are one step.
  expect(s().future).toHaveLength(1);
  // The steps that can be redone, and a plan whose cuts give their parts the same names.
  await planParts(8, plate);
  s().plan!.items.forEach((_, k) => setPlanItem(k, { on: chosen.includes(k) }));
  // A correction that Undo would take back, and one that Redo would make again.
  const other = (k: number) => s().plan!.items.map((i, o) => (o === chosen[k] ? { ...i, on: false } : i));
  useModel.setState({ plan: { ...s().plan!, back: [other(0)], forth: [other(1)] } });
  const before = await all(), plan = s().plan!.items;
  /** What was changed before is stored by now. */
  const settled = async (): Promise<void> => { do await new Promise((r) => setTimeout(r, 150)); while (s().keeping); };
  for (let round = 0; round < 5; round++) {
    await settled();
    const how = ['stop', 'fail', 'close'][round % 3]!, stored = JSON.stringify(kept.at(-1)), count = kept.length;
    let during = '';
    calls = 0;
    at = [Math.floor(moments / 2), 4, 6, 1, moments - 2][round]! + dice(2);
    // Undo or Redo pressed in the middle of the cut does nothing either.
    then = (): void => { void (round % 2 ? undoModel() : redoModel()); if (how === 'fail') throw new Error('Array buffer allocation failed'); if (how === 'close') during = JSON.stringify(kept.at(-1)); stopSplitting(); };
    expect(await cutPlan(), `${how} at ${at}`).toBeNull();
    expect(calls, `${how} at ${at} came to pass`).toBeGreaterThan(at);
    at = Infinity;
    await quickReady();
    await settled();
    expect(kept.slice(count).map((r) => JSON.stringify(r)), `${how}, round ${round}`).toEqual([]);
    if (how === 'close') expect(during).toBe(stored);
    expect(s()).toMatchObject({ busy: null, splitting: null, cutSoFar: null });
    expect(!!s().problem).toBe(how === 'fail');
    expect(s().plan!.items.map((i) => i.on), `${how}, round ${round}`).toEqual(plan.map((i) => i.on));
    expect(s().plan).toMatchObject({ back: [plan.map(() => ({}))], forth: [plan.map(() => ({}))] });
    useModel.setState({ problem: null });
    expect(await all(), `${how}, round ${round}`).toEqual(before);
  }
  dropPlan();
  // All that could be redone still can, with the parts it had.
  while (s().future.length) await redoModel();
  expect(keys().sort()).toEqual(taken);
  for (const p of s().now.parts) expect(((await real.planPieces!(p.key, [], [], true)) as { pieces: { volumeMm3: number }[] }).pieces[0]!.volumeMm3 / p.volumeMm3).toBeCloseTo(1, 5);
}, 600_000);
