/** Touch up colours: pressing Done while clicked places are still being changed (review of PR 307). */
import { beforeEach, expect, it, vi } from 'vitest';
import type { Vec3 } from '@charm-studio/core';

vi.mock('../state/app', () => ({ toast: () => undefined }));

import { useModel, workerForTest, type ModelPart } from './model';
import { closeTouch, leaveTouch, openTouch, touchSpot, useTouch } from './touch';

const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));
let gates: (() => void)[], marks: number, why: string | undefined;
beforeEach(() => {
  vi.stubGlobal('window', globalThis);
  closeTouch();
  [gates, marks, why] = [[], 0, undefined];
  workerForTest({
    touchColours: async () => [{ hex: '#ff0000', triangle: 1 }],
    touchMark: async (_: string, [x]: Vec3) => ({ lines: [[[x, 0, 0]]] }),
    touchFit: async (_: string, m: unknown) => m,
    touch: async (key: string, all: unknown[]) => {
      await new Promise<void>((r) => { gates.push(r); });
      if (why) return { part: null, why };
      marks++;
      return { part: { key: `${key}.${all.length}`, volumeMm3: 4000, min: [0, 0, 0], max: [20, 20, 20], picture: {} } };
    },
    keptOn: async () => null,
    links: async () => [], places: async () => [], pieces: async () => [1],
  } as never);
  const whole: ModelPart = { key: '0', shape: { cut: { indices: [] } } as unknown as ModelPart['shape'], volumeMm3: 4000, min: [0, 0, 0], max: [20, 20, 20], way: [0, 0, 0], number: 1 };
  useModel.setState({ phase: 'open', inView: true, busy: null, finding: null, info: { coloured: true } as never, health: { ready: true, bodies: 1, issues: [] } as never, now: { parts: [whole], cuts: [] }, past: [], future: [], selected: '0' });
  openTouch();
});
const next = async (): Promise<void> => { for (let i = 0; i < 40 && !gates.length; i++) await tick(); gates.shift()?.(); await tick(20); };
const click = (x: number) => touchSpot([x, 0, 0], [0, 0, -1]);

it('finishes the places that were clicked, then closes', async () => {
  for (const x of [1, 2, 3]) click(x);
  await tick();
  expect(leaveTouch()).toBe(true);
  expect(useTouch.getState()).toMatchObject({ open: true, leaving: true, waiting: 3 });
  // No more places from now on.
  click(4);
  expect(useTouch.getState().waiting).toBe(3);
  await next();
  await next();
  expect(useTouch.getState()).toMatchObject({ open: true, waiting: 1 });
  await next();
  expect([marks, useTouch.getState().open]).toEqual([3, false]);
});

it('leaves the rest when it is pressed once more, and closes at once with nothing to do', async () => {
  for (const x of [1, 2]) click(x);
  await tick();
  leaveTouch();
  leaveTouch();
  expect(useTouch.getState().open).toBe(false);
  await next();
  await tick(30);
  expect([marks, gates.length]).toEqual([1, 0]);
  openTouch();
  leaveTouch();
  expect(useTouch.getState().open).toBe(false);
});

it('stays open to say what could not be done', async () => {
  why = 'large';
  click(1);
  await tick();
  leaveTouch();
  await next();
  expect(useTouch.getState()).toMatchObject({ open: true, leaving: false, waiting: 0 });
  expect(useTouch.getState().problem).toContain('larger area');
});
