import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { viewIn, viewToStore, type StoredView } from './longText';

/** One run that makes a 3D model from pictures (W-74). `run` belongs to the app and is not looked into here. */
export interface KeptRun { id: string; savedAt: number; run: unknown }
interface RunsDB extends DBSchema {
  runs: { key: string; value: KeptRun };
  /** Its pictures and its model, each by the run and what it is. */
  files: { key: [string, string]; value: { run: string; what: string; data: StoredView } };
}

/**
 * The runs with their pictures, so that one can be taken up again after the page was closed. The newest `most` are kept, and beside them all that the
 * app says have to stay (`stays`): one may hold a model that was paid for and is nowhere else.
 */
export class RunLibrary {
  private dbp: Promise<IDBPDatabase<RunsDB>> | null = null;
  constructor(private readonly most: number, private readonly dbName = 'charm-studio-generate', private readonly stays: (run: unknown) => boolean = () => false) {}

  private db(): Promise<IDBPDatabase<RunsDB>> {
    this.dbp ??= openDB<RunsDB>(this.dbName, 1, {
      upgrade(db) {
        db.createObjectStore('runs', { keyPath: 'id' });
        db.createObjectStore('files', { keyPath: ['run', 'what'] });
      },
    }).catch((e: unknown) => {
      this.dbp = null;
      throw e;
    });
    return this.dbp;
  }

  /** The last written first. */
  async list(): Promise<KeptRun[]> {
    return (await (await this.db()).getAll('runs')).sort((a, b) => b.savedAt - a.savedAt);
  }
  async put(id: string, run: unknown): Promise<void> {
    const tx = (await this.db()).transaction('runs', 'readwrite'), all = await tx.store.getAll();
    await tx.store.put({ id, run, savedAt: Math.max(Date.now(), ...all.map((r) => r.savedAt + 1)) });
    await tx.done;
    for (const old of all.filter((r) => r.id !== id && !this.stays(r.run)).sort((a, b) => b.savedAt - a.savedAt).slice(Math.max(0, this.most - (this.stays(run) ? 0 : 1)))) await this.remove(old.id);
  }
  async read(run: string, what: string): Promise<Uint8Array | null> {
    const kept = await (await this.db()).get('files', [run, what]);
    return kept ? viewIn(kept.data) : null;
  }
  async write(run: string, what: string, data: Uint8Array): Promise<void> {
    await (await this.db()).put('files', { run, what, data: viewToStore(data) });
  }
  async drop(run: string, what: string): Promise<void> {
    await (await this.db()).delete('files', [run, what]);
  }
  async remove(id: string): Promise<void> {
    const tx = (await this.db()).transaction(['runs', 'files'], 'readwrite');
    await Promise.all([tx.objectStore('runs').delete(id), tx.objectStore('files').delete(IDBKeyRange.bound([id], [id, []])), tx.done]);
  }
}
