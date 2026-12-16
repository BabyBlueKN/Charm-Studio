import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { newId } from '@charm-studio/core';
import { parseProject, serializeProject, type Project } from '@charm-studio/document';

/**
 * "My designs": every design the user made, kept in this browser until they delete it (W-38). The
 * autosave (one record per tab) brings back an open design; this brings back all earlier ones.
 *
 * Each write names the version it replaces. When another window has written the design since, the
 * write becomes a design of its own, so two windows can never overwrite each other.
 */
export interface KeptLink {
  id: string;
  /** The version this window read or wrote last. */
  version: string;
}

/** What a design looks like in the list. Pictures are SVG path data or a small image, never markup. */
export type DesignPicture =
  | { kind: 'cookie'; box: string; size: number; outline: string; detail: string }
  | { kind: 'image'; url: string };

export interface DesignCard {
  id: string;
  version: string;
  name: string;
  savedAt: string;
  /** For example "3 stamps, 1 cutter". */
  about: string;
  picture: DesignPicture | null;
}

interface DesignsDB extends DBSchema {
  cards: { key: string; value: DesignCard };
  data: { key: string; value: { id: string; text: string } };
}

export class DesignLibrary {
  private dbp: Promise<IDBPDatabase<DesignsDB>> | null = null;
  constructor(private readonly dbName = 'web-cad-designs') {}

  /** Opened on first use. A browser that refuses storage fails each call, not the start of the app. */
  private db(): Promise<IDBPDatabase<DesignsDB>> {
    this.dbp ??= openDB<DesignsDB>(this.dbName, 1, {
      upgrade(db) {
        // Apart, so the list never reads the designs themselves.
        if (!db.objectStoreNames.contains('cards')) db.createObjectStore('cards', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('data')) db.createObjectStore('data', { keyPath: 'id' });
      },
    }).catch((e: unknown) => {
      this.dbp = null;
      throw e;
    });
    return this.dbp;
  }

  /** Newest first. */
  async list(): Promise<DesignCard[]> {
    return (await (await this.db()).getAll('cards')).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  }

  /**
   * Keep a design: over the version in `link`, or as a new one. `apart` tells that another window had
   * changed it, and that this one is now kept beside it. One that was deleted meanwhile comes back.
   */
  async keep(project: Project, card: Pick<DesignCard, 'name' | 'about' | 'picture'>, link: KeptLink | null): Promise<{ link: KeptLink; apart: boolean }> {
    const text = serializeProject(project);
    const tx = (await this.db()).transaction(['cards', 'data'], 'readwrite');
    const cards = tx.objectStore('cards');
    const now = link ? await cards.get(link.id) : undefined;
    const apart = !!link && !!now && now.version !== link.version;
    const next: KeptLink = { id: link && !apart ? link.id : newId(), version: newId() };
    await Promise.all([
      cards.put({ ...card, picture: card.picture ?? (apart ? null : now?.picture ?? null), ...next, savedAt: new Date().toISOString() }),
      tx.objectStore('data').put({ id: next.id, text }),
      tx.done,
    ]);
    return { link: next, apart };
  }

  async has(id: string): Promise<boolean> {
    return (await (await this.db()).getKey('cards', id)) !== undefined;
  }

  async open(id: string): Promise<{ project: Project; link: KeptLink } | null> {
    const tx = (await this.db()).transaction(['cards', 'data']);
    const [card, data] = await Promise.all([tx.objectStore('cards').get(id), tx.objectStore('data').get(id)]);
    await tx.done;
    return card && data ? { project: parseProject(data.text), link: { id, version: card.version } } : null;
  }

  /** A second design that starts as this one. */
  async copy(id: string, name: string): Promise<void> {
    const tx = (await this.db()).transaction(['cards', 'data'], 'readwrite');
    const [card, data] = await Promise.all([tx.objectStore('cards').get(id), tx.objectStore('data').get(id)]);
    if (!card || !data) return tx.done;
    const next = newId();
    await Promise.all([
      tx.objectStore('cards').put({ ...card, id: next, version: newId(), name, savedAt: new Date().toISOString() }),
      tx.objectStore('data').put({ id: next, text: serializeProject({ ...parseProject(data.text), id: newId(), name }) }),
      tx.done,
    ]);
  }

  async remove(id: string): Promise<void> {
    const tx = (await this.db()).transaction(['cards', 'data'], 'readwrite');
    await Promise.all([tx.objectStore('cards').delete(id), tx.objectStore('data').delete(id), tx.done]);
  }
}
