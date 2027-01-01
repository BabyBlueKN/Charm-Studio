/** More and fewer parts, one part split further, and cutting what is shown: nothing chosen by hand is lost, and one press is one step of Undo. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../state/app', () => ({ toast: vi.fn() }));
vi.mock('comlink', async (original) => ({ ...(await original<typeof import('comlink')>()), proxy: <T>(v: T) => v }));

import { toast } from '../state/app';
import { byHand, canUnsplit, cutPlan, lockPlanItem, planShort, planWhy, setPlanCount, setPlanGaps, setPlanItem, splitPlanItem, stepPlan, unsplitPlan, useModel, workerForTest, type ModelPart, type PlanItem, type PlanState } from './model';
import { keepTune } from './joinView';
import { useSplitPrinter } from './plates';
import { planToSave, readPlan } from './savedPlan';
import type { HadPart } from './shapeLevels';
import type { PartData } from './worker';

const data = (key: string): PartData => ({ key, volumeMm3: 1000, min: [0, 0, 0], max: [10, 10, 10], picture: {} as PartData['picture'] });
const s = () => useModel.getState(), plan = (): PlanState => s().plan!, names = () => plan().items.map((i) => i.name), row = (name: string): number => names().indexOf(name);
const found = (name: string) => ({ name, kind: 'colour' as const, chosen: true as const, why: 'natural' as const, object: name, rgb: [1, 2, 3] as [number, number, number], suggested: 'peg' as const, supportSavedMm3: 0 as const, changesSaved: 0 as const, gainMm3: 0 as const });
/** What the worker was asked, when it answers, and what it cut. */
let asked: { count: number; had: HadPart[] }[] = [], cut: string[] = [], alsoLoose: Record<string, number> = {}, gate: Promise<void> | null = null, worker: Record<string, unknown> = {};

beforeEach(() => {
  vi.stubGlobal('window', globalThis);
  vi.useFakeTimers();
  [asked, cut, gate] = [[], [], null];
  alsoLoose = {};
  vi.mocked(toast).mockClear();
  worker = {
    planShow: async () => ({}), forget: async () => undefined, holdParts: async () => undefined, letParts: async () => undefined, prepare: async () => undefined, joints: async () => ({ joints: [], on: [], things: { small: [], mm2: [] } }), isAll: async () => false, locate: async (_: string, keys: string[]) => keys.at(-1)!,
    rough: async () => ({ places: [], triangles: [], roughMm: [] }), even: async () => ({ triangles: [], places: 0, stayed: 0 }), pegs: () => new Promise(() => undefined), noPegs: async () => undefined,
    // As the real one: what was changed by hand stays, the rest is made anew for this number, the body among them.
    planLevel: async (_: string, count: number, had: HadPart[]) => {
      asked.push({ count, had });
      await gate;
      const kept = had.flatMap((h, i) => (h.keep ? [{ ...found(h.object), had: i }] : [])), rest = Array.from({ length: 30 }, (_v, i) => found(`Part ${i}`)).filter((i) => !kept.some((k) => k.object.startsWith(i.object)));
      return { items: [...kept, ...rest.slice(0, Math.max(0, count - 1 - kept.length + had.filter((h) => h.off).length))], levels: { at: count, least: 2, most: 30 }, shown: {} };
    },
    planFurther: async (_: string, had: HadPart[], index: number) => [`${had[index]!.object} a`, `${had[index]!.object} b`].map(found),
    cutOut: async (key: string, object: string) => { cut.push(object); return { parts: [{ ...data(`${key}.1`), chosen: true, out: null }, { ...data(`${key}.2`), volumeMm3: 9000, chosen: false, out: null }, ...(alsoLoose[object] ? [{ ...data(`${key}.3`), volumeMm3: alsoLoose[object], chosen: false, out: null }] : [])], blocked: false }; },
  };
  workerForTest(worker as never);
  const part = (key: string, number: number): ModelPart => ({ key, shape: {} as ModelPart['shape'], volumeMm3: 4000, min: [0, 0, 0], max: [20, 20, 20], way: [0, 0, 0], number });
  const items = ['Part 0', 'Part 1', 'Part 2'].map((n, i): PlanItem => ({ ...found(n), on: true, connector: 'auto', given: n, id: `i${i}` }));
  useModel.setState({ phase: 'open', inView: true, busy: null, finding: null, problem: null, now: { parts: [part('0', 1)], cuts: [] }, past: [], future: [], selected: '0', names: {}, hidden: [],
    plan: { part: '0', most: 6, plate: { widthMm: 200, depthMm: 200, heightMm: 200 } as PlanState['plate'], items, shown: {} as PlanState['shown'], edit: null, straight: false, smoothed: 0, after: null, levels: { least: 2, most: 30, off: 0 } } });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const later = (): (() => void) => { let go!: () => void; gate = new Promise((r) => { go = () => { gate = null; r(); }; }); return go; };

it('keeps the gap that one connector got, and gives the gaps of a fit test to every new part (1)', async () => {
  setPlanGaps({ peg: 0.21 });
  setPlanItem(1, { tune: { gapMm: 0.3 } });
  await setPlanCount(3);
  await setPlanCount(6);
  expect(plan().items).toHaveLength(5);
  expect(plan().items.find((i) => i.object === 'Part 1')!.tune).toEqual({ gapMm: 0.3 });
  expect(plan().items.filter((i) => i.object !== 'Part 1').map((i) => i.tune)).toEqual(Array(4).fill({ gapMm: 0.21 }));
  // The gap of the whole plan alone does not hold a part: fewer are still possible.
  await setPlanCount(2);
  expect(plan().items.map((i) => i.object)).toEqual(['Part 1']);
  // Undo brings back what was there, with the gaps as they are now.
  setPlanGaps({ peg: 0.12 });
  stepPlan('back');
  expect(plan().items.find((i) => i.object === 'Part 3')!.tune).toEqual({ gapMm: 0.12 });
});
it('takes the gap of a test for a peg printed on its side, or one of a test for another printer, for nobody\'s own choice', async () => {
  const way = (w: [number, number, number]) => ({ edge: { way: w } as never });
  useModel.setState({ plan: { ...plan(), items: plan().items.map((i, k) => ({ ...i, ...way(k === 1 ? [1, 0, 0] : [0, 0, 1]) })) } });
  setPlanGaps({ peg: 0.16, lying: { peg: 0.25 } });
  expect(plan().items.map((i) => i.tune?.gapMm)).toEqual([0.16, 0.25, 0.16]);
  await setPlanCount(3);
  expect(asked.at(-1)!.had.map((h) => h.keep)).toEqual([false, false, false]);
  const before = useSplitPrinter.getState();
  try {
    useSplitPrinter.setState({ id: before.id === 'N2S' ? 'A1M' : 'N2S' } as never);
    expect(plan().gaps).toBeUndefined();
    setPlanItem(1, { tune: { gapMm: 0.3 } });
    await setPlanCount(6);
    expect(asked.at(-1)!.had.map((h) => h.keep)).toEqual([false, true]);
  } finally { useSplitPrinter.setState(before); }
});
it.each([['its slider', (gapMm: number) => setPlanItem(0, { tune: { gapMm } })], ['the connector panel', (gapMm: number) => keepTune(0, 'peg', { gapMm })]] as const)('keeps a gap set by hand with %s that is the same as the other tested gap', async (_, set) => {
  setPlanGaps({ peg: 0.16, lying: { peg: 0.25 } });
  expect(plan().items[0]!.tune).toEqual({ gapMm: 0.16 });
  set(0.25);
  expect(plan().items[0]!.tune).toEqual({ gapMm: 0.25 });
  // Its name or its tick changes nothing in that.
  setPlanItem(0, { on: true });
  // As kept with the model and opened again.
  const again = readPlan(JSON.parse(JSON.stringify(planToSave({ ...plan(), items: plan().items.map((i) => ({ ...i, object: 'AAAA' })) }, 0))), 0)!;
  expect(again.gaps).toEqual({ peg: 0.16, lying: { peg: 0.25 } });
  expect(byHand(again.items[0]!, again.gaps)).toBe(true);
  await setPlanCount(5);
  expect(asked.at(-1)!.had.map((h) => h.keep)).toEqual([true, false, false]);
  expect(plan().items.find((i) => i.object === 'Part 0')!.tune).toEqual({ gapMm: 0.25 });
  // Asked for again, the gaps of the test are for all of the plan.
  setPlanGaps({ peg: 0.16, lying: { peg: 0.25 } });
  expect(plan().items.find((i) => i.object === 'Part 0')!.tune).toEqual({ gapMm: 0.16 });
  expect(plan().items.some((i) => i.ownGap)).toBe(false);
});
it('keeps a part whose seam was chosen by hand', async () => {
  useModel.setState({ plan: { ...plan(), items: plan().items.map((i, k) => (k === 2 ? { ...i, shellSeam: 'rim' as never } : i)) } });
  await setPlanCount(3);
  expect(asked.at(-1)!.had.map((h) => h.keep)).toEqual([false, false, true]);
});

it('cuts every part that the slider shows, also above "Parts, at most" and beside parts cut off before (2)', async () => {
  const other = (key: string, number: number): ModelPart => ({ ...s().now.parts[0]!, key, number });
  useModel.setState({ now: { parts: [{ ...s().now.parts[0]!, key: '0.9' }, other('0.1', 2), other('0.2', 3), other('0.3', 4)], cuts: [] }, names: { '0.1': 'A', '0.2': 'B', '0.3': 'C' }, plan: { ...plan(), part: '0.9' } });
  await setPlanCount(12);
  const shown = names();
  expect(shown).toHaveLength(11);
  const done = await cutPlan();
  expect(cut).toEqual(shown);
  expect(done).not.toBeNull();
});
it('cuts all of a list that was opened again, also above "Parts, at most" and before its numbers are worked out', async () => {
  await setPlanCount(12);
  const shown = names(), { levels: _, ...rest } = plan();
  expect(shown.length).toBeGreaterThan(plan().most);
  useModel.setState({ plan: { ...rest, byShape: true, reopened: true } });
  await cutPlan();
  expect(cut).toEqual(shown);
});
it('a large piece that came loose and was not planned has a name and is told', async () => {
  alsoLoose = { 'Part 2': 1400 };
  await cutPlan();
  expect(s().now.parts.map((p) => s().names[p.key]).sort()).toEqual(['Body', 'Loose piece', 'Part 0', 'Part 1', 'Part 2']);
  expect(vi.mocked(toast).mock.calls.at(-1)).toEqual([expect.stringContaining('A large piece that was not planned came loose: it is named “Loose piece”.'), 'warning', 10000]);
});
it.each(['along its edge', 'flat'])('a planned part that another one was cut out of %s keeps its name, and is no loose piece', async (how) => {
  // As a pack on the lower half of a figure: cut off with that half, and then out of it.
  const off = (o: string): boolean => cut.includes(o), half = (key: string) => [{ ...data(`${key}.1`), chosen: true, out: null }, { ...data(`${key}.2`), volumeMm3: 9000, chosen: false, out: null }];
  workerForTest({
    ...worker,
    locate: async (object: string, keys: string[]) => (object !== 'Part 1' ? (off(object) ? null : keys.at(-1)!) : off(object) ? keys.find((k) => k === '0.1.1') ?? null : keys.find((k) => k === '0.1') ?? null),
    limbPlace: async () => ({ at: { centre: [0, 0, 0], areaMm2: 9, reachMm: 2 }, of: 1 }),
    cut: async (key: string) => { cut.push('Part 1'); return { parts: half(key), blocked: false, along: false }; },
  } as never);
  if (how === 'flat') useModel.setState({ plan: { ...plan(), items: plan().items.map((i) => (i.name === 'Part 1' ? { ...i, kind: 'limb', seam: 'flat', plane: { normal: [0, 1, 0], point: [0, 5, 5] } } as unknown as PlanItem : i)) } });
  await cutPlan();
  expect(cut).toEqual(['Part 0', 'Part 1', 'Part 2']);
  expect(s().now.parts.map((p) => `${p.key} ${s().names[p.key]}`).sort()).toEqual(['0.1.1 Part 1', '0.1.2 Part 0', '0.2.1 Part 2', '0.2.2 Body']);
  expect(vi.mocked(toast).mock.calls.at(-1)).toEqual([expect.not.stringContaining('loose'), 'success', 10000]);
});
it('a planned part that comes off in several pieces gives each of them its name, and says so', async () => {
  // As a collar that the neck parts: what came loose of the rest beside another part is none of them.
  const clean = { filled: false, connectors: [], why: 'apart' };
  workerForTest({ ...worker, cutOut: async (key: string, object: string) => { cut.push(object); return { parts: [{ ...data(`${key}.1`), chosen: true, out: null, clean }, ...(object === 'Part 1' ? [{ ...data(`${key}.3`), volumeMm3: 1400, chosen: true, out: null, clean }] : []), { ...data(`${key}.2`), volumeMm3: 9000, chosen: false, out: null, clean }, ...(object === 'Part 2' ? [{ ...data(`${key}.4`), volumeMm3: 1200, chosen: false, out: null, clean }] : [])], blocked: false }; } } as never);
  // And no planned part stays on because of them, where there may be just as many parts as were planned.
  useModel.setState({ plan: { ...plan(), most: 2 } });
  await cutPlan();
  expect(s().now.parts.map((p) => s().names[p.key]).sort()).toEqual(['Body', 'Loose piece', 'Part 0', 'Part 1', 'Part 1, piece 2', 'Part 2']);
  const [said, kind] = vi.mocked(toast).mock.calls.at(-1)!;
  expect(said).toContain('Part 1 came off in 2 pieces.');
  expect(said).toContain('A large piece that was not planned came loose: it is named “Loose piece”.');
  expect(kind).toBe('warning');
});
it('the last part on a piece that came loose takes all of it, and no scrap is left over', async () => {
  // The first cut lets a piece come loose with the other two parts on it; the last of them is most of what is left of it.
  alsoLoose = { 'Part 0': 1400 };
  const asks: [string, string, boolean | undefined][] = [], off = (o: string): boolean => cut.includes(o);
  workerForTest({
    ...worker,
    locate: async (object: string, keys: string[]) => (off(object) ? null : keys.filter((k) => !cut.length || k.startsWith('0.3')).at(-1) ?? null),
    home: async () => null,
    isAll: async (object: string, key: string, last?: boolean) => { asks.push([object, key, last]); return !!last; },
  } as never);
  await cutPlan();
  expect(asks).toEqual([['Part 1', '0.3', false], ['Part 2', '0.3.2', true]]);
  expect(cut).toEqual(['Part 0', 'Part 1']);
  expect(s().names['0.3.2']).toBe('Part 2');
  expect(Object.values(s().names)).not.toContain('Loose piece');
});
it('says of a hem that it takes the underside along, and of no other part', () => {
  const [item] = plan().items as [PlanItem], hem = { ...item, under: 7400 };
  expect(planShort(hem)).toBe('Takes the underside along');
  expect(planWhy(hem)).toContain('It takes the underside along, which shows only from below');
  expect(planShort(item) + planWhy(item)).not.toContain('underside');
});
it('says nothing of a crumb', async () => {
  alsoLoose = { 'Part 2': 20 };
  await cutPlan();
  expect(Object.values(s().names)).not.toContain('Loose piece');
  expect(vi.mocked(toast).mock.calls.at(-1)).toEqual([expect.not.stringContaining('loose'), 'success', 10000]);
});
it('waits with cutting for the list of the number asked for last (5)', async () => {
  const go = later(), move = {};
  void setPlanCount(5, move);
  void setPlanCount(8, move);
  void setPlanCount(9, move);
  expect(plan().asked).toBe(9);
  const cutting = cutPlan();
  await Promise.resolve();
  expect(cut).toEqual([]);
  go();
  await cutting;
  expect(cut).toHaveLength(8);
  expect(asked.map((a) => a.count)).toEqual([5, 9]);
});

it('takes back only the split, with names, connectors and gaps of the others as they are now, and not a locked part (4)', async () => {
  await splitPlanItem(1);
  expect(names()).toEqual(['Part 0', 'Part 1 a', 'Part 1 b', 'Part 2']);
  expect(canUnsplit(plan())).toBe(true);
  setPlanItem(row('Part 0'), { name: 'My hat', connector: 'pin' });
  setPlanGaps({ pin: 0.25 });
  lockPlanItem(plan().items[row('Part 2')]!.id, true);
  const a = plan().items[row('Part 1 a')]!.id;
  lockPlanItem(a, true);
  unsplitPlan();
  expect(s().problem).toContain('is locked');
  expect(names()).toContain('Part 1 a');
  lockPlanItem(a, false);
  unsplitPlan();
  expect(names().slice().sort()).toEqual(['My hat', 'Part 1', 'Part 2']);
  expect(plan().items[row('My hat')]).toMatchObject({ connector: 'pin', tune: { gapMm: 0.25 } });
  expect(plan().items[row('Part 2')]!.locked).toBe(true);
  // A step like any other: back again, and the lock and the name are still there.
  stepPlan('back');
  expect(names()).toEqual(expect.arrayContaining(['Part 1 a', 'Part 1 b', 'My hat']));
  expect(plan().items[row('Part 2')]!.locked).toBe(true);
});
it('brings back a part that came out differently beside the split, with what was chosen for it since', async () => {
  const before = plan().items, job = splitPlanItem(1);
  await job;
  // As when the worker groups a neighbour anew: another row of the same name.
  const { unsplit: u, items } = plan(), other = { ...items[row('Part 2')]!, id: 'new', object: 'Part 2, larger' };
  useModel.setState({ plan: { ...plan(), items: items.map((i) => (i.name === 'Part 2' ? other : i)), unsplit: { ...u!, now: { i2: { id: 'new', object: other.object } } } } });
  setPlanItem(row('Part 2'), { name: 'Cape', connector: 'pin' });
  expect(canUnsplit(plan())).toBe(true);
  unsplitPlan();
  expect(plan().items.map((i) => i.object)).toEqual(before.map((i) => i.object));
  expect(plan().items[2]).toMatchObject({ id: 'i2', name: 'Cape', connector: 'pin' });
});
it('does not offer to take back a split whose parts were changed since', async () => {
  await splitPlanItem(1);
  useModel.setState({ plan: { ...plan(), items: plan().items.map((i) => (i.name === 'Part 1 a' ? { ...i, object: 'larger' } : i)) } });
  expect(canUnsplit(plan())).toBe(false);
  const before = plan().items;
  unsplitPlan();
  expect(plan().items).toBe(before);
});

it('makes every press a step of its own, and a whole drag one (6)', async () => {
  await setPlanCount(5);
  await setPlanCount(6);
  expect(plan().items).toHaveLength(5);
  stepPlan('back');
  expect(plan().items).toHaveLength(4);
  stepPlan('back');
  expect(plan().items).toHaveLength(3);
  // Pressed again before the first is there: both are made.
  void setPlanCount(5);
  await setPlanCount(6);
  stepPlan('back');
  expect(plan().items).toHaveLength(4);
  stepPlan('back');
  expect(plan().items).toHaveLength(3);
  const move = {};
  for (const n of [5, 7, 9]) await setPlanCount(n, move);
  await setPlanCount(8, {});
  stepPlan('back');
  expect(plan().items).toHaveLength(8);
  stepPlan('back');
  expect(plan().items).toHaveLength(3);
  // The same number again changes nothing, so there is nothing to take back.
  const steps = plan().back?.length;
  await splitPlanItem(1);
  expect(plan().back).toHaveLength((steps ?? 0) + 1);
});
it('calls off a number that is still worked out with Undo', async () => {
  const go = later(), before = plan().items, job = setPlanCount(9);
  stepPlan('back');
  go();
  await job;
  expect(plan().items).toBe(before);
  expect(plan().asked).toBeUndefined();
});
