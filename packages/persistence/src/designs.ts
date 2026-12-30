import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { newId } from '@charm-studio/core';
import { isLong, projectBlob, textIn, toStore, type Stored } from './longText';
import { withRoom, type ResultLibrary } from './results';
import { stepOf } from './steps';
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
  /** That version has everything of this window up to this step (`steps.ts`). Missing: from before there were steps. */
  step?: number;
  /** Of a copied browser tab that did not change yet. `id` is then the entry it gets with its first change: that of the original is never its own. */
  copy?: true;
  /** Of such a copy: the entry that had all of it when it was copied. Missing when the original had changes that were in no entry yet. */
  of?: string;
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
  /** The version that was last known to be in the folder on the owner's computer as well (W-27). The same as `version`: it is copied. */
  copied?: string;
  /** Entries it was before it moved apart, and the version it had here right after. A snapshot can still name those (`follow`). Only on this device. */
  was?: { id: string; version: string; as: string }[];
}

interface DesignsDB extends DBSchema {
  cards: { key: string; value: DesignCard };
  data: { key: string; value: { id: string; text: Stored } };
}

export class DesignLibrary {
  private dbp: Promise<IDBPDatabase<DesignsDB>> | null = null;
  /** `results`: what goes when there is no room for a design. */
  constructor(private readonly dbName = 'web-cad-designs', private readonly results: Pick<ResultLibrary, 'clear'> | null = null) {}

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
  keep(project: Project, card: Pick<DesignCard, 'name' | 'about' | 'picture'>, link: KeptLink | null): Promise<{ link: KeptLink; apart: boolean }> {
    return withRoom(this.results, () => this.write(project, card, link));
  }
  private async write(project: Project, card: Pick<DesignCard, 'name' | 'about' | 'picture'>, link: KeptLink | null): Promise<{ link: KeptLink; apart: boolean }> {
    const step = stepOf(project), text = isLong(project) ? await projectBlob(project) : serializeProject(project);
    const tx = (await this.db()).transaction(['cards', 'data'], 'readwrite');
    const cards = tx.objectStore('cards');
    const now = link ? await cards.get(link.id) : undefined;
    const apart = !!link && !!now && now.version !== link.version;
    const next = { id: link && !apart ? link.id : newId(), version: newId() };
    // The long one first: when the browser refuses it, no card names a design that is not there.
    await Promise.all([
      tx.objectStore('data').put({ id: next.id, text }),
      cards.put({ ...card, picture: card.picture ?? (apart ? null : now?.picture ?? null), ...next, savedAt: new Date().toISOString(), ...(!apart && now?.copied && { copied: now.copied }), ...(!apart && now?.was && { was: now.was }) }),
      tx.done,
    ]);
    return { link: { ...next, step }, apart };
  }

  async has(id: string): Promise<boolean> {
    return (await (await this.db()).getKey('cards', id)) !== undefined;
  }

  async open(id: string): Promise<{ project: Project; link: KeptLink } | null> {
    const tx = (await this.db()).transaction(['cards', 'data']);
    const [card, data] = await Promise.all([tx.objectStore('cards').get(id), tx.objectStore('data').get(id)]);
    await tx.done;
    return card && data ? { project: parseProject(await textIn(data.text)), link: { id, version: card.version, step: 0 } } : null;
  }

  /** A second design that starts as this one. */
  async copy(id: string, name: string): Promise<void> {
    const at = await this.read(id);
    if (!at) return;
    const { card } = at, next = newId();
    delete card.copied;
    delete card.was;
    // First: when the design cannot be read or written, no entry is made without one.
    const text = toStore(serializeProject({ ...parseProject(at.text), id: newId(), name }));
    const tx = (await this.db()).transaction(['cards', 'data'], 'readwrite');
    await Promise.all([
      tx.objectStore('data').put({ id: next, text }),
      tx.objectStore('cards').put({ ...card, id: next, version: newId(), name, savedAt: new Date().toISOString() }),
      tx.done,
    ]);
  }

  // ---------------------------------------------------------------- with the folder on the computer (W-27)

  /** A design as it is stored, to copy it. */
  async read(id: string): Promise<{ card: DesignCard; text: string } | null> {
    const tx = (await this.db()).transaction(['cards', 'data']);
    const [card, data] = await Promise.all([tx.objectStore('cards').get(id), tx.objectStore('data').get(id)]);
    await tx.done;
    return card && data ? { card, text: await textIn(data.text) } : null;
  }

  /** The folder has this version now. */
  async setCopied(id: string, version: string): Promise<void> {
    const tx = (await this.db()).transaction('cards', 'readwrite'), card = await tx.store.get(id);
    if (card) await tx.store.put({ ...card, copied: version });
    await tx.done;
  }

  /**
   * A design from the folder, checked first. One that has changes here that were not copied yet stays as it is. `had`: the version that was here when
   * it was asked for, null for none. When another is here by now, a newer one came meanwhile, or it was deleted: then this answer is too late.
   */
  async take(card: DesignCard, text: string, had: string | null): Promise<void> {
    const clean = toStore(serializeProject(parseProject(text)));
    const tx = (await this.db()).transaction(['cards', 'data'], 'readwrite'), now = await tx.objectStore('cards').get(card.id);
    if ((now?.version ?? null) === had && (!now || now.version === now.copied)) await Promise.all([
      tx.objectStore('data').put({ id: card.id, text: clean }),
      tx.objectStore('cards').put({ ...card, copied: card.version }),
    ]);
    await tx.done;
  }

  /** The folder has another version of this design, so this one goes on as a design of its own. Null when it was changed here meanwhile. */
  async moveApart(at: KeptLink, name: string): Promise<KeptLink | null> {
    const was = await this.read(at.id);
    if (!was || was.card.version !== at.version) return null;
    const text = toStore(serializeProject({ ...parseProject(was.text), id: newId(), name }));
    const tx = (await this.db()).transaction(['cards', 'data'], 'readwrite'), cards = tx.objectStore('cards'), data = tx.objectStore('data');
    const card = await cards.get(at.id);
    // The same version has the same design, so what was read before is still it.
    if (!card || card.version !== at.version) return tx.done.then(() => null);
    const next: KeptLink = { id: newId(), version: newId() };
    delete card.copied;
    // What had this version as its own has the next one now.
    const moves = [...(card.was ?? []).map((w) => (w.as === at.version ? { ...w, as: next.version } : w)), { id: at.id, version: at.version, as: next.version }].slice(-5);
    await Promise.all([
      data.put({ id: next.id, text }), cards.put({ ...card, ...next, name, was: moves }),
      cards.delete(at.id), data.delete(at.id), tx.done,
    ]);
    return next;
  }

  /** Where the version in this link is now: its page can have ended before its snapshot was told that the design moved apart. */
  async follow(link: KeptLink): Promise<KeptLink> {
    for (const c of await this.list()) for (const w of c.was ?? []) if (w.id === link.id && w.version === link.version) return { ...link, id: c.id, version: w.as };
    return link;
  }

  /** Whether the entry a copied tab came from was deleted since. One that moved apart is still there. False when it is not known which that was. */
  async originalGone({ of }: KeptLink): Promise<boolean> {
    return of !== undefined && !(await this.list()).some((c) => c.id === of || c.was?.some((w) => w.id === of));
  }

  /** Deleted on the other device: gone here too, unless it has changes that were never copied. */
  async removeCopied(id: string): Promise<void> {
    const tx = (await this.db()).transaction(['cards', 'data'], 'readwrite'), card = await tx.objectStore('cards').get(id);
    if (card && card.version === card.copied) await Promise.all([tx.objectStore('cards').delete(id), tx.objectStore('data').delete(id)]);
    await tx.done;
  }

  /** Deletes the version the person saw. False when another window kept a newer one since: that stays. */
  async remove(id: string, version: string): Promise<boolean> {
    const tx = (await this.db()).transaction(['cards', 'data'], 'readwrite'), card = await tx.objectStore('cards').get(id), newer = !!card && card.version !== version;
    if (!newer) await Promise.all([tx.objectStore('cards').delete(id), tx.objectStore('data').delete(id)]);
    await tx.done;
    return !newer;
  }
}
