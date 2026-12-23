import 'fake-indexeddb/auto';
import { expect, it, vi } from 'vitest';
import type { StampNode } from '@charm-studio/document';

vi.mock('@charm-studio/kernel/browser', () => ({ KernelClient: class { update() {} } }));
vi.stubGlobal('cancelAnimationFrame', () => undefined);
const { freeSpot } = await import('./Make');

const box = (x0: number, y0: number, x1: number, y1: number) => ({ outer: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as [number, number][], holes: [] });
const on = (detail: ReturnType<typeof box>[]) => ({ artwork: { detail, silhouette: [box(-30, -30, 30, 30)] } }) as unknown as StampNode;

it('puts new words where they cover the least of the picture, and wholly on the cookie', () => {
  // The lower half is full of lines: the words go above it.
  const [x, y] = freeSpot(on([box(-30, -30, 30, 0)]), 20, 6)!;
  expect(y - 3).toBeGreaterThanOrEqual(0);
  expect(Math.abs(x) + 10).toBeLessThanOrEqual(30);
  // With nothing in the way: low and in the middle.
  const free = freeSpot(on([]), 20, 6)!;
  expect(free[0]).toBeCloseTo(0);
  expect(free[1]).toBeLessThan(-20);
  expect(freeSpot(on([]), 80, 6)).toBeNull();
});
