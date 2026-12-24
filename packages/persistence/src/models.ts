import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { newId } from '@charm-studio/core';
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
  files: { key: string; value: { id: string; fileName: string; data: ArrayBuffer } };
  recipes: { key: string; value: { id: string; recipe: unknown } };
}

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

  add(fileName: string, data: ArrayBuffer, name: string, recipe: unknown): Promise<string> {
    return withRoom(this.results, () => this.write(fileName, data, name, recipe));
  }
  private async write(fileName: string, data: ArrayBuffer, name: string, recipe: unknown): Promise<string> {
    const id = newId(), tx = (await this.db()).transaction(['cards', 'files', 'recipes'], 'readwrite');
    await Promise.all([
      tx.objectStore('files').put({ id, fileName, data }),
      tx.objectStore('recipes').put({ id, recipe }),
      tx.objectStore('cards').put({ id, name, bytes: data.byteLength, savedAt: new Date().toISOString(), about: '', picture: null }),
      tx.done,
    ]);
    return id;
  }

  /** False when the model was deleted meanwhile, for example in another window. */
  keep(id: string, recipe: unknown, change: Partial<Pick<ModelCard, 'name' | 'about' | 'picture'>>): Promise<boolean> {
    return withRoom(this.results, () => this.change(id, recipe, change));
  }
  private async change(id: string, recipe: unknown, change: Partial<Pick<ModelCard, 'name' | 'about' | 'picture'>>): Promise<boolean> {
    const tx = (await this.db()).transaction(['cards', 'recipes'], 'readwrite');
    const card = await tx.objectStore('cards').get(id);
    if (card) await Promise.all([tx.objectStore('cards').put({ ...card, ...change, savedAt: new Date().toISOString() }), tx.objectStore('recipes').put({ id, recipe })]);
    await tx.done;
    return !!card;
  }

  async open(id: string): Promise<{ card: ModelCard; fileName: string; data: ArrayBuffer; recipe: unknown } | null> {
    const tx = (await this.db()).transaction(['cards', 'files', 'recipes']);
    const [card, file, recipe] = await Promise.all([tx.objectStore('cards').get(id), tx.objectStore('files').get(id), tx.objectStore('recipes').get(id)]);
    await tx.done;
    return card && file ? { card, fileName: file.fileName, data: file.data, recipe: recipe?.recipe } : null;
  }

  async remove(id: string): Promise<void> {
    const db = await this.db(), file = this.results && (await db.get('files', id)), tx = db.transaction(['cards', 'files', 'recipes'], 'readwrite');
    await Promise.all([...(['cards', 'files', 'recipes'] as const).map((s) => tx.objectStore(s).delete(id)), tx.done]);
    if (file) void this.results!.forget(sumOf(file.data));
  }
}
