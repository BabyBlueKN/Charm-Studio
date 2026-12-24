import 'fake-indexeddb/auto';
import { expect, it, vi } from 'vitest';
import { commands, createProject, stampSettingsForMount, type StampNode } from '@charm-studio/document';
import { docStore } from '../state/app';

vi.mock('@charm-studio/kernel/browser', () => ({ KernelClient: class { update() {} } }));
vi.stubGlobal('cancelAnimationFrame', () => undefined);
const { freeSpot, makeOnly } = await import('./Make');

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

it('takes "Only a cutter" back in one step: the stamp is there again, never an empty plate', () => {
  docStore.load(createProject());
  const settings = stampSettingsForMount('deboss', 'none'), { stampId } = commands.addCookieSet(docStore, { name: 'Bunny', artwork: { detail: [box(-10, -10, 10, 10)], silhouette: [box(-30, -30, 30, 30)], source: null }, backing: { shape: settings.backing.shape }, cutter: false });
  const stamp = () => docStore.project.nodes[stampId] as StampNode, parts = () => docStore.project.rootIds.map((id) => docStore.project.nodes[id]!).filter((n) => n.visible).map((n) => n.kind), before = parts();
  expect(before).toContain('stamp');
  expect(makeOnly(stamp(), 'cutter')).toBeUndefined();
  expect(parts()).toEqual(['cutter']);
  docStore.undo();
  expect(parts()).toEqual(before);
});
