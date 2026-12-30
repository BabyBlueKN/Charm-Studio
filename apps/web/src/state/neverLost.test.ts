/**
 * Work is never lost without a word. Whole windows of the app on two devices with a folder between them, in random orders of: changing,
 * waiting, undoing, tabs, a full storage, a clock that jumps, a slow or missing connection, reloading (also twice, and with the last writes of
 * the page dropped), closing, a crash, starts that are broken off anywhere, copying the browser tab, opening the same design twice and deleting. After every step, every
 * state that was ever on screen can still be opened exactly as it was, sizes too, unless the person went on from it, deleted it, or was told of
 * this very change. And at the end My designs has nothing twice and nothing that was gone on from.
 */
import 'fake-indexeddb/auto';
import { AsyncLocalStorage, AsyncResource } from 'node:async_hooks';
import { IDBDatabase, IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { afterEach, beforeEach, describe as every, expect, it, vi } from 'vitest';
import { parseProject, type Project } from '@charm-studio/document';
import { SentByFetch } from './sharedAsk.testing';

/** Each window loads the whole app anew and node keeps what was loaded, so all of it at once needs more memory than a process gets: the random orders run in a process of their own (neverLostOrders.test.ts). */
const ORDERS = 'neverLostOrders' in globalThis, describe = (name: string, tests: () => void): void => { if ((name === 'any order of steps') === ORDERS) every(name, tests); };

vi.mock('@charm-studio/kernel/browser', () => ({ KernelClient: class { update() {} whenIdle() { return Promise.resolve(true); } } }));

class Box implements Storage {
  readonly m = new Map<string, string>();
  constructor(private readonly full: () => boolean = () => false, private readonly stored = false) {}
  get length(): number { return this.m.size; }
  key(i: number): string | null { return [...this.m.keys()][i] ?? null; }
  getItem(k: string): string | null { return this.m.get(k) ?? null; }
  setItem(k: string, v: string): void { if (this.stored) writing(); if (this.full()) throw new DOMException('no room', 'QuotaExceededError'); this.m.set(k, v); }
  removeItem(k: string): void { if (this.stored) writing(); this.m.delete(k); }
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
interface Device { phone: boolean; locks: Locks; idb: IDBFactory; box: Box; /** Nothing goes into the database; nor into the small store. */ full: boolean; boxFull: boolean; net: 'on' | 'slow' | 'late' | 'stuck' | 'silent' | 'off' }
interface Page { /** Ends just before this write to anything that is stored. */ writes?: number; busy?: Set<IDBTransaction>; device: Device; session: Box; /** The page is gone: its code can do nothing any more. */ dead: boolean }
const here = new AsyncLocalStorage<Page>();
/** What still fails in a page that is gone is nobody's. Everything else that nobody handles fails the test as ever. */
const others = process.listeners('unhandledRejection');
process.removeAllListeners('unhandledRejection').on('unhandledRejection', (e, p) => { if (!(e instanceof DOMException && ['AbortError', 'InvalidStateError'].includes(e.name) && here.getStore()?.dead !== false)) for (const f of others) f(e, p); });
/** The page is gone, in the middle of whatever it did: what was not written completely is not written. */
function end(p: Page): void {
  p.dead = true;
  for (const t of p.busy ?? []) try { t.abort(); } catch { /* it was just finished */ }
  p.device.locks.gone(p);
}
function writing(): void {
  const p = here.getStore();
  if (p && !p.dead && p.writes !== undefined && p.writes-- <= 0) end(p);
  if (p?.dead) throw new DOMException('gone', 'InvalidStateError');
}
const page = (): Page => { const p = here.getStore(); if (!p) throw Error('outside of a page'); return p; };

const load = async () => ({
  app: await import('./app'), tabs: await import('./tabs'), designs: await import('./designs'), start: await import('./startUp'), actions: await import('./actions'), sharing: await import('./sharedDesigns'), doc: await import('@charm-studio/document'),
});
interface Win extends Page { code: Awaited<ReturnType<typeof load>>; stop: () => void; said: string[]; /** Warnings that a change is not stored, not looked at yet. */ warned: number; /** States whose last writing failed, in a snapshot or in My designs. */ failed: Set<State>; /** What was last seen in each tab of this page. */ seen: Map<number, State> }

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

const real = { put: IDBObjectStore.prototype.put, delete: IDBObjectStore.prototype.delete, transaction: IDBDatabase.prototype.transaction };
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
  IDBDatabase.prototype.transaction = function (this: IDBDatabase, ...a: Parameters<typeof real.transaction>) {
    if (here.getStore()?.dead) throw new DOMException('gone', 'InvalidStateError');
    const p = here.getStore(), t = real.transaction.apply(this, a);
    if (p) {
      const { busy } = Object.assign(p, { busy: p.busy ?? new Set<IDBTransaction>() });
      busy.add(t);
      for (const e of ['complete', 'abort']) t.addEventListener(e, () => busy.delete(t));
    }
    return t;
  };
  IDBObjectStore.prototype.delete = function (this: IDBObjectStore, ...a: Parameters<typeof real.delete>) { writing(); return real.delete.apply(this, a); };
  IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...a: Parameters<typeof real.put>) {
    writing();
    if (here.getStore()?.device.full) throw new DOMException('no room', 'QuotaExceededError');
    return real.put.apply(this, a);
  };
  vi.stubGlobal('fetch', async (path: string, init?: { body?: string }) => {
    const { net } = page().device;
    if (net === 'off') throw new TypeError('no connection');
    if (net === 'slow') await new Promise<void>((done) => { setTimeout(done, 4000); });
    // The list comes, a design does not.
    if (net === 'stuck' && /^\/__charm_designs\/./.test(path) && !init?.body) await new Promise(() => undefined);
    // It is taken, and no answer ever comes.
    if (net === 'silent' && init?.body) await new Promise(() => undefined);
    if (init?.body) writing();
    const { status, json } = folder.answer(path, init?.body);
    // Answered, and long on its way.
    if (net === 'late') await new Promise<void>((done) => { setTimeout(done, 4000); });
    return { ok: status === 200, status, json: () => Promise.resolve(structuredClone(json)) };
  });
  vi.stubGlobal('XMLHttpRequest', SentByFetch);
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
  IDBObjectStore.prototype.delete = real.delete;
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
const device = (phone: boolean): Device => { const d: Device = { phone, locks: new Locks(), idb: new IDBFactory(), box: new Box(() => d.boxFull, true), full: false, boxFull: false, net: 'on' }; return d; };
const as = <T>(w: Page, f: () => T): T => here.run(w, f);
const doc = (w: Win): Project => w.code.app.docStore.project;
/** All that a person made in a design, as text: every part with its sizes and its place. Empty for an empty plate. */
type State = string;
const state = (p: Project): State => p.rootIds.map((id) => p.nodes[id]!).map((n) => `${n.id} ${JSON.stringify((n as { params?: object }).params)} ${JSON.stringify(n.transform)}`).sort().join('; ');
const on = (w: Win): State => state(doc(w));

const UNSAVED = /not saved|could not be kept/;
/** A page that has begun to start. */
async function begin(of: Device, session = new Box()): Promise<{ w: Win; started: Promise<void> }> {
  const p: Page = { device: of, session, dead: false };
  return as(p, async () => {
    vi.resetModules();
    const w = Object.assign(p, { code: await load(), stop: () => undefined, said: [], warned: 0, failed: new Set(), seen: new Map() }) as Win;
    const { storage } = w.code.app, { designs } = w.code.designs, save = storage.saveNow.bind(storage), keep = designs.keep.bind(designs);
    storage.saveNow = async (p, clean) => { const at = await save(p, clean); if (at) w.failed.delete(state(p)); else w.failed.add(state(p)); return at; };
    designs.keep = async (p, ...a) => { try { const k = await keep(p, ...a); w.failed.delete(state(p)); return k; } catch (e) { w.failed.add(state(p)); throw e; } };
    w.code.app.useApp.subscribe((s, was) => { for (const t of s.toasts) if (!was.toasts.includes(t)) { w.said.push(t.text); if (UNSAVED.test(t.text)) w.warned++; } });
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
  end(w);
  await pass(0);
  return asked;
}
/** Another start of the app that ends early: after so many moments, or just before so many writes. `crash`: without a last word. */
async function partly(of: Device, session: Box, cut: { moments: number } | { writes: number }, crash: boolean): Promise<boolean> {
  const { w, started } = await begin(of, session);
  let finished = false;
  void started.then(() => { finished = true; }, () => { finished = true; });
  if ('writes' in cut) w.writes = cut.writes;
  // Also a while after the start, until everything it began is written.
  let after = 0;
  for (let i = 0; !w.dead && after < 60 && ('writes' in cut || i < cut.moments); i++) { await breath(); if (i % 10 === 9) await vi.advanceTimersByTimeAsync(finished ? 100 : 20); if (finished) after++; }
  const whole = !w.dead && after >= 60;
  if (!w.dead) if (crash) end(w); else await leave(w, false);
  await pass(0);
  return whole;
}
/** What a copied browser tab starts with: everything of the window, its session too. */
const sessionOf = (w: Win): Box => { const b = new Box(); for (const [k, v] of w.session.m) b.m.set(k, v); return b; };
/** The state a copied tab still has of the other one, which is not its own to give up. */
const ofTheOther = (w: Win): State | null => as(w, () => { const { link, safe } = w.code.designs.keptState(); return link?.copy && safe ? state(safe) : null; });
let size = 0;
const change = (w: Win): void => as(w, () => void w.code.doc.commands.addPrimitive(w.code.app.docStore, 'box', {}));
/** Another size for a part that is there, one that no part ever had. */
const resize = (w: Win, k = 0): void => as(w, () => { const { docStore } = w.code.app, ids = docStore.project.rootIds; w.code.doc.commands.setParams(docStore, ids[k % ids.length]!, { width: 10 + ++size / 100 }); });

/** Everything that is stored on a device, with where: the version of an entry, or the step of a snapshot. */
async function placesOf(of: Device): Promise<[string, State][]> {
  const texts = await as({ device: of, session: new Box(), dead: false }, async () => {
    const { openDB } = await import('idb'), found: [string, string][] = [], there = (await of.idb.databases()).map((d) => d.name);
    for (const [name, store, field] of [['web-cad', 'autosave', 'data'], ['web-cad-designs', 'data', 'text']] as const) {
      if (!there.includes(name)) continue; // opening it would make it, without its stores
      const db = await openDB(name).catch(() => null);
      if (db?.objectStoreNames.contains(store)) {
        const cards = store === 'data' ? new Map((await db.getAll('cards') as { id: string; version: string }[]).map((c) => [c.id, c.version])) : null;
        for (const r of await db.getAll(store) as Record<string, string>[]) found.push([cards ? `${r.id} ${cards.get(r.id!)}` : `${r.projectId} ${r.step}`, r[field]!]);
      }
      db?.close();
    }
    return found;
  });
  for (const [k, v] of of.box.m) if (k.startsWith('web-cad:last:')) { const r = JSON.parse(v) as { data: string; projectId: string; step: number }; texts.push([`${r.projectId} ${r.step}`, r.data]); }
  return texts.map(([at, t]) => [at, state(parseProject(t))]);
}
const stored = async (of: Device): Promise<State[]> => (await placesOf(of)).map(([, s]) => s);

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
    const last = on(w);
    await leave(w, true);
    w = await open(pc, w.session);
    expect(on(w)).toEqual(last);
    await pass(1500);
    expect((await stored(pc)).filter((s) => s === last).length).toBeGreaterThan(1);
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
    const last = on(w);
    await leave(w, false);
    w = await open(pc, w.session);
    expect(on(w)).toEqual(last);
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
    const first = on(w);
    as(w, () => { w.code.tabs.roomForDesign(); w.code.tabs.loadEmpty(); });
    pc.full = true;
    change(w);
    const next = on(w);
    await leave(w, false);
    pc.full = false;
    w = await open(pc, w.session);
    expect(on(w)).toEqual(next);
    await pass(3000);
    const all = await stored(pc);
    for (const x of [first, next]) expect(all.includes(x)).toBe(true);
  });
  it('a copy with a design in it is offered after a crash, also when an emptied one is newer', async () => {
    const pc = device(false);
    let w = await open(pc);
    pc.full = true;
    change(w);
    const first = on(w);
    as(w, () => { w.code.tabs.roomForDesign(); w.code.tabs.loadEmpty(); });
    await pass(1500);
    pc.full = false;
    change(w);
    as(w, () => w.code.app.docStore.undo());
    await pass(1500);
    end(w); // without a last word
    w = await open(pc);
    expect(state(as(w, () => w.code.app.useApp.getState().recovery)!.project)).toEqual(first);
  });
  it('a second reload before the first has brought the design back leaves it stored', async () => {
    for (let wait = 0; wait < 40; wait += 3) {
      const pc = device(false);
      const w = await open(pc);
      change(w);
      await pass(1500);
      change(w);
      const last = on(w);
      await leave(w, false);
      const { w: quick } = await begin(pc, w.session);
      for (let i = 0; i < wait; i++) await breath();
      await leave(quick, false);
      expect(on(await open(pc, w.session)), `after ${wait}`).toEqual(last);
    }
  });
  it.each(['on', 'slow'] as const)('what another device did since is opened, or offered when it comes late (%s)', async (net) => {
    const pc = device(false), phone = device(true);
    let w = await open(pc);
    change(w);
    await pass(6000);
    const mine = on(w), other = await open(phone), id = [...folder.all.keys()][0]!;
    await leave(w, false);
    await done(as(other, () => other.code.actions.openDesign(id)));
    change(other);
    await pass(6000);
    const theirs = on(other);
    pc.net = net;
    w = await open(pc, w.session);
    if (net === 'slow') {
      expect(on(w)).toEqual(mine);
      await pass(15_000);
      expect(on(w)).toEqual(mine);
      as(w, () => w.code.app.useApp.getState().toasts.find((t) => t.action?.label === 'Open the newer one')!.action!.run());
      await pass(1000);
    }
    expect(on(w)).toEqual(theirs);
  });
  it('a newer design whose download stalls does not hold up the start', async () => {
    const pc = device(false);
    const w = await open(pc);
    change(w);
    await pass(6000);
    const last = on(w);
    const phone = await open(device(true)), id = [...folder.all.keys()][0]!;
    await done(as(phone, () => phone.code.actions.openDesign(id)));
    resize(phone);
    await pass(6000);
    // The tab is known, and no snapshot has what was in it.
    as(w, () => w.code.tabs.leaveTabs());
    await as(w, () => w.code.app.storage.clearAutosave());
    end(w);
    pc.net = 'stuck';
    const { w: next, started } = await begin(pc, w.session);
    let finished = false;
    void started.then(() => { finished = true; });
    await pass(3000);
    expect(finished).toBe(true);
    expect(on(next)).toBe(last);
  });
});

/** The same device once more, with everything that is stored on it. */
async function copyOf(of: Device): Promise<Device> {
  const to = device(of.phone);
  for (const [k, v] of of.box.m) to.box.m.set(k, v);
  await as({ device: of, session: new Box(), dead: false }, async () => {
    const { openDB } = await import('idb');
    for (const { name, version } of await of.idb.databases()) {
      const from = await openDB(name!), names = [...from.objectStoreNames], all = await Promise.all(names.map(async (n) => ({ n, keyPath: from.transaction(n).store.keyPath, rows: await from.getAll(n) })));
      from.close();
      const db = await as({ device: to, session: new Box(), dead: false }, () => openDB(name!, version, { upgrade(d) { for (const { n, keyPath } of all) d.createObjectStore(n, { keyPath }); } }));
      for (const { n, rows } of all) for (const x of rows) await db.put(n, x);
      db.close();
    }
  });
  return to;
}
/** What My designs of a device has. */
const inMyDesigns = (of: Device): Promise<State[]> => as({ device: of, session: new Box(), dead: false }, async () => {
  const { DesignLibrary } = await import('@charm-studio/persistence'), lib = new DesignLibrary();
  return Promise.all((await lib.list()).map(async (c) => state((await lib.open(c.id))!.project)));
});
/** Everything works again: what was left comes back into My designs by itself, or when it is offered. */
async function settle(x: Device): Promise<void> {
  for (let i = 0; i < 12; i++) {
    const w = await open(x), offered = as(w, () => w.code.app.useApp.getState().recovery);
    if (offered) await done(as(w, () => w.code.actions.recover(true)));
    await pass(3000);
    await leave(w, false);
    if (!offered) return;
  }
}

describe('no room', () => {
  it.each(['closed', 'crash'] as const)('two designs of one window (%s) are both offered while the database stays full', async (how) => {
    const pc = device(false);
    const w = await open(pc);
    pc.full = true;
    change(w);
    await pass(1500);
    const first = on(w);
    as(w, () => { w.code.tabs.roomForDesign(); w.code.tabs.loadEmpty(); });
    change(w);
    await pass(1500);
    const next = on(w);
    if (how === 'crash') end(w); else await leave(w, false);
    const x = await open(pc), found: State[] = on(x) ? [on(x)] : [];
    await pass(1500);
    for (let i = 0; i < 4 && as(x, () => x.code.app.useApp.getState().recovery); i++) {
      await done(as(x, () => x.code.actions.recover(true)));
      found.push(on(x));
    }
    expect(found.sort()).toEqual([first, next].sort());
    await leave(x, false);
    const all = await stored(pc);
    for (const s of [first, next]) expect(all).toContain(s);
    pc.full = false;
    await settle(pc);
    expect((await inMyDesigns(pc)).sort()).toEqual([first, next].sort());
  });
  it('deleting the copy of one leaves the other', async () => {
    const pc = device(false), w = await open(pc);
    pc.full = true;
    change(w);
    await pass(1500);
    as(w, () => { w.code.tabs.roomForDesign(); w.code.tabs.loadEmpty(); });
    change(w);
    await pass(1500);
    const both = [...pc.box.m.keys()].filter((k) => k.startsWith('web-cad:last:'));
    expect(both).toHaveLength(2);
    end(w);
    const x = await open(pc), given = state(as(x, () => x.code.app.useApp.getState().recovery)!.project);
    await done(as(x, () => x.code.actions.recover(false)));
    const other = as(x, () => x.code.app.useApp.getState().recovery);
    expect(other && state(other.project)).not.toBe(given);
    const left = await stored(pc);
    expect(left).not.toContain(given);
    expect(left).toContain(state(other!.project));
  });
  it('a newer state written and closed between the two looks of another start is the one that comes', async () => {
    const pc = device(false), w = await open(pc);
    change(w);
    await done(as(w, () => w.code.app.storage.saveNow(doc(w))));
    pc.full = true;
    resize(w);
    await pass(1500); // in the small store
    pc.full = false;
    const { request } = pc.locks, session = as(w, () => w.code.app.storage.sessionId);
    let last = '';
    pc.locks.request = function (this: Locks, name: string, ...a: [never, never]) {
      if (!last && here.getStore() !== w && name.endsWith(session)) {
        resize(w);
        last = on(w);
        pc.full = true; // the browser drops what the closing page still writes
        as(w, () => { w.code.start.leavePage(); end(w); });
        pc.full = false;
      }
      return request.call(this, name, ...a);
    };
    const x = await open(pc);
    expect(last).not.toBe('');
    if (as(x, () => x.code.app.useApp.getState().recovery)) await done(as(x, () => x.code.actions.recover(true)));
    expect(on(x)).toBe(last);
    await pass(1500);
    expect(await inMyDesigns(pc)).toContain(last);
  });
  it('a window that comes back empty as there was no room to note its design says so', async () => {
    const pc = device(false), session = new Box(() => full);
    let full = false;
    const w = await open(pc, session);
    change(w);
    await pass(6000);
    const kept = on(w);
    // Nothing of it but the entry in My designs, and an old row.
    full = pc.boxFull = true;
    session.setItem = (k, v) => { if (v.length > 150) throw new DOMException('no room', 'QuotaExceededError'); session.m.set(k, v); };
    as(w, () => w.code.tabs.leaveTabs());
    await as(w, () => w.code.app.storage.clearAutosave());
    end(w);
    const x = await open(pc, session);
    expect(on(x)).toBe('');
    expect(x.said).toEqual(['There was no room to keep what was open here. What was saved is in My designs.']);
    expect(await inMyDesigns(pc)).toEqual([kept]);
  });
  it.each(['closed', 'dropped'] as const)('a design that is brought back beside a later state of the same one leaves both (%s)', async (how) => {
    const pc = device(false), w = await open(pc);
    change(w);
    await pass(6000);
    const id = as(w, () => w.code.designs.openDesignId())!;
    pc.full = true;
    resize(w);
    const back = on(w);
    await pass(1500);
    end(w);
    const x = await open(pc, new Box());
    await done(as(x, () => x.code.actions.openDesign(id)));
    resize(x);
    const later = on(x);
    await pass(1500);
    await done(as(x, () => x.code.actions.recover(true)));
    expect(on(x)).toBe(back);
    await leave(x, how === 'dropped');
    const all = await stored(pc);
    for (const s of [back, later]) expect(all).toContain(s);
    pc.full = false;
    await settle(pc);
    for (const s of [back, later]) expect((await inMyDesigns(pc)).filter((o) => o === s)).toHaveLength(1);
  });
  it('a design that is deleted without a connection right after the start does not come back from the folder', async () => {
    const pc = device(false), w = await open(pc);
    change(w);
    await pass(6000);
    await leave(w, false);
    pc.net = 'off';
    const x = await open(pc, new Box()), [card] = await as(x, () => x.code.designs.designs.list());
    as(x, () => { x.code.tabs.roomForDesign(); x.code.tabs.loadEmpty(); });
    await done(as(x, () => x.code.sharing.deleteDesign(card!)));
    pc.net = 'on';
    await leave(x, false);
    const y = await open(pc, new Box());
    await pass(6000);
    expect(folder.all.size).toBe(0);
    await leave(y, false);
  });
  it('a design of a closed window that was deleted since does not come back with the next window', async () => {
    const pc = device(false), w = await open(pc);
    change(w);
    await pass(6000);
    const kept = on(w), other = await open(pc, new Box());
    await leave(w, false);
    const [card] = await as(other, () => other.code.designs.designs.list());
    await done(as(other, () => other.code.sharing.deleteDesign(card!)));
    await leave(other, false);
    const next = await open(pc, new Box());
    await pass(6000);
    expect(on(next)).not.toBe(kept);
    await leave(next, false);
    expect(await inMyDesigns(pc)).toEqual([]);
    expect(folder.all.size).toBe(0);
  });
  it('a window that still shows a design deleted elsewhere keeps showing it after a reload, and does not put it back unchanged', async () => {
    const pc = device(false), w = await open(pc);
    change(w);
    await pass(6000);
    const kept = on(w), other = await open(pc, new Box()), [card] = await as(other, () => other.code.designs.designs.list());
    await done(as(other, () => other.code.sharing.deleteDesign(card!)));
    await leave(w, false);
    const again = await open(pc, w.session);
    await pass(6000);
    expect(on(again)).toBe(kept);
    expect(await inMyDesigns(pc)).toEqual([]);
    change(again);
    await pass(6000);
    expect(await inMyDesigns(pc)).toEqual([on(again)]);
  });
  it('a design in another tab that is stored nowhere makes the browser ask, and one there is room for goes to the small store', async () => {
    const pc = device(false), w = await open(pc);
    pc.full = pc.boxFull = true;
    change(w);
    const set = on(w);
    await pass(1500);
    as(w, () => { w.code.tabs.roomForDesign(); w.code.tabs.loadEmpty(); });
    await pass(1500);
    expect(as(w, () => w.code.app.storage.unsaved)).toBe(false);
    expect(as(w, () => w.code.start.wouldLose())).toBe(true);
    pc.boxFull = false;
    expect(as(w, () => w.code.start.wouldLose())).toBe(false);
    await leave(w, true);
    expect(await stored(pc)).toContain(set);
    pc.full = false;
    await settle(pc);
    expect(await inMyDesigns(pc)).toEqual([set]);
  });
  it('with no room to note a deletion the folder is told at once, or the design is not deleted', async () => {
    const pc = device(false), w = await open(pc);
    change(w);
    await pass(6000);
    const [card] = await as(w, () => w.code.designs.designs.list()), remove = (): Promise<void> => done(as(w, () => w.code.sharing.deleteDesign(card!)));
    pc.boxFull = true;
    pc.net = 'off';
    await expect(remove()).rejects.toThrow('no room to note');
    expect(await as(w, () => w.code.designs.designs.has(card!.id))).toBe(true);
    pc.net = 'on';
    await remove();
    expect([await as(w, () => w.code.designs.designs.has(card!.id)), folder.all.size]).toEqual([false, 0]);
  });
  it('a design opened from My designs is there again after a crash, with no room for a snapshot', async () => {
    const pc = device(false), w = await open(pc);
    change(w);
    await pass(6000);
    const kept = on(w), other = await open(pc), id = as(w, () => w.code.designs.openDesignId())!;
    pc.full = pc.boxFull = true;
    await done(as(other, () => other.code.actions.openDesign(id)));
    await pass(1500);
    end(other);
    expect(on(await open(pc, other.session))).toBe(kept);
  });
});

describe('what the last review found', () => {
  /** Two windows of one computer with the same design, which is in the folder too. `other` does not show it. */
  const both = async () => { const pc = device(false), w = await open(pc); change(w); await pass(6000); const other = await open(pc, new Box()), [card] = await as(other, () => other.code.sharing.allDesigns()); return { pc, w, other, card: card! }; };
  it.each([true, false])('a deletion leaves what another window kept since, and says so (room to note it: %s)', async (room) => {
    const { pc, w, other, card } = await both();
    pc.boxFull = !room;
    pc.net = 'slow';
    // Kept after the list was shown; or while the folder is asked, as there is no room to note it.
    let gone: Promise<void> | null = null;
    if (!room) gone = as(other, () => other.code.sharing.deleteDesign(card));
    resize(w);
    await pass(1500);
    const newer = on(w);
    await done(gone ?? as(other, () => other.code.sharing.deleteDesign(card)));
    pc.net = 'on';
    expect(other.said.join()).toMatch(/changed since/);
    pc.boxFull = false;
    await pass(6000);
    end(w);
    await leave(other, false);
    expect(await inMyDesigns(pc)).toEqual([newer]);
    expect([...folder.all.values()].map((d) => state(parseProject(d.design)))).toEqual([newer]);
  });
  it('a deletion leaves what the other device put into the folder since, and says so', async () => {
    const { pc, w, other, card } = await both();
    const phone = await open(device(true));
    await done(as(phone, () => phone.code.actions.openDesign(card.id)));
    resize(phone);
    await pass(6000);
    const newer = on(phone);
    await leave(w, false);
    await done(as(other, () => other.code.sharing.deleteDesign(card)));
    await pass(6000);
    expect(other.said.join()).toMatch(/changed since/);
    expect([...folder.all.values()].map((d) => state(parseProject(d.design)))).toEqual([newer]);
    expect(await inMyDesigns(pc)).not.toContain(on(w));
  });
  it('a folder that takes the request and never answers does not hold up a deletion for ever: the design stays, and that is said', async () => {
    const { pc, other, card } = await both();
    pc.boxFull = true;
    pc.net = 'silent';
    await expect(done(as(other, () => other.code.sharing.deleteDesign(card)))).rejects.toThrow('cannot be reached now');
    expect(await as(other, () => other.code.designs.designs.has(card.id))).toBe(true);
  });
  it('a design that the folder never sends does not hold up opening it: that is said', async () => {
    const { card } = await both(), phone = await open(device(true));
    phone.device.net = 'stuck';
    await done(as(phone, () => phone.code.actions.openDesign(card.id)));
    expect(phone.said.join()).toContain('cannot be reached now');
    expect(on(phone)).toBe('');
  });
  it('a design that another window deleted while it was on its way here does not come back', async () => {
    const { pc, w, other, card } = await both();
    await leave(w, false);
    // This device has it only in the folder, and one window asks for it.
    const late = await open(device(true)), beside = await open(late.device, new Box());
    late.device.net = 'late';
    const opening = as(late, () => late.code.actions.openDesign(card.id));
    await pass(1000);
    late.device.net = 'on';
    await done(as(beside, () => beside.code.actions.openDesign(card.id)));
    as(beside, () => { beside.code.tabs.roomForDesign(); beside.code.tabs.loadEmpty(); });
    await done(as(beside, () => beside.code.sharing.deleteDesign(card)));
    expect([folder.all.size, await inMyDesigns(late.device)]).toEqual([0, []]);
    await done(opening);
    await pass(6000);
    expect([on(late), folder.all.size, await inMyDesigns(late.device)]).toEqual(['', 0, []]);
    expect(late.said.join()).toContain('not here any more');
    for (const x of [other, late, beside]) end(x);
    expect(pc.phone).toBe(false);
  });
  it('a folder that takes a design and never answers does not keep the other windows from copying theirs', async () => {
    const { pc, w } = await both();
    pc.net = 'silent';
    resize(w);
    await pass(6000);
    // Only this one gets no answer. The window beside it waits for its turn.
    pc.net = 'on';
    const next = await open(pc, new Box());
    change(next);
    const theirs = on(next);
    await pass(90_000);
    expect([...folder.all.values()].map((d) => state(parseProject(d.design)))).toContain(theirs);
    expect([...folder.all.values()].map((d) => state(parseProject(d.design)))).toContain(on(w));
  });
  it.each([false, true])('closing the tab of a design that was deleted elsewhere brings it back only when it was changed (%s)', async (changed) => {
    const { pc, w, other, card } = await both();
    await done(as(other, () => other.code.sharing.deleteDesign(card)));
    if (changed) resize(w);
    const last = on(w);
    await done(as(w, () => w.code.tabs.closeTab(w.code.tabs.useTabs.getState().active)));
    await pass(6000);
    expect(on(w)).toBe('');
    expect(await inMyDesigns(pc)).toEqual(changed ? [last] : []);
    expect(folder.all.size).toBe(changed ? 1 : 0);
  });
  it('a design that only the database has is offered after a reload that brought back another one from the small store', async () => {
    const pc = device(false), w = await open(pc);
    change(w);
    await done(as(w, () => w.code.app.storage.saveNow(doc(w))));
    const first = on(w);
    pc.full = pc.boxFull = true;
    as(w, () => { w.code.tabs.roomForDesign(); w.code.tabs.loadEmpty(); });
    await pass(200);
    pc.boxFull = false;
    change(w);
    const next = on(w);
    await pass(1500);
    end(w);
    const x = await open(pc, w.session);
    expect(on(x)).toBe(next);
    expect(state(as(x, () => x.code.app.useApp.getState().recovery)!.project)).toBe(first);
    await done(as(x, () => x.code.actions.recover(true)));
    expect(on(x)).toBe(first);
    pc.full = false;
    await leave(x, false);
    await settle(pc);
    expect((await inMyDesigns(pc)).sort()).toEqual([first, next].sort());
  });
  it.each([false, true])('a change that the full storage did not take is offered by a new window that shows an empty tab, and opening its design again does not cost it (two of them: %s)', async (two) => {
    const pc = device(false), w = await open(pc), changed: State[] = [], cards: string[] = [];
    const empty = (): void => as(w, () => { w.code.tabs.roomForDesign(); w.code.tabs.loadEmpty(); });
    for (let k = 0; k < (two ? 2 : 1); k++) { if (k) empty(); change(w); await pass(6000); cards.push(as(w, () => w.code.designs.openDesignId())!); }
    pc.full = true;
    for (const id of cards) { await done(as(w, () => w.code.actions.openDesign(id))); resize(w); changed.push(on(w)); await pass(1500); }
    empty();
    await pass(1500);
    await leave(w, false);
    const x = await open(pc);
    expect(on(x)).toBe('');
    const offered = as(x, () => x.code.app.useApp.getState().recovery);
    expect(changed).toContain(offered && state(offered.project));
    // Each of them is opened from My designs, as it was before, and changed there.
    for (const id of cards) { await done(as(x, () => x.code.actions.openDesign(id))); expect(changed).not.toContain(on(x)); resize(x); changed.push(on(x)); await pass(1500); }
    expect(await stored(pc)).toEqual(expect.arrayContaining(changed));
    await leave(x, false);
    pc.full = false;
    await settle(pc);
    expect(await inMyDesigns(pc)).toEqual(expect.arrayContaining(changed));
  });
  it('the browser does not ask before closing when My designs has what is shown', async () => {
    const pc = device(false), w = await open(pc);
    change(w);
    await pass(6000);
    await leave(w, false);
    pc.full = pc.boxFull = true;
    const x = await open(pc, w.session);
    await pass(1500);
    expect(as(x, () => x.code.start.wouldLose())).toBe(false);
    resize(x);
    expect(as(x, () => x.code.start.wouldLose())).toBe(true);
  });
  it('a state that was put aside goes when the design was kept with a later one', async () => {
    const pc = device(false), w = await open(pc);
    change(w);
    await done(as(w, () => w.code.app.storage.saveNow(doc(w))));
    // My designs has no room for it, and another design takes its place in the snapshot.
    pc.full = true;
    as(w, () => { w.code.tabs.roomForDesign(); w.code.tabs.loadEmpty(); });
    await pass(200);
    pc.full = false;
    change(w);
    const next = on(w);
    await pass(1500);
    const key = as(w, () => w.code.tabs.useTabs.getState().tabs.find((t) => t.key !== w.code.tabs.useTabs.getState().active)!.key);
    await done(as(w, () => w.code.tabs.showTab(key)));
    resize(w);
    const last = on(w);
    await pass(6000);
    await leave(w, false);
    await settle(pc);
    expect((await inMyDesigns(pc)).sort()).toEqual([last, next].sort());
  });
});

describe('a copied browser tab', () => {
  /** A design stored everywhere in an open window, and a copy of that window. */
  const two = async (): Promise<{ pc: Device; w: Win; copy: Win; a: State }> => {
    const pc = device(false), w = await open(pc);
    change(w);
    await pass(6000);
    const copy = await open(pc, sessionOf(w));
    expect(on(copy)).toBe(on(w));
    return { pc, w, copy, a: on(w) };
  };
  const all = async (pc: Device, ...want: State[]): Promise<void> => { await settle(pc); expect((await inMyDesigns(pc)).sort()).toEqual([...want].sort()); };
  it.each([[false, 'the original'], [false, 'the copy'], [true, 'the original'], [true, 'the copy']] as const)('never takes the place of the original (original changed too: %s; %s reloads first)', async (both, first) => {
    const { pc, w, copy, a } = await two();
    resize(copy);
    if (both) resize(w);
    await pass(1500);
    const its = on(copy), mine = on(w);
    expect(both ? mine !== a : mine === a).toBe(true);
    const order = first === 'the original' ? [w, copy] : [copy, w], now: Win[] = [];
    for (const x of order) { await leave(x, false); now.push(await open(pc, x.session)); }
    expect(now.map(on)).toEqual(order.map((x) => (x === w ? mine : its)));
    // Again, now that both were read from what is stored.
    for (const x of now) resize(x);
    await pass(1500);
    const last = now.map(on);
    for (const x of now) await leave(x, false);
    await all(pc, ...last);
  });
  it('that ends before its change is in My designs has it after the reload, and the original has its own', async () => {
    const { pc, w, copy, a } = await two();
    resize(copy);
    await done(as(copy, () => copy.code.app.storage.saveNow(doc(copy))));
    const its = on(copy);
    end(copy);
    await leave(w, false);
    const next = await open(pc, w.session), again = await open(pc, copy.session);
    expect([on(next), on(again)]).toEqual([a, its]);
    await pass(1500);
    for (const x of [next, again]) await leave(x, false);
    await all(pc, a, its);
  });
  it('that is only looked at adds nothing to My designs, and keeps what it shows when the original goes on', async () => {
    const { pc, w, copy, a } = await two();
    resize(w);
    await pass(1500);
    const mine = on(w);
    await leave(copy, false);
    const next = await open(pc, copy.session);
    expect(on(next)).toBe(a);
    for (const x of [next, w]) await leave(x, false);
    await all(pc, mine);
  });
  it('set aside for another design is still there after a reload', async () => {
    const { pc, w, copy, a } = await two();
    resize(w);
    as(copy, () => { copy.code.tabs.roomForDesign(); copy.code.tabs.loadEmpty(); });
    change(copy);
    await pass(1500);
    await leave(copy, false);
    const next = await open(pc, copy.session), { tabs, active } = as(next, () => next.code.tabs.useTabs.getState());
    await done(as(next, () => next.code.tabs.showTab(tabs.find((t) => t.key !== active)!.key)));
    expect(on(next)).toBe(a);
  });
  it.each([['closed', false], ['set aside', false], ['closed after a reload', false], ['closed', true]] as const)('does not bring back a design that was deleted since (%s, changed: %s)', async (how, changed) => {
    const { pc, w, copy } = await two(), other = await open(pc, new Box()), [card] = await as(other, () => other.code.sharing.allDesigns());
    await leave(w, false);
    await done(as(other, () => other.code.sharing.deleteDesign(card!)));
    if (changed) resize(copy);
    const its = on(copy);
    let x = copy;
    if (how === 'closed after a reload') { await leave(copy, false); x = await open(pc, copy.session); }
    if (how === 'set aside') as(x, () => { x.code.tabs.roomForDesign(); x.code.tabs.loadEmpty(); });
    else await done(as(x, () => x.code.tabs.closeTab(x.code.tabs.useTabs.getState().active)));
    await pass(6000);
    expect(await inMyDesigns(pc)).toEqual(changed ? [its] : []);
    expect(folder.all.size).toBe(changed ? 1 : 0);
  });
  it('does not bring it back either when it is deleted in the moment this tab closes', async () => {
    const { pc, w, copy } = await two(), other = await open(pc, new Box()), [card] = await as(other, () => other.code.sharing.allDesigns()), lib = copy.code.designs.designs;
    await leave(w, false);
    // Each look into My designs is followed by the deletion.
    let gone: Promise<void> | null = null;
    for (const look of ['originalGone', 'list'] as const) {
      const real = lib[look].bind(lib) as (...a: unknown[]) => Promise<unknown>;
      (lib as unknown as Record<string, unknown>)[look] = async (...a: unknown[]) => { const r = await real(...a); if (look === 'originalGone' || a.length) await (gone ??= as(other, () => other.code.sharing.deleteDesign(card!))); return r; };
    }
    await done(as(copy, () => copy.code.tabs.closeTab(copy.code.tabs.useTabs.getState().active)));
    await done(gone!);
    await pass(6000);
    expect(await inMyDesigns(pc)).toEqual([]);
  });
  it('does not keep the original from what another device did since', async () => {
    const { pc, w, copy } = await two();
    resize(copy);
    await pass(6000);
    const its = on(copy), phone = await open(device(true)), id = as(w, () => w.code.designs.openDesignId())!;
    await leave(w, false);
    await done(as(phone, () => phone.code.actions.openDesign(id)));
    resize(phone);
    await pass(6000);
    expect(on(await open(pc, w.session))).toBe(on(phone));
    await leave(copy, false);
    expect(on(await open(pc, copy.session))).toBe(its);
  });
});

describe('a start that is broken off, and a second one after it', () => {
  interface Situation { pc: Device; session: Box; /** On screen after the second start; null: one of several, and that is said. */ screen: State | null; kept: State[] }
  /** A design that is stored everywhere, in an open page. */
  const begun = async (): Promise<{ pc: Device; w: Win; a: State }> => { const pc = device(false), w = await open(pc); change(w); await pass(6000); return { pc, w, a: on(w) }; };
  const onPhone = async (): Promise<State> => {
    const phone = await open(device(true)), id = [...folder.all.keys()][0]!;
    await done(as(phone, () => phone.code.actions.openDesign(id)));
    resize(phone);
    await pass(6000);
    const s = on(phone);
    await leave(phone, false);
    return s;
  };
  /** Changed, and the page ends when only its snapshot has that. */
  const onlySnapshot = async (w: Win): Promise<State> => { resize(w); await done(as(w, () => w.code.app.storage.saveNow(doc(w)))); const s = on(w); end(w); await pass(0); return s; };
  const situations: Record<string, () => Promise<Situation>> = {
    'another device went on with it': async () => { const { pc, w } = await begun(); await leave(w, false); const b = await onPhone(); return { pc, session: w.session, screen: b, kept: [b] }; },
    'the snapshot is newer': async () => { const { pc, w } = await begun(), b = await onlySnapshot(w); return { pc, session: w.session, screen: b, kept: [b] }; },
    'both went on with it': async () => { const { pc, w } = await begun(), b = await onlySnapshot(w), c = await onPhone(); return { pc, session: w.session, screen: null, kept: [b, c] }; },
    'only the small store has the last change': async () => { const { pc, w } = await begun(); pc.full = true; resize(w); await pass(1500); const b = on(w); await leave(w, false); pc.full = false; return { pc, session: w.session, screen: b, kept: [b] }; },
    'a new window after one that was closed': async () => { const { pc, w } = await begun(); resize(w); const b = on(w); await leave(w, false); return { pc, session: new Box(), screen: b, kept: [b] }; },
    'the snapshot is gone': async () => { const { pc, w, a } = await begun(); as(w, () => w.code.tabs.leaveTabs()); await as(w, () => w.code.app.storage.clearAutosave()); end(w); return { pc, session: w.session, screen: a, kept: [a] }; },
  };
  // CUTS=all: at every moment. Else every write, and the moments in turn.
  const every = process.env.CUTS === 'all' ? 1 : 12;
  it.each(Object.keys(situations))('%s', async (name) => {
    const s = await situations[name]!(), shared = structuredClone([...folder.all]), now = Date.now();
    const one = async (cut: { moments: number } | { writes: number }, crash: boolean): Promise<boolean> => {
      const pc = await copyOf(s.pc), session = new Box(), at = `${crash ? 'crash' : 'closed'} at ${JSON.stringify(cut)}`;
      for (const [k, v] of s.session.m) session.m.set(k, v);
      folder = new Folder();
      for (const [k, v] of shared) folder.all.set(k, structuredClone(v));
      vi.clearAllTimers();
      vi.setSystemTime(now);
      const whole = await partly(pc, session, cut, crash), w = await open(pc, session);
      if (as(w, () => w.code.app.useApp.getState().recovery)) await done(as(w, () => w.code.actions.recover(true)));
      if (s.screen === null) expect(s.kept, at).toContain(on(w)); else expect(on(w), at).toBe(s.screen);
      await pass(6000);
      await leave(w, false);
      await settle(pc);
      expect((await inMyDesigns(pc)).sort(), at).toEqual([...s.kept].sort());
      expect([...folder.all.values()].map((d) => state(parseProject(d.design))).sort(), at).toEqual([...s.kept].sort());
      return whole;
    };
    let writes = 0;
    while (!(await one({ writes }, true))) writes++;
    expect(writes).toBeGreaterThan(0);
    for (const crash of [true, false]) for (let moments = crash ? 1 : 5; !(await one({ moments }, crash)); moments += every);
  }, 600_000);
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

/** What the person made and still has a right to, over all windows, and what was said to be lost. */
function accounts(devices: Device[], wins: Win[], fail: (what: string) => never) {
  /** What was on screen and nobody went on from, deleted or was told to be unsaved. */
  const needed = new Set<State>();
  /** Gone on from, undone or deleted by hand. Another window can still show it; it only counts again when somebody makes it again. */
  const given = new Set<State>();
  /** Which states a state was made from, by a change or by Undo. */
  const from = new Map<State, Set<State>>();
  /** Lost, but the person was told of just that. What it was made from may then still be there. */
  const excused = new Set<State>();
  /** Shown by a copied tab (by session): set aside there it is a design of its own, whatever the original did since. Once for each such tab. */
  const copied = new Map<State, Set<Box>>();
  /** Made again by Undo in these windows: another window that goes on from it does not take it from them. */
  const remade = new Map<State, Set<Box>>();
  /** Gone on from in one window, while another that made it again still showed it. That ends when the person closes the other one with nothing new in it. */
  const goneOn = new Set<State>();
  const close = async (w: Win, how: 'closed' | 'dropped'): Promise<void> => {
    const had = inTabs(w);
    await gone(w, how);
    for (const s of had) if (goneOn.has(s) && !wins.some((x) => remade.get(s)?.has(x.session) && inTabs(x).includes(s))) { goneOn.delete(s); needed.delete(s); given.add(s); }
  };
  const add = (m: Map<State, Set<Box>>, s: State, w: Win): void => void m.set(s, (m.get(s) ?? new Set<Box>()).add(w.session));
  /** On screen when its page ended, in no snapshot, and that page had said so; with the places that had an earlier one just like it. Stored anywhere since, it counts again. */
  const unsaved = new Map<State, Set<string>>();
  const spared = (s: State): void => { if (excused.has(s)) return; excused.add(s); from.get(s)?.forEach(spared); };
  const excuse = (s: State): void => { needed.delete(s); given.add(s); spared(s); };
  const look = (w: Win): void => { const s = on(w); w.seen.set(as(w, () => w.code.tabs.useTabs.getState().active), s); if (s && !given.has(s)) needed.add(s); };
  /** The person does something to the design on screen. */
  const work = (w: Win, f: () => void): void => {
    const a = on(w), theirs = ofTheOther(w) === a;
    f();
    const b = on(w);
    if (a === b) return;
    // The original still has it: what a copy of its tab does gives nothing up. Not when the original went on and this tab made it again by Undo.
    if (theirs && !remade.get(a)?.has(w.session)) add(copied, a, w);
    else if (a) {
      const by = remade.get(a);
      by?.delete(w.session);
      // Still wanted where it was made again and is open.
      if (wins.some((x) => x !== w && by?.has(x.session) && inTabs(x).includes(a))) goneOn.add(a); else { needed.delete(a); given.add(a); }
    }
    // Back at a state from before by Undo: it counts again until this window goes on from it.
    if (b) { if (given.delete(b) || remade.has(b)) add(remade, b, w); if (a) from.set(b, (from.get(b) ?? new Set()).add(a)); } else if (a) spared(a); // an emptied design stays in My designs
    look(w);
  };
  const places = async (): Promise<[string, State][]> => [...(await Promise.all(devices.map(placesOf))).flat(), ...[...folder.all.values()].map((d): [string, State] => [`${d.card.id} ${d.card.version}`, state(parseProject(d.design))])];
  const inStores = async (): Promise<State[]> => (await places()).map(([, s]) => s);
  /** Which warned states count again, and which are gone as the person was told. */
  const settleUnsaved = async (): Promise<void> => {
    const now = await places(), open = wins.flatMap(inTabs);
    // Stored since: what was said of it before counts no more.
    for (const t of told.values()) for (const s of [...t]) if (now.some(([, x]) => x === s)) t.delete(s);
    for (const [s, had] of [...unsaved]) if (now.some(([at, x]) => x === s && !had.has(at))) unsaved.delete(s); else if (needed.has(s) && !open.includes(s) && !now.some(([, x]) => x === s)) excuse(s);
  };
  const inTabs = (w: Win): State[] => as(w, () => w.code.tabs.openProjects()).map(state);
  const warnedNow = (w: Win): boolean => w.warned > 0 || as(w, () => w.code.app.useApp.getState().toasts).some((t) => UNSAVED.test(t.text));
  /** What a window has in no store yet: on screen, or set aside. */
  const pending = (w: Win): State[] => as(w, () => [...(w.code.app.storage.unsaved ? [w.code.app.docStore.project] : []), ...w.code.tabs.unkept().map((u) => u.project)]).map(state);
  /** Changes a window warned about just now, or still does: those that are only on its screen. */
  const warnings = async (w: Win): Promise<State[]> => {
    const open = warnedNow(w);
    w.warned = 0;
    const all = new Set(await inStores());
    // Only the very states whose writing failed: a warning says nothing about one that still waits for its turn.
    return (open ? pending(w).filter((s) => w.failed.has(s)) : []).filter((s) => s && !all.has(s));
  };
  const told = new Map<Win, Set<State>>();
  const note = async (w: Win): Promise<void> => { const t = told.get(w) ?? new Set<State>(); for (const s of await warnings(w)) t.add(s); told.set(w, t); };
  const check = async (what: string): Promise<void> => { await settleUnsaved(); const all = new Set([...wins.flatMap(inTabs), ...(await inStores())]), lost = [...needed].find((n) => !all.has(n)); if (lost) fail(`${what}: ${lost} is gone`); };
  /** The page is gone. What was only in it is given up when the person was told of it. */
  const gone = async (w: Win, how: 'closed' | 'dropped' | 'crash'): Promise<boolean> => {
    const last = on(w), open = pending(w);
    // Of just this state: it is in no snapshot.
    let warned = warnedNow(w) && w.failed.has(last) && open.includes(last);
    await note(w);
    if (how === 'crash') { end(w); await pass(0); } else if (await leave(w, how === 'dropped')) { for (const s of open) told.get(w)!.add(s); warned ||= open.includes(last); }
    // Its last change is in no store of its own, though another entry may have the same state now: then what it was made from is still there.
    if (warned) { unsaved.set(last, new Set((await places()).filter(([, s]) => s === last).map(([at]) => at))); from.get(last)?.forEach(spared); }
    wins.splice(wins.indexOf(w), 1);
    const all = new Set([...wins.flatMap(inTabs), ...(await inStores())]);
    for (const s of told.get(w)!) if (!all.has(s)) excuse(s);
    return warned;
  };
  return { add, needed, excused, copied, remade, spared, excuse, look, work, note, check, gone, close, settleUnsaved };
}

describe('the rules of the random orders', () => {
  const failing = (what: string): never => { throw Error(what); };
  /** Takes a state out of every store, as a fault of the app would. */
  const lose = async (of: Device, s: State): Promise<void> => {
    const is = (text: string): boolean => state(parseProject(text)) === s;
    await as({ device: of, session: new Box(), dead: false }, async () => {
      const { openDB } = await import('idb');
      for (const [name, store, field] of [['web-cad', 'autosave', 'data'], ['web-cad-designs', 'data', 'text']] as const) {
        const db = await openDB(name);
        for (const r of await db.getAll(store) as Record<string, string>[]) if (is(r[field]!)) await db.delete(store, (r.key ?? r.id)!);
        db.close();
      }
    });
    for (const [k, v] of of.box.m) if (k.startsWith('web-cad:last:') && is((JSON.parse(v) as { data: string }).data)) of.box.m.delete(k);
    for (const [k, v] of folder.all) if (is(v.design)) folder.all.delete(k);
  };
  it('a warning about one design does not excuse another that was not written yet', async () => {
    const pc = device(false), w = await open(pc), wins = [w], { work, note, gone, check } = accounts([pc], wins, failing);
    pc.full = pc.boxFull = true;
    work(w, () => change(w));
    await pass(1500);
    await note(w);
    as(w, () => { w.code.tabs.roomForDesign(); w.code.tabs.loadEmpty(); });
    await pass(100);
    pc.full = pc.boxFull = false;
    work(w, () => change(w));
    const next = on(w);
    expect(as(w, () => w.code.app.useApp.getState().toasts).some((t) => UNSAVED.test(t.text))).toBe(true);
    await note(w);
    await gone(w, 'crash');
    await expect(check('a crash')).rejects.toThrow(`${next} is gone`);
  });
  it('a state that two windows went back to by Undo still counts when one of them goes on', async () => {
    const pc = device(false), w = await open(pc), wins = [w], { look, work, gone, check } = accounts([pc], wins, failing);
    work(w, () => change(w));
    await pass(1500);
    const first = on(w), id = as(w, () => w.code.designs.openDesignId())!, other = await open(pc, new Box());
    wins.push(other);
    await done(as(other, () => other.code.actions.openDesign(id)));
    look(other);
    for (const x of wins) work(x, () => resize(x));
    for (const x of wins) work(x, () => as(x, () => void x.code.app.docStore.undo()));
    expect(wins.map(on)).toEqual([first, first]);
    work(w, () => resize(w));
    await pass(1500);
    await check('one went on');
    await gone(other, 'crash');
    await lose(pc, first);
    await expect(check('a crash')).rejects.toThrow(`${first} is gone`);
  });
});

describe('a page that is hidden and then thrown away without another word', () => {
  for (const room of ['with room', 'with a full database'] as const) it(`has the change of a moment before, ${room}`, async () => {
    const phone = device(true);
    let w = await open(phone);
    change(w);
    await pass(1500);
    phone.full = room !== 'with room';
    resize(w);
    await pass(200); // the autosave has not come yet
    const last = on(w);
    as(w, () => w.code.start.hidePage());
    end(w);
    phone.full = false;
    w = await open(phone, w.session);
    expect(on(w)).toBe(last);
    await pass(8000);
    expect(await stored(phone)).toContain(last);
    expect([...phone.box.m.keys()].filter((k) => k.startsWith('web-cad:last:'))).toEqual([]);
  });
  it('is stored with what a store of its own still wrote into the design', async () => {
    const phone = device(true);
    let w = await open(phone);
    const { flushes } = await as(w, () => import('./outstanding'));
    flushes.push(() => { throw Error('one that fails does not stop the others'); }, () => change(w));
    const says = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    as(w, () => w.code.start.hidePage());
    const last = on(w);
    expect(last).not.toBe('');
    expect(says).toHaveBeenCalledTimes(1);
    says.mockRestore();
    end(w);
    w = await open(phone, w.session);
    expect(on(w)).toBe(last);
  });
});

describe('any order of steps', () => {
  // Every page loads the whole app and is not freed until the end: about 20 MB for an order. FIRST_ORDER and ORDERS try others.
  const FIRST = Number(process.env.FIRST_ORDER ?? 0), ORDERS = Number(process.env.ORDERS ?? 60), STEPS = 16;
  it.each(Array.from({ length: 10 }, (_, k) => k))('every state that was on screen can be opened as it was, was given up by hand, or the person was told of it (%i)', async (part) => {
    for (let order = FIRST + part * (ORDERS / 10); order < FIRST + (part + 1) * (ORDERS / 10); order++) {
      const roll = dice(order + 1), log: string[] = [], pc = device(false), phone = device(true), devices = [pc, phone];
      folder = new Folder();
      vi.clearAllTimers(); // those of the pages of the order before
      vi.setSystemTime(new Date('2026-12-27T12:00:00Z'));
      const wins: Win[] = [await open(pc)];
      const fail = (what: string): never => { throw new Error(`Order ${order}: ${what}\n${log.join(', ')}`); };
      const { add, needed, excused, copied, remade, spared, excuse, look, work, note, check, gone, close, settleUnsaved } = accounts(devices, wins, fail);
      const alter = (w: Win): void => work(w, () => { if (on(w) && roll(2)) resize(w, roll(5)); else change(w); });
      /** Starts that do not come to an end. */
      const broken = async (d: Device, session: Box): Promise<void> => {
        for (let k = roll(3); k > 0; k--) { const cut = roll(2) ? { moments: roll(150) } : { writes: roll(8) }, crash = roll(2) === 0; log.push(`start broken off ${JSON.stringify(cut)}${crash ? ' by a crash' : ''}`); await partly(d, session, cut, crash); }
      };
      const start = async (d: Device, session = new Box()): Promise<Win> => { await broken(d, session); const w = await open(d, session); wins.push(w); look(w); const theirs = ofTheOther(w); if (theirs) add(copied, theirs, w); if (w.said.some((t) => t.includes('An earlier copy of it was kept too'))) spared(on(w)); return w; };
      const again = async (w: Win, how: 'closed' | 'dropped' | 'crash'): Promise<void> => {
        const was = on(w);
        const warned = await gone(w, how);
        const x = await start(w.device, w.session);
        if (on(x) !== was && needed.has(was) && !warned && !x.said.length && !as(x, () => x.code.app.useApp.getState().recovery)) fail(`after a reload ${was} is not on screen but ${on(x)}, and nothing was said`);
      };
      for (let i = 0; i < STEPS; i++) {
        if (!wins.length) { log.push('open'); await start(devices[roll(2)]!); }
        const w = wins[roll(wins.length)]!, n = `${w.device.phone ? 'phone' : 'pc'}${wins.indexOf(w)}`, d = w.device, others = wins.filter((x) => x !== w);
        const { tabs, active } = as(w, () => w.code.tabs.useTabs.getState()), cards = await as(w, () => w.code.designs.designs.list());
        const steps: [string, () => Promise<unknown> | void][] = [
          ['change', () => alter(w)], ['change', () => alter(w)], ['change', () => alter(w)], ['change and wait', async () => { alter(w); await pass(1500); }], ['wait', () => pass(1500)], ['wait long', () => pass(8000)],
          ['clock back', () => void vi.setSystemTime(Date.now() - 3_600_000 * (1 + roll(48)))], ['clock on', () => void vi.setSystemTime(Date.now() + 3_600_000 * (1 + roll(48)))],
          [d.full ? 'storage free' : 'storage full', () => { d.full = !d.full; d.boxFull = d.full && roll(3) === 0; }],
          ['connection', () => { d.net = (['on', 'slow', 'off'] as const)[roll(3)]!; }],
          ['new tab', () => as(w, () => { w.code.tabs.roomForDesign(); w.code.tabs.loadEmpty(); })],
          ['undo', () => work(w, () => as(w, () => void w.code.app.docStore.undo()))],
          ['reload', () => again(w, roll(2) ? 'closed' : 'dropped')], ['reload', () => again(w, roll(2) ? 'closed' : 'dropped')],
          ['wait and crash', async () => { await pass(1500); await again(w, 'crash'); }],
          ['close', () => close(w, roll(2) ? 'closed' : 'dropped')],
          ['hide', () => as(w, () => w.code.start.hidePage())],
        ];
        // A phone throws a hidden page away without another word. With no room anywhere it cannot be told in time.
        if (!d.boxFull) steps.push(['hide and be thrown away', async () => { alter(w); as(w, () => w.code.start.hidePage()); if (roll(2)) await pass(0); await again(w, 'crash'); }]);
        if (tabs.length > 1) steps.push(['other tab', async () => {
          const key = tabs.find((t) => t.key !== active)!.key, was = w.seen.get(key);
          await done(as(w, () => w.code.tabs.showTab(key)));
          if (as(w, () => w.code.tabs.useTabs.getState().active) === key && was !== undefined && on(w) !== was && needed.has(was) && !w.said.length) fail(`the other tab has ${on(w)} and not ${was}`);
        }]);
        if (others.length < 2) steps.push(['open', () => start(devices[roll(2)]!)], ['copy the browser tab', () => start(d, sessionOf(w))]);
        if (cards.length) {
          const c = cards[roll(cards.length)]!;
          steps.push(['open from My designs', () => done(as(w, () => w.code.actions.openDesign(c.id)))], ['delete', async () => {
            const it = state((await as(w, () => w.code.designs.designs.open(c.id)))!.project);
            // No room to note it and no connection: said, and not deleted.
            try { await done(as(w, () => w.code.sharing.deleteDesign(c))); } catch (e) { if (d.boxFull && String(e).includes('no room to note')) return; throw e; }
            excuse(it);
          }]);
        }
        if (as(w, () => w.code.app.useApp.getState().recovery)) steps.push(['bring back', () => done(as(w, () => w.code.actions.recover(true)))]);
        const [name, step] = steps[roll(steps.length)]!;
        log.push(`${name} ${n}`);
        try { await step(); } catch (e) { fail(e instanceof Error ? e.stack ?? e.message : String(e)); }
        await pass(0);
        if (wins.includes(w)) look(w);
        for (const x of wins) await note(x);
        await check(name);
      }
      for (const x of devices) { x.full = x.boxFull = false; x.net = 'on'; }
      for (const w of [...wins]) await close(w, 'closed');
      await check('all closed');
      for (const x of [...devices, pc]) await settle(x);
      await settleUnsaved();
      const kept = await Promise.all(devices.map(inMyDesigns)), all = new Set(kept.flat()), lost = [...needed].find((x) => !all.has(x));
      if (lost) fail(`at the end ${lost} is not in My designs`);
      for (const k of kept) {
        const own = (s: State): boolean => needed.has(s) || excused.has(s) || !!remade.get(s)?.size, copies = (s: State): number => copied.get(s)?.size ?? 0;
        const twice = k.find((s) => k.filter((x) => x === s).length > Math.max(1, Number(own(s)) + copies(s))), old = k.find((s) => !own(s) && !copies(s));
        if (twice) fail(`at the end ${twice} is twice in My designs`);
        if (old) fail(`at the end ${old} is in My designs, though somebody went on from it`);
      }
    }
  }, 600_000);
});
