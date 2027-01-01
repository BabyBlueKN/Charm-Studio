import { afterEach, describe, expect, it } from 'vitest';
import { bambuCatalog } from '@charm-studio/catalog/bambu';
import { printerById } from '@charm-studio/catalog';
import { loadLists, loadListsFor } from '@charm-studio/bambu3mf/load';
import { keyOfList, planLoads, planWords, runsOut, spoolIn, stillToLoad } from './load';
import { materialOf, placeRows, sameRoll } from './place';
import { doneOf, openedSubject, readSaid, rollsSaid, sayLoaded, saySlots, undoLoaded, useSaid } from './said';
import { Reports, type Roll } from './status';

const roll = (slot: number, hex: string | null = null, line = '', type = hex ? 'PLA' : ''): Roll => ({ ams: 1, slot, filled: !!type, type, line, code: '', hex, left: null });
const pla = (hex: string) => ({ name: 'Bambu PLA Basic', hex });
const [RED, BLUE, GREEN, WHITE, BLACK, PINK] = ['#c12e1f', '#0a2989', '#00ae42', '#ffffff', '#000000', '#f55a74'].map(pla) as [ReturnType<typeof pla>, ReturnType<typeof pla>, ReturnType<typeof pla>, ReturnType<typeof pla>, ReturnType<typeof pla>, ReturnType<typeof pla>];
const lists = (...plates: number[][]) => loadLists(plates.map((filaments) => ({ filaments, outside: null })), 4);
const EMPTY = [1, 2, 3, 4].map((s) => roll(s));

it('ignores rolls in the wrong H3C tools even when their colors match', () => {
  const name = bambuCatalog.filaments.find((p) => p.diameterMm === 2.85)!.name;
  const wanted = [RED, { name, hex: '#000000' }];
  const loads = loadListsFor([{ filaments: [1, 2], outside: null }], printerById(bambuCatalog, 'N10'), bambuCatalog, wanted);
  const plan = planLoads(loads, wanted, [roll(1, '#000000', name, 'TPU'), roll(8, RED.hex)]);
  expect(plan.steps[0]!.rows.map((r) => [r.at, r.there])).toEqual([['Slot 1', false], ['Slot 8', false]]);
});

it('finds a thin roll of an H3C in an older AMS beside it, and no thick one there', () => {
  const name = bambuCatalog.filaments.find((p) => p.diameterMm === 2.85)!.name, wanted = [RED, { name, hex: '#000000' }];
  const loads = loadListsFor([{ filaments: [1, 2], outside: null }], printerById(bambuCatalog, 'N10'), bambuCatalog, wanted), older = (r: ReturnType<typeof roll>) => ({ ...r, ams: 2 });
  const plan = planLoads(loads, wanted, [roll(1), roll(8), older(roll(1, RED.hex)), older(roll(2, '#000000', name, 'TPU'))]);
  expect(plan.steps[0]!.rows.map((r) => [r.at, r.there])).toEqual([['AMS 2, slot 1', true], ['AMS 1, slot 8', false]]);
});

describe('the material', () => {
  it('is never taken for another one', () => {
    expect(['Bambu PLA Matte', 'PLA-CF', 'Bambu PETG HF', 'Generic PETG-CF', 'TPU 95A', 'Support for PLA', 'PLA-S', 'Bambu PLA Silk', 'Fancy'].map(materialOf)).toEqual(['pla', 'pla cf', 'petg', 'petg cf', 'tpu', null, null, 'pla', null]);
    expect(sameRoll({ name: 'Bambu PLA-CF', hex: '#000000' }, roll(1, '#000000'))).toBe(false);
    expect(sameRoll({ name: 'Bambu Support for PLA', hex: '#ffffff' }, roll(1, '#ffffff'))).toBe(false);
  });
});

describe('a roll that looks nearly the same', () => {
  const rows = lists([1])[0]!.rows;
  it('is offered with how it looks, only of the same material, and not when it is another color', () => {
    const near = (r: Roll) => placeRows(rows, [RED], [r, roll(2)])[0]!.near;
    expect(near(roll(1, '#a82a1c'))).toMatchObject({ at: 'Slot 1', words: 'a bit darker' });
    // The very color, but another line: said, and left to the person.
    expect(near(roll(1, '#c12e1f', 'PLA Matte'))).toMatchObject({ at: 'Slot 1', words: 'very close' });
    // It says only that it is PLA: for PLA Tough+ it is offered, and not taken for it.
    const tough = placeRows(rows, [{ name: 'Bambu PLA Tough+', hex: '#ffffff' }], [roll(1, '#ffffff'), roll(2)])[0]!;
    expect(tough).toMatchObject({ there: false, at: 'Slot 2', near: { at: 'Slot 1', words: 'very close' } });
    expect(near(roll(1, '#a82a1c', '', 'PETG'))).toBeUndefined();
    expect(near(roll(1, '#0a2989'))).toBeUndefined();
  });
  it('is not offered when another filament of the plate needs it', () => {
    const placed = placeRows(lists([1, 2])[0]!.rows, [RED, pla('#a82a1c')], [roll(1, '#a82a1c'), roll(2)]);
    expect(placed.map((r) => [r.there, r.near])).toEqual([[false, undefined], [true, undefined]]);
  });
});

describe('plates that need other filaments', () => {
  it('what is put in for one plate is there for the next', () => {
    const plan = planLoads(lists([1, 2, 3, 4], [1, 2, 3, 5]), [RED, BLUE, GREEN, WHITE, BLACK], EMPTY);
    expect([plan.steps.length, plan.puts, plan.outs]).toEqual([2, 5, 1]);
    expect(plan.steps[1]!.rows.filter((r) => !r.there).map((r) => [r.filament, r.out?.hex])).toEqual([[5, '#ffffff']]);
  });
  it('come in the order that needs the fewest changes', () => {
    // The printer holds what the last plate needs.
    const loaded = [roll(1, WHITE.hex), roll(2, BLACK.hex), roll(3, PINK.hex), roll(4, RED.hex)], plan = planLoads(lists([1, 2, 3], [4, 5, 6, 1]), [RED, BLUE, GREEN, WHITE, BLACK, PINK], loaded);
    expect([plan.moved, plan.steps.map((s) => s.plates), plan.puts]).toEqual([true, [[1], [0]], 2]);
    // The other way round the same plates would cost three more.
    expect(planLoads(lists([4, 5, 6, 1], [1, 2, 3]), [RED, BLUE, GREEN, WHITE, BLACK, PINK], loaded)).toMatchObject({ moved: false, puts: 2 });
  });
  it('what the next plate needs comes out last', () => {
    const loaded = [roll(1, RED.hex), roll(2, BLUE.hex), roll(3, GREEN.hex), roll(4, PINK.hex)], rows = lists([1])[0]!.rows;
    // Its own number would be slot 1, but the red one is needed right after it.
    expect(placeRows(rows, [WHITE], loaded, [RED])[0]).toMatchObject({ at: 'Slot 2', out: { hex: BLUE.hex } });
    expect(placeRows(rows, [WHITE], loaded)[0]).toMatchObject({ at: 'Slot 1' });
  });
  it('many different ones are planned at once too', () => {
    const wanted = Array.from({ length: 24 }, (_, k) => pla(`#${(k * 10 + 10).toString(16).padStart(2, '0')}${((k * 53) % 256).toString(16).padStart(2, '0')}${((k * 97) % 256).toString(16).padStart(2, '0')}`)), plates = Array.from({ length: 8 }, (_, k) => [k * 3 + 1, k * 3 + 2, k * 3 + 3]), t = performance.now(), plan = planLoads(lists(...plates), wanted, EMPTY);
    expect(plan.steps.map((s) => s.plates[0]).sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(performance.now() - t).toBeLessThan(1000);
  });
});

describe('in words', () => {
  it('what is to be done', () => {
    expect([planWords({ puts: 0, outs: 0 }, 0), planWords({ puts: 2, outs: 0 }, 0), planWords({ puts: 3, outs: 1 }, 1)]).toEqual(['Everything is loaded.', 'Put in 2.', 'Put in 3, take out 1, buy 1.']);
  });
  it('a roll that runs out, only when the printer says what is left', () => {
    const r = { ...roll(1, RED.hex, 'PLA Basic'), left: 12 };
    expect([runsOut(r, 180), runsOut(r, 100), runsOut({ ...r, full: 250 }, 100), runsOut({ ...r, left: null }, 900), runsOut(undefined, 5)]).toEqual([{ left: 120 }, null, { left: 30 }, null, null]);
    const said = new Reports();
    said.take({ print: { ams: { ams: [{ id: '0', tray: [{ id: '0', tray_type: 'PLA', tray_sub_brands: 'PLA Basic', tray_color: 'C12E1FFF', remain: 12, tray_weight: '250' }] }] } } });
    expect(said.read().rolls[0]).toMatchObject({ left: 12, full: 250 });
  });
  it('the number of a fault, as the printer shows it', () => {
    const of = (print: object) => { const r = new Reports(); r.take({ print }); return r.read().status; };
    expect(of({ hms: [{ attr: 0x03001200, code: 0x00020001 }] })).toMatchObject({ fault: true, faultCode: '0300-1200-0002-0001' });
    expect(of({ hms: [{ attr: 'x' }] })).toMatchObject({ fault: true });
    expect(of({ hms: [{ attr: 'x' }] }).faultCode).toBeUndefined();
    expect(of({ hms: [], print_error: 0 })).toMatchObject({ fault: false });
  });
});

it('the filament in a slot is found in the catalog by its number, or not at all', () => {
  const basic = bambuCatalog.filaments.find((f) => f.id === 'GFA00')!, c = basic.colours.find((x) => x.kind === 'single')!, r = { ...roll(1, c.hex[0]!.slice(0, 7), 'PLA Basic'), code: 'GFA00' };
  expect(spoolIn(bambuCatalog, r)).toMatchObject({ productId: 'GFA00', product: basic.name, hex: c.hex[0]!.slice(0, 7) });
  expect([spoolIn(bambuCatalog, { ...r, code: 'GFXX' }), spoolIn(bambuCatalog, { ...r, line: '' }), spoolIn(bambuCatalog, { ...r, hex: '#7a00ff' }), spoolIn(null, r)]).toEqual([null, null, null, null]);
});

describe('what a person says is loaded', () => {
  afterEach(() => { useSaid.setState({ all: {}, before: null, done: null }); });
  const LIST = { subject: 'model 1', key: 'a' };
  const says = (name: string, hex = '#ffffff') => ({ name, colour: 'White', hex });
  it('counts as if the printer had said it; a slot nobody spoke of is not taken for empty', () => {
    expect(rollsSaid(undefined, 4)).toBeNull();
    sayLoaded('A1', 2, { name: 'Bambu PLA Basic', colour: 'Red', hex: '#C12E1F' });
    sayLoaded('A1', 0, 'empty');
    const rolls = rollsSaid(useSaid.getState().all['A1'], 4)!;
    expect(rolls.map((r) => [r.slot, r.filled, r.type])).toEqual([[1, false, ''], [2, true, ''], [3, true, 'pla'], [4, true, '']]);
    expect(sameRoll(RED, rolls[2]!)).toBe(true);
    sayLoaded('A1', 2, null);
    sayLoaded('A1', 0, null);
    expect(useSaid.getState().all).toEqual({});
  });
  it.each(['PolyTerra', 'Support for PLA'])('is believed by its name and color, whatever its material: %s', (name) => {
    const want = { name, hex: '#ffffff' }, rows = loadLists([{ filaments: [1, 2], outside: 2 }], 4)[0]!.rows;
    // In the AMS.
    const inside = placeRows(lists([1])[0]!.rows, [want], rollsSaid([null, says(name)], 4)!)[0]!;
    expect(inside).toMatchObject({ there: true, at: 'Slot 2', out: null });
    // Outside.
    expect(placeRows(rows, [RED, want], rollsSaid(['empty', null, null, null, says(name)], 4)!)[1]).toMatchObject({ there: true, at: 'Roll outside' });
    // Another color or another name is not it.
    expect([says(name, '#0a2989'), says(`${name} Plus`)].map((s) => sameRoll(want, rollsSaid([s], 4)![0]!))).toEqual([false, false]);
    // When it has to come out it is called by its name; "not known" is only a slot of which nothing was said.
    const full = rollsSaid([says(name), says(name), says(name), null], 4)!, out = (r: Roll[]) => placeRows(lists([1])[0]!.rows, [RED], r)[0]!;
    expect(out(full)).toMatchObject({ at: 'Slot 1', out: { line: name } });
    expect(out(full).unknown).toBeUndefined();
    expect(out([full[3]!])).toMatchObject({ at: 'Slot 4', out: null, unknown: true });
    // Outside too.
    expect(placeRows(rows, [RED, BLUE], rollsSaid([null, null, null, null, says(name)], 4, true)!)[1]).toMatchObject({ at: 'Roll outside', there: false, out: { line: name } });
  });
  it('is kept for all nine slots of a printer with nine tools, without the one that takes only thick TPU', () => {
    const slots = [1, 2, 3, 4, 5, 6, 7, 9], white = says('Bambu PLA Basic');
    sayLoaded('H3C', 8, white);
    const all = useSaid.getState().all, rolls = rollsSaid(all['H3C'], slots)!;
    expect(rolls.map((r) => r.slot)).toEqual(slots);
    expect(rolls.at(-1)).toMatchObject({ ams: 1, slot: 9, line: 'Bambu PLA Basic' });
    // Also after the page was closed. With one AMS that place is none.
    expect(readSaid(JSON.stringify(all))).toEqual(all);
    expect(rollsSaid(all['H3C'], 4)).toBeNull();
    expect(placeRows([{ filament: 1, slot: 1 }], [{ name: 'Bambu PLA Basic', hex: '#ffffff' }], rolls)[0]).toMatchObject({ at: 'Slot 9', there: true });
  });
  it('of the roll outside alone counts, but only for a print that takes one', () => {
    const said = [null, null, null, null, says('Bambu PLA Basic')];
    expect(rollsSaid(said, 4)).toBeNull();
    expect(rollsSaid(said, 4, true)!.map((r) => [r.ams, r.filled, r.line])).toEqual([...[1, 2, 3, 4].map(() => [1, true, '']), [null, true, 'Bambu PLA Basic']]);
  });
  it('can be said of all at once, and taken back', () => {
    sayLoaded('A1', 1, says('PolyTerra'));
    const before = useSaid.getState().all;
    saySlots('A1', new Map([[0, says('Bambu PLA Basic')], [4, says('Support for PLA')]]), LIST);
    expect(useSaid.getState().all['A1']!.map((s) => (s && s !== 'empty' ? s.name : s))).toEqual(['Bambu PLA Basic', 'PolyTerra', null, null, 'Support for PLA']);
    undoLoaded();
    expect(useSaid.getState()).toEqual({ all: before, before: null, done: null });
    // One slot by hand: the Undo of before would undo that too, so it goes.
    saySlots('A1', new Map([[0, says('Bambu PLA Basic')]]), LIST);
    sayLoaded('A1', 2, 'empty');
    expect(useSaid.getState().before).toBeNull();
    undoLoaded();
    expect(useSaid.getState().all['A1']).toHaveLength(3);
  });
  it('list after list: the next one is asked for, and never again one that had its turn', () => {
    // Two plates with four filaments each, which share none: only one of them fits at a time.
    const all = lists([1, 2, 3, 4], [5, 6, 7, 8]), wanted = [RED, BLUE, GREEN, WHITE, BLACK, PINK, pla('#ffd700'), pla('#7a4a20')], now = () => {
      const rolls = rollsSaid(useSaid.getState().all['A1'], 4)!, { still, gone } = stillToLoad(all, wanted, rolls, doneOf(useSaid.getState().done, 'A1', 'model 1')), plan = planLoads(still, wanted, rolls);
      return { gone: gone.map((l) => l.plates), next: plan.steps.find((s) => s.rows.some((r) => !r.there))?.plates ?? null };
    };
    const load = (k: number) => saySlots('A1', new Map(all[k]!.rows.map((r) => [r.slot! - 1, { name: wanted[r.filament - 1]!.name, colour: '', hex: wanted[r.filament - 1]!.hex }])), { subject: 'model 1', key: keyOfList(all[k]!, wanted) });
    load(0);
    expect(now()).toEqual({ gone: [], next: [1] });
    load(1);
    expect(now()).toEqual({ gone: [[0]], next: null });
    // One slot by hand is asked for again in the last list alone.
    sayLoaded('A1', 0, 'empty');
    expect(now()).toEqual({ gone: [[0]], next: [1] });
    load(1);
    // Taken back: the second one is next again.
    undoLoaded();
    expect(now()).toEqual({ gone: [[0]], next: [1] });
    // With another filament it is another list.
    expect(keyOfList(all[0]!, wanted)).not.toBe(keyOfList(all[0]!, [PINK, ...wanted.slice(1)]));
  });
  it('is not taken back from another design, and its lists start anew', () => {
    saySlots('A1', new Map([[0, says('Bambu PLA Basic')]]), LIST);
    const { all } = useSaid.getState();
    openedSubject('model 1');
    expect(useSaid.getState().before).not.toBeNull();
    expect([doneOf(useSaid.getState().done, 'A1', 'model 1'), doneOf(useSaid.getState().done, 'A1', 'model 2'), doneOf(useSaid.getState().done, 'X2D', 'model 1')]).toEqual([['a'], [], []]);
    openedSubject('model 2');
    // What is in the printer stays said.
    expect(useSaid.getState()).toEqual({ all, before: null, done: null });
  });
  it('is read again without anything strange', () => {
    expect(readSaid('{"A1":["empty",{"name":"PLA","colour":"Red","hex":"#ff0000"},{"name":1},"x"],"B":3}')).toEqual({ A1: ['empty', { name: 'PLA', colour: 'Red', hex: '#ff0000' }, null, null] });
    expect([readSaid(null), readSaid('['), readSaid('[1]')]).toEqual([{}, {}, {}]);
  });
});

it('distinguishes plain material from a composite even with a partial line', () => {
  expect(sameRoll({ name: 'Bambu PLA-CF', hex: '#000000' }, roll(1, '#000000', 'PLA'))).toBe(false);
});
