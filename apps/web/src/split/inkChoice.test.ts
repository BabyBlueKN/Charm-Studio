import { expect, it, vi } from 'vitest';
import { bambuCatalog } from '@charm-studio/catalog/bambu';
import type { InkPlan } from '../printing/spools';
import { spoolsToPrint } from '../printing/spools';

// Choosing needs neither the app nor the model.
vi.mock('../printing/printing', () => ({ usePrinting: () => null }));
vi.mock('./model', () => ({ useModel: Object.assign(() => null, { subscribe: () => undefined, getState: () => ({ now: { parts: [{}, {}] }, id: 'm', lay: { on: false, stay: [] } }) }), inksOfModel: () => null, makeProject: () => null, noSupportNow: () => false }));
const { joinedNow, joinInks, setInks, splitJob, undoJoin, useInks } = await import('./inkChoice');
const { useSplitPrinter } = await import('./plates');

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
it('tells the file by itself that support only touches where a face shows, whatever is chosen for hidden ones', () => {
  const plan: InkPlan[] = [{ hex: '#ffffff', own: null, has: false, buy: [{ distance: 0, spool: { productId: bambuCatalog.filaments[0]!.id, vendor: '', product: '', type: 'PLA', finish: 'Matte', colour: '', code: '', hex: '#ffffff' } }] }], job = () => splitJob(bambuCatalog, plan);
  useSplitPrinter.setState({ id: 'N2S' });
  setInks({ left: [] });
  expect(job()).toMatchObject({ touchSeen: true });
  expect(job()!.touch).toBeUndefined();
  setInks({ touchSeen: false, touch: true });
  expect(job()!.touchSeen).toBeUndefined();
  expect(job()).toMatchObject({ touch: true });
});
