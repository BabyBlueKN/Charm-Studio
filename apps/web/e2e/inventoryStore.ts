/** What the Inventory has stored in the browser (packages/persistence, inventory.ts), read and changed as another window would. */
import type { Page } from '@playwright/test';

export interface StoredList { rows: { key: string; at: number; item: { colour: string; rolls: number; left: number | null; notes: string } }[] }
/** Null: nothing is stored yet. The app has opened the store before. */
export const storedList = (page: Page): Promise<StoredList | null> => page.evaluate(() => new Promise<StoredList | null>((done, fail) => {
  const q = indexedDB.open('charm-studio-inventory');
  q.onerror = () => fail(q.error);
  q.onsuccess = () => { const db = q.result, got = db.transaction('kept').objectStore('kept').get('filaments'); got.onsuccess = () => { db.close(); done(got.result ? JSON.parse(got.result as string) as StoredList : null); }; got.onerror = () => fail(got.error); };
}));
export const storeList = (page: Page, list: StoredList): Promise<void> => page.evaluate((text) => new Promise<void>((done, fail) => {
  const q = indexedDB.open('charm-studio-inventory');
  q.onerror = () => fail(q.error);
  q.onsuccess = () => { const db = q.result, tx = db.transaction('kept', 'readwrite'); tx.objectStore('kept').put(text, 'filaments'); tx.oncomplete = () => { db.close(); done(); }; tx.onerror = () => fail(tx.error); };
}), JSON.stringify(list));
/** Every other change waits from now on, until `letGo` or until this page is gone. */
export const holdStore = (page: Page): Promise<void> => page.evaluate(() => new Promise<void>((begun, fail) => {
  const q = indexedDB.open('charm-studio-inventory');
  q.onerror = () => fail(q.error);
  q.onsuccess = () => {
    const db = q.result, store = db.transaction('kept', 'readwrite').objectStore('kept'), w = window as unknown as { held?: boolean };
    w.held = true;
    const again = (): void => { if (!w.held) return db.close(); store.get('none').onsuccess = again; };
    store.get('none').onsuccess = () => { begun(); again(); };
  };
}));
export const letGo = (page: Page): Promise<void> => page.evaluate(() => { (window as unknown as { held?: boolean }).held = false; });
