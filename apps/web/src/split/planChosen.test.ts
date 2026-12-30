/** Parts chosen together: made one, taken apart exactly as they were, divided, and kept with the model. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../state/app', () => ({ toast: vi.fn() }));
vi.mock('comlink', async (original) => ({ ...(await original<typeof import('comlink')>()), proxy: <T>(v: T) => v }));

import { nameFromCut, renamePart, undoModel, redoModel, BODY, betweenChosen, leaveBetween, cancelModel, choosePlanItem, choosePlanSeveral, partsChosen, drawPlanLine, groupPlanItems, lockPlanItem, planLine, setPlanCount, setPlanGaps, setPlanItem, splitByColour, stepPlan, planLevelsBack, takeMixed, ungroupPlanItem, unsplitPlan, useModel, workerForTest, type ModelPart, type PlanItem, type PlanState } from './model';
import { PlanName } from './PlanName';
import { keepTune } from './joinView';
import { toast } from '../state/app';
import { lastId, planToSave, readPlan } from './savedPlan';
import { readRecipe } from './recipe';
import type { HadPart } from './shapeLevels';

const s = () => useModel.getState(), plan = (): PlanState => s().plan!, names = () => plan().items.map((i) => i.name), named = (name: string): PlanItem => plan().items.find((i) => i.name === name)!;
/** Skin, in this test, is the letters of a text. */
const found = (name: string, object = name) => ({ name, kind: 'colour' as const, chosen: true as const, why: 'natural' as const, object, rgb: [1, 2, 3] as [number, number, number], suggested: 'peg' as const, supportSavedMm3: 0 as const, changesSaved: 0 as const, gainMm3: 0 as const });
let apart: number[] = [], lined: number[] = [], between: number[] = [], levels = 0, order: number[] = [], taken: { on: number; had: number }[] = [], knew: string[][] = [];
beforeEach(() => {
  vi.stubGlobal('window', globalThis);
  [apart, between, levels, order, taken, knew] = [[], [], 0, [], [], []];
  workerForTest({
    planShow: async (_: string, _o: string[], _e: unknown, l: number[] = []) => { lined = l; return {}; }, planLit: async () => ({}),
    planLevel: async (_: string, count: number, had: HadPart[]) => { levels++; return { items: had.flatMap((h, i) => (h.keep ? [{ ...found(h.object), had: i }] : [])), levels: { at: count, least: 2, most: 30 }, shown: {} }; },
    planTake: async (_: string, pieces: number[], had: HadPart[], on: number) => { taken.push({ on, had: had.length }); return pieces[0] === 9 ? null : found('Green', 'g'); },
    plan: async () => ({ levels: { at: 5, least: 2, most: 30 } }), planKnow: async (_: string, objects: string[]) => { knew.push(objects); },
    planGroup: async (_: string, objects: string[], its: number[]) => ({ objects: objects.map((o, i) => (i === its[0] ? its.map((k) => objects[k]).join('') : its.includes(i) ? '' : o)), at: its[0]!, mm2: its.map((k) => objects[k]!.charCodeAt(0)), suggested: 'peg', apart: its.length > 2 ? [] : apart, between: its.length > 2 ? [] : between }),
    planUngroup: async (_: string, _o: string[], _a: number, list: number[], texts: string[]) => { order = list; return texts; },
    planAcross: async (_: string, objects: string[], i: number) => (i < 0 ? [{ object: 'x', suggested: 'peg' }] : [{ object: `${objects[i]}s`, suggested: 'peg' }, { object: `${objects[i]}l`, suggested: 'bars' }]),
  } as never);
  const items = ['AAAA', 'BBBB', 'CCCC', 'DDDD'].map((o, i): PlanItem => ({ ...found(`Part ${o[0]}`, o), on: true, connector: 'auto', given: `Part ${o[0]}`, id: `p10${i + 1}` }));
  const part: ModelPart = { key: '0', shape: {} as ModelPart['shape'], volumeMm3: 4000, min: [0, 0, 0], max: [20, 20, 20], way: [0, 0, 0], number: 1 };
  useModel.setState({ phase: 'open', inView: true, id: null, busy: null, finding: null, problem: null, now: { parts: [part], cuts: [] }, past: [], future: [], selected: '0', names: {}, hidden: [],
    plan: { part: '0', most: 6, plate: { name: 'a', widthMm: 200, depthMm: 200, heightMm: 200 }, items, shown: {} as PlanState['shown'], edit: null, straight: false, smoothed: 0, after: null, levels: { least: 2, most: 30, off: 0 } } });
});
afterEach(() => { vi.unstubAllGlobals(); });
const choose = (...ids: string[]): void => ids.forEach((id, i) => choosePlanItem(id, i > 0));

it('chooses one, several with a key held or the switch on, and none again', () => {
  choosePlanItem('p101'); choosePlanItem('p102');
  expect(partsChosen(plan())).toEqual(['p102']);
  choosePlanItem('p103', true); choosePlanItem(BODY, true); choosePlanItem('p102', true);
  expect(partsChosen(plan())).toEqual(['p103', BODY]);
  cancelModel();
  expect(partsChosen(plan())).toEqual([]);
  expect(s().plan).not.toBeNull();
  choosePlanSeveral(true);
  choosePlanItem('p101'); choosePlanItem('p102');
  setPlanItem(0, { on: false });
  expect(partsChosen(plan())).toEqual(['p102']);
});
it('makes them one with the name of the largest, and gives them back exactly, also after other changes', async () => {
  setPlanItem(1, { name: 'My sleeve', connector: 'pin', tune: { gapMm: 0.3 } });
  const before = plan().items;
  choose('p101', 'p102', 'p103');
  await groupPlanItems();
  expect(names()).toEqual(['Part C', 'Part D']);
  expect(plan().items[0]).toMatchObject({ connector: 'auto', object: 'AAAABBBBCCCC', mine: true });
  const id = plan().items[0]!.id;
  setPlanItem(0, { name: 'Hair' });
  setPlanItem(1, { name: 'Skirt' });
  for (const n of [2, 6, 12]) await setPlanCount(n);
  expect(names()[0]).toBe('Hair');
  await ungroupPlanItem(id);
  expect(plan().items.slice(0, 3)).toEqual(before.slice(0, 3));
  expect(names()).toContain('Skirt');
  // One step each, and the group with its name is back.
  stepPlan('back');
  expect(names()).toContain('Hair');
});
it('gives back a member in its old place beside the others', async () => {
  choose('p102', 'p104');
  await groupPlanItems();
  await ungroupPlanItem(plan().items[1]!.id);
  expect(names()).toEqual(['Part A', 'Part B', 'Part C', 'Part D']);
  expect(order).toEqual([0, -1, 2, -2]);
});
it('groups nothing that does not touch, is locked or cut straight, and says so', async () => {
  const before = plan().items;
  apart = [2];
  choose('p101', 'p103');
  await groupPlanItems();
  expect(s().problem).toContain('“Part C” does not touch the others');
  apart = [];
  lockPlanItem('p101', true);
  await groupPlanItems();
  expect(s().problem).toContain('is locked');
  lockPlanItem('p101', false);
  expect(plan().items).toEqual(before);
});
it('offers to take along what lies between, and leaves all as it is on a no or another choice', async () => {
  const before = plan().items;
  [apart, between] = [[2], [1]];
  choose('p101', 'p103');
  await groupPlanItems();
  expect(s().problem).toBeNull();
  expect(betweenChosen(plan())).toEqual({ take: ['p102'], words: '“Part B” lies between them. Take it too?' });
  leaveBetween();
  expect(betweenChosen(plan())).toBeNull();
  await groupPlanItems();
  choosePlanItem('p104', true);
  expect(betweenChosen(plan())).toBeNull();
  choosePlanItem('p104', true);
  expect(plan().items).toBe(before);
  await groupPlanItems(['p102']);
  expect(plan().items).toHaveLength(2);
  expect(plan().items[0]!.group!.was.map((i) => i.id)).toEqual(['p101', 'p102', 'p103']);
  expect(plan().between).toBeUndefined();
  stepPlan('back');
  // One that is locked is said, not offered.
  lockPlanItem('p102', true);
  choose('p101', 'p103');
  await groupPlanItems();
  expect(betweenChosen(plan())).toBeNull();
  expect(s().problem).toContain('“Part B” lies between them. “Part B” is locked.');
});
it('leaves parts on the body that are chosen with it, as one step', async () => {
  choose('p101', 'p102', BODY);
  await groupPlanItems();
  expect(plan().items.map((i) => i.on)).toEqual([false, false, true, true]);
  stepPlan('back');
  expect(plan().items.every((i) => i.on)).toBe(true);
});
it('says by name which separate rim is switched off by a group, and Ungroup brings it back', async () => {
  const ring = (): PlanItem => ({ ...found('Shell rim', 'R'), on: true, connector: 'none', id: 'p109', band: { round: 'AAAA', loop: [], way: [0, 0, 1] } as unknown as PlanItem['band'] } as PlanItem), withRing = (): void => useModel.setState((n) => ({ plan: { ...n.plan!, items: [...n.plan!.items, ring()] } }));
  const rim = (): PlanItem => named('Shell rim');
  withRing();
  choose('p101', 'p102');
  await groupPlanItems();
  expect(rim().on).toBe(false);
  expect(toast).toHaveBeenLastCalledWith(expect.stringMatching(/^Grouped as “Part B”\. “Shell rim” is no part of its own any more.*Ungroup brings it back\.$/), 'info', expect.any(Number));
  await ungroupPlanItem(plan().items[0]!.id);
  expect(rim().on).toBe(true);
  // With the body among them, too.
  choose('p101', BODY);
  await groupPlanItems();
  expect(rim().on).toBe(false);
  expect(toast).toHaveBeenLastCalledWith(expect.stringContaining('“Shell rim” is no part of its own any more'), 'success', expect.any(Number));
});
it('divides only the chosen part, by colour and by a line, with one step back each', async () => {
  const before = plan().items;
  choose('p102');
  await splitByColour('p102', { items: [found('Part A', 'B1'), found('Part B', 'BBBB')], stays: [], narrow: null });
  expect(plan().items.map((i) => i.object)).toEqual(['AAAA', 'B1', 'BBBB', 'CCCC', 'DDDD']);
  expect(new Set(names()).size).toBe(5);
  expect(named('Part B').id).toBe('p102');
  unsplitPlan();
  expect(plan().items).toEqual(before);
  stepPlan('back'); stepPlan('back');
  expect(plan().items).toEqual(before);
  choosePlanItem('p103');
  expect(planLine([0, 0, 0], [[0, 1, 0], [1, 1, 0]])).toBe(false);
  drawPlanLine('straight');
  expect(planLine([0, 0, 0], [[0, 1, 0], [1, 1, 0]])).toBe(true);
  await vi.waitFor(() => expect(plan().items).toHaveLength(5));
  expect(plan().line).toBeUndefined();
  expect(plan().items.map((i) => i.object)).toEqual(['AAAA', 'BBBB', 'CCCCs', 'CCCCl', 'DDDD']);
  expect(named('Part C').id).toBe('p103');
  expect(names()).toContain('Part C 2');
  // The smaller one ends at the drawn line, and is shown so.
  await vi.waitFor(() => expect(lined).toEqual([2]));
  await vi.waitFor(() => expect(levels).toBeGreaterThan(1));
});
it('goes on being a group once the gaps of a fit test are chosen for all', async () => {
  choose('p101', 'p102');
  await groupPlanItems();
  setPlanGaps({ peg: 0.21 });
  await ungroupPlanItem(plan().items[0]!.id);
  expect(named('Part A').tune).toEqual({ gapMm: 0.21 });
});
it('is kept with the model and read back the same, and a damaged or older one opens without it', async () => {

  choose('p101', 'p102');
  await groupPlanItems();
  const saved = JSON.parse(JSON.stringify(planToSave(plan(), 0))) as unknown, recipe = { version: 1, tallMm: 100, turns: 0, cuts: [], names: {} };
  expect(readRecipe({ ...recipe, plan: saved })!.plan!.items[0]!.object).toBe('AAAABBBB');
  expect(readRecipe({ ...recipe, plan: saved })!.plan!.items).toEqual(JSON.parse(JSON.stringify(plan().items)));
  expect(readRecipe(recipe)).not.toHaveProperty('plan');
  expect(lastId(plan().items)).toBe(104);
  const of = saved as { items: Record<string, unknown>[] };
  for (const bad of [{ ...of, at: 1 }, { ...of, items: [] }, { ...of, items: [{ ...of.items[0], object: 'not skin!' }] }, { ...of, items: [{ ...of.items[0], id: 5 }] }, { ...of, items: [{ ...of.items[0], group: { was: [], order: [], beside: [], rings: [] } }] }, { ...of, plate: null }, 7]) {
    const read = readRecipe({ ...recipe, plan: bad });
    expect(read).not.toBeNull();
    expect(read).not.toHaveProperty('plan');
  }
  expect(readPlan(saved, 0)).toBeDefined();
  // Every connector the plan offers.
  for (const connector of ['auto', 'plug', 'bars', 'peg', 'none', 'seat', 'pin', 'taper', 'filament', 'dowel']) expect(readPlan({ ...of, items: [{ ...of.items[0], connector }] }, 0), connector).toBeDefined();
  expect(planToSave({ ...plan(), cut: true }, 0)).toBeUndefined();
});
/* What two reviews found (2026-12-28). */
it('is opened again as a plan by shape and colour, so all of its list is cut, and its smoothing goes when it is cancelled', () => {
  const { levels: _, ...rest } = plan(), after = s().now, p = { ...rest, byShape: true as const, after };
  expect(readPlan(JSON.parse(JSON.stringify(planToSave(p, 1))), 1)).toMatchObject({ byShape: true, undoes: true });
  expect(readPlan(JSON.parse(JSON.stringify(planToSave({ ...rest, after: null }, 1))), 1)).not.toHaveProperty('undoes');
  expect(readPlan(JSON.parse(JSON.stringify(planToSave({ ...rest, after: null }, 1))), 1)).not.toHaveProperty('byShape');
});
it('says how few and how many parts there can be again after Undo and Redo of a group', async () => {
  choose('p101', 'p102');
  await groupPlanItems();
  const { most } = plan().levels!, n = levels;
  useModel.setState({ plan: { ...plan(), levels: { least: 2, most: 3, off: 0 } } });
  stepPlan('back');
  await vi.waitFor(() => expect(levels).toBe(n + 1));
  await vi.waitFor(() => expect(plan().levels!.most).toBe(most));
  useModel.setState({ plan: { ...plan(), levels: { least: 2, most: 3, off: 0 } } });
  stepPlan('forth');
  await vi.waitFor(() => expect(plan().levels!.most).toBe(most));
});
it('draws no line any more once another part is chosen, and says so', async () => {
  choose('p102');
  drawPlanLine('drawn');
  choosePlanItem('p103');
  expect(plan().line).toBeUndefined();
  expect(toast).toHaveBeenCalledWith(expect.stringMatching(/Another part was selected/), 'info', expect.any(Number));
  expect(planLine([0, 0, 0], [[0, 0, 1], [1, 0, 1]])).toBe(false);
  // The same part again is no other one, and a part that is gone meanwhile is said.
  drawPlanLine('drawn');
  choosePlanItem('p103');
  expect(plan().line).toBe('drawn');
  useModel.setState({ plan: { ...plan(), items: plan().items.filter((i) => i.id !== 'p103') } });
  expect(planLine([0, 0, 0], [[0, 0, 1], [1, 0, 1]])).toBe(true);
  await vi.waitFor(() => expect(s().problem).toMatch(/not in the list any more/));
  expect(plan().line).toBeUndefined();
});
it('takes a colour off only as far as it is on that part, and nothing off a locked one', async () => {
  choose('p101');
  lockPlanItem('p101', true);
  const before = plan().items;
  await takeMixed(0, [1], 'Green');
  expect(s().problem).toMatch(/“Part A” is locked/);
  expect(taken).toEqual([]);
  expect(plan().items).toBe(before);
  await takeMixed(1, [1], 'Green');
  expect(taken).toEqual([{ on: 1, had: 4 }]);
  expect(names()).toEqual(['Part A', 'Green', 'Part B', 'Part C', 'Part D']);
  await takeMixed(-1, [9], 'Blue');
  expect(s().problem).toMatch(/Nothing of that colour is on the body/);
});
it('works its numbers out again from the list that was kept', async () => {
  const { levels: _, ...rest } = plan();
  useModel.setState({ plan: { ...rest, reopened: true } });
  await planLevelsBack();
  expect(knew).toEqual([['AAAA', 'BBBB', 'CCCC', 'DDDD']]);
  expect(plan()).toMatchObject({ byShape: true, levels: { least: 2, most: 30 } });
  expect(plan().reopened).toBeUndefined();
});

it.each([
  ['inclusion', () => setPlanItem(0, { on: false })],
  ['name', () => setPlanItem(0, { name: 'West' })],
  ['connector', () => setPlanItem(0, { connector: 'pin', tune: {} })],
  ['connector setting', () => keepTune(0, 'peg', { gapMm: 0.35 })],
  ['lock', () => lockPlanItem('p101', true)],
] as const)('undoes and redoes a planned %s once', (_, choose) => {
  const before = plan().items;
  choose();
  const after = plan().items;
  expect(after).not.toEqual(before);
  choose();
  expect(plan().back).toHaveLength(1);
  undoModel();
  expect(plan().items).toEqual(before);
  setPlanItem(0, { name: before[0]!.name });
  lockPlanItem('p101', false);
  redoModel();
  expect(plan().items).toEqual(after);
  expect(plan().back).toHaveLength(1);
});

it.each([false, true])('keeps a name draft out of history until blur (walk %s)', (walk) => {
  const item = plan().items[0]!;
  const props = PlanName({ item, index: 0, disabled: false, walk }).props as React.InputHTMLAttributes<HTMLInputElement>;
  const currentTarget = { value: item.name };
  for (const value of ['W', 'We', 'Wes', 'West']) {
    currentTarget.value = value;
    props.onChange?.({ currentTarget } as React.ChangeEvent<HTMLInputElement>);
    expect(plan().items[0]).toBe(item);
  }
  props.onBlur!({ currentTarget } as React.FocusEvent<HTMLInputElement>);
  expect(plan().back).toHaveLength(1);
  undoModel();
  expect(names()[0]).toBe(item.name);
  redoModel();
  expect(names()[0]).toBe('West');
});
it('takes back only the name that was changed, not one that a part got since without a step', () => {
  useModel.setState({ plan: null, names: { '0': 'Doll' } });
  renamePart('0', 'Figure');
  nameFromCut('0.1', 'Sleeve');
  undoModel();
  expect(s().names).toEqual({ '0': 'Doll', '0.1': 'Sleeve' });
  redoModel();
  expect(s().names).toEqual({ '0': 'Figure', '0.1': 'Sleeve' });
  renamePart('0', '');
  undoModel();
  expect(s().names['0']).toBe('Figure');
});
