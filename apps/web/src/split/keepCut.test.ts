/** A plan of which a part could not be cut: the others stay, it is said why, and just that part is put right and cut. The app's own code and the model worker's, run here. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { ballObj } from './testBall';
import type { PartData } from './worker';

const made = vi.hoisted(() => ({ api: null as unknown, said: [] as string[] }));
vi.mock('../state/app', () => ({ toast: (t: string) => { made.said.push(t); } }));
vi.mock('comlink', () => ({ expose: (a: unknown) => { made.api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
await import('./worker');
// The skin of the ball is as rough as sand. These tests are about cutting again, so all of it is made smooth, however far that moves it; what may stay rough has tests of its own (evenOut).
Object.assign(splitterDefaults.even, { overMm: 5, mostMm: 5 });
const { cutPlan, cutPlanOf, cutRest, cutWaysOf, leaveOpen, modelLibrary, planParts, resizeModel, setPlanItem, redoModel, showOpen, undoModel, unfinished, useModel, workerForTest, fixPlan } = await import('./model');
const { closeWalk, cutAgain, useWalk, walkCut } = await import('./walk');
const { readRecipe } = await import('./recipe');

type Asked = Record<string, (...a: unknown[]) => unknown>;
beforeEach(() => { vi.stubGlobal('window', { setTimeout: () => 0, clearTimeout: () => undefined }); });
afterEach(() => { vi.unstubAllGlobals(); });

const seen = new Map<string, PartData>();
const corners = (key: string): string => { const { positions, indices } = seen.get(key)!.picture; return Array.from(indices, (i) => positions.subarray(3 * i, 3 * i + 3).join()).join(' '); };
const s = useModel.getState, keys = (): string[] => s().now.parts.map((p) => p.key);
const named = (name: string): string => { const k = keys().find((q) => s().names[q] === name); if (!k) throw new Error(`no ${name} in ${JSON.stringify(s().names)}`); return k; };
/** What the worker does in the place of a cut, by the name of the part that is being cut off. */
let instead: (name: string, own: () => unknown) => unknown = (_, own) => own();
/** A ball with knobs, and a plan that takes three of them off: their names. */
async function planBall(rows = 24): Promise<string[]> {
  const real = made.api as Asked, bytes = ballObj(1, rows);
  const desk = Object.fromEntries(Object.keys(real).map((name) => [name, async (...a: unknown[]) => {
    const of = /Cutting off (Knob \d+)/.exec(s().busy ?? '')?.[1], own = (): unknown => real[name]!(...a), r = await (name === 'cutOut' && of ? instead(of, own) : own());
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
  return taken.map((k) => `Knob ${k + 1}`);
}
afterEach(() => { instead = (_, own) => own(); });
const free = (): void => expect(s()).toMatchObject({ busy: null, splitting: null, cutSoFar: null, plan: null });

it('keeps the others when one cannot be cut, says why, and Fix cuts just that one', async () => {
  const names = await planBall(), [, two] = names;
  instead = (name, own) => { if (name === two) throw new Error('Something else is in its way.'); return own(); };
  const cut = await cutPlan();
  free();
  expect(cut!.open).toEqual([{ id: cut!.plan.items.find((i) => i.name === two)!.id, name: two, why: 'failed', text: 'Something else is in its way.' }]);
  // All the rest was done, the seams too.
  expect(cut).toMatchObject({ stopped: false });
  expect(cut!.rough).toBeUndefined();
  expect(keys()).toHaveLength(3);
  expect(unfinished(s())).toBe(true);
  const { id } = cut!.open![0]!, others = names.filter((n) => n !== two).map((n) => corners(named(n))).sort();
  // Where it still is.
  await showOpen(id);
  expect(s().selected).toBe(named('Body'));

  // Put right on the plan: it opens at that part, with the reason. Nothing changed, nothing cut.
  await walkCut(id);
  expect(s().plan!.walk).toBe(id);
  expect(useWalk.getState().stops[useWalk.getState().at]).toMatchObject({ id, doubt: { words: 'Something else is in its way.' } });
  await cutAgain();
  expect(cutPlanOf(s())!.open).toHaveLength(1);
  // Still not to be cut after a change: the others stay as they are, and it is said again.
  const change = async (mm: number): Promise<void> => { await walkCut(id); const was = s().plan!.items.find((i) => i.id === id)!.object; expect(await fixPlan({ kind: 'edge', part: s().plan!.items.findIndex((i) => i.id === id), mm })).toBeTruthy(); expect(s().plan!.items.find((i) => i.id === id)!.object).not.toBe(was); closeWalk(); await cutAgain(); };
  await change(3);
  free();
  expect(cutPlanOf(s())!.open).toMatchObject([{ id, why: 'failed' }]);
  expect(keys()).toHaveLength(3);
  instead = (_, own) => own();
  await change(3);
  free();
  expect(s().problem).toBeNull();
  expect(unfinished(s())).toBe(false);
  expect(keys()).toHaveLength(4);
  // The way each part came off is still known, though the plan is one step: connectors go along it.
  const ways = Object.keys(cutWaysOf(s(), keys()));
  for (const k of keys()) k.split('.').forEach((_, i, a) => expect(ways).toContain(a.slice(0, i + 1).join('.')));
  expect(names.filter((n) => n !== two).map((n) => corners(named(n))).sort()).toEqual(others);
}, 240_000);

it('leaves a part on the figure when that is chosen, and says no more of it', async () => {
  const names = await planBall();
  instead = (name, own) => { if (name === names[0]) throw new Error('No.'); return own(); };
  const cut = await cutPlan(), now = s().now;
  leaveOpen(cut!.open![0]!.id);
  expect(unfinished(s())).toBe(false);
  expect(s().now).toBe(now);
  expect(cutPlanOf(s())!.plan.items.find((i) => i.name === names[0])!.on).toBe(false);
}, 120_000);

it('keeps what was cut before the memory ran out or the library broke, and stores it once', async () => {
  const kept: unknown[] = [];
  vi.spyOn(modelLibrary, 'keep').mockImplementation((_, recipe) => { kept.push(structuredClone(recipe)); return Promise.resolve(true as never); });
  for (const words of ['Array buffer allocation failed', 'Unreachable: memory access out of bounds']) {
    const [one, two, three] = await planBall();
    useModel.setState({ id: `ball ${words.length}` });
    await vi.waitFor(() => expect(s().keeping).toBe(false));
    const count = kept.length;
    let during = -1;
    instead = (name, own) => { if (name !== two) return own(); during = kept.length; throw new Error(words); };
    const cut = await cutPlan();
    free();
    expect(during, words).toBe(count);
    expect(cut, words).toMatchObject({ stopped: true, rough: true, open: [{ name: two, why: 'failed' }, { name: three, why: 'stopped' }] });
    expect(s().names[named(one!)]).toBe(one);
    expect(s().problem).toMatch(/1 of 3 parts are cut and stay\.$/);
    await vi.waitFor(() => expect(kept.length).toBeGreaterThan(count), { timeout: 5000 });
    // It can be opened again, with that one cut.
    expect(readRecipe(kept.at(-1) as never)!.cuts.map((c) => c.part)).toEqual(s().now.cuts.map((c) => c.part));
    expect(s().now.cuts.length).toBeGreaterThan(0);
  }
}, 240_000);

it('cuts the others later, though there would be more parts than allowed at first', async () => {
  await planBall();
  const cut = await cutPlan(2);
  free();
  expect(cut!.open!.map((o) => o.why)).toEqual(['limit', 'limit']);
  await cutRest();
  free();
  expect(unfinished(s())).toBe(false);
  expect(keys()).toHaveLength(4);
  // As large as cut at once; its seams were made smooth in two goes, so not to the last corner.
  const sizes = (): number[] => s().now.parts.map((p) => p.volumeMm3).sort((a, b) => a - b), all = sizes();
  await planBall();
  await cutPlan();
  sizes().forEach((v, i) => expect(v / all[i]!).toBeCloseTo(1, 2));
}, 240_000);

it('names a part whose cut was taken back, as it broke the model into too many pieces, and cuts it later', async () => {
  const [one] = await planBall();
  // Of the first cut comes, beside its two parts, a heap of crumbs.
  instead = async (name, own) => { const r = (await own()) as { parts: PartData[] }; return name === one ? { ...r, parts: [...r.parts, ...Array.from({ length: 9 }, (_, k) => ({ ...r.parts[1]!, key: `${r.parts[1]!.key}.9${k}` }))] } : r; };
  const cut = await cutPlan(4), id = cut!.plan.items.find((i) => i.name === one)!.id;
  expect(cut!.open).toEqual([{ id, name: one, why: 'limit' }]);
  expect(made.said.at(-1)).toContain(one);
  expect(keys()).toHaveLength(3);
  instead = (_, own) => own();
  await cutRest();
  expect(unfinished(s())).toBe(false);
  expect(keys()).toHaveLength(4);
  expect(Object.values(s().names)).toContain(one);
}, 240_000);

it('has the plan again after Undo, with what was grouped, renamed and set in it, and the model it was made for', async () => {
  const [one, two] = await planBall(), at = s().plan!.items.findIndex((i) => i.name === one);
  // Two made one and renamed: what is left of them in the plan is one part that knows which it was made of.
  useModel.setState((n) => ({ plan: { ...n.plan!, back: [n.plan!.items], items: n.plan!.items.map((i) => (i.name === one ? { ...i, mine: true as const, group: { was: [i], order: [i.id], beside: [], rings: [] } } : i)) } }));
  setPlanItem(at, { name: 'My ear', connector: 'pin', tune: { gapMm: 0.3 } });
  const items = s().plan!.items, part = s().plan!.part, before = s().past.length;
  await cutPlan();
  free();
  const cut = keys();
  expect(Object.values(s().names)).toContain('My ear');
  undoModel();
  expect(keys()).toEqual([part]);
  expect(s().past).toHaveLength(before);
  expect(s().plan!.items).toEqual(items);
  expect(s().plan!.items[at]).toMatchObject({ name: 'My ear', connector: 'pin', tune: { gapMm: 0.3 }, group: { was: [{ name: one }] } });
  // Changed, cut again with Redo, and undone once more: the change is still there.
  setPlanItem(s().plan!.items.findIndex((i) => i.name === two), { name: 'Other ear' });
  redoModel();
  expect(s().plan).toBeNull();
  expect(keys()).toEqual(cut);
  undoModel();
  expect(s().plan!.items.map((i) => i.name)).toEqual(expect.arrayContaining(['My ear', 'Other ear']));
  // And it can be cut as it is.
  await cutPlan();
  free();
  expect(keys()).toHaveLength(4);
  expect(Object.values(s().names)).toEqual(expect.arrayContaining(['My ear', 'Other ear']));
}, 240_000);
