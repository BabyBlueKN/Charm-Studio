import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { newId } from '@charm-studio/core';
import { bytesIn, bytesToStore, type StoredBytes } from './longText';
import { sumOf, withRoom, type ResultLibrary } from './results';

/**
 * 3D models opened in the 3D Splitter. The file is kept exactly as it came, once; what was done to it is a short list of
 * steps beside it, so saving after every cut writes almost nothing. `recipe` belongs to the app and is not looked into here.
 */
export interface ModelCard {
  id: string;
  name: string;
  savedAt: string;
  bytes: number;
  /** For example "3 parts". */
  about: string;
  /** Small JPEG as a data address. */
  picture: string | null;
}
interface ModelsDB extends DBSchema {
  cards: { key: string; value: ModelCard };
  /** `data`: a large file as a Blob, as Chrome takes no more than 127 MB in one value and ends the tab when it gets more (longText.ts). `source`: which file it is, the same for each model made from it; missing: a file of its own. */
  files: { key: string; value: { id: string; fileName: string; data: StoredBytes; source?: string } };
  /** `rev`: how many times other steps were kept; missing (0) in those from before 2026-12-27. */
  recipes: { key: string; value: { id: string; recipe: unknown; rev?: number } };
}
/** Which steps of a model a window has seen last; `keep` moves it on. */
export interface Seen { rev: number }
type Change = Partial<Pick<ModelCard, 'name' | 'about' | 'picture'>>;

export class ModelLibrary {
  private dbp: Promise<IDBPDatabase<ModelsDB>> | null = null;
  /** `results`: what was worked out from these models. It makes room for them, and what belongs to a deleted one goes with it. */
  constructor(private readonly dbName = 'charm-studio-models', private readonly results: ResultLibrary | null = null) {}

  private db(): Promise<IDBPDatabase<ModelsDB>> {
    this.dbp ??= openDB<ModelsDB>(this.dbName, 1, {
      upgrade(db) {
        for (const s of ['cards', 'files', 'recipes'] as const) db.createObjectStore(s, { keyPath: 'id' });
      },
    }).catch((e: unknown) => {
      this.dbp = null;
      throw e;
    });
    return this.dbp;
  }

  /** Newest first. */
  async list(): Promise<ModelCard[]> {
    return (await (await this.db()).getAll('cards')).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  }

  add(fileName: string, data: ArrayBuffer, name: string, recipe: unknown, source?: string): Promise<string> {
    return withRoom(this.results, () => this.write(fileName, data, name, recipe, source));
  }
  private async write(fileName: string, data: ArrayBuffer, name: string, recipe: unknown, source?: string): Promise<string> {
    const id = newId(), tx = (await this.db()).transaction(['cards', 'files', 'recipes'], 'readwrite');
    await Promise.all([
      tx.objectStore('files').put({ id, fileName, data: bytesToStore(data), ...(source && { source }) }),
      tx.objectStore('recipes').put({ id, recipe }),
      tx.objectStore('cards').put({ id, name, bytes: data.byteLength, savedAt: new Date().toISOString(), about: '', picture: null }),
      tx.done,
    ]);
    return id;
  }

  /**
   * False when the model was deleted meanwhile, for example in another window. With `seen`, 'changed' when another window kept other steps
   * since: then nothing is written, and `copy` keeps both.
   */
  keep(id: string, recipe: unknown, change: Change, seen?: Seen): Promise<boolean | 'changed'> {
    return withRoom(this.results, () => this.change(id, recipe, change, seen));
  }
  private async change(id: string, recipe: unknown, change: Change, seen?: Seen): Promise<boolean | 'changed'> {
    const tx = (await this.db()).transaction(['cards', 'recipes'], 'readwrite');
    const [card, was] = await Promise.all([tx.objectStore('cards').get(id), tx.objectStore('recipes').get(id)]);
    // The same steps again, such as with a new picture, are no change.
    const rev = was?.rev ?? 0, same = JSON.stringify(was?.recipe) === JSON.stringify(recipe), other = !!card && !!seen && !same && seen.rev !== rev, next = same ? rev : rev + 1;
    if (card && !other) await Promise.all([tx.objectStore('cards').put({ ...card, ...change, savedAt: new Date().toISOString() }), tx.objectStore('recipes').put({ id, recipe, rev: next })]);
    await tx.done;
    if (card && !other && seen) seen.rev = next;
    return other ? 'changed' : !!card;
  }

  /** The same file with other steps, as a model of its own with a name that is not taken yet. Null when the model was deleted meanwhile. */
  copy(id: string, recipe: unknown, change: Change): Promise<{ id: string; name: string } | null> {
    return withRoom(this.results, () => this.copied(id, recipe, change));
  }
  private async copied(id: string, recipe: unknown, change: Change): Promise<{ id: string; name: string } | null> {
    const tx = (await this.db()).transaction(['cards', 'files', 'recipes'], 'readwrite'), own = newId();
    const [cards, file] = await Promise.all([tx.objectStore('cards').getAll(), tx.objectStore('files').get(id)]), card = cards.find((c) => c.id === id);
    const taken = new Set(cards.map((c) => c.name)), base = (change.name ?? card?.name ?? '').replace(/ \(\d+\)$/, '');
    let name = base;
    for (let i = 2; taken.has(name); i++) name = `${base} (${i})`;
    if (card && file) await Promise.all([
      tx.objectStore('files').put({ ...file, id: own, source: file.source ?? id }),
      tx.objectStore('recipes').put({ id: own, recipe }),
      tx.objectStore('cards').put({ ...card, ...change, id: own, name, savedAt: new Date().toISOString() }),
    ]);
    await tx.done;
    return card && file ? { id: own, name } : null;
  }

  async open(id: string): Promise<{ card: ModelCard; fileName: string; data: ArrayBuffer; recipe: unknown; rev: number; source: string } | null> {
    const tx = (await this.db()).transaction(['cards', 'files', 'recipes']);
    const [card, file, recipe] = await Promise.all([tx.objectStore('cards').get(id), tx.objectStore('files').get(id), tx.objectStore('recipes').get(id)]);
    await tx.done;
    return card && file ? { card, fileName: file.fileName, data: await bytesIn(file.data), recipe: recipe?.recipe, rev: recipe?.rev ?? 0, source: file.source ?? id } : null;
  }

  async remove(id: string): Promise<void> {
    // Read first: a Blob is not there any more once its entry is gone. One that cannot be read does not stop the deleting.
    const db = await this.db(), file = this.results && (await db.get('files', id)), sum = file ? await bytesIn(file.data).then(sumOf, () => null) : null, tx = db.transaction(['cards', 'files', 'recipes'], 'readwrite');
    await Promise.all([...(['cards', 'files', 'recipes'] as const).map((s) => tx.objectStore(s).delete(id)), tx.done]);
    if (sum) void this.results!.forget(sum);
  }
}
