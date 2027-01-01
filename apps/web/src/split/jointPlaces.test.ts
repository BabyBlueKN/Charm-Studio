/** A plan cut along its joints where a thing lies in several places: each place has a joint, all its pieces are one part of the plan, and a place whose joint is refused is cut the usual way. And the gap of a fit test that was chosen for the plan. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../printing/printing', () => ({ loadCatalog: async () => (await import('@charm-studio/catalog/bambu')).bambuCatalog }));
vi.mock('../state/app', () => ({ toast: vi.fn() }));
vi.mock('comlink', async (original) => ({ ...(await original<typeof import('comlink')>()), proxy: <T>(v: T) => v }));

import { splitterDefaults } from '@charm-studio/defaults';
import { toast } from '../state/app';
import { cutPlan, setPlanGaps, useModel, workerForTest, type ModelPart, type PlanItem, type PlanState } from './model';
import type { TaperStep } from './recipe';
import type { PartData } from './worker';

const data = (key: string, volumeMm3 = 1000): PartData => ({ key, volumeMm3, min: [0, 0, 0], max: [10, 10, 10], picture: {} as PartData['picture'] });
const s = () => useModel.getState();
/** What lies on each part: the places of the things, 'Shoes 2', and the body. Every place hangs on the body alone. */
let on: Record<string, string[]> = {}, names: string[] = [], refused: string[] = [], gaps: number[] = [], usual: string[] = [], small: string[] = [];
const thing = (place: string): string => place.replace(/ \d$/, ''), is = (object: string) => (place: string): boolean => thing(place) === object;

/** A figure of these places; `things` in the order of the list. */
function start(places: string[], most: number): void {
  names = [...new Set(places.map(thing))];
  on = { 0: [...places, 'body'] };
  const split = (key: string, off: string[]) => {
    on[`${key}.1`] = off;
    on[`${key}.2`] = on[key]!.filter((p) => !off.includes(p));
  };
  workerForTest({
    planShow: async () => ({}), forget: async () => undefined, holdParts: async () => undefined, letParts: async () => undefined, prepare: async () => undefined,
    isAll: async (object: string, key: string) => on[key]!.every(is(object)), home: async (object: string, keys: string[]) => keys.find((k) => on[k]!.some(is(object))) ?? null,
    // What is free already has the most of it, as in the real one.
    locate: async (object: string, keys: string[]) => keys.filter((k) => on[k]?.some(is(object))).sort((a, b) => Number(on[a]!.includes('body')) - Number(on[b]!.includes('body')))[0] ?? null,
    rough: async () => ({ places: [], triangles: [], roughMm: [] }), even: async () => ({ triangles: [], places: 0, stayed: 0 }), pegs: () => new Promise(() => undefined), noPegs: async () => undefined, links: async () => [], rings: async () => [], lights: async () => ({}),
    joints: async (key: string) => {
      const here = on[key]!, its = here.filter((p) => p !== 'body' && !small.includes(p));
      return { joints: here.includes('body') ? its.map((p) => ({ members: [names.indexOf(thing(p))], line: [[places.indexOf(p), 0, 0], [1, 0, 0], [0, 1, 0]], way: [0, 0, 1], above: true, unevenMm: 1, wideMm: 10 })) : [], on: [...new Set(here.map((p) => (p === 'body' ? names.length : names.indexOf(thing(p)))))], things: { small: small.map((p) => names.indexOf(thing(p))), mm2: [] } };
    },
    taperCut: async (key: string, taper: TaperStep['taper']) => {
      const place = places[taper.line[0]![0]]!;
      gaps.push(taper.shape.gapMm);
      if (refused.includes(place)) throw new Error('There is no room for it.');
      split(key, [place]);
      const cutCheck = { keys: [`${key}.1`, `${key}.2`], off: null, max: null, p95: 0, patches: [] } as never;
      return { parts: [{ ...data(`${key}.1`), cutCheck }, { ...data(`${key}.2`, 3000), cutCheck }], piece: `${key}.1`, plane: { point: [0, 0, 0], normal: [0, 0, 1] }, floorMm2: 100, deepMm: 2 };
    },
    cutOut: async (key: string, object: string) => { usual.push(object); split(key, on[key]!.filter(is(object))); return { parts: [{ ...data(`${key}.1`), chosen: true, out: null }, { ...data(`${key}.2`, 3000), chosen: false, out: null }], blocked: false, tooShallow: false, held: false }; },
  } as never);
  const part: ModelPart = { key: '0', shape: {} as ModelPart['shape'], volumeMm3: 4000, min: [0, 0, 0], max: [20, 20, 20], way: [0, 0, 0], number: 1 };
  const items = names.map((name, i): PlanItem => ({ name, kind: 'colour', chosen: true, why: 'natural', object: name, rgb: [1, 2, 3], suggested: 'peg', supportSavedMm3: 0, changesSaved: 0, gainMm3: 0, on: true, connector: 'auto', given: name, id: `i${i}` }));
  useModel.setState({ phase: 'open', inView: true, busy: null, finding: null, problem: null, now: { parts: [part], cuts: [] }, past: [], future: [], selected: '0', names: {}, hidden: [],
    plan: { part: '0', most, plate: { widthMm: 200, depthMm: 200, heightMm: 200 } as PlanState['plate'], items, shown: {} as PlanState['shown'], edit: null, straight: false, smoothed: 0, after: null, byShape: true } });
}
beforeEach(() => {
  vi.stubGlobal('window', globalThis);
  vi.useFakeTimers();
  vi.mocked(toast).mockClear();
  [refused, gaps, usual, small] = [[], [], [], []];
});
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); vi.unstubAllGlobals(); });
const cut = async (most?: number) => { const done = cutPlan(most); await vi.runAllTimersAsync(); return done; };
/** What lies on each part that there is now, under its name. */
const held = (): Record<string, string> => Object.fromEntries(s().now.parts.map((p) => [s().names[p.key] ?? p.key, on[p.key]!.join()])), told = (): string => vi.mocked(toast).mock.calls.map((c) => String(c[0])).join(' ');

it.each([undefined, 3])('handles parts already present with a limit of %s', async (most) => {
  start(['Bar', 'Ball', 'Rod'], 4);
  const { answer } = await import('./link');
  vi.spyOn(await import('./model'), 'quiet').mockResolvedValue(undefined);
  await import('@charm-studio/catalog/bambu');
  const now = s().now;
  const extra = ['1', '2', '3', '4', '5'].map((key) => ({ ...now.parts[0]!, key }));
  useModel.setState({ now: { ...now, parts: [...now.parts, ...extra] }, health: { ready: true } as NonNullable<ReturnType<typeof s>['health']> });
  const done = answer('splitter_step', { step: 'plan_cut', ...(most && { most }) });
  await vi.runAllTimersAsync();
  const reply = await done;
  if (most) expect(reply.text).toMatch(/already.*6.*3/);
  else expect(JSON.parse(reply.text).partCount).toBe(9);
  expect(s().now.parts).toHaveLength(most ? 6 : 9);
});

it.each([3, 4, 5])('counts every piece toward the assistant limit of %i', async (atMost) => {
  start(['Bar 1', 'Ball 1', 'Rod', 'Ring', 'Bar 2', 'Ball 2'], 10);
  const { answer } = await import('./link');
  // The mock worker never resolves the background peg preview.
  vi.spyOn(await import('./model'), 'quiet').mockResolvedValue(undefined);
  await import('@charm-studio/catalog/bambu');
  useModel.setState({ health: { ready: true } as NonNullable<ReturnType<typeof s>['health']> });
  const done = answer('splitter_step', { step: 'plan_cut', most: atMost });
  await vi.runAllTimersAsync();
  const reply = await done;
  expect(reply.ok, reply.text).toBe(true);
  expect(JSON.parse(reply.text).partCount).toBe(atMost);
  expect(s().now.parts).toHaveLength(atMost);
  expect(told()).toContain(`Cut into ${atMost} parts`);
});

it('takes each of two shoes off by its own joint, as one thing of the plan', async () => {
  start(['Shoes 1', 'Shoes 2', 'Hair'], 16);
  const made = await cut();
  expect(held()).toEqual({ Body: 'body', Shoes: 'Shoes 2', 'Shoes, piece 2': 'Shoes 1', Hair: 'Hair' });
  expect(made!.steps.map((q) => [q.id, q.pieces.length])).toEqual(expect.arrayContaining([['i0', 2], ['i1', 1]]));
  expect(usual).toEqual([]);
});

it('cuts the second of two shoes the usual way where its joint is refused, and says so', async () => {
  for (const shoe of ['Shoes 1', 'Shoes 2']) {
    [refused, usual] = [[shoe], []];
    vi.mocked(toast).mockClear();
    start(['Shoes 1', 'Shoes 2', 'Hair'], 16);
    const made = await cut(), other = shoe === 'Shoes 1' ? 'Shoes 2' : 'Shoes 1';
    expect(held(), shoe).toEqual({ Body: 'body', Shoes: other, 'Shoes, piece 2': shoe, Hair: 'Hair' });
    expect(usual).toEqual(['Shoes']);
    expect(told()).toContain('No even taper could be made for Shoes');
    // One record for the thing, with both of its pieces.
    expect(made!.steps.filter((q) => q.id === 'i0').map((q) => q.pieces.length)).toEqual([2]);
  }
});

it('counts all pieces of one thing as one part, so that a low number still leaves room for the last one', async () => {
  small = ['Mouth'];
  start(['Hair', 'Shirt', 'Shoes 1', 'Shoes 2', 'Hands 1', 'Hands 2', 'Mouth'], 6);
  await cut(6);
  expect(Object.keys(held()).sort()).toEqual(['Body', 'Hair', 'Hands', 'Hands, piece 2', 'Mouth', 'Shirt', 'Shoes', 'Shoes, piece 2']);
  expect(told()).not.toContain('more parts than allowed');
});

it('cuts with the gap of the fit test when that was chosen for the plan, else with the usual one', async () => {
  start(['Shoes 1', 'Shoes 2', 'Hair'], 16);
  setPlanGaps({ peg: 0.31, taper: 0.33 });
  await cut();
  expect([...new Set(gaps)]).toEqual([0.33]);
  gaps = [];
  start(['Shoes 1', 'Shoes 2', 'Hair'], 16);
  await cut();
  expect([...new Set(gaps)]).toEqual([splitterDefaults.taperCut.gapMm]);
});

it('makes no more parts than allowed, and says what stayed on', async () => {
  for (const most of [3, 4]) {
    vi.mocked(toast).mockClear();
    start(['Hair', 'Shirt', 'Shoes 1', 'Shoes 2', 'Hands 1', 'Hands 2'], 16);
    await cut(most);
    const apart = Object.keys(held()).filter((n) => !/, piece \d/.test(n));
    expect(apart.length, `${most}: ${Object.keys(held()).join()}`).toBe(most);
    expect(apart).toContain('Body');
    expect(told(), String(most)).toMatch(/more parts than/);
  }
  // All four and the body: both pieces of each come off, whatever the order.
  start(['Hands 1', 'Shoes 1', 'Hair', 'Shirt', 'Shoes 2', 'Hands 2'], 16);
  await cut(5);
  expect(Object.keys(held()).sort()).toEqual(['Body', 'Hair', 'Hands', 'Hands, piece 2', 'Shirt', 'Shoes', 'Shoes, piece 2']);
});
