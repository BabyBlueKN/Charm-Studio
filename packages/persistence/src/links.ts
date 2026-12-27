import { newId } from '@charm-studio/core';
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

/** Which 3D model belongs to a design, by the design. `link` belongs to the app and is not looked into here. `rev`: another one each time it is written, never used twice. */
export interface KeptPair { project: string; rev: string; savedAt: number; link: unknown }
interface LinksDB extends DBSchema { links: { key: string; value: KeptPair } }

export class LinkLibrary {
  private dbp: Promise<IDBPDatabase<LinksDB>> | null = null;
  constructor(private readonly dbName = 'charm-studio-links', private readonly most = 20) {}

  private db(): Promise<IDBPDatabase<LinksDB>> {
    this.dbp ??= openDB<LinksDB>(this.dbName, 1, { upgrade(db) { db.createObjectStore('links', { keyPath: 'project' }); } }).catch((e: unknown) => {
      this.dbp = null;
      throw e;
    });
    return this.dbp;
  }

  /** The last written first. */
  async all(): Promise<KeptPair[]> {
    return (await (await this.db()).getAll('links')).sort((a, b) => b.savedAt - a.savedAt);
  }

  /**
   * Writes what a window knows, when `rev` is still the one it read (null: there was none). Looking and writing are one transaction, so a
   * window that was left open never replaces what another one wrote since, also not when the link was thrown out for room and made anew
   * meanwhile. One that is gone may be written again. Gives the new `rev`, or null when nothing was written.
   */
  async put(project: string, link: unknown, rev: string | null): Promise<string | null> {
    const tx = (await this.db()).transaction('links', 'readwrite'), all = await tx.store.getAll(), was = all.find((l) => l.project === project);
    const other = !!was && was.rev !== rev, same = !!was && JSON.stringify(was.link) === JSON.stringify(link), next = other ? null : same ? was.rev : newId('r');
    if (next !== null) {
      const savedAt = Math.max(Date.now(), ...all.map((l) => l.savedAt + 1));
      await tx.store.put({ project, rev: next, savedAt, link });
      for (const old of all.filter((l) => l.project !== project).sort((a, b) => b.savedAt - a.savedAt).slice(this.most - 1)) await tx.store.delete(old.project);
    }
    await tx.done;
    return next;
  }
}
