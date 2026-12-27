/**
 * Photos of prints (W-72g), only in this browser: made small, which also takes the place and time out of them. `of` is the `photoKey` of the entry a photo belongs to: a later answer about the same print, also from the other device, does not take the photo over.
 * A photo goes with its entry, whoever removed that: this window, another one, or the other device. So this is watched all the time (App.tsx), not only on a page.
 */
import { keptKeys, useLearning } from './learning';

const DB = 'charm-studio-print-photos', STORE = 'photos', SIDE = 1280, MOST = 100;

function work<T>(mode: IDBTransactionMode, what: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((ok, no) => {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onerror = () => no(open.error);
    open.onsuccess = () => {
      const db = open.result, tx = db.transaction(STORE, mode), r = what(tx.objectStore(STORE));
      tx.oncomplete = () => ok(r.result);
      tx.onabort = () => no(tx.error);
      db.close();
    };
  });
}

/** False when it is no picture, or could not be stored. */
export async function keepPhoto(of: string, file: Blob): Promise<boolean> {
  try {
    const bmp = await createImageBitmap(file), k = Math.min(1, SIDE / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bmp.width * k));
    c.height = Math.max(1, Math.round(bmp.height * k));
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    const small = await new Promise<Blob | null>((done) => c.toBlob(done, 'image/jpeg', 0.85));
    if (!small || (await photosKept()).length >= MOST) return false;
    await work('readwrite', (s) => s.put(small, of));
    // The entry may have been removed while the photo was made small.
    return (await tidyPhotos()).includes(of);
  } catch { return false; }
}
export const photosKept = async (): Promise<string[]> => { try { return (await work('readonly', (s) => s.getAllKeys())).map(String); } catch { return []; } };
export const photoOf = async (of: string): Promise<Blob | null> => { try { return ((await work('readonly', (s) => s.get(of))) as Blob | undefined) ?? null; } catch { return null; } };
/** Takes away the photos of entries that are gone. Those that are left. */
export async function tidyPhotos(): Promise<string[]> {
  const left: string[] = [];
  for (const k of await photosKept()) { const kept = keptKeys(); if (!kept || kept.has(k)) left.push(k); else await work('readwrite', (s) => s.delete(k)).catch(() => undefined); }
  return left;
}
useLearning.subscribe(() => void tidyPhotos());
void tidyPhotos();
