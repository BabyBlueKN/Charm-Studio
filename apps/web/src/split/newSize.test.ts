/** The same split at another size: the app's own code with a model worker for each size. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { CLEANUP, loadEngine, measureJoint, packCoats, coatsOn } from '@charm-studio/mesh';
import { giveRoom, pairsNow, whoGives, type RoomPart } from './rooms';
import { ballObj } from './testBall';
import type { ModelWorkerApi } from './worker';
import type { FilamentCoat } from './handPaint';
import type { ObjectStep, PegChoice } from './recipe';
import type { PlanItem, PlanState } from './model';

const made = vi.hoisted(() => ({ api: null as unknown, free: [] as unknown[], open: new Map<object, unknown>(), said: [] as string[] }));
vi.mock('../state/app', () => ({ toast: (t: string) => { made.said.push(t); } }));
vi.mock('comlink', () => ({ expose: (a: unknown) => { made.api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v, wrap: (w: object) => { const api = made.free.shift(); if (!api) throw new Error('Too many workers at once'); made.open.set(w, api); return api; } }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
type Job = (...a: unknown[]) => unknown;
/** What happens right before a job of a worker, once. */
const first: Record<string, () => void> = {};
const jobs = (api: Record<string, Job>): Record<string, Job> => Object.fromEntries(Object.keys(api).map((name) => [name, async (...a: unknown[]) => { const then = first[name]; delete first[name]; then?.(); return api[name]!(...a); }]));
for (let n = 0; n < 3; n++) { vi.resetModules(); await import('./worker'); made.free.push(jobs(made.api as Record<string, Job>)); }
const { changePaint, dropPlan, keepSplit, takeSplit, deletePart, openingNow, openWith, sourceNow, stepsNow, closeModel, cutPlan, cutPlanOf, cutWith, fixPlan, modelLibrary, openKeptModel, openModelFile, planParts, recutPlan, redoModel, renamePart, reopenPlan, resizeModel, lockPart, unlockParts, slantBack, resizeSplit, setPlanItem, stopStep, undoModel, useModel } = await import('./model');
const { heldBack, otherPart, pegsAt, planAt, recipeAt, sizeTries, stepAt, tallNow } = await import('./newSize');
const { TUNE_MOST, jointKey, readOverride, readRecipe, slantedCuts, layoutOf, PEG_LAYOUT } = await import('./recipe');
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
/** Two knobs cut off a ball, one with its edge moved by hand and a name of its own, the other with a peg asked for. */
async function split(): Promise<void> {
  await openModelFile(new File([ballObj(1, 30)], 'ball.obj'));
  await vi.waitFor(() => { expect(s().id).toBe('id'); expect(s().rough).not.toBeNull(); }, { timeout: 60_000 });
  await planParts(8, { name: 'plate', widthMm: 256, depthMm: 256, heightMm: 256 });
  const plan = s().plan!, { parts } = await desk().planLook(plan.part, plan.items.map((i) => (i.kind === 'plane' ? '' : i.object))), taken: number[] = [], far = 25 * (s().tallMm / 75);
  parts.forEach((p, k) => { if (p && taken.length < 2 && taken.every((o) => Math.hypot(...parts[o]!.at.map((v, d) => v - p.at[d]!)) > far)) taken.push(k); });
  s().plan!.items.forEach((_, k) => setPlanItem(k, { name: `knob ${k + 1}`, on: taken.includes(k), ...(k === taken[1] && { connector: 'peg' as const }) }));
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
    // The knob a peg was chosen for is glued on flat while it is small, and gets its peg once it is no small part any more: that is said.
    const how = (p: { clean?: { connectors: { kind: string }[] } | null }): string | undefined => p.clean?.connectors[0]?.kind, other = was.parts.map((p, i) => how(p) !== how(s().now.parts[i]!));
    expect(other).toEqual([k > 1, false, false]);
    if (k > 1) expect(made.said.at(-1)).toContain('Held in another way, as their new size asks for it: knob ');
    volumes().forEach((v, i) => other[i] || expect(Math.abs(v / (old[i]! * k ** 3) - 1), `part ${i} at ${k}`).toBeLessThan(0.25));
    const all = (l: number[]): number => l.reduce((a, b) => a + b, 0);
    expect(Math.abs(all(volumes()) / (all(old) * k ** 3) - 1)).toBeLessThan(0.005);
    expect(cutPlanOf(s())!.plan.items.filter((i) => i.on)).toHaveLength(2);
    // One step back to the very same parts, one forward, and back again.
    const now = s().now;
    expect(s().past).toHaveLength(now.cuts.filter((c) => !c.withLast).length + 1);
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

it('a slanted back is one step: Undo brings back the very same parts, locked parts are not cut again, and nothing changes when a cut fails', async () => {
  await openModelFile(new File([ballObj(1, 30)], 'ball.obj'));
  await vi.waitFor(() => { expect(s().id).toBe('id'); expect(s().rough).not.toBeNull(); }, { timeout: 60_000 });
  await resizeModel(150, 0);
  await vi.waitFor(() => expect(s().rough).not.toBeNull(), { timeout: 60_000 });
  await planParts(8, { name: 'plate', widthMm: 256, depthMm: 256, heightMm: 256 });
  const plan = s().plan!, { parts } = await desk().planLook(plan.part, plan.items.map((i) => (i.kind === 'plane' ? '' : i.object))), taken: number[] = [];
  parts.forEach((p, k) => { if (p && taken.length < 2 && taken.every((o) => Math.hypot(...parts[o]!.at.map((v, d) => v - p.at[d]!)) > 50)) taken.push(k); });
  plan.items.forEach((_, k) => setPlanItem(k, { name: `knob ${k + 1}`, on: taken.includes(k) }));
  await cutPlan();
  // As an older version kept it. Pegs are off: a part is locked with its connectors, and those are made in a worker that is not here.
  useModel.setState((n) => ({ pegs: { ...n.pegs, on: false, layout: 8 } }));
  const was = s().now, past = s().past, names = s().names, pegs = s().pegs, [key, other] = was.parts.filter((p) => slantedCuts(was.cuts, p.key)).map((p) => p.key);
  expect([key, other].every(Boolean)).toBe(true);
  // A part that is locked is there to stay as it is.
  await lockPart(other!, true);
  const locked = s().now;
  await slantBack(key!);
  expect(s().problem).toBe('Parts are locked, and a slanted back makes all of them again. Unlock them first.');
  expect(s().now).toBe(locked);
  await unlockParts([other!]);
  const before = s().now, steps = s().past;
  // The second cut fails: all is as it was, undo steps and connectors too.
  first.cutOut = () => { first.cutOut = () => { throw new Error('It is too thin.'); }; };
  await slantBack(key!);
  expect(s().problem).toBe('Cut 2 of 2 could not be made again: It is too thin. Nothing was changed.');
  expect([s().now, s().past, s().pegs]).toEqual([before, steps, pegs]);
  expect(s().now).toBe(before);
  // No other part than one that a cut of its own took off.
  useModel.setState({ problem: null });
  await slantBack('0.7');
  expect(s().now).toBe(before);
  await slantBack(key!);
  expect(s().problem).toBeNull();
  expect(s().now.cuts.map((c) => !!(c as ObjectStep).slant)).toEqual(was.cuts.map((c) => `${c.part}.1` === key));
  expect(keys()).toEqual(was.parts.map((p) => p.key));
  expect(s().names).toEqual(names);
  expect(s().pegs.layout).toBe(PEG_LAYOUT);
  expect(made.said.at(-1)).toMatch(/slanted back\. Undo brings the flat one back/);
  // The parts can still be gone over, and the plan knows of the slanted back.
  expect(cutPlanOf(s())?.plan.items.filter((i) => i.slant).map((i) => i.name)).toEqual([names[key!]]);
  const now = s().now;
  undoModel();
  expect(s().now).toBe(before);
  expect(s().pegs).toEqual(pegs);
  redoModel();
  expect(s().now).toBe(now);
  // And before it, step by step, all that was there.
  undoModel();
  for (let i = 0; i < 20 && s().past.length; i++) { undoModel(); await vi.waitFor(() => expect(s().busy).toBeNull(), { timeout: 60_000 }); }
  expect(s().past).toHaveLength(0);
  expect(keys()).toHaveLength(1);
  expect(past.length).toBeGreaterThan(0);
}, 900_000);
it('a straight cut whose seam was moved at one side is the same when opened again, and at another size', async () => {
  await straight();
  // The seam as it was cut, raised by up to 3 mm at one side.
  const old = s().now.cuts.find((c) => 'plane' in c)! as { plane: { normal: [number, number, number]; point: [number, number, number] } }, [low] = [...s().now.parts].sort((a, b) => a.min[2] - b.min[2]), z = low!.max[2], p = low!.shape.positions;
  const rim = Array.from({ length: p.length / 3 }, (_, i) => [p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!] as [number, number, number]).filter((q) => Math.abs(q[2] - z) < 0.005), wide = Math.max(...rim.map((q) => Math.hypot(q[0], q[1])));
  const line = Array.from({ length: 180 }, (_, i): [number, number, number] => { const a = (i * Math.PI) / 90; return [wide * Math.cos(a), wide * Math.sin(a), z + 3 * Math.max(0, Math.cos(a)) ** 3]; });
  undoModel();
  await cutWith({ part: keys()[0]!, plane: old.plane, at: null, bend: { line } }, 0, null);
  expect(s()).toMatchObject({ problem: null, busy: null });
  expect(keys()).toHaveLength(2);
  const cut = volumes(), top = Math.max(...s().now.parts.filter((q) => q.min[2] < 1).map((q) => q.max[2]));
  expect(top).toBeGreaterThan(z + 2);
  await kept();
  const tall = tallNow({ tallMm: s().tallMm, cuts: s().now.cuts });
  await resizeSplit(tall * 1.5);
  expect(s()).toMatchObject({ problem: null, busy: null });
  volumes().forEach((v, i) => expect(v / 1.5 ** 3 / cut[i]!).toBeCloseTo(1, 2));
  await kept();
  const large = volumes();
  closeModel();
  await openKeptModel('id');
  await vi.waitFor(() => expect(s().busy).toBeNull());
  expect(s().problem).toBeNull();
  expect(s().rest).toEqual([]);
  volumes().forEach((v, i) => expect(v).toBeCloseTo(large[i]!, 2));
}, 120_000);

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

it('a part that is held in another way at the new size may differ by how deep its seat or peg goes, and only then', () => {
  const at = (kind: string, depthMm: number, y: number, rest: number): Parameters<typeof otherPart>[0] => [{ key: '0.1', min: [0, y, 0], max: [9, 60, 9], clean: { connectors: [{ kind, depthMm }] } }, { key: '0.2', min: [0, 0, 0], max: [90, rest, 90], clean: null }];
  const big = (kind: string, y: number, rest: number): Parameters<typeof otherPart>[0] => at(kind, 8, y, rest).map((p) => ({ ...p, max: p.key === '0.1' ? [81, 540, 81] : [810, rest, 810] }));
  const was = at('seat', 0.8, 50, 51);
  expect(otherPart(was, big('peg', 440, 468), 9, 6)).toBeNull();
  expect(otherPart(was, big('seat', 440, 468), 9, 6)).toBe('0.1');
  expect(otherPart(was, big('peg', 430, 468), 9, 6)).toBe('0.1');
  expect(otherPart(was, big('peg', 450, 480), 9, 6)).toBe('0.2');
  expect(otherPart(was, big('peg', 450, 459).slice(0, 1), 9, 6)).toBe('0.2');
});

it('what is for the printer keeps its mm, places and lines go with the figure', () => {
  const at: [number, number, number] = [2, 4, 6], step = { part: '0', object: 'x', fill: true, connector: { kind: 'peg', gapMm: 0.15 }, plug: { share: 0.7, deepMm: 2 }, end: { normal: [0, 0, 1], point: at }, made: [1] } as unknown as ObjectStep;
  // A straight cut whose seam was moved at one side: the line goes along with the plane.
  expect(stepAt({ part: '0', plane: { normal: [0, 0, 1], point: [0, 0, 8] }, at: null, bend: { line: [[4, 0, 8], [0, 4, 10], [-4, 0, 8]] } }, 0.5)).toEqual({ part: '0', plane: { normal: [0, 0, 1], point: [0, 0, 4] }, at: null, bend: { line: [[2, 0, 4], [0, 2, 5], [-2, 0, 4]] } });
  expect(stepAt(step, 0.5)).toEqual({ part: '0', object: 'x', fill: true, connector: { kind: 'peg', gapMm: 0.15 }, plug: { share: 0.7, deepMm: 2 }, end: { normal: [0, 0, 1], point: [1, 2, 3] } });
  expect(sizeTries(step).map((q) => (q as ObjectStep).connector?.kind)).toEqual(['peg', 'auto', 'none']);
  // Made ready first: that stays at the size it was done at, and the size is a step after it; back at the old size there is none.
  const ready = { version: 1 as const, tallMm: 100, turns: 0, names: {}, cuts: [{ part: '0', smooth: { spots: [], triangles: [1], keepColours: true } }, { ...step, part: '0.1' }] }, half = recipeAt(ready, 0.5);
  expect(half).toMatchObject({ tail: 1, recipe: { tallMm: 100, cuts: [ready.cuts[0], { part: '0.1', size: { factor: 0.5 } }, { part: '0.1' }] } });
  expect(tallNow(half.recipe)).toBe(50);
  expect(recipeAt(half.recipe, 2).recipe.cuts).toHaveLength(2);
});

it('what a group was made of goes with the figure too, and how many parts there can be is asked for anew', () => {
  const part = (id: string, more: object = {}): PlanItem => ({ id, name: id, object: id, kind: 'plane', plane: { normal: [0, 0, 1], point: [2, 4, 6] }, supportSavedMm3: 8, on: true, connector: 'peg', ...more }) as unknown as PlanItem;
  const inner = part('p3', { group: { was: [part('p1'), part('p2')], order: [], beside: [], rings: [] } }), group = part('p5', { group: { was: [inner, part('p4')], order: ['p3', 'p4'], beside: [], rings: [] } });
  const plan = { part: '0', items: [group], byShape: true, levels: { least: 1, most: 9, off: 0 }, unsplit: { before: [part('p4')], made: [], now: {}, levels: { least: 1, most: 9, off: 0 } }, back: [[group]] } as unknown as PlanState, now = planAt(plan, 0.5);
  const all = (i: PlanItem): PlanItem[] => [i, ...(i.group?.was ?? []).flatMap(all)], every = [...now.items, ...now.back![0]!, ...now.unsplit!.before].flatMap(all);
  expect(every).toHaveLength(11);
  for (const i of every) expect([i.plane!.point, i.supportSavedMm3]).toEqual([[1, 2, 3], 1]);
  expect(now.items[0]!.group!.order).toEqual(['p3', 'p4']);
  expect([now.levels, now.unsplit!.levels, now.byShape]).toEqual([undefined, undefined, true]);
});

it('a straight cut whose seam was moved goes with the figure in the plan as it does among the steps', () => {
  const at = [{ centre: [1, 2, 3], areaMm2: 5, reachMm: 4 }], line = [[1, 0, 3], [0, 1, 4], [-1, 0, 3]], plane = { normal: [0, 0, 1], point: [0, 0, 3] };
  const item = (bent: object): PlanItem => planAt({ part: '0', items: [{ id: 'p1', name: 'Arm', object: '', kind: 'colour', supportSavedMm3: 0, on: true, connector: 'peg', bent }] } as unknown as PlanState, 2).items[0]!;
  const step = stepAt({ part: '0', plane, at, bend: { line } } as never, 2) as unknown as { plane: object; at: object; bend: { line: object } };
  expect(item({ plane, at, line }).bent).toEqual({ plane: step.plane, at: step.at, line: step.bend.line });
  expect(step).toMatchObject({ plane: { point: [0, 0, 6] }, at: [{ centre: [2, 4, 6], areaMm2: 20, reachMm: 8 }], bend: { line: [[2, 0, 6], [0, 2, 8], [-2, 0, 6]] } });
  // All its places, and not yet known which: both stay what they are.
  expect(item({ plane, at: null }).bent).toEqual({ plane: step.plane, at: null });
  expect(item({ plane }).bent).toEqual({ plane: step.plane });
});

it('keeps connectors set by hand within what can be stored, and names their joints', () => {
  const pegs: PegChoice = { on: true, gapMm: 0.15, joints: { '0.1|0.2': { mode: 'pin', count: 2, betweenMm: 70, at: [-150, 10] }, '0.1|0.3': { mode: 'on', widthMm: 6 } } };
  const two = pegsAt(pegs, 2).joints!;
  expect(two['0.1|0.2']).toEqual({ mode: 'pin', count: 2, betweenMm: TUNE_MOST.betweenMm, at: [-TUNE_MOST.atMm, 20] });
  for (const c of Object.values(two)) expect(readOverride(c)).toEqual(c);
  expect(heldBack(pegs, 2)).toEqual(['0.1|0.2']);
  expect(heldBack(pegs, 1.2)).toEqual([]);
});

async function straight(data = ballObj(1, 12)): Promise<void> {
  await openWith('ball.obj', 'Test', data, () => ({
    version: 1, turns: 0, tallMm: 60, names: {}, clean: { on: true, one: [] },
    cuts: [{ part: '0', plane: { normal: [0, 0, 1], point: [0, 0, 23] }, at: null, seams: CLEANUP }],
  }));
  await kept();
  expect(keys()).toHaveLength(2);
}

it.each([['had pegs of an older layout', true, 8], ['had no pegs', false, undefined]] as const)('one more cut in a split that %s leaves its other joints as they are', async (_, on, layout) => {
  await straight(ballObj(1, 30));
  const pegs: PegChoice = { on, gapMm: 0.15, ...(layout && { layout }) };
  useModel.setState({ pegs });
  const [low, high] = [...s().now.parts].sort((a, b) => a.min[2] - b.min[2]).map((p) => p.key);
  useModel.setState({ selected: high! });
  await planParts(8, { name: 'plate', widthMm: 256, depthMm: 256, heightMm: 256 });
  const knob = s().plan!.items.findIndex((i) => i.kind !== 'plane');
  s().plan!.items.forEach((_, k) => setPlanItem(k, { name: `knob ${k}`, on: k === knob, connector: 'peg' }));
  await cutPlan();
  expect(s().problem).toBeNull();
  const older = { ...(layout && { layout }), cuts: ['0'] };
  expect(s().pegs).toMatchObject({ on: true, layout: PEG_LAYOUT, older });
  const [a, b] = keys().filter((k) => k !== low);
  expect([layoutOf(s().pegs, jointKey(low!, a!)), layoutOf(s().pegs, jointKey(low!, b!)), layoutOf(s().pegs, jointKey(a!, b!))]).toEqual([layout ?? 1, layout ?? 1, PEG_LAYOUT]);
  await kept();
  expect((file.recipe as { pegs: PegChoice }).pegs.older).toEqual(older);
  expect(readRecipe(structuredClone(file.recipe))!.pegs!.older).toEqual(older);
  undoModel();
  expect(s().pegs).toEqual(pegs);
  redoModel();
  expect(s().pegs.older).toEqual(older);
}, 300_000);

it('keeps a deleted part out of the shared model, including on reopen, and undoes size and deletion separately', async () => {
  await straight();
  const opening = openingNow(), source = sourceNow(), [left, gone] = keys();
  await deletePart(gone!, 'Part');
  const old = s().now;
  const reading = resizeSplit(90);
  stopStep();
  await reading;
  expect(s().now).toBe(old);
  expect(s().busy).toBeNull();
  await resizeSplit(90);
  expect(s().problem).toBeNull();
  expect(keys()).toEqual([left]);
  expect(openingNow()).toBe(opening);
  expect(sourceNow()).toBe(source);
  expect(stepsNow().steps.cuts.at(-1)).toMatchObject({ part: gone, drop: true });
  undoModel();
  expect(s().now).toBe(old);
  undoModel();
  expect(keys()).toHaveLength(2);
  redoModel();
  redoModel();
  expect(s().tallMm).toBe(90);
  await kept();
  closeModel();
  await openKeptModel('id');
  expect(keys()).toEqual([left]);
  expect(s().rest).toEqual([]);
}, 60_000);

it('a kept split made again at another size has the filament of whole parts, and says where strokes by hand could not come along', async () => {
  await split();
  const [stroked, whole] = keys() as [string, string], coat: FilamentCoat = { productId: 'test', colour: 'Blue', hex: '#0000ff' }, skin = (await desk().paintSkin(stroked, 1))!, count = (await desk().paintSkin(whole, 1))!.source.length;
  changePaint({ on: true, hand: { [stroked]: packCoats<FilamentCoat>(Uint8Array.from(skin.source, (_, i) => i % 2), [coat]), [whole]: { triangles: count, coats: [coat] } } });
  await kept();
  await keepSplit();
  await kept();
  while (keys().length > 1) { undoModel(); await vi.waitFor(() => expect(s().busy).toBeNull(), { timeout: 60_000 }); }
  dropPlan();
  await cutWith({ part: '0', plane: { normal: [0, 0, 1], point: [0, 0, 0.55 * s().tallMm] }, at: null, seams: CLEANUP }, 0, null);
  await resizeSplit(1.5 * tallNow({ tallMm: s().tallMm, cuts: s().now.cuts }));
  expect(s().problem).toBeNull();
  const said = made.said.length;
  expect(await takeSplit(s().splits[0]!.id)).toBe(true);
  const now = (await desk().paintSkin(whole, 1))!.source.length;
  // Else this shows nothing.
  expect(now).not.toBe(count);
  expect(s().paint.hand).toEqual({ [whole]: { triangles: now, coats: [coat] } });
  expect(made.said.slice(said).filter((t) => t.includes('painted by hand'))).toEqual([`Made at another size than it was painted at, “Split 1” has lost what was painted by hand on “${s().names[stroked]}”. Please paint it again.`]);
}, 300_000);
it('cancelling a second size preserves Redo, filament strokes, clean colours and the stored steps', async () => {
  await straight();
  const [key, other] = keys() as [string, string], skin = (await desk().paintSkin(key, 1))!, all = (await desk().paintSkin(other, 1))!;
  const coat = { productId: 'test', colour: 'Blue', hex: '#0000ff' };
  const strokes = packCoats<FilamentCoat>(Uint8Array.from(skin.source, (v, i) => Number(v >= 0 && i % 2 === 0)), [coat]);
  changePaint({ on: true, hand: { [key]: strokes, [other]: { triangles: all.source.length, coats: [coat] } } });
  const old = s().paint, tidy = s().tidyColours;
  await resizeSplit(90);
  expect(s().problem).toBeNull();
  const now = s().now, painted = s().paint, mesh = (await desk().paintSkin(key, 1))!;
  expect(painted.hand![other]!.coats).toEqual([coat]);
  expect(painted.hand![key]!.coats[0]).toMatchObject(coat);
  const on = coatsOn(painted.hand![key]!, mesh.source.length)!;
  expect(on.some(Boolean)).toBe(true);
  expect(on.some((v, i) => !v && mesh.source[i]! >= 0)).toBe(true);
  expect(s().tidyColours).toEqual(tidy);
  undoModel();
  expect(s().paint).toBe(old);
  await kept();
  const was = s(), saved = structuredClone(file.recipe);
  first.cut = stopStep;
  await resizeSplit(80);
  expect(s().now).toBe(was.now);
  expect(s().future).toBe(was.future);
  expect(s().paint).toBe(old);
  expect(file.recipe).toEqual(saved);
  redoModel();
  expect(s().now).toBe(now);
  expect(s().paint).toBe(painted);
}, 60_000);

it('rebuilds the joint on the new faces and gives it the same measured room in mm', async () => {
  const engine = await loadEngine(), solid = engine.Manifold.cylinder(60, 15, 12, 64).refineToLength(3), g = solid.getMesh();
  const lines: string[] = [];
  for (let i = 0; i < g.vertProperties.length; i += 3) lines.push('v ' + g.vertProperties.slice(i, i + 3).join(' '));
  for (let i = 0; i < g.triVerts.length; i += 3) lines.push('f ' + g.triVerts.slice(i, i + 3).map((v) => v + 1).join(' '));
  solid.delete();
  await straight(new TextEncoder().encode(lines.join('\n')).buffer);
  const before = s().now.seats;
  for (const tall of [60, 90]) {
    if (tall !== 60) { await resizeSplit(tall); expect(s().now.seats).not.toBe(before); }
    expect(high()).toBeCloseTo(tall);
    const parts = await Promise.all(keys().map(async (key): Promise<RoomPart> => {
      const mesh = (await desk().paintSkin(key, 1))!;
      return { mesh, plain: mesh, key, down: [0, 0, -1] };
    }));
    const pairs = pairsNow(keys(), s().now.seats!), { gives } = whoGives(parts, pairs);
    // The other one only has its first layer set back, for the plate: that is not what is measured here.
    const room = gives.filter((g) => g.to.length);
    expect(room).toHaveLength(1);
    const whole = (await desk().paintSkin('0', 1))!;
    const { from, to } = room[0]!, r = giveRoom(engine, parts[from]!, to, (i) => parts[i]!.plain, () => whole);
    expect(r.rooms.made).toBe(1);
    const { goes, stays, seat } = pairs[0]!, at = (i: number) => i === from ? r.mesh : parts[i]!.mesh;
    const sizes = splitterDefaults.jointRoom, gap = measureJoint(at(goes), at(stays), sizes, { way: seat.way! })!;
    expect(gap.touchRimMm).toBeCloseTo(0, 2);
    expect(gap.touchInsideMm).toBeGreaterThan(sizes.rimMm);
    expect(gap.insideMm).toBeCloseTo(sizes.flatMm, 2);
  }
}, 60_000);

it('a figure made much larger opens again with two pins that were set far apart', async () => {
  await straight();
  const [a, b] = keys() as [string, string], joint = jointKey(a, b);
  useModel.setState((n) => ({ pegs: { ...n.pegs, on: true, joints: { [joint]: { mode: 'pin', count: 2, betweenMm: 70 } } }, names: { [a]: 'Left', [b]: 'Right' } }));
  made.said.length = 0;
  await resizeSplit(120);
  expect(s().problem).toBeNull();
  expect(s().pegs.joints![joint]).toMatchObject({ betweenMm: TUNE_MOST.betweenMm });
  expect(made.said.at(-1)).toMatch(/connectors of (Left and Right|Right and Left) are as far out/);
  await kept();
  expect(readRecipe(structuredClone(file.recipe))).not.toBeNull();
  closeModel();
  await openKeptModel('id');
  expect(s().problem).toBeNull();
  expect(keys()).toHaveLength(2);
  expect(s().tallMm).toBe(120);
}, 60_000);

it('after two sizes the second Undo says that the first is no longer kept, and only the third takes back a cut', async () => {
  await straight();
  await resizeSplit(90);
  await resizeSplit(45);
  expect(s().problem).toBeNull();
  undoModel();
  expect(s().tallMm).toBe(90);
  made.said.length = 0;
  undoModel();
  expect(made.said).toHaveLength(1);
  expect(made.said[0]).toMatch(/60 mm is no longer kept/);
  expect(s().tallMm).toBe(90);
  expect(keys()).toHaveLength(2);
  // What was undone before is still there to be done again.
  expect(s().future).toHaveLength(1);
  undoModel();
  expect(keys()).toHaveLength(1);
}, 60_000);

it('says that protected places were let go, and leaves hollow parts as they were chosen', async () => {
  await straight();
  useModel.setState({ spared: { cuts: 0, faces: [1] } as never });
  made.said.length = 0;
  await resizeSplit(90);
  expect(s().problem).toBeNull();
  expect(made.said.at(-1)).toMatch(/protected places were let go/);
  const hollow = { [keys()[0]!]: { on: true } } as never;
  useModel.setState({ hollow });
  undoModel();
  expect(s().tallMm).toBe(60);
  expect(s().hollow).toBe(hollow);
}, 60_000);

it('takes places that were left as they are along to the new size', () => {
  const left = [{ at: [10, -4, 60] as [number, number, number], hex: '#ffcc00' }], r = { version: 1 as const, tallMm: 100, turns: 0, names: {}, left, cuts: [{ part: '0', smooth: { spots: [], triangles: [1], keepColours: true } }] };
  expect(recipeAt(r, 0.5).recipe.left).toEqual([{ at: [5, -2, 30], hex: '#ffcc00' }]);
  expect(recipeAt({ ...r, cuts: [] }, 2).recipe.left).toEqual([{ at: [20, -8, 120], hex: '#ffcc00' }]);
});
