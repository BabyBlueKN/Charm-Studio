import { openDB, type DBSchema, type IDBPDatabase, type IDBPTransaction } from 'idb';

interface InventoryDB extends DBSchema { kept: { key: string; value: unknown } }
const REVISION = 'revision';

/** Nothing was written. `why`: no room; the browser keeps nothing here; it did not answer in time. */
export class NotStored extends Error {
  constructor(readonly why: 'full' | 'off' | 'slow', cause?: unknown) {
    super(`The Inventory was not stored (${why}).`, { cause });
    this.name = 'NotStored';
  }
}
export interface KeptState { /** One more with every change. */ revision: number; kept: ReadonlyMap<string, unknown> }

/**
 * What the Inventory keeps (W-71). Every change is one transaction: it reads the newest, works on that, and writes. The browser runs such transactions one after another
 * over all windows, and one that does not end, because the page was closed or there is no room, has written nothing.
 */
export class InventoryShelf {
  private dbp: Promise<IDBPDatabase<InventoryDB>> | null = null;
  constructor(private readonly dbName = 'charm-studio-inventory', private readonly longestMs = 10_000) {}

  private db(): Promise<IDBPDatabase<InventoryDB>> {
    const forget = (): void => { this.dbp = null; };
    // In a function of its own: a browser that refuses storage may throw at once.
    const open = async () => openDB<InventoryDB>(this.dbName, 1, {
      upgrade: (db) => void db.createObjectStore('kept'),
      blocking: (_now, _next, e) => { forget(); (e.target as IDBDatabase).close(); },
      terminated: forget,
    });
    this.dbp ??= open().catch((e: unknown) => { forget(); throw e; });
    return this.dbp;
  }
  /** What ends one is told where it is waited for. */
  private static heard<T extends { done: Promise<void> }>(tx: T): T { tx.done.catch(() => undefined); return tx; }
  private async begin<M extends 'readonly' | 'readwrite'>(mode: M): Promise<IDBPTransaction<InventoryDB, ['kept'], M>> {
    try {
      return InventoryShelf.heard((await this.db()).transaction<['kept'], M>(['kept'], mode));
    } catch (e) {
      // The browser closed the connection meanwhile, as some do with a page that was hidden for long.
      if ((e as Error).name !== 'InvalidStateError') throw e;
      this.dbp = null;
      return InventoryShelf.heard((await this.db()).transaction<['kept'], M>(['kept'], mode));
    }
  }
  private static async state(tx: IDBPTransaction<InventoryDB, ['kept'], 'readonly' | 'readwrite'>): Promise<KeptState> {
    const store = tx.objectStore('kept'), [keys, values] = await Promise.all([store.getAllKeys(), store.getAll()]), kept = new Map(keys.map((k, i) => [k, values[i]]));
    return { revision: Number(kept.get(REVISION)) || 0, kept };
  }

  async read(): Promise<KeptState> {
    let timer: ReturnType<typeof setTimeout> | undefined, late = false;
    try {
      return await Promise.race([this.begin('readonly').then((tx) => InventoryShelf.state(tx)), new Promise<never>((_, fail) => { timer = setTimeout(() => { late = true; fail(new Error('no answer')); }, this.longestMs); })]);
    } catch (e) {
      throw new NotStored(late ? 'slow' : 'off', e);
    } finally {
      clearTimeout(timer);
    }
  }

  /** `work` is done at once, on what is stored at that moment; what it throws is thrown here, and nothing is written. `put` null: nothing to write. */
  async change<T>(work: (kept: KeptState['kept']) => { put: Readonly<Record<string, unknown>> | null; value: T }): Promise<{ value: T; revision: number }> {
    let late = false, stop: (() => void) | null = null, timer: ReturnType<typeof setTimeout> | undefined, own: { e: unknown } | null = null;
    const run = async (): Promise<{ value: T; revision: number }> => {
      const tx = await this.begin('readwrite'), abort = (): void => { try { tx.abort(); } catch { /* it is being committed, or has ended */ } };
      const done = tx.done.then(() => null, (e: unknown) => tx.error ?? e ?? new Error('aborted'));
      stop = abort;
      if (late) abort();
      let out: { value: T; revision: number } | undefined, fault: unknown;
      try {
        const { revision, kept } = await InventoryShelf.state(tx), store = tx.objectStore('kept');
        let done: ReturnType<typeof work>;
        try { done = work(kept); } catch (e) { own = { e }; throw e; }
        if (done.put) for (const [k, v] of Object.entries({ ...done.put, [REVISION]: revision + 1 })) store.put(v, k).catch(() => undefined);
        out = { value: done.value, revision: revision + (done.put ? 1 : 0) };
        tx.commit();
      } catch (e) {
        fault = e;
        abort();
      }
      // Only what this says counts: before it nothing is sure.
      const failed = await done;
      if (failed || !out) throw failed && !fault ? failed : fault ?? failed;
      return out;
    };
    try {
      return await Promise.race([run(), new Promise<never>((_, fail) => {
        // Once it runs, only its end tells what became of it. It is stopped, so that it cannot be written after all.
        timer = setTimeout(() => { late = true; if (stop) stop(); else fail(new Error('no answer')); }, this.longestMs);
      })]);
    } catch (e) {
      if (own) throw (own as { e: unknown }).e;
      const name = e instanceof Error || e instanceof DOMException ? e.name : '';
      throw new NotStored(name === 'QuotaExceededError' ? 'full' : late ? 'slow' : 'off', e);
    } finally {
      clearTimeout(timer);
    }
  }
}
