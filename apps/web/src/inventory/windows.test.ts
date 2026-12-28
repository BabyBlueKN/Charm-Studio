/** Three windows on one store, and everything that can go wrong at once. Every press is counted: it is there once, or the person was told that it is not. */
import 'fake-indexeddb/auto';
import { afterEach, expect, it, vi } from 'vitest';
import { bambuCatalog } from '@charm-studio/catalog/bambu';
import type { MadeJob } from '../printing/madeFiles';

vi.hoisted(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  vi.stubGlobal('Worker', class { postMessage() {} terminate() {} addEventListener() {} });
});
afterEach(() => { vi.restoreAllMocks(); localStorage.removeItem('charm-studio:my-filaments'); });
/** The same numbers every time, so that a fault can be looked at. */
const dice = (seed: number) => (): number => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const product = bambuCatalog.filaments.find((f) => f.name === 'Bambu PLA Basic')!, colour = product.colours[0]!, inPrints = product.colours[1]!;

/** A page of its own: its own state, and only the store in common. */
async function openWindow(db: string) {
  vi.resetModules();
  const [{ InventoryShelf }, room, stock, waiting, known, printing, table] = await Promise.all([import('@charm-studio/persistence'), import('./room'), import('./stock'), import('./waiting'), import('./known'), import('../printing/printing'), import('./table')]);
  const shelf = new InventoryShelf(db, 120), inner = shelf as unknown as { begin(m: string): Promise<{ abort(): void; objectStore(n: 'kept'): { get(k: string): Promise<unknown> } }> };
  const begin = inner.begin.bind(shelf), txs: { abort(): void }[] = [];
  let closed = false;
  inner.begin = async (m) => { if (closed) return new Promise(() => undefined); const tx = await begin(m); if (closed) { tx.abort(); return new Promise(() => undefined); } txs.push(tx); return tx; };
  room.setShelf(shelf);
  printing.usePrinting.setState({ catalog: bambuCatalog, vendors: 'ready' } as never);
  // The app asks again by itself while another window holds the store.
  while (!room.shownRoom().stock.all.size && (await room.lookAgain(), stock.useStock.getState().off)) await pause(5);
  return {
    room, stock, waiting, known, table,
    /** The page is gone: what was not committed is not written. Whether it was asked first. */
    close: (): boolean => { const open = room.unfinished() > 0; closed = true; for (const t of txs) try { t.abort(); } catch { /* it had ended */ } return open; },
    /** It holds the store and does not go on. */
    freeze: async (ms: number) => { const tx = await begin('readwrite'), until = Date.now() + ms; while (Date.now() < until) await tx.objectStore('kept').get('none'); },
  };
}
type Win = Awaited<ReturnType<typeof openWindow>>;

/** Over all runs: how much really happened. */
const seen = { kept: 0, told: 0, asked: 0 };
it.each([1, 2, 3, 4, 5, 6])('no press is lost or doubled without a word (%i)', async (seed) => {
  const db = `windows-${seed}`, any = dice(seed), windows: Win[] = [await openWindow(db), await openWindow(db), await openWindow(db)];
  expect(await windows[0]!.stock.addRows([colour, inPrints].map((c) => ({ ...windows[0]!.known.rowOf(product, c), rolls: 50 })))).toMatchObject({ why: null });
  for (const w of windows) await w.room.lookAgain();
  const [key, printKey] = windows[0]!.stock.useStock.getState().rows.map((r) => r.key) as [string, string];
  // What is sure, and what was on its way when a page was closed, for which the browser asked.
  let rolls = 50, grams = 0;
  const unsure = { rolls: [0, 0], grams: [0, 0] }, joined = new Set<string>(), waits = new Map<string, 'yes' | 'no' | 'unsure'>();
  let broken = false;
  const real = IDBObjectStore.prototype.put;
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, v: unknown, k?: IDBValidKey) { if (broken && k === 'revision') throw new DOMException('no room', 'QuotaExceededError'); return real.call(this, v, k); });
  const undos: { w: Win; by: { rolls?: number; grams?: number; job?: string }; undo: () => Promise<{ kept: boolean; why: string | null; skipped: number }> }[] = [], going = new Map<Win, Set<{ rolls?: number; grams?: number; job?: string }>>();
  /** A change on its way; when its page is closed first, it may be there or not. */
  const run = async (w: Win, may: { rolls?: number; grams?: number; job?: string }, work: () => Promise<boolean>): Promise<void> => {
    const mine = going.get(w) ?? new Set();
    going.set(w, mine.add(may));
    const done = await work();
    mine.delete(may);
    if (done) seen.kept++; else seen.told++;
  };
  const all: Promise<void>[] = [];
  let n = 0;
  for (let i = 0; i < 140; i++) {
    const at = Math.floor(any() * 3), w = windows[at]!, what = any();
    if (what < 0.35) {
      const by = any() < 0.55 ? 1 : -1, row = w.stock.useStock.getState().rows.find((r) => r.key === key)!;
      all.push(run(w, { rolls: by }, async () => {
        const r = await w.stock.setRow(key, { ...row.item, rolls: row.item.rolls + by }, row.item, by);
        if (r.why) return false;
        rolls += by;
        undos.push({ w, by: { rolls: -by }, undo: r.undo });
        return true;
      }));
    } else if (what < 0.5) {
      const subject = `design ${n++}`, job: MadeJob = { subject, name: subject, about: false, uses: [{ of: { productId: product.id, vendor: product.vendor, name: product.name, colourName: inPrints.name, hex: inPrints.hex[0]! }, grams: 7 }] };
      waits.set(subject, 'no');
      all.push(run(w, { job: subject }, () => w.waiting.noteJob(job).then(() => { waits.set(subject, 'yes'); return true; }, (e: unknown) => { expect(e).toBeInstanceOf(w.room.NotDone); return false; })));
    } else if (what < 0.62) {
      const id = [...waits.keys()][Math.floor(any() * waits.size)];
      // In two windows at the same moment.
      if (id) for (const p of [w, windows[(at + 1) % 3]!]) all.push(run(p, { grams: 7, job: id }, async () => {
        const r = await p.waiting.printed(id);
        if (!r) return true;
        if (r.why) return false;
        grams += r.grams;
        waits.set(id, 'no');
        undos.push({ w: p, by: { grams: -r.grams, job: id }, undo: r.undo });
        return true;
      }));
    } else if (what < 0.76) {
      const u = undos.splice(Math.floor(any() * undos.length), 1)[0];
      if (u && windows.includes(u.w)) for (let twice = 0; twice < 2; twice++) all.push(run(u.w, twice ? {} : u.by, async () => {
        const r = await u.undo();
        if (twice || !r.kept) return r.kept;
        expect(r.skipped).toBe(0);
        rolls += u.by.rolls ?? 0;
        grams += u.by.grams ?? 0;
        if (u.by.job) waits.set(u.by.job, 'yes');
        return true;
      }));
    } else if (what < 0.84) {
      const item = { ...w.known.rowOf(product, colour), productId: undefined, brand: 'Maker', product: `Phone ${n++}`, colour: 'Blue' } as never, k = `maker | phone ${n - 1} | blue`;
      all.push(run(w, {}, () => w.stock.takeStock(new Map([[k, { key: k, at: Date.now(), item }]])).then(() => { joined.add(k); return true; }, (e: unknown) => { expect(e).toBeInstanceOf(w.room.NotDone); return false; })));
    } else if (what < 0.89) {
      all.push(w.freeze(any() < 0.5 ? 15 : 200));
    } else if (what < 0.94) {
      broken = true;
      all.push(pause(any() * 8).then(() => { broken = false; }));
    } else {
      // Closed right after the last press, and another one is opened.
      const open = going.get(w) ?? new Set();
      const was = w.close();
      if (was) seen.asked++; else { await pause(5); expect(open.size).toBe(0); }
      for (const g of open) {
        for (const id of ['rolls', 'grams'] as const) if (g[id]) unsure[id][g[id] > 0 ? 1 : 0]! += g[id];
        if (g.job) waits.set(g.job, 'unsure');
      }
      going.delete(w);
      windows[at] = await openWindow(db);
    }
    if (any() < 0.3) await pause(any() * 12);
    if (any() < 0.2) await windows[Math.floor(any() * 3)]!.room.lookAgain();
  }
  await Promise.race([Promise.allSettled(all), pause(10_000)]);
  broken = false;
  const last = await openWindow(db), rows = last.stock.useStock.getState().rows, mine = rows.find((r) => r.key === key)!.item, used = 50_000 - rows.find((r) => r.key === printKey)!.item.left!;
  expect(mine.rolls).toBeGreaterThanOrEqual(rolls + unsure.rolls[0]!);
  expect(mine.rolls).toBeLessThanOrEqual(rolls + unsure.rolls[1]!);
  expect(used).toBeGreaterThanOrEqual(grams + unsure.grams[0]!);
  expect(used).toBeLessThanOrEqual(grams + unsure.grams[1]!);
  for (const k of joined) expect(rows.some((r) => r.key === k)).toBe(true);
  const there = new Set(last.waiting.useWaiting.getState().jobs.map((j) => j.key));
  for (const [id, is] of waits) if (is !== 'unsure') expect([id, there.has(id)]).toEqual([id, is === 'yes']);
  // The windows that stayed show the same.
  for (const w of windows) { await w.room.lookAgain(); expect(w.stock.stockNow()).toEqual(last.stock.stockNow()); }
}, 30_000);
it('and it was really put to the test', () => {
  expect(seen.kept).toBeGreaterThan(100);
  expect(seen.told).toBeGreaterThan(5);
  expect(seen.asked).toBeGreaterThan(3);
});
