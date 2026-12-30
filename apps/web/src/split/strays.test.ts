/** Places whose colour looks wrong, on the page (CX-81): a suggestion is gone once its place was changed, and one that was left is not named again. */
import { beforeEach, expect, it, vi } from 'vitest';
import type { Vec3 } from '@charm-studio/core';

vi.mock('../state/app', () => ({ toast: () => undefined }));

import { undoModel, useModel, workerForTest, type ModelPart } from './model';
import { closeTouch, findStrays, healStray, leaveStray, openTouch, putAllBack, showStray, touchSpot, useTouch } from './touch';

const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));
/** Three places, at 1, 2 and 3 mm; the colour of each is that of the last mark on it. */
let colour: Record<number, string>, asked: number[][], made: number[], hold: Promise<void> | null;
const place = (id: number) => ({ id, at: [10 * id, 0, 0] as Vec3, way: [0, -1, 0] as Vec3, hex: '#ffcc00', to: '#552211', mm2: 5, shape: null, mark: { lines: [[[10 * id, 0, 0]]], to: 3, only: true } });
beforeEach(() => {
  vi.stubGlobal('window', globalThis);
  closeTouch();
  [colour, asked, made, hold] = [{ 0: 'wrong', 1: 'wrong', 2: 'wrong' }, [], [], null];
  workerForTest({
    touchColours: async () => [{ hex: '#ff0000', triangle: 1 }],
    touchMark: async (_: string, [x]: Vec3) => ({ lines: [[[x, 0, 0]]] }),
    touchFit: async (_: string, m: unknown) => m,
    touchStrays: async () => [0, 1, 2].filter((i) => colour[i] === 'wrong').map(place),
    touchTaken: async (_: string, shadows: unknown[]) => shadows.map((_s, i) => i + 5).filter((i) => !(i in colour)).map((i) => ({ ...place(i), is: 'taken' })),
    touchStill: async (_: string, ids: number[]) => { asked.push(ids); await hold; return ids.filter((i) => colour[i] === 'wrong'); },
    touch: async (key: string, all: { lines: Vec3[][]; only?: true }[]) => {
      const m = all.at(-1)!, at = m.lines[0]![0]![0] / 10;
      made.push(at);
      if (at in colour || at >= 5) colour[at] = m.only ? 'fixed' : 'by hand';
      return { part: { key: `${key}.${all.length}`, volumeMm3: 4000, min: [0, 0, 0], max: [20, 20, 20], picture: { positions: [], indices: [], cut: { indices: [] } } } };
    },
    keptOn: async () => null, forget: async () => undefined,
    links: async () => [], places: async () => [], pieces: async () => [1],
  } as never);
  const health = { ready: true, bodies: 1, issues: [] } as never, whole: ModelPart = { key: '0', shape: { cut: { indices: [] } } as unknown as ModelPart['shape'], volumeMm3: 4000, min: [0, 0, 0], max: [20, 20, 20], way: [0, 0, 0], number: 1 };
  useModel.setState({ phase: 'open', inView: true, busy: null, finding: null, info: { coloured: true } as never, health, now: { parts: [whole], cuts: [], health }, past: [], future: [], leftAlone: [], selected: '0' });
  openTouch();
});
const idle = async (): Promise<void> => { do await tick(20); while (useTouch.getState().waiting || useTouch.getState().finding); };
const ids = (): number[] | undefined => useTouch.getState().strays?.map((s) => s.id);

it('takes a suggestion off the list when its place was painted by hand', async () => {
  await findStrays();
  expect(ids()).toEqual([0, 1, 2]);
  showStray(1);
  touchSpot([10, 0, 0], [0, 0, -1]);
  // Pressed while the click is still being done: its old mark must not go over it.
  healStray(1);
  await idle();
  expect(colour[1]).toBe('by hand');
  expect(ids()).toEqual([0, 2]);
  expect(useTouch.getState()).toMatchObject({ shown: null, since: true });
  healStray(0);
  await idle();
  expect([useModel.getState().problem, useModel.getState().now.cuts.length]).toEqual([null, 1]);
  expect([ids(), made, colour]).toEqual([[2], [1, 0], { 0: 'fixed', 1: 'by hand', 2: 'wrong' }]);
  // The others were looked at again after every change.
  expect(asked).toEqual([[0, 1, 2], [0, 2]]);
  await findStrays();
  expect([ids(), useTouch.getState().since]).toEqual([[2], false]);
});

it('forgets the list when the change is undone before it was looked at again', async () => {
  await findStrays();
  let go: () => void = () => undefined;
  hold = new Promise((ok) => { go = ok; });
  healStray(0);
  while (!asked.length) await tick();
  undoModel();
  await tick(20);
  go();
  await idle();
  expect([useModel.getState().now.parts[0]!.key, useTouch.getState().strays]).toEqual(['0', null]);
});

it('does not name a place again that was left as it is, but on another model', async () => {
  await findStrays();
  leaveStray(1);
  expect([ids(), made]).toEqual([[0, 2], []]);
  await findStrays();
  expect(ids()).toEqual([0, 2]);
  closeTouch();
  openTouch();
  await findStrays();
  expect(ids()).toEqual([0, 2]);
  // Kept with the model: what is there when it is opened again.
  expect(useModel.getState().leftAlone).toEqual([{ at: [10, 0, 0], hex: '#ffcc00' }]);
  useModel.setState({ leftAlone: [], info: { coloured: true } as never });
  await findStrays();
  expect(ids()).toEqual([0, 1, 2]);
});

it('lists the shadows that Fix colours cleaned away, and puts them back one by one or all, each its own undo', async () => {
  const shadows = [1, 2, 3].map((like) => ({ like, faces: [like, 1] })), ready = { part: '0', ready: { jobs: ['colours'], done: { colours: { lines: 0, specks: 0, mm2: 1, shadows } } } } as never;
  useModel.setState((s) => ({ now: { ...s.now, cuts: [ready] } }));
  await findStrays();
  expect(ids()).toEqual([0, 1, 2, 5, 6, 7]);
  healStray(4);
  await idle();
  expect(made).toEqual([6]);
  await findStrays();
  expect(ids()).toEqual([0, 1, 2, 5, 7]);
  putAllBack();
  await idle();
  expect(made).toEqual([6, 5, 7]);
  const marks = (): number => useModel.getState().now.cuts.reduce((n, c) => n + ('touch' in c ? c.touch.marks.length : 0), 0);
  expect(marks()).toBe(3);
  undoModel();
  expect(marks()).toBe(2);
});
