import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { newId } from '@webcad/core';
import { parseProject, serializeProject, type Project } from '@webcad/document';

/**
 * Local-first storage with per-tab sessions.
 *
 * Every browser tab has its own session id (kept in sessionStorage, so a reload keeps it) and its
 * own autosave record. A tab therefore never overwrites another tab's snapshot or clears another
 * tab's crash marker.
 *
 * Crash detection: while a tab is open it writes a heartbeat timestamp to localStorage. A clean
 * close writes a final snapshot flagged `clean` and only then removes the heartbeat. On start, a
 * reload reopens this tab's own last snapshot directly; another session's record that is not
 * `clean` and whose heartbeat is stale means that tab or the browser crashed, and is offered for
 * recovery. Recovery always offers a snapshot that was actually persisted.
 */
interface AutosaveRecord {
  /** Session id (legacy schema used the fixed key "current"). */
  key: string;
  savedAt: string;
  projectId: string;
  name: string;
  data: string;
  /** Written by a clean shutdown. Missing on legacy records. */
  clean?: boolean;
}

interface CadDB extends DBSchema {
  autosave: { key: string; value: AutosaveRecord };
  meta: { key: string; value: { key: string; value: unknown } };
}

const DB_NAME = 'web-cad';
const DB_VERSION = 1;
const SESSION_KEY = 'web-cad:session-id';
const HEARTBEAT_PREFIX = 'web-cad:heartbeat:';
const LEGACY_MARKER = 'web-cad:session-open';
const HEARTBEAT_MS = 5000;
/** A heartbeat older than this means its tab is gone. */
const STALE_MS = 20000;
/** Keep at most this many autosave records (newest first). */
const MAX_RECORDS = 10;

export interface RecoveryInfo {
  savedAt: string;
  name: string;
  project: Project;
  /** Session whose snapshot this is. */
  sessionId: string;
}

function ls(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function ownSessionId(): string {
  try {
    const ss = globalThis.sessionStorage;
    let id = ss?.getItem(SESSION_KEY);
    if (!id) {
      id = newId();
      ss?.setItem(SESSION_KEY, id);
    }
    return id;
  } catch {
    return newId(); // storage disabled: autosave still works for this page
  }
}

export class ProjectStorage {
  private dbp: Promise<IDBPDatabase<CadDB>>;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private beat: ReturnType<typeof setInterval> | null = null;
  private lastError: string | null = null;
  readonly sessionId: string;

  constructor(sessionId: string = ownSessionId()) {
    this.sessionId = sessionId;
    this.dbp = openDB<CadDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('autosave')) db.createObjectStore('autosave', { keyPath: 'key' });
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
      },
    });
  }

  get error(): string | null {
    return this.lastError;
  }

  private heartbeat(): void {
    try {
      ls()?.setItem(HEARTBEAT_PREFIX + this.sessionId, String(Date.now()));
    } catch {
      /* storage full or disabled: crash detection degrades, autosave still works */
    }
  }

  private isLive(sessionId: string, now = Date.now()): boolean {
    const ts = Number(ls()?.getItem(HEARTBEAT_PREFIX + sessionId) ?? NaN);
    return Number.isFinite(ts) && now - ts < STALE_MS;
  }

  private toInfo(r: AutosaveRecord): RecoveryInfo | null {
    try {
      return { savedAt: r.savedAt, name: r.name, project: parseProject(r.data), sessionId: r.key };
    } catch {
      return null; // a corrupt snapshot never blocks startup
    }
  }

  /**
   * Call once at startup. Returns a snapshot to offer for recovery (this tab's, or a crashed
   * tab's) and starts this tab's heartbeat.
   */
  async beginSession(): Promise<RecoveryInfo | null> {
    ls()?.removeItem(LEGACY_MARKER);
    const db = await this.dbp;
    const all = await db.getAll('autosave');
    const now = Date.now();
    this.heartbeat();
    this.beat ??= setInterval(() => this.heartbeat(), HEARTBEAT_MS);
    // This tab's own snapshot is reopened by loadAutosave() without a prompt (a reload whose final
    // write did not finish loses nothing). Only other tabs that died are offered for recovery.
    const crashed = all
      .filter((r) => r.clean === false && r.key !== this.sessionId && !this.isLive(r.key, now))
      .sort((a, b) => b.savedAt.localeCompare(a.savedAt));
    for (const r of crashed) {
      const info = this.toInfo(r);
      if (info) return info;
    }
    return null;
  }

  /**
   * Mark a clean shutdown: write the final snapshot flagged clean, then drop the heartbeat.
   * Call from `pagehide`. If the page dies before the write finishes, the previous snapshot
   * stays flagged unclean and is offered for recovery next time.
   */
  endSession(project: Project): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.beat) clearInterval(this.beat);
    this.beat = null;
    const done = () => ls()?.removeItem(HEARTBEAT_PREFIX + this.sessionId);
    if (project.rootIds.length === 0) {
      void this.discard(this.sessionId).finally(done);
      return;
    }
    void this.saveNow(project, true).then((at) => {
      if (at) done();
    });
  }

  /**
   * The project to reopen on a normal start: this tab's last snapshot (reload), otherwise the
   * most recent cleanly closed snapshot of a tab that is no longer open.
   */
  async loadAutosave(): Promise<RecoveryInfo | null> {
    const db = await this.dbp;
    const all = await db.getAll('autosave');
    const own = all.find((r) => r.key === this.sessionId);
    if (own) return this.toInfo(own);
    const now = Date.now();
    const candidates = all.filter((r) => r.clean !== false && !this.isLive(r.key, now)).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
    for (const r of candidates) {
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

  async saveNow(project: Project, clean = false): Promise<string | null> {
    try {
      const db = await this.dbp;
      const savedAt = new Date().toISOString();
      await db.put('autosave', { key: this.sessionId, savedAt, projectId: project.id, name: project.name, data: serializeProject(project), clean });
      this.lastError = null;
      void this.prune(db);
      return savedAt;
    } catch (e) {
      this.lastError = e instanceof Error ? e.message : String(e);
      return null;
    }
  }

  /** Remove a session's snapshot (recovery declined, or adopted into this tab). */
  async discard(sessionId: string): Promise<void> {
    const db = await this.dbp;
    await db.delete('autosave', sessionId);
    if (sessionId !== this.sessionId) ls()?.removeItem(HEARTBEAT_PREFIX + sessionId);
  }

  /** Remove this tab's snapshot. */
  async clearAutosave(): Promise<void> {
    await this.discard(this.sessionId);
  }

  private async prune(db: IDBPDatabase<CadDB>): Promise<void> {
    try {
      const all = await db.getAll('autosave');
      if (all.length <= MAX_RECORDS) return;
      const now = Date.now();
      const old = all
        .filter((r) => r.key !== this.sessionId && !this.isLive(r.key, now))
        .sort((a, b) => a.savedAt.localeCompare(b.savedAt))
        .slice(0, all.length - MAX_RECORDS);
      for (const r of old) await db.delete('autosave', r.key);
    } catch {
      /* pruning is best-effort */
    }
  }
}
