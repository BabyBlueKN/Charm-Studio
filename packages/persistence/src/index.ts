import { openDB, type DBSchema, type IDBPDatabase, type IDBPObjectStore } from 'idb';
import { CadError, newId } from '@charm-studio/core';
import { parseProject, serializeProject, validateFilamentSlot, validatePrinterSetup, type FilamentSlot, type PrinterSetup, type Project } from '@charm-studio/document';
import type { KeptLink } from './designs';
import { isLong, projectBlob, projectNow, textIn, toStore, type Stored } from './longText';
import { isFull, withRoom, type ResultLibrary } from './results';
import { after, hasMore, stepOf, tick } from './steps';

export * from './designs';
export { longText, projectBlob, isLong, sameProject } from './longText';
export * from './models';
export * from './shapes';
export * from './results';
export * from './steps';
export * from './inventory';
export * from './runs';

/**
 * Local-first storage with one autosave record per browser tab.
 *
 * Ownership. Each tab has a session id (in sessionStorage, so a reload keeps it) and, where the
 * Web Locks API exists, holds an exclusive lock named after it for as long as the page lives. The
 * browser releases the lock when the tab closes or crashes, so:
 * - a duplicated tab (which inherits sessionStorage) cannot get the lock, takes a new session id,
 *   and starts from a copy of the original tab's snapshot;
 * - another tab's record is only offered for recovery, deleted, adopted or pruned after taking
 *   that tab's lock, which proves the owner is gone (a backgrounded tab still holds its lock).
 * Without Web Locks (old browsers, Node tests) a heartbeat timestamp is used instead.
 *
 * Every destructive change to another session's record also checks, inside the transaction, that
 * the record is still the version that was read.
 */
interface AutosaveRecord {
  key: string;
  savedAt: string;
  projectId: string;
  name: string;
  data: Stored;
  /** Written by a clean shutdown. */
  clean?: boolean;
  /** The entry in "My designs" this snapshot belongs to. */
  kept?: KeptLink;
  /** Of the last change in it, and of its writing (`steps.ts`). */
  step?: number;
  tick?: number;
  /** It cannot be opened, and the person has it as a file. */
  told?: boolean;
}

interface CadDB extends DBSchema {
  autosave: { key: string; value: AutosaveRecord };
  meta: { key: string; value: { key: string; value: unknown } };
}

// Storage names keep the pre-rename 'web-cad' prefix on purpose: renaming them would orphan
// every existing autosave, imported font and printer setup in users' browsers.
const DB_NAME = 'web-cad';
const DB_VERSION = 1;
const SESSION_KEY = 'web-cad:session-id';
const HEARTBEAT_PREFIX = 'web-cad:heartbeat:';
/** The last changes of a page that are not in the database: one for each window and design, `<session>:<project>`. */
/** Characters. Browsers take about 5 million in localStorage; a bigger design is not even tried. */
const SMALL_STORE_MOST = 10_000_000;
const LAST_PREFIX = 'web-cad:last:';
const LOCK_PREFIX = 'web-cad:session:';
const LEGACY_MARKER = 'web-cad:session-open';
const HEARTBEAT_MS = 5000;
const STALE_MS = 20000;
const MAX_RECORDS = 10;
/** How long a reloaded page waits for its own page of before to let go of the session. */
const RELOAD_WAIT_MS = 5000;

export interface RecoveryInfo {
  savedAt: string;
  name: string;
  project: Project;
  /** Session whose snapshot this is. */
  sessionId: string;
  /** The entry in "My designs" it belongs to, if any. */
  kept?: KeptLink;
  step?: number;
  tick?: number;
}

/** One stored state: the window, the design and when it was written. A window can have left several, also of one moment. */
export type RecordId = Pick<RecoveryInfo, 'sessionId' | 'savedAt' | 'tick'> & { project: Pick<Project, 'id'> };
/** A stored state that cannot be opened here, for instance from a newer version of the app. It stays where it is. */
export type RefusedCopy = RecordId & { name: string; /** The reason, in words. */ why: string };
export const recordKey = (s: RecordId): string => [s.sessionId, s.project.id, s.savedAt, s.tick ?? ''].join(' ');
const isIt = (r: AutosaveRecord, s: RecordId): boolean => recordKey({ sessionId: r.key, savedAt: r.savedAt, tick: r.tick, project: { id: r.projectId } }) === recordKey(s);

/** The window whose last state is under this key of the small store. */
const sessionOf = (k: string): string => k.slice(LAST_PREFIX.length).split(':')[0]!;

type AutosaveStore = IDBPObjectStore<CadDB, ['autosave'], 'autosave', 'readwrite'>;
/** Both are of one window, so their numbers can be compared. Time only says something about records from before there were numbers. */
const inRow = (a: AutosaveRecord, b: AutosaveRecord): boolean => a.tick !== undefined && b.tick !== undefined;
const isLater = (a: AutosaveRecord, b: AutosaveRecord): boolean => (inRow(a, b) ? a.tick! >= b.tick! : a.savedAt >= b.savedAt);
const isEmpty = (r: AutosaveRecord): boolean => typeof r.data === 'string' && /"rootIds":\s*\[\s*\]/.test(r.data);
/** Where a window puts a design aside: one place for each, so a later state takes that of an earlier one, and `markKept` finds it. */
const asideKey = (sid: string, projectId: string): string => `${sid}:${projectId}`;
/** Keeps a snapshot as that of a window that closed: it is offered at the next start. Not when all of it is in My designs. */
async function putAside(store: AutosaveStore, r: AutosaveRecord): Promise<void> {
  if (hasMore(r) === 'no' || isEmpty(r)) return;
  // One from before there were numbers cannot be compared: it gets a place of its own.
  const key = r.tick === undefined ? newId() : asideKey(r.key, r.projectId), there = await store.get(key);
  if (!there || hasMore(there) === 'no' || isLater(r, there)) await store.put({ ...r, key, clean: false });
}
/** The same state wherever its window has put it since. */
const stateKey = (sessionId: string, projectId: string, s: { savedAt: string; tick?: number }): string => [sessionId.split(':')[0], projectId, s.tick ?? s.savedAt].join(' ');

interface LockManagerLike {
  request(name: string, options: { ifAvailable?: boolean; mode?: 'exclusive' }, cb: (lock: unknown) => Promise<void> | void): Promise<unknown>;
}

function locks(): LockManagerLike | null {
  try {
    return (globalThis.navigator as { locks?: LockManagerLike } | undefined)?.locks ?? null;
  } catch {
    return null;
  }
}

function ls(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function ss(): Storage | null {
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    return null;
  }
}

/** Take an exclusive lock if nobody holds it. Resolves to a release function, or null if held. */
function tryLock(name: string): Promise<(() => void) | null> {
  const lm = locks();
  if (!lm) return Promise.resolve(null);
  return new Promise((resolve) => {
    lm.request(name, { ifAvailable: true, mode: 'exclusive' }, (lock) => {
      if (!lock) {
        resolve(null);
        return;
      }
      return new Promise<void>((release) => resolve(() => release()));
    }).catch(() => resolve(null));
  });
}

/** The page was reloaded: it is the same tab, never a copy of one. */
function reloaded(): boolean {
  try {
    return (globalThis.performance.getEntriesByType('navigation')[0] as { type?: string } | undefined)?.type === 'reload';
  } catch {
    return false;
  }
}

export interface StorageOptions {
  /** Fixed session id (tests). */
  sessionId?: string;
  /** IndexedDB database name (tests). */
  dbName?: string;
  /** What goes when there is no room for the design being worked on (W-12). */
  results?: Pick<ResultLibrary, 'clear'>;
}

export class ProjectStorage {
  private dbp: Promise<IDBPDatabase<CadDB>>;
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** Of each design of this page the newest state, with its entry, while it is in no snapshot and not in My designs. Only a write that succeeded takes it away. */
  private readonly waiting = new Map<string, { project: Project; kept: KeptLink | null }>();
  /** The design on screen. */
  private shown: string | null = null;
  /** Stored states that this page wrote, brought back or got an answer about: none of them is left over. */
  private readonly known = new Set<string>();
  /** The app is still bringing back what was there: until then nothing that is stored is deleted or replaced. */
  private restoring = false;
  /** The page closes: what is still on its way is the last of a window that ended well, not of one that crashed. Until `resume`. */
  private ended = false;
  /** The design of the snapshot that is in the database, as far as is known. */
  private inDb: string | null = null;
  private deferred: (() => void) | null = null;
  /** What the timer of the autosave does. */
  private due: (() => void) | null = null;
  /** What pages before left and the full database did not take, by its key in the small store: one for each window and design. It stays where it is, and counts here. */
  private left = new Map<string, AutosaveRecord>();
  private beat: ReturnType<typeof setInterval> | null = null;
  private lastError: string | null = null;
  private noRoom = false;
  private large: string | null = null;
  /** Stored states of closed windows that did not open, by their key. */
  private readonly unread = new Map<string, RefusedCopy>();
  private sid: string;
  private releaseOwn: (() => void) | null = null;
  private started: Promise<RecoveryInfo | null> | null = null;
  private kept: KeptLink | null = null;
  /** The database once it is open, for the last write of a closing page, which cannot wait. */
  private ready: IDBPDatabase<CadDB> | null = null;
  private readonly results: Pick<ResultLibrary, 'clear'> | null;

  constructor(opts: StorageOptions = {}) {
    this.sid = opts.sessionId ?? ss()?.getItem(SESSION_KEY) ?? newId();
    this.results = opts.results ?? null;
    this.dbp = openDB<CadDB>(opts.dbName ?? DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('autosave')) db.createObjectStore('autosave', { keyPath: 'key' });
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
      },
    });
    this.dbp.then((db) => { this.ready = db; }, () => undefined);
  }

  get sessionId(): string {
    return this.sid;
  }

  /** The last write failed because there was no room. */
  get full(): boolean { return this.noRoom; }
  /** The last write failed because the design is more than a file can hold: then saving a file does not help, and these are the words for it. */
  get tooLarge(): string | null { return this.large; }
  get error(): string | null {
    return this.lastError;
  }

  private heartbeat(): void {
    try {
      ls()?.setItem(HEARTBEAT_PREFIX + this.sid, String(Date.now()));
    } catch {
      /* storage full or disabled: crash detection degrades, autosave still works */
    }
  }

  private startHeartbeat(): void {
    if (locks()) return; // the lock is the liveness signal
    this.heartbeat();
    this.beat ??= setInterval(() => this.heartbeat(), HEARTBEAT_MS);
  }

  /**
   * Run `fn` only if the session `sessionId` is provably not running in any tab. With Web Locks,
   * its lock is held for the duration; otherwise a stale heartbeat is required.
   */
  private async withDeadSession<T>(sessionId: string, fn: () => Promise<T>): Promise<T | null> {
    if (sessionId === this.sid) return fn();
    if (locks()) {
      const release = await tryLock(LOCK_PREFIX + sessionId);
      if (!release) return null; // owner is alive
      try {
        return await fn();
      } finally {
        release();
      }
    }
    const ts = Number(ls()?.getItem(HEARTBEAT_PREFIX + sessionId) ?? NaN);
    if (Number.isFinite(ts) && Date.now() - ts < STALE_MS) return null;
    return fn();
  }

  /** Whether an earlier session is provably not running in any tab any more. */
  async isClosed(sessionId: string): Promise<boolean> {
    return (await this.withDeadSession(sessionId, async () => true)) === true;
  }

  private async toInfo(r: AutosaveRecord): Promise<RecoveryInfo | null> {
    try {
      return { savedAt: r.savedAt, name: r.name, project: parseProject(await textIn(r.data)), sessionId: r.key, ...(r.kept ? { kept: r.kept } : {}), ...(r.step !== undefined ? { step: r.step } : {}), ...(r.tick !== undefined ? { tick: r.tick } : {}) };
    } catch (e) {
      // It never blocks the start, but it is not passed over either.
      const it: RefusedCopy = { sessionId: r.key, savedAt: r.savedAt, ...(r.tick !== undefined && { tick: r.tick }), project: { id: r.projectId }, name: r.name, why: e instanceof Error ? e.message : String(e) };
      if (hasMore(r) !== 'no' && !r.told) this.unread.set(recordKey(it), it);
      return null;
    }
  }
  /** Copies of windows that were closed that did not open. Complete after `leftovers`. */
  refused(): RefusedCopy[] { return [...this.unread.values()]; }
  /** Where a copy is, with it: in the database or in the small store. */
  private async stateOf(s: RecordId): Promise<{ r: AutosaveRecord; small: string | null } | null> {
    const r = await (await this.dbp).get('autosave', s.sessionId);
    if (r && isIt(r, s)) return { r, small: null };
    for (const k of this.lastKeys(s.sessionId)) { const last = this.lastAt(k)?.last; if (last && isIt(last, s)) return { r: last, small: k }; }
    return null;
  }
  /** Its text just as it is stored. */
  async textOf(s: RecordId): Promise<string | null> { const at = await this.stateOf(s); return at && textIn(at.r.data); }
  /** The person has it as a file now: it stays, and is not told again. */
  async toldOf(s: RecordId): Promise<void> {
    const at = await this.stateOf(s);
    if (at?.small) ls()?.setItem(at.small, JSON.stringify({ ...at.r, told: true })); else if (at) await (await this.dbp).put('autosave', { ...at.r, told: true });
    this.unread.delete(recordKey(s));
  }
  /** This window's own state of before did not open: it gets a place of its own, so that nothing this window writes from now on takes it. False: it has one. */
  private async setApart(r: AutosaveRecord): Promise<boolean> {
    if (hasMore(r) === 'no') return false;
    const tx = (await this.dbp).transaction('autosave', 'readwrite'), cur = await tx.store.get(r.key), key = newId();
    await tx.store.put({ ...r, key, clean: false });
    if (cur && cur.savedAt === r.savedAt && cur.tick === r.tick) { await tx.store.delete(r.key); this.inDb = null; }
    await tx.done;
    const id = recordKey({ sessionId: r.key, savedAt: r.savedAt, tick: r.tick, project: { id: r.projectId } }), it = this.unread.get(id);
    this.unread.delete(id);
    if (it) this.unread.set(recordKey({ ...it, sessionId: key }), { ...it, sessionId: key });
    return true;
  }

  /** Claim this tab's session. A duplicated tab gets a new id seeded from the original. */
  private async claim(): Promise<void> {
    if (locks()) {
      let release = await tryLock(LOCK_PREFIX + this.sid);
      // On a slow computer the page of before the reload can still be closing. As a copy this one would start without its design.
      for (const end = Date.now() + RELOAD_WAIT_MS; !release && reloaded() && Date.now() < end; release = await tryLock(LOCK_PREFIX + this.sid)) await new Promise((r) => setTimeout(r, 50));
      if (!release) {
        // Another live tab owns this id: this is a duplicated tab. Start a new session that
        // begins as a copy of the original tab's latest snapshot.
        const original = this.sid;
        this.sid = newId();
        release = await tryLock(LOCK_PREFIX + this.sid);
        try {
          const db = await this.dbp;
          const src = await db.get('autosave', original);
          // The original has all of it. What is changed here becomes a design of its own, never the next state of the original's.
          // Which entry that is stays known: when it is deleted, a copy that did not change does not bring it back.
          const step = src?.step ?? 0, of = src?.kept && hasMore(src) === 'no' ? (src.kept.copy ? src.kept.of : src.kept.version ? src.kept.id : undefined) : undefined;
          if (src) await db.put('autosave', { ...src, key: this.sid, clean: false, savedAt: new Date().toISOString(), step, kept: { id: newId(), version: '', step, copy: true, ...(of !== undefined && { of }) } });
        } catch (e) {
          this.lastError = e instanceof Error ? e.message : String(e);
        }
      }
      this.releaseOwn = release;
    }
    ss()?.setItem(SESSION_KEY, this.sid);
    this.startHeartbeat();
  }

  /**
   * Call at startup (repeat calls return the same result). Claims this tab's session and returns
   * another tab's crashed snapshot to offer for recovery, if any.
   */
  beginSession(): Promise<RecoveryInfo | null> {
    this.started ??= this.start();
    return this.started;
  }

  /** The keys of the small store with a last state in them: all, or those of one window. */
  private lastKeys(sid?: string): string[] {
    const box = ls(), all = box ? Array.from({ length: box.length }, (_, i) => box.key(i)).filter((k): k is string => !!k?.startsWith(LAST_PREFIX)) : [];
    return sid === undefined ? all : all.filter((k) => sessionOf(k) === sid);
  }
  /** What is there now, exactly as it is written. Null when it is not one of ours. */
  private lastAt(k: string): { raw: string; last: AutosaveRecord } | null {
    try {
      const raw = ls()!.getItem(k)!, last = JSON.parse(raw) as AutosaveRecord | null;
      return last && last.key === sessionOf(k) && typeof last.savedAt === 'string' ? { raw, last } : null;
    } catch {
      return null;
    }
  }
  /** Together with `stored`, what the full database did not take: of each design of a window the later one. */
  private withLeft(stored: AutosaveRecord[]): AutosaveRecord[] {
    const left = [...this.left].filter(([k, r]) => this.lastAt(k)?.last.savedAt === r.savedAt).map(([, r]) => r), one = (a: AutosaveRecord, b: AutosaveRecord): boolean => a.key === b.key && a.projectId === b.projectId;
    return [...stored.filter((r) => !left.some((l) => one(l, r) && !isLater(r, l))), ...left.filter((l) => !stored.some((r) => one(l, r) && isLater(r, l)))];
  }

  /** Put what closed pages left in localStorage into the database. What the database does not take stays there. */
  private async takeOverLast(): Promise<void> {
    const box = ls();
    if (!box) return;
    // A page that ended in `moveSmall` left the same twice: only the one it was moved to stays, which is of this window or has the later time.
    const moved = (r: AutosaveRecord): boolean => r.key !== this.sid && this.lastKeys().filter((k) => k.endsWith(`:${r.projectId}`)).some((k) => {
      const o = this.lastAt(k)?.last;
      return !!o && o.key !== r.key && o.projectId === r.projectId && o.tick === r.tick && o.data === r.data && (o.key === this.sid || o.savedAt > r.savedAt);
    });
    // Only the names now: a window that is still open can write more before it closes. What it left is read once its lock is held here.
    // All of a window at once: its lock is not free again at once after it was let go.
    for (const sid of new Set(this.lastKeys().map(sessionOf))) await this.withDeadSession(sid, async () => {
      for (const k of this.lastKeys(sid)) {
        const there = this.lastAt(k);
        if (!there) continue;
        if (!(await this.toInfo(there.last))) {
          // Under this window's name the next save of the same design would take it away.
          if (sid === this.sid && await this.setApart(there.last).catch(() => false) && box.getItem(k) === there.raw) box.removeItem(k);
          continue;
        }
        // Exactly what was read, nothing that came after it.
        if (sid === this.sid) after(there.last.step, there.last.tick);
        const { raw, last } = there, remove = (): void => { if (box.getItem(k) === raw) box.removeItem(k); };
        if (moved(last)) { remove(); continue; }
        try {
          const tx = (await this.dbp).transaction('autosave', 'readwrite'), cur = await tx.store.get(sid);
          if (cur && cur.data === last.data) {
            // The page that closed got both written: one state, with what either knows about its entry.
            const kept = (last.kept?.step ?? -1) > (cur.kept?.step ?? -1) ? last.kept : cur.kept ?? last.kept;
            await tx.store.put({ ...(isLater(last, cur) ? last : cur), ...(kept && { kept }) });
          } else if (!cur || isLater(last, cur)) {
            if (cur && (cur.projectId !== last.projectId || !inRow(last, cur))) await putAside(tx.store, cur);
            await tx.store.put(last);
          } else if (cur.projectId !== last.projectId || !inRow(last, cur)) await putAside(tx.store, last);
          await tx.done;
          remove();
        } catch {
          this.left.set(k, last);
        }
      }
    });
  }

  private async start(): Promise<RecoveryInfo | null> {
    ls()?.removeItem(LEGACY_MARKER);
    await this.claim();
    await this.takeOverLast();
    const db = await this.dbp;
    const all = this.withLeft(await db.getAll('autosave')).filter((r) => r.clean === false && r.key !== this.sid).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
    for (const r of all) {
      const dead = await this.withDeadSession(r.key, async () => true);
      if (!dead) continue;
      // An empty one has nothing to bring back, and may not stand before one that does.
      const info = isEmpty(r) ? null : await this.toInfo(r);
      if (info) return info;
    }
    return null;
  }

  /** The page was restored from the back/forward cache: resume ownership and heartbeat. */
  async resume(): Promise<void> {
    this.ended = false;
    if (locks() && !this.releaseOwn) this.releaseOwn = await tryLock(LOCK_PREFIX + this.sid);
    this.startHeartbeat();
  }

  /**
   * Clean shutdown (pagehide): write the final snapshot flagged clean, then stop the heartbeat.
   * The Web Lock is released by the browser when the page is gone.
   */
  endSession(project: Project): void {
    this.ended = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.beat) clearInterval(this.beat);
    this.beat = null;
    // Closed before the design was back: what is stored is what was there. Only what was begun meanwhile is new.
    if (this.restoring) {
      if (this.unsaved && project.rootIds.length) this.backUp(project, true);
      return;
    }
    const done = () => ls()?.removeItem(HEARTBEAT_PREFIX + this.sid);
    if (project.rootIds.length === 0) {
      void this.clearAutosave(true).then(done, () => undefined);
      return;
    }
    // The browser may drop a database write of a closing page. Changes that are in no snapshot yet also
    // go to localStorage, which is written before the page is gone; the next start takes them over.
    if (this.unsaved) this.backUp(project, true);
    let last: AutosaveRecord;
    try { last = this.record(project, true); } catch { return; } // too large: what is stored stays, and the page asked before it closed
    if (this.ready) {
      try {
        const tx = this.ready.transaction('autosave', 'readwrite');
        // At once when the snapshot there is known to be of this design: a closing page may not get to a second step.
        if (this.inDb === project.id) { void tx.store.put(last).catch(() => undefined); tx.commit(); } else void this.replace(tx.store, last, true).then(() => tx.commit()).catch(() => undefined);
        void tx.done.then(done, () => undefined);
        return;
      } catch {
        /* the database is closing: try the usual way */
      }
    }
    void this.saveNow(project, true).then((at) => {
      if (at) done();
    });
  }

  /** A state that is in no database yet, in the small store that is written at once. False when it is too big for that. */
  backUp(project: Project, clean = false, kept: KeptLink | null = this.kept): boolean {
    try { return this.toSmall(this.record(project, clean, kept)); } catch { return false; }
  }
  /** Not over a later state of the design: that has this one's place. */
  private toSmall(r: AutosaveRecord): boolean {
    const k = `${LAST_PREFIX}${this.sid}:${r.projectId}`;
    try {
      if ((this.lastAt(k)?.last.step ?? 0) > (r.step ?? 0)) return true;
      if (typeof r.data !== 'string' || r.data.length > SMALL_STORE_MOST) return false;
      ls()!.setItem(k, JSON.stringify(r));
      return true;
    } catch {
      return false;
    }
  }
  /** That copy is not needed any more once this step of the design is stored. */
  private dropBackUp(projectId: string, step: number): void {
    const k = `${LAST_PREFIX}${this.sid}:${projectId}`;
    try {
      const r = JSON.parse(ls()?.getItem(k) ?? 'null') as AutosaveRecord | null;
      if (r && (r.step ?? 0) <= step) ls()?.removeItem(k);
    } catch {
      /* it stays */
    }
  }
  /** The state on screen is stored nowhere but perhaps in the small store. */
  get unsaved(): boolean { return this.shown !== null && this.waiting.has(this.shown); }
  private wait(project: Project): void {
    this.shown = project.id;
    this.waiting.set(project.id, { project, kept: this.kept });
  }
  /** This step of the design is stored. */
  private stored(projectId: string, step: number): void {
    const w = this.waiting.get(projectId);
    if (w && stepOf(w.project) <= step) this.waiting.delete(projectId);
    this.dropBackUp(projectId, step);
  }

  /** The app starts: until `restored`, nothing that is stored is deleted or replaced. */
  startRestoring(): void { this.restoring = true; }
  restored(): void {
    this.restoring = false;
    const go = this.deferred;
    this.deferred = null;
    go?.();
  }

  /**
   * The project to reopen on a normal start: this tab's own last snapshot (reload or duplicate),
   * otherwise the most recent cleanly closed snapshot of a tab that is no longer open.
   */
  async loadAutosave(): Promise<RecoveryInfo | null> {
    await this.beginSession();
    const db = await this.dbp;
    const stored = await db.getAll('autosave'), inDb = stored.find((r) => r.key === this.sid);
    // What the full database did not take from the small store counts too, also from other windows.
    for (const r of stored) if (r.key.startsWith(asideKey(this.sid, ''))) after(r.step, r.tick);
    const all = this.withLeft(stored), own = all.filter((r) => r.key === this.sid).reduce<AutosaveRecord | undefined>((a, b) => (a && isLater(a, b) ? a : b), undefined);
    if (own) {
      this.inDb = inDb?.projectId ?? null;
      after(own.step, own.tick, own.kept?.step);
      const info = await this.toInfo(own);
      if (!info) await this.setApart(own).catch(() => undefined);
      return info;
    }
    const candidates = all.filter((r) => r.clean !== false).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
    for (const r of candidates) {
      const dead = await this.withDeadSession(r.key, async () => true);
      if (!dead) continue;
      const info = await this.toInfo(r);
      if (info) { after(r.step, r.tick, r.kept?.step); return info; }
    }
    return null;
  }

  /** This stored state is on screen again, or the person said what to do with it. */
  took(s: RecordId): void { this.known.add(stateKey(s.sessionId, s.project.id, s)); }
  /** Snapshots of windows that were closed, and of this one before its reload, with something in them that My designs may not have. */
  async leftovers(): Promise<RecoveryInfo[]> {
    const out: RecoveryInfo[] = [];
    for (const r of this.withLeft(await (await this.dbp).getAll('autosave'))) {
      if (this.known.has(stateKey(r.key, r.projectId, r)) || hasMore(r) === 'no' || !(await this.isClosed(r.key))) continue;
      const info = await this.toInfo(r);
      if (info?.project.rootIds.length) out.push(info);
    }
    return out;
  }
  /** The small store has a state of this design that this window left before and nobody has seen since: what is written under its id would take its place. */
  hasLeft(projectId: string): boolean {
    const k = `${LAST_PREFIX}${this.sid}:${projectId}`, r = this.left.get(k);
    return !!r && hasMore(r) !== 'no' && !this.known.has(stateKey(r.key, r.projectId, r)) && this.lastAt(k)?.last.savedAt === r.savedAt;
  }
  /** All of this snapshot is in My designs now. */
  async markSafe(s: RecoveryInfo, link: KeptLink): Promise<void> {
    const tx = (await this.dbp).transaction('autosave', 'readwrite'), r = await tx.store.get(s.sessionId);
    if (r && isIt(r, s)) { const step = r.step ?? 0; await tx.store.put({ ...r, step, kept: { ...link, step } }); }
    await tx.done;
  }

  /** Debounced autosave of this tab's project. */
  scheduleAutosave(project: Project, delayMs: number, onSaved?: (at: string) => void, onFailed?: () => void): void {
    if (this.timer) clearTimeout(this.timer);
    this.wait(project);
    this.due = () => {
      this.timer = null;
      if (this.restoring) return void (this.deferred = () => this.scheduleAutosave(project, 0, onSaved, onFailed));
      void this.saveNow(project).then((at) => (at ? onSaved?.(at) : onFailed?.()));
    };
    this.timer = setTimeout(this.due, delayMs);
  }
  /**
   * The page is hidden. A phone can throw it away from now on without another word, so what still waits is written at once: to the small
   * store, which has it before this returns, and to the database, which can be cut off. What the database takes leaves the small store again.
   */
  flush(): void {
    // A page that closes is told so first and hidden after it: all is written by then.
    if (this.ended) return;
    const w = this.shown !== null && this.waiting.get(this.shown);
    if (w && w.project.rootIds.length) this.backUp(w.project, false, w.kept);
    if (!this.timer) return;
    clearTimeout(this.timer);
    this.due?.();
  }

  private record(project: Project, clean: boolean, kept = this.kept, data = projectNow(project)): AutosaveRecord {
    return { key: this.sid, savedAt: new Date().toISOString(), projectId: project.id, name: project.name, data, clean, step: stepOf(project), tick: tick(), ...(kept ? { kept } : {}) };
  }

  async saveNow(project: Project, clean = false): Promise<string | null> {
    this.wait(project);
    const { id } = project;
    /** The newest there is of this design, also when it had to wait for room and another one is on screen by then. Null once that is stored. */
    const newest = (data?: Stored): AutosaveRecord | null => {
      const w = this.waiting.get(id);
      return w ? this.record(w.project, clean || this.ended, id === this.shown ? this.kept : w.kept, data) : null;
    };
    /** The text of a large one, written beside the page. The design can change meanwhile: then the text of that, so that no earlier state is ever written over a later one. */
    const written = async (): Promise<Stored | undefined> => {
      for (;;) {
        const p = this.waiting.get(id)?.project;
        if (!p || !isLong(p)) return undefined;
        const data = await projectBlob(p);
        if (this.waiting.get(id)?.project === p) return data;
      }
    };
    try {
      const db = await this.dbp;
      const record = await withRoom(this.results, async () => {
        const w = this.waiting.get(id), r = newest(w && isLong(w.project) ? await written() : undefined);
        if (!r) return null;
        const tx = db.transaction('autosave', 'readwrite');
        const end = tx.done;
        end.catch(() => undefined);
        const inPlace = await this.replace(tx.store, r, id === this.shown);
        await end;
        if (inPlace) this.inDb = id;
        return r;
      });
      this.lastError = this.large = null;
      // Closed while it was written: the small store has the state of the closed page, which the next window goes by.
      if (record && !(this.ended && !record.clean)) this.stored(id, record.step!);
      void this.prune();
      return record?.savedAt ?? new Date().toISOString();
    } catch (e) {
      this.lastError = e instanceof Error ? e.message : String(e);
      this.noRoom = isFull(e);
      this.large = e instanceof CadError && e.code === 'project/too-large' ? e.message : null;
      if (this.large) return null;
      // The database is full or gone. What is on screen is only here, so at least the small store has it from now on.
      const r = newest();
      if (r) this.toSmall(r);
      return null;
    }
  }
  /**
   * Writes this window's snapshot. One of another design whose last changes are nowhere else is put aside first. A design that is not on
   * screen any more (`shown`) does not take the place of the one that is: it is put aside itself. False then.
   */
  private async replace(store: AutosaveStore, record: AutosaveRecord, shown: boolean): Promise<boolean> {
    const cur = await store.get(record.key), other = cur && cur.projectId !== record.projectId, inPlace = shown || !other;
    if (other) await putAside(store, shown ? cur : record);
    if (inPlace) await store.put(record);
    this.known.add(stateKey(record.key, record.projectId, record));
    return inPlace;
  }

  /**
   * Move another session's snapshot into this tab's record: write the copy and delete the source
   * in one transaction, only if the source is unchanged and its tab is gone. Returns false (and
   * keeps the source) on any failure. `as`: the id it gets, when this window has another state of the same design open: under one id
   * the later written of the two would take the place of the other. `shown`: it is on screen now. Else it is still left over, to be offered.
   */
  async adopt(info: RecoveryInfo, as?: string, shown = true): Promise<boolean> {
    if (info.sessionId === this.sid && as === undefined) return true;
    try {
      const named = as === undefined ? {} : { projectId: as, data: toStore(serializeProject({ ...info.project, id: as })) };
      const ok = await this.withDeadSession(info.sessionId, async () => {
        const db = await this.dbp, small = [...this.left].find(([, r]) => isIt(r, info));
        if (small) return this.moveSmall(...small, named, shown);
        if (info.sessionId === this.sid) return true;
        const tx = db.transaction('autosave', 'readwrite');
        const src = await tx.store.get(info.sessionId);
        if (!src || !isIt(src, info)) {
          tx.abort();
          await tx.done.catch(() => undefined);
          return false;
        }
        // What is written from now on is later than this, though it is from another window.
        after(src.step, src.tick);
        const mine = await tx.store.get(this.sid);
        if (mine) await putAside(tx.store, mine);
        const next: AutosaveRecord = { ...src, ...named, key: this.sid, clean: false, savedAt: new Date().toISOString() };
        await tx.store.put(next);
        if (shown) this.known.add(stateKey(this.sid, next.projectId, next));
        await tx.store.delete(info.sessionId);
        await tx.done;
        return true;
      });
      if (ok !== true) this.lastError = 'the snapshot changed or its tab is still open';
      return ok === true;
    } catch (e) {
      this.lastError = e instanceof Error ? e.message : String(e);
      return false;
    }
  }

  /** The same within the small store, while the database is full. An earlier state of the design in the database goes: this one was made from it. */
  private async moveSmall(k: string, r: AutosaveRecord, named: Partial<AutosaveRecord>, shown: boolean): Promise<boolean> {
    const box = ls()!, to = `${LAST_PREFIX}${this.sid}:${named.projectId ?? r.projectId}`;
    const there = this.lastAt(k)?.last;
    // Nor over another state of the design that this window left before.
    if (!there || there.savedAt !== r.savedAt || there.tick !== r.tick || (to !== k && this.lastAt(to))) return false;
    after(r.step, r.tick);
    const mine: AutosaveRecord = { ...r, ...named, key: this.sid, clean: false, savedAt: new Date().toISOString() };
    try {
      box.setItem(to, JSON.stringify(mine));
    } catch {
      return false; // no room for both: it stays where it is
    }
    // Only now: the page can end between the two.
    box.removeItem(k);
    this.left.delete(k);
    this.left.set(to, mine);
    if (shown) this.known.add(stateKey(this.sid, mine.projectId, mine));
    const tx = (await this.dbp).transaction('autosave', 'readwrite'), cur = await tx.store.get(r.key);
    if (cur && cur.projectId === r.projectId && inRow(r, cur) && isLater(r, cur)) await tx.store.delete(r.key);
    await tx.done;
    return true;
  }

  /**
   * Remove a session's snapshot. For another session this only happens if its tab is gone and,
   * when one record is meant, it is still there as it was. Then only that one goes, with earlier states of its design: the window can have left others.
   */
  async discard(which: string | RecordId): Promise<boolean> {
    const one = typeof which === 'string' ? null : which, sessionId = one ? one.sessionId : (which as string);
    const res = await this.withDeadSession(sessionId, async () => {
      const db = await this.dbp;
      const tx = db.transaction('autosave', 'readwrite');
      const cur = await tx.store.get(sessionId), small = this.lastKeys(sessionId).map((k) => ({ k, at: this.lastAt(k) }));
      const it = one ? [cur, ...small.map((x) => x.at?.last)].find((r) => r && isIt(r, one)) : undefined;
      if (one && !it) {
        tx.abort();
        await tx.done.catch(() => undefined);
        return false;
      }
      const goes = (r: AutosaveRecord | undefined): boolean => !one || (!!it && !!r && (r === it || (r.projectId === it.projectId && inRow(it, r) && isLater(it, r))));
      if (cur && goes(cur)) await tx.store.delete(sessionId);
      await tx.done;
      if (sessionId !== this.sid) ls()?.removeItem(HEARTBEAT_PREFIX + sessionId);
      for (const { k, at } of small) if (goes(at?.last) && this.lastAt(k)?.raw === at?.raw) { ls()!.removeItem(k); this.left.delete(k); }
      return true;
    });
    return res === true;
  }

  /**
   * Give up this session without a clean shutdown (what a closed or crashed tab amounts to):
   * releases the lock and stops the heartbeat, but leaves the snapshot as it is.
   */
  dispose(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.beat) clearInterval(this.beat);
    this.beat = null;
    this.releaseOwn?.();
    this.releaseOwn = null;
  }

  /** Drop a scheduled autosave that has not run yet (the document it would save was replaced). */
  cancelAutosave(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.deferred = null;
    const w = this.shown !== null && this.waiting.get(this.shown);
    if (w) w.kept = this.kept;
    this.shown = null;
  }

  /**
   * The entry in "My designs" the open design belongs to; it is stored with the snapshot, so a reload
   * goes on with the same entry. `projectId`: the snapshot to add it to now, if that is still the one.
   */
  async setKept(link: KeptLink | null, projectId?: string): Promise<void> {
    this.kept = link;
    if (link && projectId !== undefined) await this.markKept(link, projectId);
  }
  /**
   * My designs has this design up to `link.step`, whether or not it is still the one on screen. Only after this window's own state was kept.
   * A design that was only opened (step 0) can be from another device: the snapshot that is there has not become a part of it, and keeps its
   * own link until contents, step and link are replaced in one write.
   */
  async markKept(link: KeptLink, projectId: string): Promise<void> {
    if (link.step === 0) return;
    if (link.step !== undefined) {
      this.stored(projectId, link.step);
      const w = this.waiting.get(projectId);
      if (w) w.kept = link;
    }
    try {
      const tx = (await this.dbp).transaction('autosave', 'readwrite');
      const aside = asideKey(this.sid, projectId), was = await tx.store.get(aside);
      if (was && hasMore({ ...was, kept: link }) === 'no') await tx.store.delete(aside); else if (was) await tx.store.put({ ...was, kept: link });
      const cur = await tx.store.get(this.sid);
      if (cur?.projectId === projectId) await tx.store.put({ ...cur, kept: link });
      await tx.done;
    } catch {
      /* the next snapshot has it; until then the design would be kept as a second one, never lost */
    }
  }

  /** Remove this tab's snapshot, and any autosave still scheduled for it. `ifSafe`: only when all of it is in My designs. */
  async clearAutosave(ifSafe = false): Promise<void> {
    this.cancelAutosave();
    if (this.restoring) return;
    if (!ifSafe) { this.waiting.clear(); return void (await this.discard(this.sid)); }
    const tx = (await this.dbp).transaction('autosave', 'readwrite'), cur = await tx.store.get(this.sid);
    if (cur && hasMore(cur) === 'no') await tx.store.delete(this.sid);
    await tx.done;
  }

  private async prune(): Promise<void> {
    try {
      const db = await this.dbp;
      const all = await db.getAll('autosave');
      if (all.length <= MAX_RECORDS) return;
      const old = all
        // One with changes that are nowhere else is never one too many.
        .filter((r) => r.key !== this.sid && (hasMore(r) === 'no' || isEmpty(r)))
        .sort((a, b) => a.savedAt.localeCompare(b.savedAt))
        .slice(0, all.length - MAX_RECORDS);
      for (const r of old) await this.discard({ sessionId: r.key, savedAt: r.savedAt, tick: r.tick, project: { id: r.projectId } });
    } catch {
      /* pruning is best-effort */
    }
  }
}

// ---- User fonts (spec §12): stored only on this computer, never written into project files or exports.

export interface StoredFont {
  /** "user:" + SHA-256 of the file. */
  id: string;
  family: string;
  style: string;
  fileName: string;
  license: string;
  bytes: ArrayBuffer;
  addedAt: string;
}

interface FontDB extends DBSchema {
  fonts: { key: string; value: StoredFont };
}

export class FontLibrary {
  private dbp: Promise<IDBPDatabase<FontDB>>;
  /** `results`: what goes when there is no room for a font. */
  constructor(dbName = 'web-cad-fonts', private readonly results: Pick<ResultLibrary, 'clear'> | null = null) {
    this.dbp = openDB<FontDB>(dbName, 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('fonts')) db.createObjectStore('fonts', { keyPath: 'id' });
      },
    });
  }
  async put(f: StoredFont): Promise<void> {
    const db = await this.dbp;
    await withRoom(this.results, () => db.put('fonts', f));
  }
  async get(id: string): Promise<StoredFont | undefined> {
    return (await this.dbp).get('fonts', id);
  }
  /** Fonts without their bytes, for listing. */
  async list(): Promise<Omit<StoredFont, 'bytes'>[]> {
    const all = await (await this.dbp).getAll('fonts');
    return all.map(({ bytes: _b, ...rest }) => rest).sort((a, b) => a.family.localeCompare(b.family));
  }
  async remove(id: string): Promise<void> {
    await (await this.dbp).delete('fonts', id);
  }
}

/** A printer configuration the user saved (spec §14.1 printer manager). */
export interface SavedPrinter {
  id: string;
  name: string;
  setup: PrinterSetup;
}

/** A custom (third-party) filament the user saved for reuse. */
export interface SavedFilament {
  id: string;
  slot: Omit<FilamentSlot, 'id' | 'extruder'>;
}

interface PrintingDB extends DBSchema {
  printers: { key: string; value: SavedPrinter };
  filaments: { key: string; value: SavedFilament };
}

/** Saved printer configurations and custom filaments, kept in this browser (never in project files). */
export class PrintingLibrary {
  private dbp: Promise<IDBPDatabase<PrintingDB>>;
  /** `results`: what goes when there is no room for a printer or a filament. */
  constructor(dbName = 'web-cad-printing', private readonly results: Pick<ResultLibrary, 'clear'> | null = null) {
    this.dbp = openDB<PrintingDB>(dbName, 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('printers')) db.createObjectStore('printers', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('filaments')) db.createObjectStore('filaments', { keyPath: 'id' });
      },
    });
  }
  async listPrinters(): Promise<SavedPrinter[]> {
    return (await (await this.dbp).getAll('printers')).filter((p) => validatePrinterSetup(p.setup) === null).sort((a, b) => a.name.localeCompare(b.name));
  }
  async putPrinter(p: SavedPrinter): Promise<void> {
    const err = validatePrinterSetup(p.setup);
    if (err) throw new Error(err);
    const db = await this.dbp;
    await withRoom(this.results, () => db.put('printers', p));
  }
  async removePrinter(id: string): Promise<void> {
    await (await this.dbp).delete('printers', id);
  }
  async listFilaments(): Promise<SavedFilament[]> {
    return (await (await this.dbp).getAll('filaments'))
      .filter((f) => validateFilamentSlot({ ...f.slot, id: f.id, extruder: 'auto' }) === null)
      .sort((a, b) => a.slot.name.localeCompare(b.slot.name));
  }
  async putFilament(f: SavedFilament): Promise<void> {
    const err = validateFilamentSlot({ ...f.slot, id: f.id, extruder: 'auto' });
    if (err) throw new Error(err);
    const db = await this.dbp;
    await withRoom(this.results, () => db.put('filaments', f));
  }
  async removeFilament(id: string): Promise<void> {
    await (await this.dbp).delete('filaments', id);
  }
}
export * from './links';
