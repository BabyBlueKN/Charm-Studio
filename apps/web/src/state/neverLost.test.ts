/**
 * Work is never lost without a word. Whole windows of the app on two devices with a folder between them, in random orders of: changing,
 * waiting, undoing, tabs, a full storage, a clock that jumps, a slow or missing connection, reloading (also twice, and with the last writes of
 * the page dropped), closing, opening the same design twice and deleting. After every step, everything that was ever on screen can still be
 * opened, or it was deleted by hand, or the person was told.
 */
import 'fake-indexeddb/auto';
import { AsyncLocalStorage, AsyncResource } from 'node:async_hooks';
import { IDBDatabase, IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseProject, type Project } from '@charm-studio/document';

vi.mock('@charm-studio/kernel/browser', () => ({ KernelClient: class { update() {} whenIdle() { return Promise.resolve(true); } } }));

class Box implements Storage {
  readonly m = new Map<string, string>();
  constructor(private readonly full: () => boolean = () => false) {}
  get length(): number { return this.m.size; }
  key(i: number): string | null { return [...this.m.keys()][i] ?? null; }
  getItem(k: string): string | null { return this.m.get(k) ?? null; }
  setItem(k: string, v: string): void { if (this.full()) throw new DOMException('no room', 'QuotaExceededError'); this.m.set(k, v); }
  removeItem(k: string): void { this.m.delete(k); }
  clear(): void { this.m.clear(); }
}
/** The locks of one browser. Those of a page go when the page goes, whatever it was doing. */
class Locks {
  private held = new Map<string, Page>();
  private waiting: { name: string; by: Page; go: () => void }[] = [];
  request(name: string, a: { ifAvailable?: boolean } | ((lock: unknown) => unknown), b?: (lock: unknown) => unknown): Promise<unknown> {
    const by = page(), work = AsyncResource.bind((typeof a === 'function' ? a : b!) as (lock: unknown) => unknown);
    if (this.held.has(name) && typeof a !== 'function' && a.ifAvailable) return Promise.resolve(work(null));
    return new Promise((done, failed) => {
      const go = (): void => {
        this.held.set(name, by);
        void Promise.resolve().then(() => work({ name })).then(done, failed).finally(() => { if (this.held.get(name) === by) this.free(name); });
      };
      if (this.held.has(name)) this.waiting.push({ name, by, go }); else go();
    });
  }
  private free(name: string): void {
    this.held.delete(name);
    const i = this.waiting.findIndex((x) => x.name === name);
    if (i >= 0) this.waiting.splice(i, 1)[0]!.go();
  }
  gone(p: Page): void {
    this.waiting = this.waiting.filter((x) => x.by !== p);
    for (const [name, by] of [...this.held]) if (by === p) this.free(name);
  }
}
interface Device { phone: boolean; locks: Locks; idb: IDBFactory; box: Box; /** Nothing goes into the database; nor into the small store. */ full: boolean; boxFull: boolean; net: 'on' | 'slow' | 'off' }
interface Page { device: Device; session: Box; /** The page is gone: its code can do nothing any more. */ dead: boolean }
const here = new AsyncLocalStorage<Page>();
const page = (): Page => { const p = here.getStore(); if (!p) throw Error('outside of a page'); return p; };

const load = async () => ({
  app: await import('./app'), tabs: await import('./tabs'), designs: await import('./designs'), start: await import('./startUp'), actions: await import('./actions'), sharing: await import('./sharedDesigns'), doc: await import('@charm-studio/document'),
});
interface Win extends Page { code: Awaited<ReturnType<typeof load>>; stop: () => void; /** Error messages that were shown. */ told: string[]; said: string[]; /** What was last seen in each tab of this page. */ seen: Map<number, Set<string>> }

/** The folder on the computer (tools/designFolder.ts): a save names the version it replaces. */
class Folder {
  readonly all = new Map<string, { card: { id: string; version: string }; design: string }>();
  readonly deleted: { id: string; version: string; at: number }[] = [];
  answer(path: string, body: string | undefined): { status: number; json: unknown } {
    if (path === '/__charm_status') return { status: 200, json: { designs: true } };
    const at = path.replace('/__charm_designs', ''), b = body === undefined ? null : JSON.parse(body) as { card: { id: string; version: string }; from: string | null; design: string; id: string; version: string };
    if (at === '') return { status: 200, json: { designs: [...this.all.values()].map((d) => d.card), deleted: this.deleted, most: 1e9 } };
    if (at === '/save') {
      const now = this.all.get(b!.card.id);
      if (now && now.card.version !== b!.card.version && now.card.version !== b!.from) return { status: 409, json: {} };
      this.all.set(b!.card.id, { card: b!.card, design: b!.design });
      return { status: 200, json: { version: b!.card.version } };
    }
    if (at === '/delete') {
      const now = this.all.get(b!.id);
      if (now && now.card.version !== b!.version) return { status: 409, json: {} };
      if (now) { this.all.delete(b!.id); this.deleted.push({ id: b!.id, version: b!.version, at: Date.now() }); }
      return { status: 200, json: {} };
    }
    const d = this.all.get(at.slice(1));
    return d ? { status: 200, json: d } : { status: 404, json: {} };
  }
}

const real = { put: IDBObjectStore.prototype.put, transaction: IDBDatabase.prototype.transaction };
let folder = new Folder();
beforeEach(() => {
  folder = new Folder();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  const later = globalThis.setTimeout;
  // A timer belongs to the page that set it, and ends with it.
  vi.stubGlobal('setTimeout', (f: () => void, ms?: number) => { const p = here.getStore(), run = AsyncResource.bind(f); return later(() => { if (!p?.dead) run(); }, ms); });
  for (const [name, of] of [['indexedDB', (p: Page) => p.device.idb], ['localStorage', (p: Page) => p.device.box], ['sessionStorage', (p: Page) => p.session]] as const) {
    Object.defineProperty(globalThis, name, { configurable: true, get: () => { const p = page(); if (p.dead) throw Error('gone'); return of(p); } });
  }
  IDBDatabase.prototype.transaction = function (this: IDBDatabase, ...a: Parameters<typeof real.transaction>) { if (here.getStore()?.dead) throw new DOMException('gone', 'InvalidStateError'); return real.transaction.apply(this, a); };
  IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...a: Parameters<typeof real.put>) {
    const p = here.getStore();
    if (p?.dead) throw new DOMException('gone', 'InvalidStateError');
    if (p?.device.full) throw new DOMException('no room', 'QuotaExceededError');
    return real.put.apply(this, a);
  };
  vi.stubGlobal('fetch', async (path: string, init?: { body?: string }) => {
    const { net } = page().device;
    if (net === 'off') throw new TypeError('no connection');
    if (net === 'slow') await new Promise<void>((done) => { setTimeout(done, 4000); });
    const { status, json } = folder.answer(path, init?.body);
    return { ok: status === 200, status, json: () => Promise.resolve(structuredClone(json)) };
  });
  vi.stubGlobal('navigator', { get locks() { return page().device.locks; } });
  vi.stubGlobal('window', globalThis);
  for (const f of ['addEventListener', 'removeEventListener']) vi.stubGlobal(f, () => undefined);
  vi.stubGlobal('document', { addEventListener: () => undefined, visibilityState: 'visible', activeElement: null, querySelector: () => null });
  vi.stubGlobal('matchMedia', () => ({ matches: here.getStore()?.device.phone ?? false }));
  vi.stubGlobal('requestAnimationFrame', (f: () => void) => setTimeout(f, 0));
  vi.stubGlobal('cancelAnimationFrame', (n: number) => clearTimeout(n));
  vi.stubGlobal('confirm', () => true);
});
afterEach(() => {
  IDBObjectStore.prototype.put = real.put;
  IDBDatabase.prototype.transaction = real.transaction;
  for (const n of ['indexedDB', 'localStorage', 'sessionStorage']) Reflect.deleteProperty(globalThis, n);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const breath = (): Promise<void> => new Promise((done) => { setImmediate(done); });
/** Lets time go by, with everything that happens in it. */
async function pass(ms: number): Promise<void> {
  for (let t = 0; t <= ms; t += 100) { await vi.advanceTimersByTimeAsync(t ? 100 : 0); for (let i = 0; i < 8; i++) await breath(); }
}
/** Until it is done. */
async function done<T>(work: Promise<T>): Promise<T> {
  let end = false;
  void work.then(() => { end = true; }, () => { end = true; });
  for (let i = 0; !end; i++) { if (i > 20_000) throw Error('it never ends'); await breath(); if (i % 10 === 9) await vi.advanceTimersByTimeAsync(i < 1000 ? 20 : 200); }
  return work;
}
const device = (phone: boolean): Device => { const d: Device = { phone, locks: new Locks(), idb: new IDBFactory(), box: new Box(() => d.boxFull), full: false, boxFull: false, net: 'on' }; return d; };
const as = <T>(w: Page, f: () => T): T => here.run(w, f);
const doc = (w: Win): Project => w.code.app.docStore.project;
const inside = (p: Project): Set<string> => new Set(Object.keys(p.nodes));
const holds = (all: ReadonlySet<string>, some: ReadonlySet<string>): boolean => [...some].every((x) => all.has(x));
const same = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean => a.size === b.size && holds(a, b);

/** A page that has begun to start. */
async function begin(of: Device, session = new Box()): Promise<{ w: Win; started: Promise<void> }> {
  const p: Page = { device: of, session, dead: false };
  return as(p, async () => {
    vi.resetModules();
    const w = Object.assign(p, { code: await load(), stop: () => undefined, told: [], said: [], seen: new Map() }) as Win;
    w.code.app.useApp.subscribe((s, was) => { for (const t of s.toasts) if (!was.toasts.includes(t)) { w.said.push(t.text); if (t.kind === 'error' || t.kind === 'warning') w.told.push(t.text); } });
    w.stop = w.code.sharing.startSharing();
    return { w, started: w.code.start.startUp(() => w.dead) };
  });
}
async function open(of: Device, session?: Box): Promise<Win> {
  const { w, started } = await begin(of, session);
  await done(started);
  await pass(200);
  return w;
}
/** The page goes. `drop`: the browser drops what it still writes to its database. True when the person was asked first, as changes would be lost. */
async function leave(w: Win, drop: boolean): Promise<boolean> {
  const asked = as(w, () => w.code.start.wouldLose()), { full } = w.device;
  if (drop) w.device.full = true;
  as(w, () => w.code.start.leavePage());
  if (!drop) await pass(0);
  w.device.full = full;
  w.dead = true;
  w.device.locks.gone(w);
  await pass(0);
  return asked;
}
const change = (w: Win): void => as(w, () => void w.code.doc.commands.addPrimitive(w.code.app.docStore, 'box', {}));

/** Everything that is stored on a device. */
async function stored(of: Device): Promise<Set<string>[]> {
  const out: Set<string>[] = [];
  const texts = await as({ device: of, session: new Box(), dead: false }, async () => {
    const { openDB } = await import('idb'), found: string[] = [], there = (await of.idb.databases()).map((d) => d.name);
    for (const [name, store, field] of [['web-cad', 'autosave', 'data'], ['web-cad-designs', 'data', 'text']] as const) {
      if (!there.includes(name)) continue; // opening it would make it, without its stores
      const db = await openDB(name).catch(() => null);
      if (db?.objectStoreNames.contains(store)) for (const r of await db.getAll(store) as Record<string, string>[]) found.push(r[field]!);
      db?.close();
    }
    return found;
  });
  for (const [k, v] of of.box.m) if (k.startsWith('web-cad:last:')) texts.push((JSON.parse(v) as { data: string }).data);
  for (const t of texts) out.push(inside(parseProject(t)));
  return out;
}

describe('what the fifth review found', () => {
  it.each([-1, 1])('a clock that is set %i hour does not bring an earlier state back over a later one', async (hours) => {
    const pc = device(false);
    let w = await open(pc);
    change(w);
    await pass(1500);
    vi.setSystemTime(Date.now() + hours * 3_600_000);
    change(w);
    // The snapshot is written, and the page ends before My designs has it.
    await done(as(w, () => w.code.app.storage.saveNow(doc(w))));
    const last = inside(doc(w));
    await leave(w, true);
    w = await open(pc, w.session);
    expect(inside(doc(w))).toEqual(last);
    await pass(1500);
    expect((await stored(pc)).filter((s) => holds(s, last)).length).toBeGreaterThan(1);
  });
  it('a full storage is said at once, and what is on screen is still there after closing', async () => {
    const pc = device(false);
    let w = await open(pc);
    change(w);
    await pass(1500);
    pc.full = true;
    change(w);
    await pass(1500);
    const toasts = as(w, () => w.code.app.useApp.getState().toasts);
    expect(toasts.map((t) => [t.text, t.action?.label])).toEqual([['This computer’s storage for the app is full. Your last changes are not saved. Save a file now.', 'Save a file']]);
    // It stays until they are stored.
    await pass(60_000);
    expect(as(w, () => w.code.app.useApp.getState().toasts)).toHaveLength(1);
    const last = inside(doc(w));
    await leave(w, false);
    w = await open(pc, w.session);
    expect(inside(doc(w))).toEqual(last);
    pc.full = false;
    change(w);
    await pass(1500);
    expect(as(w, () => w.code.app.useApp.getState().toasts)).toEqual([]);
  });
  it('when the small store is full too, the browser asks before the page goes', async () => {
    const pc = device(false), w = await open(pc);
    pc.full = pc.boxFull = true;
    change(w);
    expect(as(w, () => w.code.start.wouldLose())).toBe(true);
    pc.boxFull = false;
    expect(as(w, () => w.code.start.wouldLose())).toBe(false);
  });
  it('a new design that only the small store took does not go over the one before it', async () => {
    const pc = device(false);
    let w = await open(pc);
    change(w);
    await pass(1500);
    const first = inside(doc(w));
    as(w, () => { w.code.tabs.roomForDesign(); w.code.tabs.loadEmpty(); });
    pc.full = true;
    change(w);
    const next = inside(doc(w));
    await leave(w, false);
    pc.full = false;
    w = await open(pc, w.session);
    expect(inside(doc(w))).toEqual(next);
    await pass(3000);
    const all = await stored(pc);
    for (const x of [first, next]) expect(all.some((s) => holds(s, x))).toBe(true);
  });
  it('a copy with a design in it is offered after a crash, also when an emptied one is newer', async () => {
    const pc = device(false);
    let w = await open(pc);
    pc.full = true;
    change(w);
    const first = inside(doc(w));
    as(w, () => { w.code.tabs.roomForDesign(); w.code.tabs.loadEmpty(); });
    await pass(1500);
    pc.full = false;
    change(w);
    as(w, () => w.code.app.docStore.undo());
    await pass(1500);
    w.dead = true; // without a last word
    pc.locks.gone(w);
    w = await open(pc);
    expect(inside(as(w, () => w.code.app.useApp.getState().recovery)!.project)).toEqual(first);
  });
  it('a second reload before the first has brought the design back leaves it stored', async () => {
    for (let wait = 0; wait < 40; wait += 3) {
      const pc = device(false);
      const w = await open(pc);
      change(w);
      await pass(1500);
      change(w);
      const last = inside(doc(w));
      await leave(w, false);
      const { w: quick } = await begin(pc, w.session);
      for (let i = 0; i < wait; i++) await breath();
      await leave(quick, false);
      expect(inside(doc(await open(pc, w.session))), `after ${wait}`).toEqual(last);
    }
  });
  it.each(['on', 'slow'] as const)('what another device did since is opened, or offered when it comes late (%s)', async (net) => {
    const pc = device(false), phone = device(true);
    let w = await open(pc);
    change(w);
    await pass(6000);
    const mine = inside(doc(w)), other = await open(phone), id = [...folder.all.keys()][0]!;
    await leave(w, false);
    await done(as(other, () => other.code.actions.openDesign(id)));
    change(other);
    await pass(6000);
    const theirs = inside(doc(other));
    pc.net = net;
    w = await open(pc, w.session);
    if (net === 'slow') {
      expect(inside(doc(w))).toEqual(mine);
      await pass(15_000);
      expect(inside(doc(w))).toEqual(mine);
      as(w, () => w.code.app.useApp.getState().toasts.find((t) => t.action?.label === 'Open the newer one')!.action!.run());
      await pass(1000);
    }
    expect(inside(doc(w))).toEqual(theirs);
  });
});

/** The same row of numbers for the same start. */
function dice(seed: number): (n: number) => number {
  let a = seed;
  return (n) => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % n;
  };
}

describe('any order of steps', () => {
  // Every page loads the whole app and is not freed until the end: about 20 MB for an order. FIRST_ORDER and ORDERS try others.
  const FIRST = Number(process.env.FIRST_ORDER ?? 0), ORDERS = Number(process.env.ORDERS ?? 60), STEPS = 16;
  it.each(Array.from({ length: 10 }, (_, k) => k))('everything that was on screen can be opened, was deleted by hand, or the person was told (%i)', async (part) => {
    for (let order = FIRST + part * (ORDERS / 10); order < FIRST + (part + 1) * (ORDERS / 10); order++) {
      const roll = dice(order + 1), log: string[] = [], pc = device(false), phone = device(true), devices = [pc, phone];
      folder = new Folder();
      vi.clearAllTimers(); // those of the pages of the order before
      vi.setSystemTime(new Date('2026-12-27T12:00:00Z'));
      const wins: Win[] = [await open(pc)];
      /** What was on screen, until it is deleted, undone or given up after a warning. */
      let needed: Set<string>[] = [];
      /** Deleted or undone by hand. When it is still on screen, also in another window, it comes back with the next change, not before. */
      const deleted: Set<string>[] = [], undone: Set<string>[] = [];
      const fail = (what: string): never => { throw new Error(`Order ${order}: ${what}\n${log.join(', ')}`); };
      const look = (w: Win): void => { const s = inside(doc(w)), key = as(w, () => w.code.tabs.useTabs.getState().active); w.seen.set(key, s); if (s.size && !deleted.some((x) => holds(x, s)) && ![...undone, ...needed].some((n) => same(n, s))) needed.push(s); };
      const everywhere = async (): Promise<Set<string>[]> => {
        const open = wins.flatMap((w) => { const keys = as(w, () => w.code.tabs.useTabs.getState().tabs.map((t) => t.key)); return keys.flatMap((k) => w.seen.get(k) ?? []); });
        return [...open, ...(await Promise.all(devices.map(stored))).flat(), ...[...folder.all.values()].map((d) => inside(parseProject(d.design)))];
      };
      const check = async (what: string): Promise<void> => { const all = await everywhere(), lost = needed.find((n) => !all.some((s) => holds(s, n))); if (lost) fail(`${what}: ${[...lost].join(' ')} is gone`); };
      /** The page is gone. What was only in it is given up when the person knew. */
      const gone = async (w: Win, drop: boolean): Promise<void> => {
        const asked = await leave(w, drop), knew = asked || w.told.length > 0, mine = [...w.seen.values()];
        wins.splice(wins.indexOf(w), 1);
        if (!knew) return;
        const all = await everywhere();
        needed = needed.filter((n) => all.some((s) => holds(s, n)) || !mine.some((m) => holds(m, n)));
      };
      const reopened = async (w: Win, was: Set<string>, knew: boolean): Promise<void> => {
        wins.push(w);
        const now = inside(doc(w));
        if (!holds(now, was) && !knew && !w.said.length && needed.some((n) => holds(n, was))) fail(`after a reload ${[...was].join(' ')} is not on screen, and nothing was said`);
        look(w);
      };
      for (let i = 0; i < STEPS; i++) {
        if (!wins.length) { log.push('open'); const w = await open(devices[roll(2)]!); wins.push(w); look(w); }
        const w = wins[roll(wins.length)]!, n = `${w.device.phone ? 'phone' : 'pc'}${wins.indexOf(w)}`, d = w.device, others = wins.filter((x) => x !== w);
        const { tabs, active } = as(w, () => w.code.tabs.useTabs.getState()), cards = await as(w, () => w.code.designs.designs.list());
        const steps: [string, () => Promise<void> | void][] = [
          ['change', () => change(w)], ['change', () => change(w)], ['change', () => change(w)], ['change and wait', async () => { change(w); await pass(1500); }], ['wait', () => pass(1500)], ['wait long', () => pass(8000)],
          ['clock back', () => void vi.setSystemTime(Date.now() - 3_600_000 * (1 + roll(48)))], ['clock on', () => void vi.setSystemTime(Date.now() + 3_600_000 * (1 + roll(48)))],
          [d.full ? 'storage free' : 'storage full', () => { d.full = !d.full; d.boxFull = d.full && roll(3) === 0; }],
          ['connection', () => { d.net = (['on', 'slow', 'off'] as const)[roll(3)]!; }],
          ['new tab', () => as(w, () => { w.code.tabs.roomForDesign(); w.code.tabs.loadEmpty(); })],
          ...(tabs.length > 1 ? [['other tab', () => done(as(w, () => w.code.tabs.showTab(tabs.find((t) => t.key !== active)!.key)))] as [string, () => Promise<void>]] : []),
          ['undo', () => { const was = inside(doc(w)); as(w, () => w.code.app.docStore.undo()); if (inside(doc(w)).size < was.size) { undone.push(was); needed = needed.filter((x) => !same(x, was)); } }],
          ...[0, 1].map(() => ['reload', async () => {
            const was = inside(doc(w)), drop = roll(2) === 0, knew = w.told.length > 0;
            await gone(w, drop);
            for (let k = roll(3); k > 0; k--) { const { w: quick } = await begin(d, w.session); for (let b = roll(60); b > 0; b--) await breath(); await leave(quick, roll(2) === 0); }
            await reopened(await open(d, w.session), was, knew);
          }] as [string, () => Promise<void>]),
          ['close', () => gone(w, roll(2) === 0)],
          ...(others.length < 2 ? [['open', async () => { const x = await open(devices[roll(2)]!); wins.push(x); look(x); }] as [string, () => Promise<void>]] : []),
          ...(cards.length ? [['open from My designs', () => done(as(w, () => w.code.actions.openDesign(cards[roll(cards.length)]!.id)))], ['delete', async () => {
            const c = cards[roll(cards.length)]!, was = await as(w, () => w.code.designs.designs.open(c.id));
            await done(as(w, () => w.code.sharing.deleteDesign(c)));
            const it = inside(was!.project);
            deleted.push(it);
            needed = needed.filter((x) => !holds(it, x));
          }]] as [string, () => Promise<void>][] : []),
          ...(as(w, () => w.code.app.useApp.getState().recovery) ? [['bring back', () => done(as(w, () => w.code.actions.recover(true)))] as [string, () => Promise<void>]] : []),
        ];
        const [name, step] = steps[roll(steps.length)]!;
        log.push(`${name} ${n}`);
        try { await step(); } catch (e) { fail(e instanceof Error ? e.stack ?? e.message : String(e)); }
        await pass(0);
        // Another tab of a page that is still open has what it had.
        if (wins.includes(w)) { const key = as(w, () => w.code.tabs.useTabs.getState().active), was = w.seen.get(key); if (name === 'other tab' && was && !holds(inside(doc(w)), was) && !w.said.length) fail('the other tab has something else'); look(w); }
        await check(name);
      }
      // At the end everything works again: all of it comes back into My designs by itself, or when it is offered.
      for (const x of devices) { x.full = x.boxFull = false; x.net = 'on'; }
      for (const w of [...wins]) await gone(w, false);
      for (const x of devices) for (let i = 0; i < 12; i++) {
        const w = await open(x);
        const offered = as(w, () => w.code.app.useApp.getState().recovery);
        if (offered) await done(as(w, () => w.code.actions.recover(true)));
        await pass(3000);
        await leave(w, false);
        if (!offered) break;
      }
      const kept: Set<string>[] = [];
      for (const x of devices) kept.push(...await as({ device: x, session: new Box(), dead: false }, async () => {
        const { DesignLibrary } = await import('@charm-studio/persistence'), lib = new DesignLibrary();
        return Promise.all((await lib.list()).map(async (c) => inside((await lib.open(c.id))!.project)));
      }));
      const lost = needed.find((x) => !kept.some((s) => holds(s, x)));
      if (lost) fail(`at the end ${[...lost].join(' ')} is not in My designs`);
    }
  }, 600_000);
});
