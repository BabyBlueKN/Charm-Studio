import { beforeEach, expect, it, vi } from 'vitest';
import { packCoats } from '@charm-studio/mesh';
import type { FilamentCoat, Paint } from './handPaint';

const red: FilamentCoat = { productId: 'p', colour: 'Red', hex: '#cc0000' };
const model = vi.hoisted(() => ({ now: { parts: [{ key: '0' }], cuts: [] }, paint: {} as object }));
vi.mock('../printing/printing', () => ({ usePrinting: { getState: () => ({ catalog: null }) } }));
vi.mock('../printing/ownedFilaments', () => ({ useOwned: { getState: () => ({ list: [] }) } }));
vi.mock('./inkChoice', () => ({ firstWay: () => ({ from: 'all', bambu: true, auto: true }) }));
vi.mock('./model', () => ({ useModel: { getState: () => model }, setPaint: (p: object) => { model.paint = p; }, askModel: async (job: (a: object) => unknown) => job({ paintPut: async () => packCoats(Uint8Array.of(1, 0), [red]) }) }));
const { paintParts, setPartColour } = await import('./partColour');
const paint = (): Paint => model.paint, eye = { eye: [0, 0, 9], ways: [[0, 0, -1]] } as const, area = { tool: 'area', most: 12, ...eye } as never;

beforeEach(() => { model.now = { parts: [{ key: '0' }], cuts: [] }; model.paint = {}; });
it('prints an area painted before a split also after it, whatever was chosen before', async () => {
  expect(await paintParts(['0'], area, red)).toBe('done');
  expect(paint().painted).toBe(true);
  model.paint = { painted: false };
  await paintParts(['0'], area, red);
  expect(paint().painted).toBe(true);
});
it('leaves it open for a whole part, and for paint that is taken off', async () => {
  await setPartColour(['0'], red);
  await paintParts(['0'], area, null);
  expect(paint().painted).toBeUndefined();
});
it('paints no part that is not there any more', async () => {
  model.now = { parts: [{ key: '0.1' }, { key: '0.2' }], cuts: [] };
  expect(await paintParts(['0'], area, red)).toBe('gone');
  expect(paint()).toEqual({});
});
