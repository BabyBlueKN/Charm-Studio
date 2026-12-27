/** After a plan was cut: one part is put right on the plan, and only that is cut again. The app's own code and the model worker's, run here. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ModelWorkerApi, PartData } from './worker';

const made = vi.hoisted(() => ({ api: null as unknown, said: [] as string[] }));
vi.mock('../state/app', () => ({ toast: (t: string) => { made.said.push(t); } }));
vi.mock('comlink', () => ({ expose: (a: unknown) => { made.api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
await import('./worker');
const { cutPlan, cutPlanOf, dropPlan, fixPlan, planParts, recutPlan, redoModel, reopenPlan, resizeModel, setPlanItem, stopSplitting, toRecut, undoModel, useModel, workerForTest } = await import('./model');
const { cleanAsk, readRecipe, seamsOf } = await import('./recipe');

type Asked = Record<string, (...a: unknown[]) => unknown>;
type D3 = readonly [number, number, number];
beforeEach(() => { vi.stubGlobal('window', { setTimeout: () => 0, clearTimeout: () => undefined }); });
afterEach(() => { vi.unstubAllGlobals(); });

/** A blue ball of 30 mm with four knobs of other colours that stick out: a head, two arms and a tail. */
const way = (x: number, y: number, z: number): D3 => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; };
/** None on the middle, and no two that mirror one another: those would be taken for a left and a right half. */
const KNOBS: readonly { at: D3; colour: string }[] = [{ at: way(0.5, 0.1, 1), colour: '0.9 0.1 0.1' }, { at: way(1, 0.5, -0.1), colour: '0.1 0.7 0.2' }, { at: way(-1, -0.2, 0.3), colour: '0.9 0.8 0.1' }, { at: way(0.4, -1, 0.1), colour: '0.9 0.4 0.9' }];
function ballObj(): ArrayBuffer {
  const rows = 60, cols = 120, at: { p: string; colour: string }[] = [], v: string[] = [], f: string[] = [];
  const far = (d: D3): { l: number; colour: string } => KNOBS.reduce((r, k) => {
    const to = d[0] * k.at[0] + d[1] * k.at[1] + d[2] * k.at[2], inside = 28 * 28 * (to * to - 1) + 100, l = inside > 0 && to > 0 ? 28 * to + Math.sqrt(inside) : 0;
    return l > r.l ? { l, colour: k.colour } : r;
  }, { l: 30, colour: '0.1 0.2 0.8' });
  for (let i = 0; i <= rows; i++) for (let j = 0; j < cols; j++) {
    const a = (Math.PI * i) / rows, b = (2 * Math.PI * j) / cols, d = [Math.sin(a) * Math.cos(b), Math.sin(a) * Math.sin(b), Math.cos(a)] as const, { l, colour } = far(d);
    at.push({ p: d.map((c) => (l * c).toFixed(4)).join(' '), colour });
  }
  // One colour for each triangle.
  const face = (a: number, b: number, c: number): void => { for (const k of [a, b, c]) v.push(`v ${at[k]!.p} ${at[a]!.colour}`); f.push(`f ${v.length - 2} ${v.length - 1} ${v.length}`); };
  const id = (i: number, j: number): number => (i === 0 ? 0 : i === rows ? rows * cols : i * cols + (j % cols));
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    if (i > 0) face(id(i, j), id(i + 1, j), id(i, j + 1));
    if (i < rows - 1) face(id(i, j + 1), id(i + 1, j), id(i + 1, j + 1));
  }
  return new TextEncoder().encode([...v, ...f].join('\n')).buffer as ArrayBuffer;
}
const seen = new Map<string, PartData>();
const corners = (key: string): string => { const { positions, indices } = seen.get(key)!.picture; return Array.from(indices, (i) => positions.subarray(3 * i, 3 * i + 3).join()).join(' '); };
const s = useModel.getState, keys = (): string[] => s().now.parts.map((p) => p.key);
const named = (name: string): string => { const k = keys().find((q) => s().names[q] === name); if (!k) throw new Error(`no ${name} in ${JSON.stringify(s().names)}`); return k; };
/** A part of the plan cut from the body, by the way it looks. */
async function cutBall(): Promise<{ names: string[]; calls: string[] }> {
  const real = made.api as Asked, calls: string[] = [], bytes = ballObj();
  const desk = Object.fromEntries(Object.keys(real).map((name) => [name, async (...a: unknown[]) => {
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
  return { names, calls };
}

it('cuts only the changed part again, keeps the others to the last corner, and Undo brings all of it back', async () => {
  const { names, calls } = await cutBall(), was = keys(), before = s().now, sides = (n: string): number => { const p = s().now.parts.find((q) => q.key === named(n))!; return p.max.reduce((a, v, k) => a + v - p.min[k]!, 0); }, small = sides(names[0]!);
  expect(names.length).toBeGreaterThanOrEqual(3);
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
  const last = keys();

  // One step back each, and forth.
  await undoModel();
  expect(keys()).toEqual(mid);
  await undoModel();
  expect(keys()).toEqual(was);
  expect(cutPlanOf(s())).not.toBeNull();
  await redoModel();
  await redoModel();
  expect(keys()).toEqual(last);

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
    else if ('rejoin' in c) there((await api.rejoin(c.part, c.rejoin.whole, c.rejoin.gaps)).part);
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
  expect(s().plan).toMatchObject({ cut: true, items: fixed });
  dropPlan();
  expect(keys()).toEqual(was);

  // The same plan cut from the start.
  reopenPlan();
  const plan = { ...s().plan!, cut: undefined }, whole = [plan.part];
  useModel.setState({ plan });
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
