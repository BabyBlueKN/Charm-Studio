/** A plan by shape and color comes apart along its joints, each with a taper: the flattest first, the better side of each, and the usual way where no taper can be made. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../state/app', () => ({ toast: vi.fn() }));
vi.mock('comlink', async (original) => ({ ...(await original<typeof import('comlink')>()), proxy: <T>(v: T) => v }));

import { splitterDefaults } from '@charm-studio/defaults';
import { toast } from '../state/app';
import { cutPlan, setPlanItem, tapersAll, useModel, workerForTest, type ModelPart, type PlanItem, type PlanState } from './model';
import type { TaperStep } from './recipe';
import type { PartData } from './worker';

const data = (key: string, volumeMm3 = 1000): PartData => ({ key, volumeMm3, min: [0, 0, 0], max: [10, 10, 10], picture: {} as PartData['picture'] });
const s = () => useModel.getState(), plan = (): PlanState => s().plan!;
/** A head (0: face, 1: hair, 3: mouth) on a body with a shirt (2). What is on each part, and what its joints part off. */
const NAMES = ['Face', 'Hair', 'Shirt', 'Mouth'], BODY = 4;
let on: Record<string, number[]> = {}, tapers: { part: string; on: 'part' | 'body' }[] = [], usual: string[] = [], off: (part: string, side: 'part' | 'body', clear: boolean, close: boolean) => number | null = () => 0, closer: boolean[] = [], needs: (part: string, side: 'part' | 'body') => number = () => 0;
const CLEAR = [[0, 0, 1], [1, 0, 1], [0, 1, 1]];
const joint = (members: number[], up: boolean) => ({ members, line: [[0, 0, 0], [1, 0, 0], [0, 1, 0]], way: [0, 0, up ? 1 : -1], above: up, unevenMm: 1, wideMm: 10, ...(members.includes(2) && { clear: { line: CLEAR, way: [0, 0, 1] } }) });

beforeEach(() => {
  vi.stubGlobal('window', globalThis);
  vi.useFakeTimers();
  vi.mocked(toast).mockClear();
  [closer, on, tapers, usual, off, needs] = [[], { 0: [0, 1, 2, 3, BODY] }, [], [], () => 0, () => 0];
  const from = (object: string): number => NAMES.indexOf(object), worker = {
    planShow: async () => ({}), forget: async () => undefined, holdParts: async () => undefined, letParts: async () => undefined, prepare: async () => undefined,
    isAll: async (object: string, key: string) => on[key]!.length === 1 && on[key]![0] === from(object), home: async (object: string, keys: string[]) => keys.find((k) => on[k]!.includes(from(object))) ?? null,
    locate: async (object: string, keys: string[]) => keys.find((k) => on[k]?.includes(from(object))) ?? null,
    rough: async () => ({ places: [], triangles: [], roughMm: [] }), even: async () => ({ triangles: [], places: 0, stayed: 0 }), pegs: () => new Promise(() => undefined), noPegs: async () => undefined, ways: async (keys: string[]) => keys.map((k) => ({ best: { costMm3: needs(k.slice(0, -2), tapers.at(-1)!.on) / 2 } })), links: async () => [], rings: async () => [], lights: async () => ({}),
    joints: async (key: string) => { const has = on[key]!, both = (list: number[]) => list.some((i) => has.includes(i)) && has.some((i) => !list.includes(i)); return { joints: [joint([0, 1, 3], true), joint([2], true), joint([0, 3], false)].filter((j) => both(j.members)).filter((j) => !(j.members.length === 1 && has.includes(0))), on: has, things: { small: [3], mm2: [] } }; },
    taperCut: async (key: string, taper: TaperStep['taper']) => {
      tapers.push({ part: key, on: taper.on });
      const close = taper.sizes.stepMm === splitterDefaults.naturalJoints.close.stepMm;
      closer.push(close);
      const mm = off(key, taper.on, taper.line[0]![2] === 1, close);
      if (mm === null) throw new Error('There is no room for it.');
      const has = on[key]!, goes = has.includes(0) && has.includes(2) ? [0, 1, 3] : has.includes(2) ? [2] : [0, 3];
      on[`${key}.1`] = has.filter((i) => goes.includes(i));
      on[`${key}.2`] = has.filter((i) => !goes.includes(i));
      const cutCheck = { keys: [`${key}.1`, `${key}.2`], off: { mm, lengthMm: 1, at: [0, 0, 0] }, max: null, p95: 0, patches: [] } as never;
      return { parts: [{ ...data(`${key}.1`), cutCheck }, { ...data(`${key}.2`, 2000), cutCheck }], piece: `${key}.1`, plane: { point: [0, 0, 0], normal: [0, 0, 1] }, floorMm2: 100, deepMm: 2 };
    },
    cutOut: async (key: string, object: string) => { usual.push(object); on[`${key}.1`] = [from(object)]; on[`${key}.2`] = on[key]!.filter((i) => i !== from(object)); return { parts: [{ ...data(`${key}.1`), chosen: true, out: null }, { ...data(`${key}.2`, 2000), chosen: false, out: null }], blocked: false, tooShallow: false, held: false }; },
  };
  workerForTest(worker as never);
  const part: ModelPart = { key: '0', shape: {} as ModelPart['shape'], volumeMm3: 4000, min: [0, 0, 0], max: [20, 20, 20], way: [0, 0, 0], number: 1 };
  const items = NAMES.map((name, i): PlanItem => ({ name, kind: 'colour', chosen: true, why: 'natural', object: name, rgb: [1, 2, 3], suggested: i === 3 ? 'seat' : 'peg', supportSavedMm3: 0, changesSaved: 0, gainMm3: 0, on: true, connector: 'auto', given: name, id: `i${i}` }));
  useModel.setState({ phase: 'open', inView: true, busy: null, finding: null, problem: null, now: { parts: [part], cuts: [] }, past: [], future: [], selected: '0', names: {}, hidden: [],
    plan: { part: '0', most: 6, plate: { widthMm: 200, depthMm: 200, heightMm: 200 } as PlanState['plate'], items, shown: {} as PlanState['shown'], edit: null, straight: false, smoothed: 0, after: null, byShape: true } });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const cut = async (): Promise<void> => { const done = cutPlan(); await vi.runAllTimersAsync(); await done; };
const named = (): string[] => s().now.parts.map((p) => s().names[p.key] ?? '').sort(), told = (): string => vi.mocked(toast).mock.calls.map((c) => String(c[0])).join(' ');

it('takes the head off first, then the shirt, then the face from the hair, and the small mouth last in its own seat', async () => {
  expect(tapersAll(plan())).toBe(true);
  await cut();
  // The raised side on the upper part, which then stands on its flat face: on what comes off where that is above, else on the other.
  expect(tapers.map((t) => t.on).sort()).toEqual(['body', 'part', 'part']);
  expect(tapers[0]!.part).toBe('0');
  expect(usual).toEqual(['Mouth']);
  expect(named()).toEqual(['Body', 'Face', 'Hair', 'Mouth', 'Shirt']);
  expect(told()).not.toContain('No even taper');
  // All of it is one step to take back.
  expect(s().past).toHaveLength(1);
});

it('keeps the side whose seam stays nearer to the line', async () => {
  off = (part, side) => (part === '0' ? (side === 'part' ? 0.9 : 0.2) : 0);
  await cut();
  expect(tapers.filter((t) => t.part === '0').map((t) => t.on)).toEqual(['part', 'body']);
  expect(s().now.cuts.find((c) => 'taper' in c && c.part === '0')).toMatchObject({ taper: { on: 'body' } });
});

it('goes back to the first side where the other is worse or has no room', async () => {
  off = (part, side) => (part === '0' ? (side === 'part' ? 0.9 : null) : 0);
  await cut();
  expect(s().now.cuts.find((c) => 'taper' in c && c.part === '0')).toMatchObject({ taper: { on: 'part' } });
  expect(s().now.cuts.filter((c) => c.part === '0')).toHaveLength(1);
});

it('goes out from under what hangs over a joint where neither side can follow the line itself', async () => {
  off = (part, side, clear) => (part === '0.2' && !clear ? null : 0);
  await cut();
  expect(s().now.cuts.find((c) => 'taper' in c && c.part === '0.2')).toMatchObject({ taper: { on: 'part', line: CLEAR } });
  expect(told()).not.toContain('No even taper');
});

it('cuts the usual way where no taper can be made, and says so', async () => {
  off = () => null;
  await cut();
  expect(usual.slice().sort()).toEqual(['Face', 'Hair', 'Mouth', 'Shirt']);
  expect(told()).toContain('No even taper could be made for Face, Hair, Shirt');
});

it('leaves a plan alone where something was chosen for a part', async () => {
  setPlanItem(1, { connector: 'peg' });
  expect(tapersAll(plan())).toBe(false);
  await cut();
  expect(tapers).toHaveLength(0);
});

it('puts the raised side where the two parts need less support when both seams are as clean', async () => {
  needs = (part, side) => (part === '0' ? (side === 'part' ? 6000 : 400) : 20);
  await cut();
  expect(tapers.filter((t) => t.part === '0').map((t) => t.on)).toEqual(['part', 'body']);
  expect(s().now.cuts.find((c) => 'taper' in c && c.part === '0')).toMatchObject({ taper: { on: 'body' } });
  // One that needs hardly any is not tried the other way round.
  expect(tapers.filter((t) => t.part !== '0')).toHaveLength(2);
});

it('takes the clean seam all the same where that side needs more support', async () => {
  [needs, off] = [(part, side) => (part === '0' && side === 'part' ? 6000 : 400), (part, side) => (part === '0' && side === 'body' ? 0.9 : 0.1)];
  await cut();
  expect(s().now.cuts.find((c) => 'taper' in c && c.part === '0')).toMatchObject({ taper: { on: 'part' } });
  expect(s().now.cuts.filter((c) => c.part === '0')).toHaveLength(1);
});

it.each([['better', 0.1, [false, true]], ['worse', 0.29, [false, true, false]]] as const)('makes the cut it chose again closer to the line where the seam is off, and keeps the better one: %s', async (_, mm, tries) => {
  off = (part, _side, _clear, close) => (part === '0' ? (close ? mm : 0.25) : 0);
  await cut();
  expect(tapers.flatMap((t, i) => (t.part === '0' ? [closer[i]] : []))).toEqual(tries);
  const kept = s().now.cuts.find((c) => 'taper' in c && c.part === '0') as { taper: TaperStep['taper'] };
  expect(kept.taper.sizes.stepMm === splitterDefaults.naturalJoints.close.stepMm).toBe(mm === 0.1);
  // A seam that is on its line already is not cut twice.
  expect(tapers.filter((t) => t.part !== '0')).toHaveLength(2);
});
