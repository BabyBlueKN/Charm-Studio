import { expect, it, vi } from 'vitest';
import { bambuCatalog } from '@charm-studio/catalog/bambu';
import type { Palette, TriMesh } from '@charm-studio/mesh';
import type { InkPlan } from '../printing/spools';
import { spoolsToPrint } from '../printing/spools';

// Choosing needs neither the app nor the model.
vi.mock('../printing/printing', () => ({ usePrinting: () => null }));
const model = vi.hoisted(() => ({ now: { parts: [{}, {}] }, id: 'm', lay: { on: false, stay: [] }, held: {} as Record<string, object | null>, tidyColours: { on: true, one: [] as string[] } }));
vi.mock('./model', () => ({ noSlicerNow: (none: boolean) => none, useModel: Object.assign(() => null, { subscribe: () => undefined, getState: () => model }), changePaint: () => undefined, inksFrom: () => undefined, inksOfModel: () => null, makeProject: () => null, setNecks: () => undefined, chooseHold: () => undefined, supportNow: (s: typeof model, key: string) => s.held[key] ?? null }));
const { alikeNow, printAlike, undoAlike, joinedNow, losingColors, joinInks, joinSupport, mainInks, missingNow, missingWords, setInks, splitJob, contactIn, undoJoin, useInks, neededOf, inksNow } = await import('./inkChoice');
const { filamentsOn } = await import('./paintWork');
const { activeContact, filamentAt } = await import('../print/filamentAt');
const { chooseSecondNozzle, useSplitPrinter } = await import('./plates');
const { useOwned } = await import('../printing/ownedFilaments');
const { leaveOut } = await import('../printing/printedAlready');
const { useFigureSet } = await import('../print/figureSet');
const { setAway } = await import('../printing/colorAway');

it('finds an unnamed owned color by its old spelling', () => {
  const base = bambuCatalog.filaments[0]!, color = { ...base.colours[0]!, name: 'Unnamed color', hex: ['#123456'] };
  const product = { ...base, id: 'own:test', own: { like: base.id, custom: null }, colours: [color] };
  const catalog = { ...bambuCatalog, filaments: [...bambuCatalog.filaments, product] };
  const spool = { productId: product.id, vendor: '', product: '', type: 'PLA', finish: 'Matte', colour: 'Unnamed colo\u0075r', code: '', hex: '#123456' };
  const job = splitJob(catalog, [{ hex: spool.hex, own: { distance: 0, spool }, has: true, buy: [] }], { printerId: bambuCatalog.printers[0]!.id });
  expect(job?.filaments[0]).toMatchObject({ colourName: color.name, hex: spool.hex });
});

it('puts colors together in one step, and back, as long as nothing else is chosen', () => {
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
it('gives colors that share a filament one number in the file', () => {
  const spool = (colour: string) => ({ distance: 0, spool: { productId: 'p', vendor: 'v', product: 'P', type: 'PLA', finish: 'Matte', colour, code: '', hex: '#000000' } });
  const plan = ['Orange', 'Blue', 'Orange', 'Orange'].map((c, i): InkPlan => ({ hex: `#00000${i}`, own: spool(c), has: true, buy: [] }));
  expect(spoolsToPrint(plan)).toMatchObject({ spools: [{ colour: 'Orange' }, { colour: 'Blue' }], to: [1, 2, 1, 1] });
});
it('tells the file by itself that support only touches, and with necks chosen still where a face shows', () => {
  const plan: InkPlan[] = [{ hex: '#ffffff', own: null, has: false, buy: [{ distance: 0, spool: { productId: bambuCatalog.filaments[0]!.id, vendor: '', product: '', type: 'PLA', finish: 'Matte', colour: '', code: '', hex: '#ffffff' } }] }], job = () => splitJob(bambuCatalog, plan);
  useSplitPrinter.setState({ id: 'N2S' });
  setInks({ left: [] });
  // Nothing is joined to a part unless necks are chosen (owner, 2026-12-28).
  expect(job()).toMatchObject({ touch: true, touchSeen: true });
  setInks({ touch: false });
  expect(job()).toMatchObject({ touchSeen: true });
  expect(job()!.touch).toBeUndefined();
  setInks({ touchSeen: false, touch: true });
  expect(job()!.touchSeen).toBeUndefined();
  expect(job()).toMatchObject({ touch: true });
});
it('makes no file with filaments for the colors of a moment ago, and does again once the new ones are there', () => {
  const plan: InkPlan[] = [{ hex: '#ffffff', own: null, has: false, buy: [{ distance: 0, spool: { productId: bambuCatalog.filaments[0]!.id, vendor: '', product: '', type: 'PLA', finish: 'Matte', colour: '', code: '', hex: '#ffffff' } }] }], was = model.tidyColours, found = { of: model.now, tidy: { ...was, one: ['a'] }, most: 6, hand: undefined, inks: [] };
  useSplitPrinter.setState({ id: 'N2S' });
  model.tidyColours = found.tidy;
  setInks({ left: [], found });
  expect([!!splitJob(bambuCatalog, plan), inksNow(found, model.tidyColours)]).toEqual([true, []]);
  // Its own colours are back, and a second one with them: the list of filaments does not know it yet.
  model.tidyColours = was;
  expect([splitJob(bambuCatalog, plan), inksNow(found, model.tidyColours)]).toEqual([null, null]);
  setInks({ found: { ...found, tidy: was } });
  expect(splitJob(bambuCatalog, plan)).not.toBeNull();
  setInks({ found: null });
});
it('still saves when a color that was left out is no longer there', () => {
  const plan: InkPlan[] = [{ hex: '#ffffff', own: null, has: false, buy: [{ distance: 0, spool: { productId: bambuCatalog.filaments[0]!.id, vendor: '', product: '', type: 'PLA', finish: 'Matte', colour: '', code: '', hex: '#ffffff' } }] }];
  useSplitPrinter.setState({ id: 'N2S' });
  setInks({ left: ['#ff0000'] });
  expect([neededOf(plan, ['#ff0000']).length, splitJob(bambuCatalog, plan)?.filaments.length]).toEqual([1, 1]);
  setInks({ left: ['#ffffff'] });
  expect([neededOf(plan, ['#ffffff']).length, splitJob(bambuCatalog, plan)]).toEqual([0, null]);
  setInks({ left: [] });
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
  // Support of Bambu Studio only where a person asked for it.
  expect(splitJob(bambuCatalog, plan, { order: 'layers' })!.noSupport).toBe(true);
  setInks({ left: [], painted: true, contact: null, noSupport: false });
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
  const waiting = { name: 'PLA Basic', colour: 'Blue' }, parts = spoolsToPrint(plan, []).spools;
  const selected = contactIn(job, bambuCatalog)!.roll, byObject = activeContact(selected, true, false);
  expect(filamentAt(3, parts, byObject, [waiting])).toEqual({ more: waiting });
  setInks({ contact: roll(pla) });
  expect(splitJob(bambuCatalog, plan, { order: 'layers' })).toMatchObject({ filaments: [{ type: 'PLA' }, { type: 'PLA' }] });
  // Shared over two printers each file has an answer of its own, and its list names what is in it, also behind it what only other figures have.
  const { spools } = spoolsToPrint(plan, []), more = [{ name: 'Of another figure' }];
  for (const [name, has] of [['Bambu Support For PLA', { N2S: false, N10: true }], ['Bambu PETG HF', { N2S: true, N10: false }]] as const) {
    const wanted = bambuCatalog.filaments.find((f) => f.name === name)!;
    setInks({ contact: roll(wanted) });
    useOwned.setState({ list: [roll(wanted), roll(pla)] as never });
    for (const chosen of ['N2S', 'N10'] as const) for (const printerId of ['N2S', 'N10'] as const) {
      useSplitPrinter.setState({ id: chosen });
      const file = splitJob(bambuCatalog, plan, { order: 'layers', printerId, set: null })!, touch = contactIn(file, bambuCatalog), says = [...file.filaments, more[0]].map((_, i) => filamentAt(i + 1, spools, touch?.roll ?? null, more));
      expect([!!touch, touch?.at], `${name}, ${chosen} chosen, file of ${printerId}`).toEqual([has[printerId], has[printerId] ? 3 : undefined]);
      expect(says).toEqual([{ spool: spools[0] }, { spool: spools[1] }, ...(has[printerId] ? [{ contact: expect.objectContaining({ product: name }) }] : []), { more: more[0] }]);
    }
  }
  setInks({ contact: roll(pla) });
  useOwned.setState({ list: [roll(petg), roll(pla)] as never });
  // The second nozzle prints no part unless that was chosen for this printer, and never one of the tiny parts.
  const only = (other: Parameters<typeof splitJob>[2] = {}) => splitJob(bambuCatalog, plan, { printerId: 'N6', ...other })!.mainNozzle;
  expect(only()).toBe(true);
  chooseSecondNozzle('N6', true);
  expect([only(), only({ nozzleMm: 0.2, mainNozzle: true }), only({ printerId: 'N2S' })]).toEqual([undefined, true, true]);
  chooseSecondNozzle('N6', false);
  expect(only()).toBe(true);
  setInks({ contact: null, painted: null });
});
it('gives the parts of one color plates of their own only while all is printed together and painted, and only for this model', () => {
  const pla = bambuCatalog.filaments.find((f) => f.name === 'Bambu PLA Basic')!, spools = [0, 1].map((i) => ({ productId: pla.id, colour: pla.colours[i]!.name }));
  const plan: InkPlan[] = spools.map((s, i) => ({ hex: ['#ffffff', '#ff0000'][i]!, own: null, has: false, buy: [{ distance: 0, spool: { ...s, vendor: '', product: '', type: 'PLA', finish: 'Basic', code: '', hex: '#ffffff' } }] }));
  const away = (other: Parameters<typeof splitJob>[2] = {}) => splitJob(bambuCatalog, plan, { order: 'layers', ...other })!.away;
  useSplitPrinter.setState({ id: 'N2S' });
  setInks({ left: [], painted: true });
  expect(away()).toBeUndefined();
  setAway('model m', spools[1]!);
  expect([away(), away({ order: 'plates' }), away({ order: 'normal' }), away({ painted: false })]).toEqual([2, undefined, undefined, undefined]);
  // Printed in another filament since: nothing is set apart for one that is gone.
  setAway('model m', { productId: pla.id, colour: 'No such color' });
  expect(away()).toBeFalsy();
  setAway('model m', null);
  setAway('model other', spools[1]!);
  expect(away()).toBeUndefined();
  setAway('model other', null);
  setInks({ painted: null });
});
it('is not stopped by colors that were left out and are not on the model any more', () => {
  const plan: InkPlan[] = [{ hex: '#ffffff', own: null, has: false, buy: [{ distance: 0, spool: { productId: bambuCatalog.filaments[0]!.id, vendor: '', product: '', type: 'PLA', finish: 'Matte', colour: '', code: '', hex: '#ffffff' } }] }];
  useSplitPrinter.setState({ id: 'N2S' });
  setInks({ left: ['#111111', '#222222'] });
  expect(splitJob(bambuCatalog, plan)).toMatchObject({ to: [1] });
  setInks({ left: ['#ffffff'] });
  expect(splitJob(bambuCatalog, plan)).toBeNull();
  setInks({ left: [] });
});
it('makes no file while a filament is missing that would be printed, and names it', () => {
  const spool = { distance: 0, spool: { productId: bambuCatalog.filaments[0]!.id, vendor: '', product: '', type: 'PLA', finish: 'Matte', colour: '', code: '', hex: '#ffffff' } };
  const plan: InkPlan[] = [{ hex: '#ffffff', own: spool, has: true, buy: [] }, { hex: '#ff0000', own: null, has: false, buy: [], open: true }, { hex: '#00ff00', own: null, has: false, buy: [], gone: 'Old Green' }];
  useSplitPrinter.setState({ id: 'N2S' });
  setInks({ left: [], painted: true });
  expect(splitJob(bambuCatalog, plan)).toBeNull();
  expect(missingWords(plan, missingNow(plan))).toBe('Choose a filament first for Color 2 and Color 3. Not in the list any more: Old Green.');
  setInks({ left: ['#ff0000', '#00ff00'] });
  expect(splitJob(bambuCatalog, plan)).not.toBeNull();
  // With one filament for each part only those are asked for that a part is made of.
  const now = { parts: [{ key: 'a' }, { key: 'b' }] };
  model.now = now;
  useInks.setState({ left: [], found: { of: now, most: 12, tidy: model.tidyColours, hand: undefined, inks: [{ hex: '#ffffff', share: 0.8, parts: { a: 0.9, b: 0.7 } }, { hex: '#ff0000', share: 0.1, parts: { a: 0.1, b: 0 } }, { hex: '#00ff00', share: 0.1, parts: { a: 0, b: 0.3 } }] } });
  setInks({ painted: false });
  expect(missingNow(plan)).toEqual([]);
  expect(splitJob(bambuCatalog, plan)).not.toBeNull();
  expect(splitJob(bambuCatalog, plan, { painted: true })).toBeNull();
  useInks.setState({ found: null, painted: null });
});
it('counts a color that was left out for the filament it takes, in the check, the main color, the picture and the file', () => {
  const pla = bambuCatalog.filaments.find((f) => f.name === 'Bambu PLA Basic')!, roll = (hex: string, i: number) => ({ distance: 0, spool: { productId: pla.id, vendor: '', product: '', type: 'PLA', finish: 'Standard', colour: pla.colours[i]!.name, code: '', hex } });
  const red = roll('#e00000', 0), blue = roll('#0000e0', 1), now = { parts: [{ key: 'a' }, { key: 'b' }] };
  // Dark blue is left out; green has no filament yet. Either part has each colour on so many of 100 triangles.
  const all = (dark: InkPlan, amounts: [number, number, number, number]) => {
    const plan: InkPlan[] = [dark, { hex: '#e00000', own: red, has: true, buy: [] }, { hex: '#0000e0', own: blue, has: true, buy: [] }, { hex: '#00c000', own: null, has: false, buy: [], open: true }];
    const of = Uint8Array.from(amounts.flatMap((n, c) => new Array<number>(n).fill(c))), mesh = { positions: Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0]), indices: Uint32Array.from({ length: 300 }, (_, i) => i % 3), source: Int32Array.from({ length: 100 }, (_, t) => t) } as TriMesh & { source: Int32Array }, palette = { of, colours: plan.map(() => ({ rgb: [0, 0, 0] })) } as unknown as Palette;
    const inks = plan.map((p, i) => ({ hex: p.hex, share: amounts[i]! / 100, parts: { a: amounts[i]! / 100, b: amounts[i]! / 100 } }));
    model.now = now;
    useInks.setState({ left: ['#000070'], painted: false, found: { of: now, most: 12, tidy: model.tidyColours, hand: undefined, inks } });
    const given = spoolsToPrint(plan, ['#000070']), printed = (to: readonly number[]): number => filamentsOn(mesh, { palette, filamentOf: to }, false, 0).filament, file = splitJob(bambuCatalog, plan);
    return { missing: missingNow(plan), main: plan[mainInks(inks, plan, now.parts, ['#000070']).get('a')!]!.hex, picture: given.spools[printed(given.all) - 1]?.hex ?? null, file: file && given.spools[printed(file.to) - 1]!.hex };
  };
  useSplitPrinter.setState({ id: 'N2S' });
  const dark = { hex: '#000070', own: null, has: false, buy: [] as InkPlan['buy'] };
  // It had the red one before: 41 green are more than 40 blue.
  expect(all({ ...dark, own: red, has: true }, [30, 19, 10, 41])).toEqual({ missing: [3], main: '#00c000', picture: null, file: null });
  // It never had one: 49 blue are more than 41 green.
  expect(all({ ...dark, open: true }, [30, 10, 19, 41])).toEqual({ missing: [], main: '#0000e0', picture: '#0000e0', file: '#0000e0' });
  useInks.setState({ left: [], found: null, painted: null });
});
it('tells which parts lose colors with one filament each, and leaves specks out', () => {
  const roll = (hex: string) => ({ distance: 0, spool: { productId: hex, vendor: '', product: '', type: 'PLA', finish: 'Standard', colour: hex, code: '', hex } });
  const plan: InkPlan[] = ['#ffffff', '#00c000', '#e00000'].map((hex) => ({ hex, own: roll(hex), has: true, buy: [] }));
  const inks = [{ eye: 0.6, sleeve: 0.95, hat: 0 }, { eye: 0.4, sleeve: 0, hat: 0 }, { eye: 0, sleeve: 0.05, hat: 1 }].map((parts, i) => ({ hex: plan[i]!.hex, share: 0.3, parts }));
  const parts = [{ key: 'eye' }, { key: 'sleeve' }, { key: 'hat' }];
  expect(losingColors(inks, plan, parts, [])).toEqual(['eye']);
  // Left out by hand, or printed in the same filament as the rest: nothing more is lost.
  expect(losingColors(inks, plan, parts, ['#00c000'])).toEqual([]);
  expect(losingColors(inks, plan.map((p, i) => (i === 1 ? { ...p, own: plan[0]!.own } : p)), parts, [])).toEqual([]);
});
it('prints an alike shade in the other filament, and gives each its own back, whatever was chosen since', () => {
  const [a, b, c] = ['a', 'b', 'c'].map((colour) => ({ productId: 'p', colour })) as [{ productId: string; colour: string }, { productId: string; colour: string }, { productId: string; colour: string }];
  setInks({ chosen: { '#111111': a }, alike: [] });
  printAlike({ hexes: ['#111111'], into: b, from: 'A', to: 'B' });
  printAlike({ hexes: ['#222222'], into: c, from: 'D', to: 'C' });
  expect(useInks.getState().chosen).toEqual({ '#111111': b, '#222222': c });
  setInks({ chosen: { ...useInks.getState().chosen, '#333333': a } });
  const [first, second] = alikeNow(useInks.getState());
  undoAlike(first!);
  expect(useInks.getState().chosen).toEqual({ '#111111': a, '#222222': c, '#333333': a });
  undoAlike(second!);
  expect(useInks.getState().chosen).toEqual({ '#111111': a, '#333333': a });
  // Another filament chosen by hand for it since: there is nothing to undo any more.
  printAlike({ hexes: ['#222222'], into: b, from: 'D', to: 'B' });
  setInks({ chosen: { ...useInks.getState().chosen, '#222222': a } });
  expect(alikeNow(useInks.getState())).toEqual([]);
  setInks({ chosen: {}, alike: [] });
});
it('keeps other figures when switching from one color per part to painted', () => {
  const pla = bambuCatalog.filaments.find((f) => f.name === 'Bambu PLA Basic')!;
  const plan: InkPlan[] = ['#ffffff', '#ff0000'].map((hex, i) => ({ hex, own: null, has: false, buy: [{ distance: 0, spool: { productId: pla.id, vendor: '', product: '', type: 'PLA', finish: 'Basic', colour: pla.colours[i]!.name, code: '', hex } }] }));
  useSplitPrinter.setState({ id: 'N2S' });
  setInks({ left: [], painted: false, contact: null });
  expect(splitJob(bambuCatalog, plan)).toMatchObject({ byColour: true, leave: { keys: [], pegs: true } });
  expect(splitJob(bambuCatalog, plan)!.contact).toBeUndefined();
  leaveOut('model m', { done: ['a'], pegs: true }, 'model null');
  useFigureSet.setState({ list: [{ subject: 'model other', name: 'Other', parts: 2 }] });
  expect(splitJob(bambuCatalog, plan)).toMatchObject({ byColour: true, leave: { keys: ['a'], pegs: false }, set: { not: 'model m', which: 'all' } });
  expect(splitJob(bambuCatalog, plan, { set: null })).not.toHaveProperty('set');
  const painted = splitJob(bambuCatalog, plan, { painted: true })!;
  expect(painted.byColour).toBeUndefined();
  expect(painted.set).toEqual({ not: 'model m', which: 'all' });
  expect(splitJob(bambuCatalog, plan, { painted: true, set: null })).not.toHaveProperty('set');
  leaveOut('model m', { done: [], pegs: false }, 'model null');
  useFigureSet.setState({ list: [] });
});
