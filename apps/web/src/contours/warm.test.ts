import { expect, it } from 'vitest';
import { defaultContourOptions, sizeRaster, tracePixels, usualFair, widen } from '@charm-studio/contours';
import { contourDefaults } from '@charm-studio/defaults';
import type { ContourClient } from './client';
import { takeWorker, warmWorkers } from './warm';
import { warmPicture } from './warmPicture';

function maker() {
  const made: { warmed: () => void; failed: (e: Error) => void; disposed: boolean; client: ContourClient }[] = [];
  const make = () => {
    const x = { disposed: false } as (typeof made)[number];
    x.client = { warm: () => new Promise<void>((yes, no) => { x.warmed = yes; x.failed = no; }), dispose: () => { x.disposed = true; } } as unknown as ContourClient;
    made.push(x);
    return x.client;
  };
  return { made, make };
}
const soon = () => new Promise((r) => setTimeout(r));

it('warms two workers one after the other, and hands them out once', async () => {
  const { made, make } = maker(), end = warmWorkers(make);
  expect(made).toHaveLength(1);
  made[0]!.warmed(); await soon();
  expect(made).toHaveLength(2);
  made[1]!.warmed(); await soon();
  expect([takeWorker(make), takeWorker(make)]).toEqual([made[0]!.client, made[1]!.client]);
  expect(made).toHaveLength(2);
  expect(takeWorker(make)).toBe(made[2]!.client);
  end();
  // Whoever took a worker ends it.
  expect(made.map((x) => x.disposed)).toEqual([false, false, false]);
});

it('a picture never waits for a worker that is still warming up', async () => {
  const { made, make } = maker(), end = warmWorkers(make);
  expect(takeWorker(make)).toBe(made[1]!.client);
  expect(made[0]!.disposed).toBe(true);
  end();
});

it('closing the page ends every worker that was not taken, and starts no other', async () => {
  const { made, make } = maker(), end = warmWorkers(make);
  end();
  expect(made[0]!.disposed).toBe(true);
  made[0]!.warmed(); await soon();
  expect(made).toHaveLength(1);
});

it('a page that opens takes over what the start page has ready, and the start page ends nothing then', async () => {
  const { made, make } = maker(), start = warmWorkers(make);
  made[0]!.warmed(); await soon();
  const page = warmWorkers(make);
  made[1]!.warmed(); await soon();
  expect(made).toHaveLength(2);
  start();
  expect(made.map((x) => x.disposed)).toEqual([false, false]);
  page();
  expect(made.map((x) => x.disposed)).toEqual([true, true]);
});

it('a worker that cannot be warmed is not handed out', async () => {
  const { made, make } = maker(), end = warmWorkers(make);
  made[0]!.failed(new Error('no')); await soon();
  expect(made[0]!.disposed).toBe(true);
  expect(takeWorker(make)).toBe(made[1]!.client);
  end();
});

it('the made-up face is a picture of thin lines that are drawn wider', () => {
  const o = { ...defaultContourOptions(), redraw: true, size: { mode: 'fit' as const, longestMm: 30 } }, a = sizeRaster(tracePixels(warmPicture(), o), o), steps = new Set<string>();
  expect(a.drawing?.strokes.length).toBeGreaterThan(5);
  const r = widen(a.detail, { minFeatureWidthMm: contourDefaults.minFeatureWidthMm, minGapMm: contourDefaults.minGapMm, stepMm: contourDefaults.thickenStepMm, extraOutlineMm: 0, longestMm: 30, pen: a.drawing, fair: a.fair ?? usualFair(o), onStep: (s) => steps.add(s) });
  expect(r.added.length).toBeGreaterThan(0);
  expect([...steps]).toEqual(['widen', 'gaps']);
});
