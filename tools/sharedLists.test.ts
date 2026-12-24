/**
 * My filaments and My shapes, the same on two devices and the computer (W-27): the app's own code on several made-up devices, against
 * the real folder in a temporary place, with changes, lost answers and time without a connection in every order. All rolls are made up.
 */
import 'fake-indexeddb/auto';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Region } from '@charm-studio/contours';
import { commands, createProject, DocumentStore } from '@charm-studio/document';
import { ShapeShelf } from '@charm-studio/persistence';
import { FILAMENTS, NEW_FILAMENT, type Filament } from '../apps/web/src/inventory/filaments';
import { removeRow, setRow, STOCK_KEY, stockNow, stockReady, useStock } from '../apps/web/src/inventory/stock';
import { join as joined, newer, type Entry } from '../apps/web/src/inventory/table';
import { OWNED_KEY } from '../apps/web/src/printing/ownedFilaments';
import { deleteShape, refreshShapes, renameShape, saveCookieShape, saveShape, setShelf, shapeMarks, shapeText, useShapeLibrary } from '../apps/web/src/state/shapeLibrary';
import { matchFilaments, matchShapes } from '../apps/web/src/state/sharedLists';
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
interface Device { name: string; box: Map<string, string>; shelf: ShapeShelf; ahead: number }
let on: Device;
const device = (name: string, ahead = 0): Device => ({ name, box: new Map(), shelf: new ShapeShelf(`shapes-${run}-${name}`), ahead });
/** From now on the app is the one of this device. */
function use(d: Device): void {
  on = d;
  setShelf(d.shelf);
}
beforeEach(async () => {
  run++;
  root = realpathSync.native(mkdtempSync(join(tmpdir(), 'charm-lists-')));
  folder = await DesignFolder.open(join(root, 'Charm Studio'));
  clock = Date.parse('2026-12-24T10:00:00Z');
  [lost, asked] = ['no', []];
  vi.stubGlobal('localStorage', { getItem: (k: string) => on.box.get(k) ?? null, setItem: (k: string, v: string) => void on.box.set(k, v), removeItem: (k: string) => void on.box.delete(k) });
  vi.spyOn(Date, 'now').mockImplementation(() => clock + on.ahead);
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    if (lost === 'ask') throw new TypeError('no connection');
    const path = url.replace('/__charm_designs', ''), body = init.body ? (JSON.parse(init.body as string) as Record<string, unknown>) : null;
    asked.push(`${body ? 'POST' : 'GET'} ${path}`);
    let code = 200, said: object;
    try {
      said = await (path === '/filaments' ? (body ? folder.joinFilaments(body) : folder.filaments()) : path === '/shapes/read' ? folder.readShapes(body!.ids) : body ? folder.joinShapes(body) : folder.shapes());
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
const set = (colour: string, rolls: number) => { clock += 1000; const f = one(colour, rolls), key = FILAMENTS.keyOf(f); if (rolls) setRow(key, f); else removeRow(key); };
const count = (all: Iterable<Entry<Filament>>) => Object.fromEntries([...all].flatMap((e) => (e.item ? [[e.item.colour, e.item.rolls] as const] : [])).sort());
const list = (d: Device) => { use(d); return count(stockNow().values()); };
/** The list of a device from before the Inventory. */
const before = async (d: Device, rolls: Record<string, number>) => { d.box.set(OWNED_KEY, JSON.stringify(Object.entries(rolls).map(([colour, n]) => ({ productId: 'v:made-up', colour, rolls: n })))); use(d); expect(await stockReady()).toBe(true); };
const match = async (d: Device) => { use(d); await matchFilaments(); };

describe('my filaments', () => {
  it('first joining of two filled lists: everything is kept, doubles once with the larger number', async () => {
    const phone = device('phone'), pc = device('pc');
    await before(phone, { [PLUM]: 1, [MINT]: 2 });
    // Taken off before the lists were ever joined: it does not reach the other device.
    use(phone);
    set(SKY, 1); set(SKY, 0);
    await before(pc, { [PLUM]: 3, [SAND]: 1, [SKY]: 4 });
    for (const d of [phone, pc, phone]) await match(d);
    expect(list(phone)).toEqual({ [PLUM]: 3, [MINT]: 2, [SAND]: 1, [SKY]: 4 });
    expect(list(pc)).toEqual(list(phone));
  });

  it('added on either is on both; removed stays removed, also for a device that was away; added again it is back', async () => {
    const phone = device('phone'), pc = device('pc'), old = device('old');
    await before(pc, { [PLUM]: 1, [MINT]: 1 });
    await before(old, { [PLUM]: 1 });
    for (const d of [pc, phone, old]) await match(d);
    use(phone); set(PLUM, 0); set(SKY, 2);
    use(pc); set(SAND, 1);
    for (const d of [phone, pc, phone]) await match(d);
    expect([list(phone), list(pc)]).toEqual([{ [MINT]: 1, [SAND]: 1, [SKY]: 2 }, { [MINT]: 1, [SAND]: 1, [SKY]: 2 }]);
    // Weeks later the third one still has it, and changes something else.
    use(old); clock += 40 * 86_400_000; set(MINT, 5);
    await match(old); await match(pc);
    expect(list(pc)).toEqual({ [MINT]: 5, [SAND]: 1, [SKY]: 2 });
    use(pc); set(PLUM, 1);
    for (const d of [pc, phone, old]) await match(d);
    expect([list(phone)[PLUM], list(old)[PLUM]]).toEqual([1, 1]);
  });

  it('a clock that is wrong does not undo what was done after seeing the other list', async () => {
    const phone = device('phone', 400 * 86_400_000), pc = device('pc', -86_400_000);
    use(phone); set(PLUM, 2);
    await match(phone); await match(pc);
    use(pc); set(PLUM, 0);
    await match(pc); await match(phone);
    expect([list(phone), list(pc)]).toEqual([{}, {}]);
  });

  it('works without the folder and catches up; an answer that got lost counts once; at rest nothing is sent or shown anew', async () => {
    const phone = device('phone'), pc = device('pc');
    lost = 'ask';
    use(phone); set(PLUM, 1); set(PLUM, 2);
    await expect(matchFilaments()).rejects.toThrow();
    expect(list(phone)).toEqual({ [PLUM]: 2 });
    lost = 'answer';
    await expect(matchFilaments()).rejects.toThrow();
    lost = 'no';
    await match(phone); await match(pc);
    expect(list(pc)).toEqual({ [PLUM]: 2 });
    const shown = useStock.getState().rows;
    asked = [];
    await match(pc);
    expect([asked, useStock.getState().rows === shown]).toEqual([['POST /filaments'], true]);
  });

  it('a list whose file on the computer was lost makes a new one, with what was removed', async () => {
    const phone = device('phone'), pc = device('pc');
    await before(pc, { [PLUM]: 1, [MINT]: 1 });
    await match(pc); await match(phone);
    use(phone); set(PLUM, 0);
    await match(phone);
    for (const name of ['Filaments.csv', 'filaments-times.json']) rmSync(join(root, 'Charm Studio', name));
    await match(phone); await match(pc);
    expect([list(phone), list(pc)]).toEqual([{ [MINT]: 1 }, { [MINT]: 1 }]);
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
          const colour = d.one([PLUM, MINT, SAND, SKY]), rolls = d.upTo(4), is = list(who)[colour] ?? 0;
          set(colour, rolls);
          if (is !== rolls) last.set(colour, rolls);
        } else {
          lost = d.one(['no', 'no', 'ask', 'answer']);
          await matchFilaments().catch(() => undefined);
          lost = 'no';
        }
      }
      for (const x of [...d.mixed(all), ...d.mixed(all)]) await match(x);
      const want = Object.fromEntries([...last].filter(([, n]) => n).sort());
      for (const x of all) expect(list(x), `seed ${seed} ${x.name}`).toEqual(want);
      expect(asked.length).toBeLessThan(20_000);
    }
  }, 120_000);

  it('a browser that stores nothing still joins, and a removal stays', async () => {
    const phone = device('phone'), pc = device('pc');
    await before(pc, { [PLUM]: 1, [MINT]: 1 });
    await match(pc);
    use(phone);
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('off'); }, setItem: () => { throw new Error('off'); } });
    await matchFilaments();
    expect(count(stockNow().values())).toEqual({ [PLUM]: 1, [MINT]: 1 });
    set(PLUM, 0);
    await matchFilaments();
    expect(count(stockNow().values())).toEqual({ [MINT]: 1 });
    expect(await folder.filaments()).toMatchObject({ rows: [{ item: { colour: MINT } }], removed: [{ key: FILAMENTS.keyOf(one(PLUM)) }] });
    // The next test starts from storage again.
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined });
    set(MINT, 1);
  });

  it('takes the list of before over with its times; those it cannot read are left out', async () => {
    const good = device('good');
    good.box.set('charm-studio:my-filaments-times', JSON.stringify({ joined: true, at: { 'v:made-up\nPlum': 500 }, removed: { 'v:made-up\nMint': 600 } }));
    await before(good, { [PLUM]: 2 });
    expect([...stockNow().values()].map((e) => [e.item?.colour ?? null, e.at])).toEqual([[PLUM, 500], [null, 600]]);
    expect(good.box.get(STOCK_KEY)).toContain('"joined":true');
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
