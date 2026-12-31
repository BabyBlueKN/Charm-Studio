/** Parts that may come out rough: left on with one press, and first by the slider, which gives them back in the same order. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../state/app', () => ({ toast: vi.fn() }));
vi.mock('comlink', async (original) => ({ ...(await original<typeof import('comlink')>()), proxy: <T>(v: T) => v }));

import { splitterDefaults } from '@charm-studio/defaults';
import { askParts, hardIn, leaveOn, leftOn, slidOff, startFor, useHard } from './hardParts';
import { lockPlanItem, setPlanItem, stepPlan, useModel, workerForTest, type ModelPart, type PlanItem, type PlanState } from './model';
import type { HadPart } from './shapeLevels';

const plan = (): PlanState => useModel.getState().plan!, on = (): string => plan().items.filter((i) => i.on).map((i) => i.name).join(' ');
const found = (name: string) => ({ name, kind: 'colour' as const, chosen: true as const, why: 'natural' as const, object: name, rgb: [1, 2, 3] as [number, number, number], suggested: 'peg' as const, supportSavedMm3: 0 as const, changesSaved: 0 as const, gainMm3: 0 as const });
const item = (name: string): PlanItem => ({ ...found(name), on: true, connector: 'auto', given: name, id: name });
const over = splitterDefaults.hardParts.catches, NAMES = ['A', 'B', 'C', 'D', 'E'];
let asked: number[] = [], gate: Promise<void> | null = null;
/** B is the worst, then D; A only nearly. */
const CATCHES = new Map([['A', over - 0.01], ['B', over + 0.2], ['C', 0], ['D', over], ['E', 0.01]]);

beforeEach(() => {
  vi.stubGlobal('window', globalThis);
  asked = [];
  gate = null;
  workerForTest({
    planShow: async () => ({}), forget: async () => undefined, pegs: () => new Promise(() => undefined), noPegs: async () => undefined,
    // As the real one: what was changed by hand or is not ticked stays, of the rest there are so many as are asked for.
    planLevel: async (_: string, count: number, had: HadPart[]) => {
      asked.push(count);
      await gate;
      const kept = had.flatMap((h, i) => (h.keep ? [{ ...found(h.object), had: i }] : [])), rest = [...NAMES, 'F', 'G', 'H'].filter((n) => !kept.some((k) => k.object === n)), off = had.filter((h) => h.off).length;
      return { items: [...kept, ...rest.slice(0, Math.max(0, count - 1 - kept.length + off)).map(found)], levels: { at: count, least: 2, most: 9 - off }, shown: {} };
    },
  } as never);
  const part: ModelPart = { key: '0', shape: {} as ModelPart['shape'], volumeMm3: 4000, min: [0, 0, 0], max: [20, 20, 20], way: [0, 0, 0], number: 1 }, items = NAMES.map(item);
  useModel.setState({ phase: 'open', inView: true, busy: null, finding: null, problem: null, now: { parts: [part], cuts: [] }, past: [], future: [], selected: '0', names: {}, hidden: [],
    plan: { part: '0', most: 6, plate: { widthMm: 200, depthMm: 200, heightMm: 200 } as PlanState['plate'], items, shown: {} as PlanState['shown'], edit: null, straight: false, smoothed: 0, after: null, levels: { least: 2, most: 9, off: 0 } } });
  useHard.setState({ found: { part: '0', of: items.map((i) => i.object).join('\n'), catches: CATCHES } });
});
afterEach(() => { vi.unstubAllGlobals(); });

it('tells of the parts that catch, the worst first, and of no straight cut', () => {
  expect(hardIn(plan().items, CATCHES).map((i) => i.name)).toEqual(['B', 'D']);
  expect(hardIn(plan().items.map((i) => (i.name === 'B' ? { ...i, kind: 'plane' as const } : i)) as PlanItem[], CATCHES).map((i) => i.name)).toEqual(['D']);
});
it('leaves them on as one step, and changes nothing else', () => {
  const before = plan().items;
  leaveOn(before, hardIn(before, CATCHES));
  expect(on()).toBe('A C E');
  expect(plan().items.filter((i) => i.on)).toEqual(before.filter((i) => ['A', 'C', 'E'].includes(i.name)));
  expect(asked).toEqual([]);
  expect(stepPlan('back')).toBe(true);
  expect(plan().items).toBe(before);
});
it('leaves a locked part as it is, and takes a ring along with what it goes round', () => {
  const items = [{ ...item('B'), locked: true as const }, item('D'), { ...item('ring'), band: { round: 'D' } as unknown as NonNullable<PlanItem['band']> }];
  expect(leftOn(items, items.slice(0, 2)).map((i) => i.on)).toEqual([true, false, false]);
});
it('takes the hard parts out first with fewer parts, then joins others, and gives the same back', async () => {
  const before = plan().items;
  await askParts(5);
  expect(on()).toBe('A C D E');
  await askParts(4);
  expect(on()).toBe('A C E');
  expect(slidOff(plan().items)).toBe(2);
  await askParts(3);
  expect(on().split(' ')).toHaveLength(2);
  expect(plan().items.filter((i) => !i.on).map((i) => i.name).sort()).toEqual(['B', 'D']);
  // Back the same way.
  await askParts(4);
  expect(on()).toBe('A C E');
  await askParts(5);
  expect(on()).toBe('A C D E');
  await askParts(6);
  expect(plan().items).toEqual(before);
  // More than there were: nothing hard is left on for that.
  await askParts(8);
  expect(on().split(' ')).toHaveLength(7);
  expect(plan().items.every((i) => i.on)).toBe(true);
});
it('makes one step of a drag, known again after Undo', async () => {
  const before = plan().items, move = {};
  void askParts(5, move);
  void askParts(3, move);
  await askParts(4, move);
  expect(on()).toBe('A C E');
  const there = plan().items;
  await askParts(6);
  expect(stepPlan('back')).toBe(true);
  expect(plan().items).toBe(there);
  expect(slidOff(plan().items)).toBe(2);
  expect(stepPlan('back')).toBe(true);
  expect(plan().items).toBe(before);
});
it('keeps what a person changed: a locked or renamed part stays, one ticked again is not the slider\'s any more', async () => {
  setPlanItem(1, { name: 'Mine' });
  lockPlanItem('D', true);
  await askParts(5);
  expect(plan().items.filter((i) => !i.on)).toEqual([]);
  expect(asked).toEqual([5]);
});
it('goes on from the list as a person left it', async () => {
  await askParts(4);
  setPlanItem(1, { on: true });
  expect(slidOff(plan().items)).toBe(0);
  const list = plan().items;
  await askParts(5);
  expect(plan().items.filter((i) => !i.on).map((i) => i.name)).toEqual(['D']);
  expect(plan().items.find((i) => i.name === 'B')).toBe(list.find((i) => i.name === 'B'));
});
it('asks for the number as ever while nothing is found', async () => {
  useHard.setState({ found: null });
  await askParts(4);
  expect(asked).toEqual([4]);
  expect(plan().items.every((i) => i.on)).toBe(true);
  expect(startFor(3, { from: plan().items, hard: [] })).toEqual({ items: plan().items, only: false });
});

/** What a person does while a number of parts is worked out: `then` runs before the first one is there. */
async function meanwhile(first: () => Promise<void>, then: () => void): Promise<void> {
  let open = (): void => undefined;
  gate = new Promise((done) => { open = done; });
  const job = first();
  await vi.waitFor(() => expect(asked.length).toBeGreaterThan(0));
  then();
  gate = null;
  open();
  await job;
}
const change = (name: string, how: Parameters<typeof setPlanItem>[1]): void => setPlanItem(plan().items.findIndex((i) => i.name === name), how);
it('keeps a name given while a number is worked out, also at the next press', async () => {
  await meanwhile(() => askParts(5), () => change('A', { name: 'Mine' }));
  expect(on()).toBe('Mine C D E');
  await askParts(6);
  expect(on()).toBe('Mine B C D E');
});
it('keeps a part left on by hand while a number is worked out, also at the next press', async () => {
  await meanwhile(() => askParts(5), () => change('C', { on: false }));
  expect(on().split(' ')).not.toContain('C');
  await askParts(4);
  expect(on().split(' ')).not.toContain('C');
  await askParts(5);
  expect(on().split(' ')).not.toContain('C');
});
it.each([['one drag', {}], ['two presses', undefined]] as const)('keeps what was changed while a second number waits or comes after it: %s', async (_, move) => {
  await meanwhile(() => { const job = askParts(5, move); void askParts(4, move); return job; }, () => change('A', { name: 'Mine' }));
  expect(on().split(' ')).toContain('Mine');
  await meanwhile(() => askParts(5, move), () => { change('E', { name: 'Yours' }); void askParts(6, move); });
  expect(on().split(' ')).toEqual(expect.arrayContaining(['Mine', 'Yours']));
  expect(on().split(' ')).not.toContain('A');
  expect(on().split(' ')).not.toContain('E');
});
