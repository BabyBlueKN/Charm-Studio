import { expect, it, vi } from 'vitest';
import { bambuCatalog } from '@charm-studio/catalog/bambu';
import type { InkPlan } from '../printing/spools';
import { spoolsToPrint } from '../printing/spools';

// Choosing needs neither the app nor the model.
vi.mock('../printing/printing', () => ({ usePrinting: () => null }));
const model = vi.hoisted(() => ({ now: { parts: [{}, {}] }, id: 'm', lay: { on: false, stay: [] }, held: {} as Record<string, object | null> }));
vi.mock('./model', () => ({ useModel: Object.assign(() => null, { subscribe: () => undefined, getState: () => model }), inksOfModel: () => null, makeProject: () => null, noSupportNow: () => false, supportNow: (s: typeof model, key: string) => s.held[key] ?? null }));
const { joinedNow, joinInks, joinSupport, setInks, splitJob, undoJoin, useInks } = await import('./inkChoice');
const { chooseSecondNozzle, useSplitPrinter } = await import('./plates');
const { useOwned } = await import('../printing/ownedFilaments');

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
it('joins support to a part only as long as it is the very support that was asked about', () => {
  const plan: InkPlan[] = [{ hex: '#ffffff', own: null, has: false, buy: [{ distance: 0, spool: { productId: bambuCatalog.filaments[0]!.id, vendor: '', product: '', type: 'PLA', finish: 'Matte', colour: '', code: '', hex: '#ffffff' } }] }], job = () => splitJob(bambuCatalog, plan);
  useSplitPrinter.setState({ id: 'N2S' });
  model.held = { a: {}, b: {} };
  setInks({ left: [], touch: true, touchSeen: true });
  joinSupport(['a']);
  expect(job()!.joinOk).toEqual(['a']);
  // Asked about another one later: both hold.
  joinSupport(['b']);
  expect(job()!.joinOk).toEqual(['a', 'b']);
  // What has nothing to do with it leaves it be, the same choice again too.
  setInks({ left: [], touch: true });
  expect(job()!.joinOk).toEqual(['a', 'b']);
  // Its support was made anew: that was never asked about.
  model.held = { ...model.held, a: {} };
  expect(job()!.joinOk).toEqual(['b']);
  // To small necks and back.
  setInks({ touch: false });
  setInks({ touch: true });
  expect(job()!.joinOk).toBeUndefined();
  joinSupport(['b']);
  setInks({ touchSeen: false });
  setInks({ touchSeen: true });
  expect(job()!.joinOk).toBeUndefined();
  // Another cut.
  joinSupport(['b']);
  model.now = { parts: [{}, {}] };
  expect(job()!.joinOk).toBeUndefined();
});
it('takes a roll of another material for the contact of the support, and none that would stick or has no place', () => {
  const pla = bambuCatalog.filaments.find((f) => f.name === 'Bambu PLA Basic')!, petg = bambuCatalog.filaments.find((f) => f.name === 'Bambu PETG HF')!, roll = (f: typeof pla) => ({ productId: f.id, colour: f.colours[0]!.name });
  const plan: InkPlan[] = ['#ffffff', '#ff0000'].map((hex, i) => ({ hex, own: null, has: false, buy: [{ distance: 0, spool: { productId: pla.id, vendor: '', product: '', type: 'PLA', finish: 'Basic', colour: pla.colours[i]!.name, code: '', hex } }] }));
  useSplitPrinter.setState({ id: 'N2S' });
  setInks({ left: [], painted: true, contact: null });
  expect(splitJob(bambuCatalog, plan, { order: 'layers' })!.contact).toBeUndefined();
  // Chosen, but no longer at home: the file does without it too.
  setInks({ contact: roll(petg) });
  useOwned.setState({ list: [] });
  expect(splitJob(bambuCatalog, plan, { order: 'layers' })!.contact).toBeUndefined();
  useOwned.setState({ list: [roll(petg), roll(pla)] as never });
  const job = splitJob(bambuCatalog, plan, { order: 'layers' })!;
  expect(job.contact).toBe(3);
  expect(job.filaments[2]).toMatchObject({ productId: petg.id, type: 'PETG' });
  expect(job.to).toEqual([1, 2]);
  expect(splitJob(bambuCatalog, plan, { order: 'bare' })!.contact).toBeUndefined();
  setInks({ contact: roll(pla) });
  expect(splitJob(bambuCatalog, plan, { order: 'layers' })).toMatchObject({ filaments: [{ type: 'PLA' }, { type: 'PLA' }] });
  // The second nozzle prints no part unless that was chosen for this printer, and never one of the tiny parts.
  const only = (other: Parameters<typeof splitJob>[2] = {}) => splitJob(bambuCatalog, plan, { printerId: 'N6', ...other })!.contactOnly;
  expect(only()).toBe(true);
  chooseSecondNozzle('N6', true);
  expect([only(), only({ nozzleMm: 0.2, contactOnly: true }), only({ printerId: 'N2S' })]).toEqual([undefined, true, true]);
  chooseSecondNozzle('N6', false);
  expect(only()).toBe(true);
  setInks({ contact: null, painted: null });
});
