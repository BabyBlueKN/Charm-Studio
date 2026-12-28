import { expect, it, vi } from 'vitest';
import type { InkPlan } from '../printing/spools';
import { spoolsToPrint } from '../printing/spools';

// Choosing needs neither the app nor the model.
vi.mock('../printing/printing', () => ({ usePrinting: () => null }));
vi.mock('./model', () => ({ useModel: Object.assign(() => null, { subscribe: () => undefined }), changePaint: () => undefined, inksOfModel: () => null, makeProject: () => null }));
const { joinedNow, joinInks, setInks, undoJoin, useInks } = await import('./inkChoice');

it('puts colours together in one step, and back, as long as nothing else is chosen', () => {
  const first = { '#111111': { productId: 'a', colour: 'Red' } };
  setInks({ chosen: first, left: ['#222222', '#333333'] });
  joinInks(['#222222', '#444444'], { productId: 'b', colour: 'Orange' }, 'Said.');
  joinInks(['#111111'], { productId: 'b', colour: 'Orange' }, 'Said again.');
  expect(useInks.getState().left).toEqual(['#333333']);
  expect(Object.values(useInks.getState().chosen).map((s) => s.colour)).toEqual(['Orange', 'Orange', 'Orange']);
  undoJoin();
  expect(joinedNow(useInks.getState())?.words).toBe('Said.');
  undoJoin();
  expect(useInks.getState()).toMatchObject({ chosen: first, left: ['#222222', '#333333'], joined: null });
  joinInks(['#444444'], { productId: 'b', colour: 'Orange' }, 'Said.');
  setInks({ left: [] });
  expect(joinedNow(useInks.getState())).toBeNull();
  undoJoin();
  expect(useInks.getState().left).toEqual([]);
});
it('gives colours that share a filament one number in the file', () => {
  const spool = (colour: string) => ({ distance: 0, spool: { productId: 'p', vendor: 'v', product: 'P', type: 'PLA', finish: 'Matte', colour, code: '', hex: '#000000' } });
  const plan = ['Orange', 'Blue', 'Orange', 'Orange'].map((c, i): InkPlan => ({ hex: `#00000${i}`, own: spool(c), has: true, buy: [] }));
  expect(spoolsToPrint(plan)).toMatchObject({ spools: [{ colour: 'Orange' }, { colour: 'Blue' }], to: [1, 2, 1, 1] });
});
