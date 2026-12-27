import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { newId } from '@charm-studio/core';
import { parseProject, serializeProject, validateFilamentSlot, validatePrinterSetup, type FilamentSlot, type PrinterSetup, type Project } from '@charm-studio/document';
import type { KeptLink } from './designs';
import { withRoom, type ResultLibrary } from './results';

export * from './designs';
export * from './models';
export * from './shapes';
export * from './results';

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
  data: string;
  /** Written by a clean shutdown. */
  clean?: boolean;
  /** The entry in "My designs" this snapshot belongs to. */
  kept?: KeptLink;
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
/** The last changes of a page that closed before they were in the database. */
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
}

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
  /** Snapshots on their way to the database: a page that closes now may lose them. */
  private writing = 0;
  private beat: ReturnType<typeof setInterval> | null = null;
  private lastError: string | null = null;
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

  private toInfo(r: AutosaveRecord): RecoveryInfo | null {
    try {
      return { savedAt: r.savedAt, name: r.name, project: parseProject(r.data), sessionId: r.key, ...(r.kept ? { kept: r.kept } : {}) };
    } catch {
      return null; // a corrupt snapshot never blocks startup
    }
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
          if (src) await db.put('autosave', { ...src, key: this.sid, clean: false, savedAt: new Date().toISOString() });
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

  /** Put what closed pages left in localStorage into the database, unless it has that or something newer. */
  private async takeOverLast(): Promise<void> {
    const box = ls();
    if (!box) return;
    const keys = Array.from({ length: box.length }, (_, i) => box.key(i)).filter((k): k is string => !!k?.startsWith(LAST_PREFIX));
    for (const k of keys) {
      const sid = k.slice(LAST_PREFIX.length);
      try {
        await this.withDeadSession(sid, async () => {
          const r = JSON.parse(box.getItem(k) ?? 'null') as AutosaveRecord | null;
          if (r && r.key === sid && typeof r.savedAt === 'string' && this.toInfo(r)) {
            const tx = (await this.dbp).transaction('autosave', 'readwrite');
            const cur = await tx.store.get(sid);
            // The same moment counts as later: this copy is made when the page closes, after its last write.
            if (!cur || cur.savedAt <= r.savedAt) await tx.store.put(r);
            await tx.done;
          }
          box.removeItem(k);
        });
      } catch {
        /* left for the next start */
      }
    }
  }

  private async start(): Promise<RecoveryInfo | null> {
    ls()?.removeItem(LEGACY_MARKER);
    await this.claim();
    await this.takeOverLast();
    const db = await this.dbp;
    const all = (await db.getAll('autosave')).filter((r) => r.clean === false && r.key !== this.sid).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
    for (const r of all) {
      const dead = await this.withDeadSession(r.key, async () => true);
      if (!dead) continue;
      const info = this.toInfo(r);
      if (info) return info;
    }
    return null;
  }

  /** The page was restored from the back/forward cache: resume ownership and heartbeat. */
  async resume(): Promise<void> {
    if (locks() && !this.releaseOwn) this.releaseOwn = await tryLock(LOCK_PREFIX + this.sid);
    this.startHeartbeat();
  }

  /**
   * Clean shutdown (pagehide): write the final snapshot flagged clean, then stop the heartbeat.
   * The Web Lock is released by the browser when the page is gone.
   */
  endSession(project: Project): void {
    const unsaved = this.timer !== null || this.writing > 0;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.beat) clearInterval(this.beat);
    this.beat = null;
    const done = () => ls()?.removeItem(HEARTBEAT_PREFIX + this.sid);
    if (project.rootIds.length === 0) {
      void this.discard(this.sid).finally(done);
      return;
    }
    // The browser may drop a database write of a closing page. Changes that are in no snapshot yet also
    // go to localStorage, which is written before the page is gone; the next start takes them over.
    const last = this.record(project, true);
    if (unsaved) {
      try {
        ls()?.setItem(LAST_PREFIX + this.sid, JSON.stringify(last));
      } catch {
        /* too big or blocked: the database write below is all there is */
      }
    }
    if (this.ready) {
      try {
        const tx = this.ready.transaction('autosave', 'readwrite');
        void tx.store.put(last).catch(() => undefined);
        tx.commit();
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

  /**
   * The project to reopen on a normal start: this tab's own last snapshot (reload or duplicate),
   * otherwise the most recent cleanly closed snapshot of a tab that is no longer open.
   */
  async loadAutosave(): Promise<RecoveryInfo | null> {
    await this.beginSession();
    const db = await this.dbp;
    const all = await db.getAll('autosave');
    const own = all.find((r) => r.key === this.sid);
    if (own) return this.toInfo(own);
    const candidates = all.filter((r) => r.clean !== false).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
    for (const r of candidates) {
      const dead = await this.withDeadSession(r.key, async () => true);
      if (!dead) continue;
      const info = this.toInfo(r);
      if (info) return info;
    }
    return null;
  }

  /** Debounced autosave of this tab's project. */
  scheduleAutosave(project: Project, delayMs: number, onSaved?: (at: string) => void): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.saveNow(project).then((at) => at && onSaved?.(at));
    }, delayMs);
  }

  private record(project: Project, clean: boolean): AutosaveRecord {
    return { key: this.sid, savedAt: new Date().toISOString(), projectId: project.id, name: project.name, data: serializeProject(project), clean, ...(this.kept ? { kept: this.kept } : {}) };
  }

  async saveNow(project: Project, clean = false): Promise<string | null> {
    this.writing++;
    try {
      const db = await this.dbp;
      const record = this.record(project, clean);
      await withRoom(this.results, () => db.put('autosave', record));
      this.lastError = null;
      void this.prune();
      return record.savedAt;
    } catch (e) {
      this.lastError = e instanceof Error ? e.message : String(e);
      return null;
    } finally {
      this.writing--;
    }
  }

  /**
   * Move another session's snapshot into this tab's record: write the copy and delete the source
   * in one transaction, only if the source is unchanged and its tab is gone. Returns false (and
   * keeps the source) on any failure.
   */
  async adopt(info: RecoveryInfo): Promise<boolean> {
    if (info.sessionId === this.sid) return true;
    try {
      const ok = await this.withDeadSession(info.sessionId, async () => {
        const db = await this.dbp;
        const tx = db.transaction('autosave', 'readwrite');
        const src = await tx.store.get(info.sessionId);
        if (!src || src.savedAt !== info.savedAt) {
          tx.abort();
          await tx.done.catch(() => undefined);
          return false;
        }
        await tx.store.put({ ...src, key: this.sid, clean: false, savedAt: new Date().toISOString() });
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

  /**
   * Remove a session's snapshot. For another session this only happens if its tab is gone and,
   * when `expectedSavedAt` is given, the record is still that version.
   */
  async discard(sessionId: string, expectedSavedAt?: string): Promise<boolean> {
    const res = await this.withDeadSession(sessionId, async () => {
      const db = await this.dbp;
      const tx = db.transaction('autosave', 'readwrite');
      const cur = await tx.store.get(sessionId);
      if (cur && expectedSavedAt !== undefined && cur.savedAt !== expectedSavedAt) {
        tx.abort();
        await tx.done.catch(() => undefined);
        return false;
      }
      if (cur) await tx.store.delete(sessionId);
      await tx.done;
      if (sessionId !== this.sid) ls()?.removeItem(HEARTBEAT_PREFIX + sessionId);
      ls()?.removeItem(LAST_PREFIX + sessionId);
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
  }

  /**
   * The entry in "My designs" the open design belongs to; it is stored with the snapshot, so a reload
   * goes on with the same entry. `projectId`: the snapshot to add it to now, if that is still the one.
   */
  async setKept(link: KeptLink | null, projectId?: string): Promise<void> {
    this.kept = link;
    if (!link || projectId === undefined) return;
    try {
      const tx = (await this.dbp).transaction('autosave', 'readwrite');
      const cur = await tx.store.get(this.sid);
      if (cur?.projectId === projectId) await tx.store.put({ ...cur, kept: link });
      await tx.done;
    } catch {
      /* the next snapshot has it; until then the design would be kept as a second one, never lost */
    }
  }

  /** Remove this tab's snapshot, and any autosave still scheduled for it. */
  async clearAutosave(): Promise<void> {
    this.cancelAutosave();
    await this.discard(this.sid);
  }

  private async prune(): Promise<void> {
    try {
      const db = await this.dbp;
      const all = await db.getAll('autosave');
      if (all.length <= MAX_RECORDS) return;
      const old = all
        .filter((r) => r.key !== this.sid)
        .sort((a, b) => a.savedAt.localeCompare(b.savedAt))
        .slice(0, all.length - MAX_RECORDS);
      for (const r of old) await this.discard(r.key, r.savedAt);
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
