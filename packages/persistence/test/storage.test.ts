/**
 * Autosave and recovery (Phase 1 review rounds 1 and 2), on an in-memory IndexedDB. Every case
 * runs twice: with Web Locks (Node 26 implements them, like the browser) and with the heartbeat
 * fallback used where Web Locks are missing.
 */
import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { commands, createProject, DocumentStore, type ProfileRegion, type Project, CURRENT_SCHEMA_VERSION } from '@charm-studio/document';
import { hasMore, ProjectStorage, stepOf } from '../src/index';

class MemStorage {
  private m = new Map<string, string>();
  get length() {
    return this.m.size;
  }
  key(i: number) {
    return [...this.m.keys()][i] ?? null;
  }
  getItem(k: string) {
    return this.m.has(k) ? this.m.get(k)! : null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
}

let db = 0;
const dbName = () => `web-cad-test-${++db}`;

function projectWithBox(width: number): Project {
  const s = new DocumentStore(createProject(`W${width}`));
  commands.addPrimitive(s, 'box', { params: { width, depth: 5, height: 5 } });
  return s.project;
}
const width = (p: Project) => (Object.values(p.nodes)[0] as unknown as { params: { width: number } }).params.width;

for (const mode of ['web locks', 'heartbeat'] as const) {
  describe(`autosave and recovery (${mode})`, () => {
    const all: ProjectStorage[] = [];
    const open = (sessionId: string, name: string) => {
      const s = new ProjectStorage({ sessionId, dbName: name });
      all.push(s);
      return s;
    };
    /** The tab goes away without a clean shutdown. */
    const crash = (s: ProjectStorage) => {
      s.dispose();
      localStorage.setItem(`web-cad:heartbeat:${s.sessionId}`, '0');
    };

    beforeEach(() => {
      vi.stubGlobal('localStorage', new MemStorage());
      vi.stubGlobal('sessionStorage', new MemStorage());
      if (mode === 'heartbeat') vi.stubGlobal('navigator', {});
    });
    afterEach(() => {
      for (const s of all.splice(0)) s.dispose();
      vi.unstubAllGlobals();
    });

    it('each session writes its own record; one never overwrites another', async () => {
      const name = dbName();
      const a = open('A', name);
      const b = open('B', name);
      await a.beginSession();
      await b.beginSession();
      await a.saveNow(projectWithBox(11));
      await b.saveNow(projectWithBox(22));
      expect(width((await a.loadAutosave())!.project)).toBe(11);
      expect(width((await b.loadAutosave())!.project)).toBe(22);
    });

    // Regression (review 2026-12-11): New Project left the previous design's autosave scheduled.
    it('clearAutosave drops a scheduled autosave and the snapshot: the old design is not recovered', async () => {
      const name = dbName();
      const a = open('A', name);
      await a.beginSession();
      await a.saveNow(projectWithBox(33));
      a.scheduleAutosave(projectWithBox(34), 20);
      await a.clearAutosave();
      await new Promise((r) => setTimeout(r, 60)); // past the debounce
      expect(await a.loadAutosave()).toBeNull();
    });

    it('cancelAutosave keeps the last snapshot but drops the scheduled one', async () => {
      const name = dbName();
      const a = open('A', name);
      await a.beginSession();
      await a.saveNow(projectWithBox(35));
      a.scheduleAutosave(projectWithBox(36), 20);
      a.cancelAutosave();
      await new Promise((r) => setTimeout(r, 60));
      expect(width((await a.loadAutosave())!.project)).toBe(35);
    });

    it('a session is offered for recovery only after its tab is gone', async () => {
      const name = dbName();
      const c = open('C', name);
      await c.beginSession();
      await c.saveNow(projectWithBox(33));
      expect(await open('D', name).beginSession()).toBeNull(); // C is still open
      crash(c);
      const rec = await open('E', name).beginSession();
      expect(rec?.sessionId).toBe('C');
      expect(width(rec!.project)).toBe(33);
    });

    it('a live session cannot be discarded or adopted by another tab', async () => {
      const name = dbName();
      const live = open('L', name);
      await live.beginSession();
      const at = (await live.saveNow(projectWithBox(44)))!;
      const other = open('O', name);
      await other.beginSession();
      expect(await other.discard((await live.loadAutosave())!)).toBe(false);
      expect(await other.adopt({ sessionId: 'L', savedAt: at, name: 'x', project: projectWithBox(44) })).toBe(false);
      expect(width((await live.loadAutosave())!.project)).toBe(44);
    });

    it('adoption copies the snapshot into this tab and removes the source in one step (round 2)', async () => {
      const name = dbName();
      const dead = open('X', name);
      await dead.beginSession();
      const at = (await dead.saveNow(projectWithBox(55)))!;
      crash(dead);
      const me = open('Y', name);
      const rec = (await me.beginSession())!;
      expect(rec.savedAt).toBe(at);
      expect(await me.adopt(rec)).toBe(true);
      // This tab owns a durable copy before any autosave of its own has run.
      expect(width((await me.loadAutosave())!.project)).toBe(55);
      expect(await open('Z', name).beginSession()).toBeNull(); // the source is not offered again
    });

    it('recovers and adopts a current-schema V7.1 matched set with custom dimensions', async () => {
      const store = new DocumentStore(createProject('Custom matched set'));
      const outline: ProfileRegion = { outer: [[-22, -17], [22, -17], [22, 17], [-22, 17]], holes: [] };
      const { stampId, cutterId, handleId } = commands.addCookieSet(store, {
        name: 'Rectangle',
        artwork: { detail: [outline], silhouette: [outline], source: null },
        stampSettings: { backingMm: 4.7 },
        cutterSettings: { heightMm: 19.3, clearanceMm: 1.37 },
      });
      const name = dbName();
      const source = open('matched-set-source', name);
      await source.beginSession();
      expect(await source.saveNow(store.project)).toBeTruthy();
      crash(source);

      const destination = open('matched-set-destination', name);
      const recovery = await destination.beginSession();
      expect(recovery?.project).toEqual(store.project);
      if (!recovery || !cutterId || !handleId) throw new Error('Expected a complete recovered matched set');
      expect(recovery.project.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
      expect(recovery.project.nodes[stampId]).toMatchObject({ settings: { backingMm: 4.7, standard: 'V7.1' } });
      expect(recovery.project.nodes[cutterId]).toMatchObject({ stampId, settings: { heightMm: 19.3, clearanceMm: 1.37 } });
      expect(recovery.project.nodes[handleId]).toMatchObject({ settings: { standard: 'V7.1' } });
      expect(await destination.adopt(recovery)).toBe(true);
      expect((await destination.loadAutosave())?.project).toEqual(store.project);
    });

    it('adoption and discard keep the source if it changed after it was read (round 2)', async () => {
      const name = dbName();
      const dead = open('P', name);
      await dead.beginSession();
      await dead.saveNow(projectWithBox(66));
      crash(dead);
      const me = open('Q', name);
      const rec = (await me.beginSession())!;
      await new Promise((r) => setTimeout(r, 5));
      await dead.saveNow(projectWithBox(67)); // a newer version of the record appears
      expect(await me.adopt(rec)).toBe(false);
      expect(await me.discard(rec)).toBe(false);
      expect(width((await open('R', name).beginSession())!.project)).toBe(67);
    });

    it('a clean shutdown is reopened by the next tab, not offered as a crash', async () => {
      const name = dbName();
      const a = open('S1', name);
      await a.beginSession();
      a.endSession(projectWithBox(77));
      a.dispose();
      await vi.waitFor(async () => {
        const b = new ProjectStorage({ sessionId: `probe-${Math.random()}`, dbName: name });
        all.push(b);
        expect(width((await b.loadAutosave())!.project)).toBe(77);
      });
      const b = open('S2', name);
      expect(await b.beginSession()).toBeNull();
      expect(width((await b.loadAutosave())!.project)).toBe(77);
    });
  });
}

describe('the last change before a page closes', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', new MemStorage());
    vi.stubGlobal('sessionStorage', new MemStorage());
  });
  afterEach(() => vi.unstubAllGlobals());
  /** The lock of a page that ended is free a moment later. Before that, a second page with its session is a copied tab. */
  const released = (): Promise<void> => new Promise((done) => { setTimeout(done, 20); });
  /** Close with a change that is in no snapshot yet, and lose the database write, as browsers may. */
  const closeLosingTheWrite = async (name: string, sid: string, saved: number, last: number) => {
    const s = new ProjectStorage({ sessionId: sid, dbName: name });
    await s.beginSession();
    await s.saveNow(projectWithBox(saved));
    s.scheduleAutosave(projectWithBox(last), 60_000);
    Object.assign(s, { ready: null, saveNow: async () => null });
    s.endSession(projectWithBox(last));
    s.dispose();
  };

  it('comes back after a reload, with its place in My designs', async () => {
    const name = dbName();
    const link = { id: 'd', version: 'v' };
    const s = new ProjectStorage({ sessionId: 'L', dbName: name });
    await s.beginSession();
    const p = projectWithBox(10);
    await s.saveNow(p);
    await s.setKept(link, p.id);
    s.dispose();
    await released();
    const again = new ProjectStorage({ sessionId: 'L', dbName: name });
    expect((await again.loadAutosave())!.kept).toEqual(link);
    again.dispose();
    await released();
    await closeLosingTheWrite(name, 'L', 10, 20);
    await released();
    const back = new ProjectStorage({ sessionId: 'L', dbName: name });
    expect(width((await back.loadAutosave())!.project)).toBe(20);
    expect(localStorage.getItem('web-cad:last:L')).toBeNull();
    back.dispose();
  });

  it('is one design, not two, when both writes of the closing page arrived, also from before there were steps', async () => {
    for (const steps of [true, false]) {
      const name = dbName(), s = new ProjectStorage({ sessionId: 'B', dbName: name }), p = projectWithBox(30), link = { id: 'd', version: 'v' };
      await s.beginSession();
      await s.saveNow(p);
      const db = await openDB(name), { step, tick, ...plain } = await db.get('autosave', 'B') as Record<string, unknown>, r = steps ? { ...plain, step, tick } : plain;
      await db.put('autosave', { ...r, kept: link });
      db.close();
      s.dispose();
      await new Promise((r) => setTimeout(r, 20)); // its lock is free
      localStorage.setItem('web-cad:last:B', JSON.stringify({ ...r, savedAt: new Date(Date.now() + 5).toISOString(), clean: true }));
      const back = new ProjectStorage({ sessionId: 'B', dbName: name });
      expect(await back.beginSession()).toBeNull();
      expect((await back.loadAutosave())!.kept).toEqual(link);
      expect(localStorage.getItem('web-cad:last:B')).toBeNull();
      back.dispose();
      const after = await openDB(name);
      expect(await after.count('autosave')).toBe(1);
      after.close();
    }
  });

  it('comes back when its snapshot was still being written', async () => {
    const name = dbName(), s = new ProjectStorage({ sessionId: 'W', dbName: name });
    await s.beginSession();
    // The write that is on its way never arrives, nor does the last one.
    Object.assign(s, { dbp: new Promise(() => undefined), ready: null });
    void s.saveNow(projectWithBox(40));
    s.endSession(projectWithBox(40));
    s.dispose();
    const back = new ProjectStorage({ sessionId: 'W', dbName: name });
    expect(width((await back.loadAutosave())!.project)).toBe(40);
    back.dispose();
  });

  it('comes back after a reload while the page of before is still closing', async () => {
    const name = dbName(), s = new ProjectStorage({ sessionId: 'R', dbName: name });
    await s.beginSession();
    await s.saveNow(projectWithBox(50));
    const type = vi.spyOn(performance, 'getEntriesByType').mockReturnValue([{ type: 'reload' }] as unknown as PerformanceEntryList);
    const back = new ProjectStorage({ sessionId: 'R', dbName: name }), started = back.loadAutosave();
    setTimeout(() => s.dispose(), 200);
    expect(width((await started)!.project)).toBe(50);
    expect(back.sessionId).toBe('R');
    type.mockRestore();
    back.dispose();
  });

  it('is not brought back over something newer, nor after New project', async () => {
    const name = dbName();
    await closeLosingTheWrite(name, 'M', 10, 20);
    await new Promise((r) => setTimeout(r, 5));
    const newer = new ProjectStorage({ sessionId: 'M', dbName: name });
    await newer.saveNow(projectWithBox(30));
    expect(width((await newer.loadAutosave())!.project)).toBe(30);
    await newer.clearAutosave();
    newer.dispose();
    expect(await new ProjectStorage({ sessionId: 'M', dbName: name }).loadAutosave()).toBeNull();
  });
});

describe('a page that closes is told so and is hidden, in either order', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', new MemStorage());
    vi.stubGlobal('sessionStorage', new MemStorage());
  });
  afterEach(() => vi.unstubAllGlobals());
  /** Changed after the last save, then closed in this order. `dropped`: the browser throws away what a closing page writes to the database. */
  async function closed(order: 'closes, hidden' | 'hidden, closes' | 'hidden, closes while it is written', dropped: boolean) {
    const name = dbName(), d = new DocumentStore(createProject('A')), s = new ProjectStorage({ sessionId: 'one', dbName: name });
    commands.addPrimitive(d, 'box', { params: { width: 10, depth: 5, height: 5 } });
    await s.beginSession();
    await s.saveNow(d.project);
    commands.addPrimitive(d, 'box', { params: { width: 20, depth: 5, height: 5 } });
    s.scheduleAutosave(d.project, 60_000);
    if (dropped) Object.assign(s, { ready: null, saveNow: () => Promise.resolve(null) });
    if (order === 'closes, hidden') { s.endSession(d.project); s.flush(); } else {
      s.flush();
      if (order === 'hidden, closes while it is written') await Promise.resolve();
      s.endSession(d.project);
    }
    if (!dropped) await new Promise((r) => setTimeout(r, 60));
    s.dispose();
    await new Promise((r) => setTimeout(r, 30));
    return { name, id: d.project.id };
  }
  for (const dropped of [true, false]) for (const order of ['closes, hidden', 'hidden, closes', 'hidden, closes while it is written'] as const) it(`${order}${dropped ? ', the database is cut off' : ''}: the next window opens the last change and speaks of no crash`, async () => {
    const { name, id } = await closed(order, dropped), next = new ProjectStorage({ sessionId: 'two', dbName: name });
    expect(await next.beginSession()).toBeNull();
    const back = await next.loadAutosave();
    expect(back?.project.id).toBe(id);
    expect(Object.keys(back!.project.nodes)).toHaveLength(2);
    next.dispose();
  });
  it('a page that comes back is a page like any other: hidden, it stores what waits, and thrown away it is a crash', async () => {
    const name = dbName(), s = new ProjectStorage({ sessionId: 'one', dbName: name }), was = projectWithBox(10), now = projectWithBox(20);
    await s.beginSession();
    await s.saveNow(was);
    s.endSession(was);
    s.flush();
    await new Promise((r) => setTimeout(r, 20));
    await s.resume();
    s.scheduleAutosave(now, 60_000);
    s.flush();
    await new Promise((r) => setTimeout(r, 60));
    s.dispose();
    await new Promise((r) => setTimeout(r, 30));
    const next = new ProjectStorage({ sessionId: 'two', dbName: name });
    expect(width((await next.beginSession())!.project)).toBe(20);
    next.dispose();
  });
});

describe('duplicated tab (round 2, critical)', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', new MemStorage());
    vi.stubGlobal('sessionStorage', new MemStorage());
  });
  afterEach(() => vi.unstubAllGlobals());

  it('a second page with the same session id gets its own session, seeded from the original', async () => {
    const name = dbName();
    const original = new ProjectStorage({ sessionId: 'T', dbName: name });
    await original.beginSession();
    await original.saveNow(projectWithBox(88));
    const duplicate = new ProjectStorage({ sessionId: 'T', dbName: name }); // inherited sessionStorage
    await duplicate.beginSession();
    expect(duplicate.sessionId).not.toBe('T');
    const copy = (await duplicate.loadAutosave())!;
    expect(width(copy.project)).toBe(88); // starts as a copy
    // All of it is with the original, and its entry is not that of the original.
    expect(copy.kept).toMatchObject({ copy: true, version: '' });
    expect(hasMore(copy)).toBe('no');
    await duplicate.saveNow(projectWithBox(99));
    expect(width((await original.loadAutosave())!.project)).toBe(88); // the original is untouched
    duplicate.endSession(projectWithBox(99));
    // Closing the duplicate never marks or removes the original's record.
    expect(await new ProjectStorage({ sessionId: 'U', dbName: name }).discard('T')).toBe(false);
    original.dispose();
    duplicate.dispose();
  });
});

describe('one exact record, whatever else its window left', () => {
  const put = IDBObjectStore.prototype.put, all: ProjectStorage[] = [];
  const open = (sessionId: string, name: string, results?: { clear(): Promise<void> }): ProjectStorage => { const s = new ProjectStorage({ sessionId, dbName: name, ...(results && { results }) }); all.push(s); return s; };
  /** So many writes to the database find no room. */
  const noRoom = (times: number): void => {
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...a: Parameters<typeof put>) { if (times-- > 0) throw new DOMException('no room', 'QuotaExceededError'); return put.apply(this, a); };
  };
  beforeEach(() => { vi.stubGlobal('localStorage', new MemStorage()); vi.stubGlobal('sessionStorage', new MemStorage()); });
  afterEach(() => { IDBObjectStore.prototype.put = put; for (const s of all.splice(0)) s.dispose(); vi.unstubAllGlobals(); vi.useRealTimers(); });
  /** A window that left A in the database and B, for which there was no room, in the small store. */
  const twoOf = async (name: string, clean: boolean): Promise<[Project, Project]> => {
    const w = open('W', name), a = projectWithBox(11), b = projectWithBox(22);
    await w.beginSession();
    await w.saveNow(a, clean);
    await new Promise((r) => setTimeout(r, 5)); // so that B is the later one
    noRoom(Infinity);
    await w.saveNow(b);
    w.dispose();
    return [a, b];
  };
  it('declining one design of a window leaves the other, also when both are of the same moment', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const name = dbName(), [a] = await twoOf(name, true), me = open('ME', name), offered = (await me.beginSession())!;
    expect(width(offered.project)).toBe(22);
    expect(await me.discard(offered)).toBe(true);
    expect((await me.leftovers()).map((r) => r.project.id)).toEqual([a.id]);
  });
  it('the second of two crashed designs is still there to offer once the first is taken', async () => {
    const name = dbName(), [a, b] = await twoOf(name, false), me = open('ME', name), offered = (await me.beginSession())!;
    const other = offered.project.id === a.id ? b : a;
    expect(await me.adopt(offered)).toBe(true);
    expect((await me.leftovers()).map((r) => r.project.id)).toEqual([other.id]);
  });
  it.each(['database', 'small store'] as const)('a write that had to wait for room does not go over a later one (%s)', async (where) => {
    const name = dbName();
    let room: (() => void) | null = null;
    const s = open('W', name, { clear: () => new Promise<void>((go) => { room = go; }) }), older = projectWithBox(11), newer = { ...projectWithBox(22), id: older.id };
    await s.beginSession();
    noRoom(1);
    const late = s.saveNow(older);
    await vi.waitFor(() => expect(room).not.toBeNull());
    if (where === 'small store') expect(s.backUp(newer)).toBe(true); else await s.saveNow(newer);
    if (where === 'small store') noRoom(Infinity);
    room!();
    await late;
    s.dispose();
    await new Promise((r) => setTimeout(r, 5)); // its lock is let go
    IDBObjectStore.prototype.put = put;
    expect(width((await open('W', name).loadAutosave())!.project)).toBe(22);
  });
  it.each([true, false])('a write that had to wait stores nothing when a later state is in My designs (%s), else that later one', async (kept) => {
    const name = dbName();
    let room: (() => void) | null = null;
    const s = open('W', name, { clear: () => new Promise<void>((go) => { room = go; }) }), first = projectWithBox(11), later = { ...projectWithBox(22), id: first.id }, other = projectWithBox(33);
    await s.beginSession();
    noRoom(1);
    const late = s.saveNow(first);
    await vi.waitFor(() => expect(room).not.toBeNull());
    s.scheduleAutosave(later, 60_000);
    if (kept) await s.markKept({ id: 'D', version: '2', step: stepOf(later) }, later.id);
    s.cancelAutosave();
    await s.saveNow(other);
    room!();
    await late;
    s.dispose();
    await new Promise((r) => setTimeout(r, 5));
    const again = open('X', name);
    expect((await again.leftovers()).filter((r) => r.project.id === first.id).map((r) => width(r.project))).toEqual(kept ? [] : [22]);
    expect((await open('W', name).loadAutosave())!.project.id).toBe(other.id);
  });
  it('nor does one of a design that was left meanwhile, and it is not lost', async () => {
    const name = dbName();
    let room: (() => void) | null = null;
    const s = open('W', name, { clear: () => new Promise<void>((go) => { room = go; }) }), older = projectWithBox(11), newer = projectWithBox(22);
    await s.beginSession();
    noRoom(1);
    const late = s.saveNow(older);
    await vi.waitFor(() => expect(room).not.toBeNull());
    await s.saveNow(newer);
    room!();
    await late;
    s.dispose();
    await new Promise((r) => setTimeout(r, 5)); // its lock is let go
    const again = open('W', name);
    const back = (await again.loadAutosave())!;
    expect(back.project.id).toBe(newer.id);
    again.took(back);
    expect((await again.leftovers()).map((r) => r.project.id)).toEqual([older.id]);
  });
});
