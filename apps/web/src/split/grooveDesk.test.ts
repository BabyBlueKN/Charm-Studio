import { beforeEach, expect, it, vi } from 'vitest';
import type { BambuCatalog } from '@charm-studio/catalog';
import { packCoats } from '@charm-studio/mesh';
import type { FilamentCoat, Paint } from './handPaint';

const state = vi.hoisted(() => ({ s: {} as Record<string, unknown>, asked: [] as unknown[], tool: null as unknown }));
const colours = ['#d9d2c5', '#cc0000', '#0033cc', '#118833', '#ffcc00', '#7a2f8f', '#111111', '#ff8800', '#00aacc', '#884422', '#cb0101'];
const catalog = { filaments: [{ id: 'pla', name: 'Bambu PLA Basic', vendor: 'Bambu Lab', type: 'PLA', finish: 'Standard', presets: ['x'], colours: colours.map((hex, i) => ({ name: `C${i}`, hex: [hex], code: String(i), kind: 'single' })) }] } as unknown as BambuCatalog;
vi.mock('../printing/printing', () => ({ usePrinting: { getState: () => ({ catalog }) }, loadCatalog: async () => catalog }));
vi.mock('../printing/ownedFilaments', () => ({ useOwned: { getState: () => ({ list: [] }) } }));
vi.mock('./inkChoice', () => ({ firstWay: () => ({ from: 'all', bambu: true, auto: true }) }));
vi.mock('./byHand', () => ({ useByHand: { getState: () => ({ waiting: 0 }) }, setHand: (h: { tool: unknown }) => { state.tool = h.tool; } }));
vi.mock('./model', () => ({
  useModel: { getState: () => state.s, subscribe: () => () => undefined }, setPaint: (paint: object) => { state.s = { ...state.s, paint }; },
  askModel: async (job: (a: object) => unknown) => job({ grooveColours: async (_: string, ask: { pool: FilamentCoat[]; count: number | null }) => { state.asked.push(ask); return { hand: packCoats(Uint8Array.of(1, 2), ask.pool), count: ask.count ?? 2, most: 5 }; } }),
}));
const { colourByGrooves, groovePool, hasLook, keepColours, madeNow, useGrooves } = await import('./grooveDesk');
const paint = (): Paint => state.s['paint'] as Paint, first = (coloured: boolean): object => ({ phase: 'open', busy: null, health: { ready: true }, info: { coloured }, now: { parts: [{ key: '0' }], cuts: [] }, paint: {} });

beforeEach(() => { state.s = first(false) as never; state.asked = []; state.tool = null; useGrooves.setState({ making: false, asking: false, made: null, problem: null }); });

it('paints a plain figure at once, as painting by hand, and goes on with whole areas', async () => {
  await colourByGrooves();
  expect(paint()).toMatchObject({ on: true, painted: true, way: { from: 'all' } });
  expect(paint().hand!['0']!.coats).toHaveLength(2);
  expect(state.tool).toBe('area');
});
it('covers colors only after a yes', async () => {
  state.s = first(true) as never;
  await colourByGrooves();
  expect(state.asked).toHaveLength(0);
  expect(paint()).toEqual({});
  expect(useGrooves.getState().asking).toBe(true);
  keepColours();
  expect(paint()).toEqual({});
  await colourByGrooves({ yes: true });
  expect(paint().hand!['0']!.coats).toHaveLength(2);
});
it('asks again once something else was painted over the areas, but not for more or fewer of them', async () => {
  await colourByGrooves();
  await colourByGrooves({ count: 4 });
  expect(state.asked).toHaveLength(2);
  expect(madeNow(useGrooves.getState(), state.s as never)?.count).toBe(4);
  state.s = { ...state.s, paint: { ...paint(), hand: { 0: packCoats(Uint8Array.of(1, 1), [{ productId: 'pla', colour: 'C1', hex: '#cc0000' }]) } } };
  expect(madeNow(useGrooves.getState(), state.s as never)).toBeNull();
  expect(hasLook(state.s as never)).toBe(true);
  await colourByGrooves();
  expect(state.asked).toHaveLength(2);
  expect(useGrooves.getState().asking).toBe(true);
});
it('does nothing on a model that was cut', async () => {
  state.s = { ...state.s, now: { parts: [{ key: '1' }, { key: '2' }], cuts: [{}] } };
  await colourByGrooves({ yes: true });
  expect(state.asked).toHaveLength(0);
});
it('takes filaments that are easy to tell apart, a quiet one first', () => {
  const pool = groovePool(catalog, [], 'all').map((s) => s.colour);
  expect(pool[0]).toBe('C0');
  // Two reds that look the same: only one of them.
  expect(pool.filter((c) => c === 'C1' || c === 'C10')).toHaveLength(1);
});
