/**
 * My filaments, My shapes and the fit tests, the same on two devices and the computer (W-27): the app's own code on several made-up devices, against
 * the real folder in a temporary place, with changes, lost answers and time without a connection in every order. All rolls are made up.
 */
import 'fake-indexeddb/auto';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Region } from '@charm-studio/contours';
import { commands, createProject, DocumentStore } from '@charm-studio/document';
import { InventoryShelf, ShapeShelf } from '@charm-studio/persistence';
import { FILAMENTS, NEW_FILAMENT, type Filament } from '../apps/web/src/inventory/filaments';
import { lookAgain, setShelf as setRoom, StockFailed } from '../apps/web/src/inventory/room';
import { addRows, removeRow, setRow, stockNow, useStock } from '../apps/web/src/inventory/stock';
import { join as joined, newer, type Entry } from '../apps/web/src/inventory/table';
import { OWNED_KEY } from '../apps/web/src/printing/ownedFilaments';
import { fitOf, FITS_KEY, keepFit, type FitGaps } from '../apps/web/src/printing/fitResults';
import { fitsFile, readFits } from '../apps/web/src/state/joinLists';
import { deleteShape, refreshShapes, renameShape, saveCookieShape, saveShape, setShelf, shapeMarks, shapeText, useShapeLibrary } from '../apps/web/src/state/shapeLibrary';
import { decisionsKept, forget, keepDecisions, LEARNING_KEY, setLearning } from '../apps/web/src/state/learning';
import { SentByFetch } from '../apps/web/src/state/sharedAsk.testing';
import { matchFilaments, matchFits, matchLearned, matchShapes } from '../apps/web/src/state/sharedLists';
import { DesignFolder, LIMITS, Refused } from './designFolder';

vi.mock('../apps/web/src/state/app', () => ({ toast: () => undefined }));
// A small made-up catalogue: the list of before says its filaments by it.
vi.mock('../apps/web/src/printing/printing', async () => {
  const { create } = await import('zustand');
  const colours = ['Plum', 'Mint', 'Sand', 'Sky'].map((name, i) => ({ name, hex: [`#${i}0A0B0`], code: `${i}` }));
  const cat = { bases: [], filaments: [{ id: 'v:made-up', vendor: 'Acme', name: 'Acme PLA Glow', type: 'PLA', colours, profiles: {}, temps: {} }] };
  const usePrinting = create<{ catalog: typeof cat | null; vendors: string }>(() => ({ catalog: null, vendors: 'idle' }));
  // As in the app: everyone hears of it before the one who asked.
  const load = async () => { await Promise.resolve(); usePrinting.setState({ catalog: null }); usePrinting.setState({ catalog: cat, vendors: 'ready' }); return cat; };
  return { usePrinting, loadCatalog: load, loadVendorCatalog: load };
});

/** The same numbers every time, so a failure can be repeated. */
function dice(seed: number) {
  let a = seed;
  const next = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
  return { next, upTo: (n: number) => Math.floor(next() * n), one: <T,>(of: readonly T[]) => of[Math.floor(next() * of.length)]!, mixed: <T,>(of: readonly T[]) => of.map((v) => [next(), v] as const).sort((x, y) => x[0] - y[0]).map(([, v]) => v) };
}

let root = '', folder: DesignFolder, clock = 0, run = 0, lost: 'no' | 'ask' | 'answer' = 'no', asked: string[] = [];
interface Device { name: string; box: Map<string, string>; shelf: ShapeShelf; room: InventoryShelf; ahead: number }
let on: Device;
const device = (name: string, ahead = 0): Device => ({ name, box: new Map(), shelf: new ShapeShelf(`shapes-${run}-${name}`), room: new InventoryShelf(`inventory-${run}-${name}`), ahead });
/** From now on the app is the one of this device. */
function use(d: Device): void {
  on = d;
  setShelf(d.shelf);
  // A page that starts there.
  setRoom(d.room);
  useStock.setState({ ready: false, rows: [], refs: new Map() });
}
beforeEach(async () => {
  run++;
  root = realpathSync.native(mkdtempSync(join(tmpdir(), 'charm-lists-')));
  folder = await DesignFolder.open(join(root, 'Charm Studio'));
  clock = Date.parse('2026-12-24T10:00:00Z');
  [lost, asked] = ['no', []];
  vi.stubGlobal('localStorage', { getItem: (k: string) => on.box.get(k) ?? null, setItem: (k: string, v: string) => void on.box.set(k, v), removeItem: (k: string) => void on.box.delete(k) });
  vi.spyOn(Date, 'now').mockImplementation(() => clock + on.ahead);
  vi.stubGlobal('XMLHttpRequest', SentByFetch);
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    if (lost === 'ask') throw new TypeError('no connection');
    const path = url.replace('/__charm_designs', ''), body = init.body ? (JSON.parse(init.body as string) as Record<string, unknown>) : null;
    asked.push(`${body ? 'POST' : 'GET'} ${path}`);
    let code = 200, said: object;
    try {
      said = await (path === '/learned' ? (body ? folder.joinLearned(body) : folder.learned()) : path === '/fits' ? (body ? folder.joinFits(body) : folder.fits()) : path === '/filaments' ? (body ? folder.joinFilaments(body) : folder.filaments()) : path === '/shapes/read' ? folder.readShapes(body!.ids) : body ? folder.joinShapes(body) : folder.shapes());
    } catch (e) {
      if (!(e instanceof Refused)) throw e;
      [code, said] = [e.code, { error: e.word }];
    }
    if (lost === 'answer' && body) throw new TypeError('the answer got lost');
    return new Response(JSON.stringify(said), { status: code });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  rmSync(root, { recursive: true, force: true });
});

const PLUM = 'Plum', MINT = 'Mint', SAND = 'Sand', SKY = 'Sky';
const one = (colour: string, rolls = 1): Filament => ({ ...NEW_FILAMENT, brand: 'Acme', product: 'PLA Glow', material: 'PLA', colour, hex: [`#${[PLUM, MINT, SAND, SKY].indexOf(colour)}0A0B0`], code: `${[PLUM, MINT, SAND, SKY].indexOf(colour)}`, rolls });
const set = async (colour: string, rolls: number) => { clock += 1000; await lookAgain(); const f = one(colour, rolls), key = FILAMENTS.keyOf(f), had = stockNow().get(key)?.item; await (!rolls ? removeRow(key) : had ? setRow(key, f, had) : addRows([f])); };
const count = (all: Iterable<Entry<Filament>>) => Object.fromEntries([...all].flatMap((e) => (e.item ? [[e.item.colour, e.item.rolls] as const] : [])).sort());
const list = async (d: Device) => { use(d); await lookAgain(); return count(stockNow().values()); };
/** The list of a device from before the Inventory. */
const before = async (d: Device, rolls: Record<string, number>) => { d.box.set(OWNED_KEY, JSON.stringify(Object.entries(rolls).map(([colour, n]) => ({ productId: 'v:made-up', colour, rolls: n })))); use(d); await lookAgain(); expect(useStock.getState()).toMatchObject({ ready: true, off: null }); };
const match = async (d: Device) => { use(d); await matchFilaments(); };

describe('my filaments', () => {
  it('first joining of two filled lists: everything is kept, doubles once with the larger number', async () => {
    const phone = device('phone'), pc = device('pc');
    await before(phone, { [PLUM]: 1, [MINT]: 2 });
    // Taken off before the lists were ever joined: it does not reach the other device.
    use(phone);
    await set(SKY, 1); await set(SKY, 0);
    await before(pc, { [PLUM]: 3, [SAND]: 1, [SKY]: 4 });
    for (const d of [phone, pc, phone]) await match(d);
    expect(await list(phone)).toEqual({ [PLUM]: 3, [MINT]: 2, [SAND]: 1, [SKY]: 4 });
    expect(await list(pc)).toEqual(await list(phone));
  });

  it('added on either is on both; removed stays removed, also for a device that was away; added again it is back', async () => {
    const phone = device('phone'), pc = device('pc'), old = device('old');
    await before(pc, { [PLUM]: 1, [MINT]: 1 });
    await before(old, { [PLUM]: 1 });
    for (const d of [pc, phone, old]) await match(d);
    use(phone); await set(PLUM, 0); await set(SKY, 2);
    use(pc); await set(SAND, 1);
    for (const d of [phone, pc, phone]) await match(d);
    expect([await list(phone), await list(pc)]).toEqual([{ [MINT]: 1, [SAND]: 1, [SKY]: 2 }, { [MINT]: 1, [SAND]: 1, [SKY]: 2 }]);
    // Weeks later the third one still has it, and changes something else.
    use(old); clock += 40 * 86_400_000; await set(MINT, 5);
    await match(old); await match(pc);
    expect(await list(pc)).toEqual({ [MINT]: 5, [SAND]: 1, [SKY]: 2 });
    use(pc); await set(PLUM, 1);
    for (const d of [pc, phone, old]) await match(d);
    expect([(await list(phone))[PLUM], (await list(old))[PLUM]]).toEqual([1, 1]);
  });

  it('a clock that is wrong does not undo what was done after seeing the other list', async () => {
    const phone = device('phone', 400 * 86_400_000), pc = device('pc', -86_400_000);
    use(phone); await set(PLUM, 2);
    await match(phone); await match(pc);
    use(pc); await set(PLUM, 0);
    await match(pc); await match(phone);
    expect([await list(phone), await list(pc)]).toEqual([{}, {}]);
  });

  it('works without the folder and catches up; an answer that got lost counts once; at rest nothing is sent or shown anew', async () => {
    const phone = device('phone'), pc = device('pc');
    lost = 'ask';
    use(phone); await set(PLUM, 1); await set(PLUM, 2);
    await expect(matchFilaments()).rejects.toThrow();
    expect(await list(phone)).toEqual({ [PLUM]: 2 });
    lost = 'answer';
    await expect(matchFilaments()).rejects.toThrow();
    lost = 'no';
    await match(phone); await match(pc);
    expect(await list(pc)).toEqual({ [PLUM]: 2 });
    const shown = useStock.getState().rows;
    asked = [];
    await matchFilaments();
    expect([asked, useStock.getState().rows === shown]).toEqual([['POST /filaments'], true]);
  });

  it('a list whose file on the computer was lost makes a new one, with what was removed', async () => {
    const phone = device('phone'), pc = device('pc');
    await before(pc, { [PLUM]: 1, [MINT]: 1 });
    await match(pc); await match(phone);
    use(phone); await set(PLUM, 0);
    await match(phone);
    for (const name of ['Filaments.csv', 'filaments-times.json']) rmSync(join(root, 'Charm Studio', name));
    await match(phone); await match(pc);
    expect([await list(phone), await list(pc)]).toEqual([{ [MINT]: 1 }, { [MINT]: 1 }]);
  });

  it('does not matter in which order, how often or in which groups changes are joined', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const d = dice(seed), some = Array.from({ length: 12 }, (): Entry<Filament> => { const f = one(d.one([PLUM, MINT, SAND]), d.upTo(4)); return { key: FILAMENTS.keyOf(f), at: 1 + d.upTo(5), item: f.rolls ? { ...f, notes: d.one(['', 'dry', 'open']), left: d.one([null, 400]) } : null }; });
      const joinRows = (...of: Iterable<Entry<Filament>>[]) => joined(FILAMENTS, ...of), all = joinRows(some), as = (m: typeof all) => [...m.values()].map((r) => JSON.stringify(r)).sort();
      const mixed = d.mixed([...some, ...some]), cut = d.upTo(mixed.length);
      expect(as(joinRows(joinRows(mixed.slice(cut)).values(), joinRows(mixed.slice(0, cut)).values())), `seed ${seed}`).toEqual(as(all));
      const part = joinRows(some.slice(0, 6));
      expect(as(joinRows(part.values(), newer(FILAMENTS, all, part)))).toEqual(as(all));
    }
  });

  it('three devices, everything in a random order: in the end all lists are the same and hold the last change of each roll', async () => {
    for (let seed = 1; seed <= 60; seed++) {
      const d = dice(seed), all = [device(`a${seed}`), device(`b${seed}`), device(`c${seed}`)], last = new Map<string, number>();
      folder = await DesignFolder.open(join(root, `f${seed}`));
      for (const x of all) await match(x); // joined from here on, so removals count
      for (let i = 0; i < 40; i++) {
        const who = d.one(all);
        use(who);
        if (d.next() < 0.6) {
          const colour = d.one([PLUM, MINT, SAND, SKY]), rolls = d.upTo(4), is = (await list(who))[colour] ?? 0;
          await set(colour, rolls);
          if (is !== rolls) last.set(colour, rolls);
        } else {
          lost = d.one(['no', 'no', 'ask', 'answer']);
          await matchFilaments().catch(() => undefined);
          lost = 'no';
        }
      }
      for (const x of [...d.mixed(all), ...d.mixed(all)]) await match(x);
      const want = Object.fromEntries([...last].filter(([, n]) => n).sort());
      for (const x of all) expect(await list(x), `seed ${seed} ${x.name}`).toEqual(want);
      expect(asked.length).toBeLessThan(20_000);
    }
  }, 120_000);

  it('a browser that cannot store what comes says so and changes nothing, and joins when it can', async () => {
    const phone = device('phone'), pc = device('pc');
    await before(pc, { [PLUM]: 1, [MINT]: 1 });
    await match(pc);
    use(phone);
    const full = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => { throw new DOMException('no room', 'QuotaExceededError'); });
    await expect(matchFilaments()).rejects.toBeInstanceOf(StockFailed);
    expect(await list(phone)).toEqual({});
    full.mockRestore();
    await match(phone);
    expect(await list(phone)).toEqual({ [PLUM]: 1, [MINT]: 1 });
    await set(PLUM, 0);
    await match(phone);
    expect(await folder.filaments()).toMatchObject({ rows: [{ item: { colour: MINT } }], removed: [{ key: FILAMENTS.keyOf(one(PLUM)) }] });
  });

  it('takes the list of before over with its times; those it cannot read are left out', async () => {
    const good = device('good');
    good.box.set('charm-studio:my-filaments-times', JSON.stringify({ joined: true, at: { 'v:made-up\nPlum': 500 }, removed: { 'v:made-up\nMint': 600 } }));
    await before(good, { [PLUM]: 2 });
    expect([...stockNow().values()].map((e) => [e.item?.colour ?? null, e.at])).toEqual([[PLUM, 500], [null, 600]]);
    expect((await good.room.read()).kept.get('filaments')).toContain('"joined":true');
    for (const bad of ['{', 'null', '[]', '{"at":5,"removed":{"x":"y"}}']) {
      const phone = device(bad);
      phone.box.set('charm-studio:my-filaments-times', bad);
      await before(phone, { [PLUM]: 1 });
      expect([...stockNow().values()].map((e) => [e.item, e.at])).toEqual([[one(PLUM), 1]]);
    }
  });
});

const box = (w: number): Region[] => [{ outer: [[0, 0], [w, 0], [w, 5], [0, 5]], holes: [] }];
const draw = (name: string, w: number) => { clock += 1000; return saveShape(name, box(w)); };
const names = async (d: Device) => { use(d); return (await shapeMarks()).cards.map((c) => c.name).sort(); };
const matchS = async (d: Device) => { use(d); await matchShapes(); };
const idOf = async (d: Device, name: string) => { use(d); return (await shapeMarks()).cards.find((c) => c.name === name)!.id; };

describe('my shapes', () => {
  it('first joining: everything is kept, the same drawing with the same name once, another one with a taken name gets a number', async () => {
    const phone = device('phone'), pc = device('pc');
    const s = new DocumentStore(createProject());
    const { stampId } = commands.addCookieSet(s, { name: 'Bunny', handle: true, artwork: { detail: box(20), silhouette: box(30), source: null } });
    // The same cookie got to both by a file: other ids inside, the same drawing.
    use(pc); await saveCookieShape(s.project, stampId, 'Bunny'); await draw('Star', 5); await draw('Only here', 6);
    use(phone); await saveCookieShape(s.project, stampId, 'Bunny'); await draw('Star', 9); await draw('Moon', 7);
    for (const d of [pc, phone, pc]) await matchS(d);
    expect(await names(pc)).toEqual(['Bunny', 'Moon', 'Only here', 'Star', 'Star 2']);
    expect(await names(phone)).toEqual(await names(pc));
    // With its drawing and its picture.
    const id = await idOf(pc, 'Moon'), here = (await shapeMarks()).cards.find((c) => c.id === id)!, text = await shapeText(id);
    use(phone);
    expect([(await shapeMarks()).cards.find((c) => c.id === id), await shapeText(id)]).toEqual([here, text]);
    await refreshShapes();
    expect(useShapeLibrary.getState().shapes.map((x) => x.name)).toEqual(['Moon', 'Only here', 'Star', 'Star 2']);
  });

  it('removed on one is gone on both and stays so; put back it is there again; the later name counts', async () => {
    const phone = device('phone'), pc = device('pc');
    use(pc); await draw('Star', 5); await draw('Moon', 6);
    await matchS(pc); await matchS(phone);
    const star = await idOf(phone, 'Star');
    clock += 1000;
    const back = (await deleteShape(star))!;
    use(pc); clock += 1000; await renameShape(await idOf(pc, 'Moon'), 'Half moon');
    for (const d of [phone, pc, phone]) await matchS(d);
    expect([await names(phone), await names(pc)]).toEqual([['Half moon'], ['Half moon']]);
    expect(await shapeText(star)).toBeNull();
    use(phone); clock += 1000; await back();
    await matchS(phone); await matchS(pc);
    expect(await names(pc)).toEqual(['Half moon', 'Star']);
  });

  it('two devices in a random order, with lost answers: the same in the end, nothing lost and nothing back', async () => {
    for (let seed = 1; seed <= 15; seed++) {
      const d = dice(seed), all = [device(`x${seed}`), device(`y${seed}`)], made = new Set<string>(), gone = new Set<string>();
      folder = await DesignFolder.open(join(root, `s${seed}`));
      for (const x of all) await matchS(x);
      for (let i = 0; i < 24; i++) {
        const who = d.one(all), what = d.next();
        use(who);
        const { cards } = await shapeMarks();
        clock += 1000;
        if (what < 0.35) made.add((await draw(d.one(['Star', 'Moon']), 1 + made.size)).id);
        else if (what < 0.5 && cards.length) await renameShape(d.one(cards).id, d.one(['Sun', 'Star']));
        else if (what < 0.65 && cards.length) { const { id } = d.one(cards); gone.add(id); await deleteShape(id); }
        else {
          lost = d.one(['no', 'no', 'ask', 'answer']);
          await matchShapes().catch(() => undefined);
          lost = 'no';
        }
      }
      for (const x of [...all, ...all]) await matchS(x);
      const seen = [];
      for (const x of all) { use(x); seen.push((await shapeMarks()).cards.map((c) => `${c.id} ${c.name} ${c.at}`).sort()); }
      expect(seen[0], `seed ${seed}`).toEqual(seen[1]);
      const ids = seen[0]!.map((c) => c.split(' ')[0]!), called = (await names(all[0]!));
      expect(new Set(called).size, `seed ${seed}`).toBe(called.length);
      for (const id of made) if (!gone.has(id)) expect(ids, `seed ${seed}`).toContain(id);
      // A shape is only back when it was given a new name after that on the other device; its removal is then the earlier change.
      expect(ids.every((id) => made.has(id))).toBe(true);
    }
  }, 120_000);

  it('comes in parts when there is a lot, and one that cannot be read there stays here without holding up the rest', async () => {
    const phone = device('phone'), pc = device('pc');
    folder = await DesignFolder.open(join(root, 'parts'), { ...LIMITS, answer: 60 });
    use(pc);
    for (let i = 1; i <= 5; i++) await draw(`Shape ${i}`, i);
    // Broken in this browser.
    await pc.shelf.add([{ name: 'Broken', kind: 'pieces', savedAt: '2026-12-24T10:00:00.000Z', picture: { box: '0 0 1 1', size: 1, outline: '', detail: '' }, text: '[{"outer":[[0,0]],"holes":[]}]' }]);
    await matchS(pc); await matchS(phone);
    expect(await names(phone)).toEqual(['Shape 1', 'Shape 2', 'Shape 3', 'Shape 4', 'Shape 5']);
    expect(asked.filter((a) => a === 'POST /shapes/read').length).toBeGreaterThan(2);
    expect(await names(pc)).toContain('Broken');
  });

});

describe('the fit tests', () => {
  const a1 = { printerId: 'N2S', nozzleMm: 0.4, productId: 'GFA10' }, silk = { ...a1, productId: 'GFA05' }, fine = { ...a1, nozzleMm: 0.2 };
  const keep = (what: typeof a1, gaps: FitGaps) => { clock += 1000; keepFit(what, gaps); };
  const has = (d: Device, what: typeof a1) => { use(d); return fitOf(readFits(JSON.parse(d.box.get(FITS_KEY) ?? 'null')) ?? new Map(), what)?.gaps ?? null; };
  const same = async (d: Device) => { use(d); await matchFits(); };

  it('is on both after a change on either, the later change of one test counts, and a removal goes along', async () => {
    const phone = device('phone'), pc = device('pc', 60_000);
    use(phone); keep(a1, { peg: 0.18, taper: 0.2 });
    use(pc); keep(silk, { pin: 0.25 }); keep(fine, { peg: 0.1 });
    for (const d of [phone, pc, phone]) await same(d);
    for (const d of [phone, pc]) expect([has(d, a1), has(d, silk), has(d, fine)]).toEqual([{ peg: 0.18, taper: 0.2 }, { pin: 0.25 }, { peg: 0.1 }]);
    use(phone); keep(silk, {}); keep(a1, { peg: 0.2 });
    // The answer gets lost: it is sent again, and counts once.
    lost = 'answer';
    await same(phone).catch(() => undefined);
    lost = 'no';
    for (const d of [phone, pc]) await same(d);
    for (const d of [phone, pc]) expect([has(d, a1), has(d, silk)]).toEqual([{ peg: 0.2 }, null]);
    asked = [];
    await same(pc);
    expect(asked).toEqual(['GET /fits']);
  });

  it('comes out the same on all devices, whatever the order', async () => {
    for (let seed = 1; seed <= 12; seed++) {
      const d = dice(seed), all = [device(`a${seed}`), device(`b${seed}`, 5000), device(`c${seed}`, -5000)];
      for (let i = 0; i < 25; i++) {
        use(d.one(all));
        if (d.upTo(3)) keep(d.one([a1, silk, fine]), d.upTo(4) ? { [d.one(['peg', 'pin', 'taper'] as const)]: d.one([0.1, 0.18, 0.3]) } : {});
        else { lost = d.one(['no', 'ask', 'answer'] as const); await matchFits().catch(() => undefined); lost = 'no'; }
      }
      for (const x of [...all, ...all]) await same(x);
      const said = all.map((x) => JSON.stringify([a1, silk, fine].map((w) => has(x, w))));
      expect(new Set(said).size, `seed ${seed}`).toBe(1);
    }
  });

  it('stays on this device, without a fault, when the computer does not know fit tests yet', async () => {
    const phone = device('phone');
    use(phone); keep(a1, { peg: 0.18 });
    vi.stubGlobal('fetch', async () => new Response('{"error":"not-here"}', { status: 404 }));
    await matchFits();
    expect(has(phone, a1)).toEqual({ peg: 0.18 });
  });

  it('refuses what is no test, whole, and never writes over a file it cannot read', async () => {
    const good = { ...a1, gaps: { peg: 0.18 }, at: 5 }, file = (t: object) => ({ format: 'charm-studio-fit-tests', version: 1, tests: [t], removed: [] });
    expect(readFits(file(good))?.size).toBe(1);
    for (const bad of [{ ...good, gaps: { peg: 5 } }, { ...good, gaps: {} }, { ...good, gaps: { taper: 0.01 } }, { ...good, nozzleMm: '0.4' }, { ...good, printerId: 'a\nb' }, { ...good, at: 0.5 }]) expect(readFits(file(bad))).toBeNull();
    await expect((async () => folder.joinFits(file({ ...good, gaps: { peg: 5 } })))()).rejects.toMatchObject({ code: 422 });
    writeFileSync(join(root, 'Charm Studio', 'my-fit-tests.json'), '{"format":"something else"}');
    await expect(folder.joinFits(file(good))).rejects.toMatchObject({ code: 409 });
    expect(JSON.stringify(fitsFile(readFits(file(good))!.values()))).toContain('0.18');
  });
});

describe('what was learned', () => {
  const learn = (of: string, kept: number) => { clock += 1000; return keepDecisions([{ about: 'print-grams', of, situation: { case: of }, usual: 1, proposed: 1, kept, from: 'slice' }]); };
  const has = (d: Device) => { use(d); return Object.fromEntries(decisionsKept().map((e) => [e.of, e.kept]).sort()) as Record<string, number>; };
  const meet = async (d: Device) => { use(d); await matchLearned(); };

  it('nothing is sent while this browser cannot note that it shares, so what is removed then is on no other device', async () => {
    const pc = device('pc'), phone = device('phone');
    use(pc); learn('e-1', 1);
    const store = pc.box.set.bind(pc.box);
    pc.box.set = () => { throw new Error('full'); };
    await expect(matchLearned()).rejects.toThrow();
    expect(asked).toEqual(['GET /learned']);
    pc.box.set = store;
    forget('print-grams', 'e-1');
    for (const d of [phone, pc, phone]) await meet(d);
    expect([has(pc), has(phone)]).toEqual([{}, {}]);
  });
  it('three devices, everything in a random order, with lost questions and answers and wrong clocks: nothing lost, doubled or brought back', async () => {
    for (let seed = 1; seed <= 6; seed++) {
      const d = dice(seed), all = ['pc', 'phone', 'old'].map((n) => device(`${n}-${seed}`, Math.floor((d.next() - 0.5) * 4e10))), dead = new Set<number>(), made = new Set<number>();
      let value = 0;
      for (const x of all) { use(x); setLearning(true); }
      for (let step = 0; step < 40; step++) {
        const x = d.one(all), had = has(x), roll = d.next();
        if (roll < 0.4) { const of = `${x.name}-${d.upTo(4)}`; if (learn(of, ++value)) { made.add(value); if (had[of]) dead.add(had[of]); } }
        else if (roll < 0.55) { const of = d.one(Object.keys(had)); if (of && forget('print-grams', of)) dead.add(had[of]!); }
        else if (roll < 0.58) { if (forget()) Object.values(had).forEach((v) => dead.add(v)); }
        else if (roll < 0.62) setLearning(d.next() < 0.5);
        else { lost = d.one(['no', 'no', 'ask', 'answer'] as const); await meet(x).catch(() => undefined); lost = 'no'; }
      }
      for (const x of all) { use(x); setLearning(true); }
      for (const x of [...all, ...all]) await meet(x);
      const right = [...made].filter((v) => !dead.has(v)).sort((a, b) => a - b);
      for (const x of all) expect(Object.values(has(x)).sort((a, b) => a - b), `seed ${seed}`).toEqual(right);
      asked = [];
      for (const x of all) await meet(x);
      expect(asked, `seed ${seed}: at rest`).toEqual(all.map(() => 'GET /learned'));
      // The next one begins with nothing.
      use(all[0]!); forget();
      for (const x of all) await meet(x);
    }
  });
  it('a file on the computer that was lost is made again, without what was removed', async () => {
    const pc = device('pc'), phone = device('phone');
    use(pc); learn('e-1', 1); learn('e-2', 2);
    for (const d of [pc, phone]) await meet(d);
    use(pc); forget('print-grams', 'e-1'); await meet(pc);
    rmSync(join(root, 'Charm Studio', 'what-i-learned.json'));
    for (const d of [pc, phone, pc]) await meet(d);
    expect([has(pc), has(phone)]).toEqual([{ 'e-2': 2 }, { 'e-2': 2 }]);
    expect(pc.box.get(LEARNING_KEY)).toContain('"shared":true');
  });
});
