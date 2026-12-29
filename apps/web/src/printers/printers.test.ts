import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadLists } from '@charm-studio/bambu3mf/load';
import { bambuCatalog } from '@charm-studio/catalog/bambu';
import { named, placeLists, placeRows, rollName, sameRoll, slotName } from './place';
import { LINK_HELP, askPrinters, chooseWhich, heatWords, inShort, lookForPrinters, minutesWords, mostToTell, printerOf, readWhich, saidUnder, stateWords, stopAsking, tempsOf, usePrinters, type Printer } from './printers';
import { Reports, type Roll } from './status';

const roll = (ams: number | null, slot: number, hex: string | null = null, line = '', type = hex ? 'PLA' : ''): Roll => ({ ams, slot, filled: !!type, type, line, code: '', hex, left: null });
const MINT = { name: 'Bambu PLA Matte', hex: '#a3d8e1' }, RED = { name: 'Bambu PLA Basic', hex: '#c12e1f' }, WHITE = { name: 'Bambu PLA Basic', hex: '#ffffff' }, BLACK = { name: 'Bambu PLA Basic', hex: '#000000' };
const said = (print: object) => { const r = new Reports(); r.take({ print }); return r.read(); };

describe('the state of a printer', () => {
  it('is read from what it says, and what is strange is left out', () => {
    expect(said({ gcode_state: 'PAUSE', mc_percent: '12', mc_remaining_time: 5, subtask_name: 'A\u0000B', print_error: 50348044 }).status).toEqual({ phase: 'paused', percent: 12, minutesLeft: 5, layer: null, layers: null, job: 'AB', fault: true, faultCode: '0300-400C' });
    expect(said({ gcode_state: 'NEWWORD', mc_percent: 900, mc_remaining_time: -1 }).status).toMatchObject({ phase: null, percent: null, minutesLeft: null });
    // A finished print keeps its 100 %: it is not shown as if it still ran.
    expect(said({ gcode_state: 'FINISH', mc_percent: 100, mc_remaining_time: 0, subtask_name: 'Cat' }).status).toMatchObject({ phase: 'finished', percent: null, job: 'Cat' });
    for (const odd of [null, 7, 'x', [], {}, { print: 3 }, { print: { command: 'ledctrl' } }, { system: {} }]) expect(new Reports().take(odd)).toBe(false);
    expect(said({ ams: { ams: [null, 4, { id: 'x' }, { id: '0', tray: [null, { id: 99, tray_type: 'PLA' }] }] }, vir_slot: [null], hms: 'x' }).rolls).toEqual([]);
  });
  it('a warning on its screen goes away when it does there', () => {
    const r = new Reports();
    r.take({ print: { hms: [{ attr: 1, code: 2 }] } });
    expect(r.read().status.fault).toBe(true);
    r.take({ print: { mc_percent: 3 } });
    expect(r.read().status.fault).toBe(true);
    r.take({ print: { hms: [] } });
    expect(r.read().status.fault).toBe(false);
  });
  it('several AMS, one for a single roll, and the rolls outside of a printer with two nozzles', () => {
    const tray = (id: string, tray_color: string) => ({ id, tray_type: 'PLA', tray_color });
    const { rolls } = said({ ams: { ams: [{ id: '128', tray: [tray('0', '00FF00FF')] }, { id: '0', tray: [tray('0', 'FF0000FF')] }, { id: '1', tray: [tray('3', '0000FFFF')] }] }, vir_slot: [{ id: '254', tray_type: '' }, { id: '255', tray_type: 'PETG', tray_color: 'FFFFFFFF' }] });
    expect(rolls.map((r) => [slotName(r, rolls), rollName(r), r.hex])).toEqual([['AMS 1, slot 1', 'PLA', '#ff0000'], ['AMS 2, slot 4', 'PLA', '#0000ff'], ['AMS 3', 'PLA', '#00ff00'], ['Roll outside', 'PETG', '#ffffff']]);
  });
  it('an AMS that is taken off is gone, and a see-through roll without a color has none', () => {
    const r = new Reports();
    r.take({ print: { ams: { ams_exist_bits: '3', ams: [{ id: '0', tray: [{ id: '0', tray_type: 'PLA', tray_color: '00000000' }] }, { id: '1', tray: [{ id: '0', tray_type: 'PLA', tray_color: 'FF0000FF' }] }] } } });
    expect(r.read().rolls.map((q) => q.hex)).toEqual([null, '#ff0000']);
    r.take({ print: { ams: { ams_exist_bits: '1' } } });
    expect(r.read().rolls).toHaveLength(1);
  });
});

describe('the temperatures', () => {
  const temps = (print: object) => said(print).temps;
  it('come one by one, and stay when only another one changes', () => {
    const r = new Reports();
    r.take({ print: { nozzle_temper: 219.6, nozzle_target_temper: 220, bed_temper: '55.2', bed_target_temper: 0 } });
    r.take({ print: { nozzle_temper: 221 } });
    expect(r.read().temps).toEqual({ nozzles: [{ now: 221, to: 220 }], bed: { now: 55, to: null }, chamber: null });
    // They alone do not say how the printer is.
    expect(new Reports().take({ print: { bed_temper: 55 } })).toBe(false);
  });
  it('of two nozzles: each its own, the left one first; the single number is only that of the one at work', () => {
    const two = (a: number, b: number) => a * 0x10000 + b, r = new Reports();
    r.take({ print: { nozzle_temper: 88, device: { extruder: { info: [{ id: 0, temp: two(220, 92) }, { id: 1, temp: two(0, 31) }] }, bed: { info: { temp: two(100, 100) } }, ctc: { info: { temp: 43 } } } } });
    expect(r.read().temps).toEqual({ nozzles: [{ now: 31, to: null }, { now: 92, to: 220 }], bed: { now: 100, to: 100 }, chamber: { now: 43, to: null } });
    r.take({ print: { device: { extruder: { info: [{ id: 0, temp: two(220, 219) }] } } } });
    expect(r.read().temps.nozzles).toEqual([{ now: 31, to: null }, { now: 219, to: 220 }]);
  });
  it('that are none are left out', () => {
    expect([temps({}), temps({ nozzle_temper: 9000, bed_temper: 'hot', device: 7 }), temps({ device: { extruder: { info: [null, { id: 7, temp: 20 }, { id: 0 }] }, bed: { info: [] }, ctc: { info: { temp: -3 } } } })]).toEqual(Array(3).fill({ nozzles: [], bed: null, chamber: null }));
  });
});

describe('what goes where, with what is in the printer', () => {
  const rows = (n: number, outside: number | null = null) => loadLists([{ filaments: Array.from({ length: n }, (_, k) => k + 1), outside }], 4)[0]!.rows;
  it('a roll with a chip has to be of the same line; one that says only its material counts for the plain one; both of the same look', () => {
    expect([sameRoll(MINT, roll(1, 1, '#a3d8e1', 'PLA Matte')), sameRoll(MINT, roll(1, 1, '#a3d8e1', 'PLA Basic')), sameRoll(MINT, roll(1, 1, '#a3d8e1')), sameRoll(MINT, roll(1, 1, '#a3d8e1', '', 'PETG')), sameRoll(MINT, roll(1, 1, '#c12e1f', 'PLA Matte'))]).toEqual([true, false, false, false, false]);
    const white = (name: string) => sameRoll({ name, hex: '#ffffff' }, roll(1, 1, '#ffffff'));
    expect(['Bambu PLA Basic', 'Generic PLA', 'Bambu PLA Tough+', 'Bambu PLA Silk', 'Bambu PLA-CF', 'Bambu Support for PLA', 'Bambu PETG Basic'].map(white)).toEqual([true, true, false, false, false, false, false]);
    // "PLA" is not in "PLA-CF" by its letters alone the other way round.
    expect(sameRoll(RED, roll(1, 1, '#c12e1f', 'PLA-CF', 'PLA-CF'))).toBe(false);
  });
  it('what is there stays where it is; the other goes into the empty slot', () => {
    const rolls = [roll(1, 1, '#ffffff'), roll(1, 2), roll(1, 3, '#a3d8e1', 'PLA Matte'), roll(1, 4, '#000000')];
    expect(placeRows(rows(3), [MINT, RED, WHITE], rolls)).toEqual([
      { filament: 1, at: 'Slot 3', there: true, out: null, roll: rolls[2] }, { filament: 2, at: 'Slot 2', there: false, out: null }, { filament: 3, at: 'Slot 1', there: true, out: null, roll: rolls[0] },
    ]);
  });
  it('with no empty slot one comes out that this plate does not need, never one that it does', () => {
    const rolls = [roll(1, 1, '#ffffff'), roll(1, 2, '#00ff00'), roll(1, 3, '#a3d8e1', 'PLA Matte'), roll(1, 4, '#0000ff')];
    expect(placeRows(rows(3), [RED, MINT, WHITE], rolls).map((p) => [p.at, p.there, p.out?.hex])).toEqual([['Slot 2', false, '#00ff00'], ['Slot 3', true, undefined], ['Slot 1', true, undefined]]);
  });
  it('a filament that was chosen on the printer is known by its number', () => {
    const tough = bambuCatalog.filaments.find((f) => f.name === 'Bambu PLA Tough+')!, r = { ...roll(1, 1, '#ffffff'), code: tough.id };
    expect(named([r, roll(1, 2, '#ffffff')], bambuCatalog).map((q) => q.line)).toEqual(['PLA Tough+', '']);
    expect([named([r], bambuCatalog), named([r], null)].map(([q]) => [sameRoll({ name: tough.name, hex: '#ffffff' }, q!), sameRoll(WHITE, q!)])).toEqual([[true, false], [false, true]]);
  });
  it('what an earlier plate had taken out is not there for the next one, and what it had put in is', () => {
    const wanted = [RED, BLACK, { name: 'Bambu PLA Basic', hex: '#0a2989' }, { name: 'Bambu PLA Basic', hex: '#00ae42' }, WHITE], lists = loadLists([[1, 2, 3, 4], [5, 1]].map((filaments) => ({ filaments, outside: null })), 4);
    const { rows: placed } = placeLists(lists, wanted, [roll(1, 1, '#ffffff'), roll(1, 2), roll(1, 3), roll(1, 4)]);
    expect(placed[0]!.map((p) => p.there)).toEqual([false, false, false, false]);
    expect(placed[0]!.some((p) => p.out?.hex === '#ffffff')).toBe(true);
    expect(placed[1]!.map((p) => [p.filament, p.there])).toEqual(lists[1]!.rows.map((r) => [r.filament, r.filament === 1]));
  });
  it('two of the same look do not share a roll, and a roll nobody named is not taken for empty', () => {
    const rolls = [roll(1, 1, '#ffffff'), { ...roll(1, 2), filled: true }];
    expect(placeRows(rows(2), [WHITE, WHITE], rolls)).toMatchObject([{ at: 'Slot 1', there: true }, { at: 'Slot 2', there: false, unknown: true }]);
  });
  it('more filaments than slots are said, and a second AMS makes room', () => {
    const one = [1, 2, 3, 4].map((s) => roll(1, s)), wanted = [MINT, RED, WHITE, BLACK, { name: 'Bambu PLA Basic', hex: '#00ff00' }];
    expect(placeRows(rows(5), wanted, one).map((p) => p.at)).toEqual(['Slot 1', 'Slot 2', 'Slot 3', 'Slot 4', null]);
    expect(placeRows(rows(5), wanted, [...one, roll(2, 1)]).at(-1)).toMatchObject({ at: 'AMS 2, slot 1', there: false });
  });
  it('the roll outside is looked at too', () => {
    const inside = [1, 2, 3, 4].map((s) => roll(1, s));
    expect(placeRows(rows(2, 2), [MINT, RED], [...inside, roll(null, 1, '#c12e1f')]).at(-1)).toMatchObject({ at: 'Roll outside', there: true });
    expect(placeRows(rows(2, 2), [MINT, RED], [...inside, roll(null, 1, '#ffffff')]).at(-1)).toMatchObject({ at: 'Roll outside', there: false, out: { hex: '#ffffff' } });
  });
});

describe('the page', () => {
  afterEach(() => usePrinters.setState({ there: null, list: [], lost: false, which: {}, added: false }));
  const one = (over: Partial<Printer> = {}): Printer => ({ id: 'p1', name: 'Workshop', model: 'A1', link: 'on', status: said({ gcode_state: 'RUNNING', mc_percent: 43, mc_remaining_time: 80 }).status, rolls: [], ...over });
  it('says how a printer is in a few words', () => {
    expect(stateWords(one())).toBe('Printing 43 %, 1 h 20 min left');
    expect(stateWords(one({ status: said({ gcode_state: 'IDLE' }).status }))).toBe('Ready');
    expect(stateWords({ link: 'code' })).toBe('Wrong access code');
    expect(LINK_HELP.code).toContain('npm run printers:add');
    expect([0, 59, 60, 125].map(minutesWords)).toEqual(['0 min', '59 min', '1 h', '2 h 5 min']);
  });
  it('finds the printer of a model; of two only the one that was chosen, also when it does not answer', () => {
    const list = [one({ id: 'p1', link: 'off' }), one({ id: 'p2' }), one({ id: 'p3', model: 'X2D' })], of = (model: string) => printerOf(list, model, usePrinters.getState().which)?.id;
    expect([of('A1'), of('Bambu Lab X2D'), of('A1 mini')]).toEqual([undefined, 'p3', undefined]);
    chooseWhich('Bambu Lab A1', 'p1');
    expect([of('A1'), of('X2D')]).toEqual(['p1', 'p3']);
  });
  it('asks for printers only where there are some, and shows nothing old when the computer is gone', async () => {
    const asked: string[] = [], answer = (there: boolean, ok = true) => (async (url: string) => { asked.push(url); if (!ok) throw new Error(); return Response.json(url === '/__charm_status' ? (there ? { printers: true } : {}) : { printers: [one()] }); }) as typeof fetch;
    await askPrinters(answer(false));
    await askPrinters(answer(false));
    expect(asked).toEqual(['/__charm_status']);
    usePrinters.setState({ there: null });
    await askPrinters(answer(true));
    expect(usePrinters.getState().list[0]!.status!.percent).toBe(43);
    await askPrinters(answer(true, false));
    expect(usePrinters.getState()).toEqual({ there: true, lost: true, which: {}, added: true, list: [{ id: 'p1', name: 'Workshop', model: 'A1', link: 'connecting' }] });
  });
  it('the tab is there where printers were added, also while the computer does not answer, and goes after a no', async () => {
    const asked: string[] = [], status = (printers: boolean, code = 200) => (async (url: string) => { asked.push(url); return Response.json(printers ? { printers } : {}, { status: code }); }) as typeof fetch, none = (async () => { throw new Error('no answer'); }) as typeof fetch;
    const opened = async (get: typeof fetch): Promise<boolean> => { usePrinters.setState({ there: null }); await lookForPrinters(get); return usePrinters.getState().added; };
    expect([await opened(none), await opened(status(false)), await opened(status(true)), await opened(none), await opened(status(false, 502))]).toEqual([false, false, true, true, true]);
    // Only whether there are any: no printer is asked because the app was opened.
    expect(new Set(asked)).toEqual(new Set(['/__charm_status']));
    // Then the tab goes on asking.
    usePrinters.setState({ there: null });
    await askPrinters(none);
    expect(usePrinters.getState()).toMatchObject({ there: true, lost: true });
    expect(await opened(status(false))).toBe(false);
  });
  it('in one short line: the one that waits for somebody, then one that prints; one that is off last', () => {
    const s = one().status!, off = one({ id: 'p1', link: 'off' }), ready = one({ id: 'p2', status: { ...s, phase: 'idle', percent: null } }), busy = one({ id: 'p3' }), paused = one({ id: 'p4', status: { ...s, phase: 'paused' } }), fault = one({ status: { ...s, fault: true } });
    expect([[off, ready], [off, ready, busy], [busy, paused, off], []].map((l) => mostToTell(l)?.id)).toEqual(['p2', 'p3', 'p4', undefined]);
    expect([busy, paused, fault, ready, off].map(inShort)).toEqual(['printing, 43 %', 'paused, 43 %', 'problem, 43 %', 'ready', 'not reachable']);
  });
  it('the temperatures that it has, and where it is heating to', () => {
    const temps = { nozzles: [{ now: 198, to: 220 }], bed: { now: 64, to: 65 }, chamber: { now: 5, to: null } };
    expect(tempsOf({ temps, model: 'A1' }).map((t) => `${t.name} ${heatWords(t)}`)).toEqual(['Nozzle 198 °C, heating to 220 °C', 'Plate 64 °C']);
    expect(tempsOf({ temps: { ...temps, nozzles: [{ now: 30, to: null }, { now: 221, to: 220 }] }, model: 'X2D' }).map((t) => t.name)).toEqual(['Left nozzle', 'Right nozzle', 'Plate', 'Chamber']);
    expect(tempsOf({ model: 'X2D' })).toEqual([]);
  });
  it('knows of several of a model also while nothing answers, by their numbers alone', async () => {
    const box = new Map<string, string>(), answers = (printers: Printer[]) => (async () => Response.json({ printers })) as typeof fetch, none = (async () => { throw new Error('no answer'); }) as typeof fetch;
    vi.stubGlobal('localStorage', { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => { box.set(k, v); }, removeItem: (k: string) => { box.delete(k); } });
    const under = () => { const { list, which } = usePrinters.getState(); return saidUnder(list, 'A1', which); };
    /** The page is opened anew. */
    const again = async (get: typeof fetch) => { usePrinters.setState({ there: null, list: [], lost: false, which: readWhich(box.get('charm-studio:which-printer') ?? null) }); await askPrinters(get); };
    try {
      expect(under()).toBe('A1');
      usePrinters.setState({ there: true });
      const two = [one({ id: 'p1' }), one({ id: 'p2', name: 'Kitchen' })];
      await askPrinters(answers(two));
      expect(under()).toBeNull();
      await again(none);
      expect([usePrinters.getState().there, under()]).toEqual([true, null]);
      chooseWhich('A1', 'p2');
      await again(none);
      expect(under()).toBe('A1: p2');
      expect([...box]).toEqual([['charm-studio:printers-added', 'yes'], ['charm-studio:which-printer', '{"a1":"p2"}']]);
      // It stays chosen when they answer; one that is gone does not.
      usePrinters.setState({ there: true });
      await askPrinters(answers(two));
      expect(under()).toBe('A1: p2');
      await askPrinters(answers([two[0]!, one({ id: 'p3', name: 'Attic' })]));
      expect(under()).toBeNull();
      await askPrinters(answers([two[0]!]));
      expect([under(), [...box.keys()]]).toEqual(['A1', ['charm-studio:printers-added']]);
      // Nothing of it stays after a no, nor when the server has no printers any more.
      for (const [there, get] of [[true, (async () => new Response('{}', { status: 403 })) as typeof fetch], [null, (async () => Response.json({ printers: false })) as typeof fetch]] as const) {
        usePrinters.setState({ there: true });
        await askPrinters(answers(two));
        expect(box.size).toBe(2);
        usePrinters.setState({ there });
        await askPrinters(get);
        expect(box.size).toBe(0);
      }
    } finally { vi.unstubAllGlobals(); }
    expect([readWhich(null), readWhich('['), readWhich('[1]'), readWhich('{"a1":"Workshop","x2d":3,"p1s":""}')]).toEqual([{}, {}, {}, { p1s: '' }]);
  });
  it('forgets everything, the names too, when it is not for this person any more', async () => {
    usePrinters.setState({ there: true, list: [one()], which: { a1: 'p1' } });
    for (const status of [403, 401]) {
      await askPrinters((async () => new Response('{}', { status })) as typeof fetch);
      expect(usePrinters.getState()).toEqual({ there: false, lost: false, list: [], which: {}, added: false });
      usePrinters.setState({ there: true, list: [one()] });
    }
    await askPrinters((async () => new Response('{}', { status: 429 })) as typeof fetch);
    expect(usePrinters.getState()).toMatchObject({ there: true, lost: true });
  });
  it('an answer that comes too late brings nothing back, whether it is good or not', async () => {
    for (const late of [Response.json({ printers: [one()] }), new Response('', { status: 500 }), new Response('', { status: 403 })]) {
      usePrinters.setState({ there: true, list: [], lost: false });
      let answer!: (r: Response) => void;
      const asked = askPrinters((() => new Promise<Response>((done) => { answer = done; })) as typeof fetch);
      stopAsking();
      answer(late);
      await asked;
      expect(usePrinters.getState()).toMatchObject({ there: true, list: [], lost: false });
    }
    // A newer question makes the older one obsolete.
    let old!: (r: Response) => void;
    const first = askPrinters((() => new Promise<Response>((done) => { old = done; })) as typeof fetch);
    await askPrinters((async () => Response.json({ printers: [one({ name: 'New' })] })) as typeof fetch);
    old(Response.json({ printers: [one({ name: 'Old' })] }));
    await first;
    expect(usePrinters.getState().list.map((p) => p.name)).toEqual(['New']);
  });
});
