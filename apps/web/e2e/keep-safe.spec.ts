/** Closing a split while its last cut is still being written, by real clicks and in the browser's own store: nothing is lost without a question, and what was kept opens again. */
import { expect, test, type Page } from '@playwright/test';
import { toSplit } from './places';
import { side } from './side';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1280, height: 800 } });
test.setTimeout(240_000);
const id = (page: Page, name: string) => page.getByTestId(name);
/** A post of 8 x 8 x 70 mm. */
const POST = `${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => `v ${i & 1 ? 8 : 0} ${i & 4 ? 70 : 0} ${i & 2 ? 0 : 8} 0.2 0.3 0.8`).join('\n')}\nf 1 3 4 2\nf 5 6 8 7\nf 1 2 6 5\nf 3 7 8 4\nf 1 5 7 3\nf 2 4 8 6\n`;
type Held = Window & { __go?: () => void; __room?: () => void };

test('a split closed while its last cut is being written', async ({ page }) => {
  const asked: string[] = [];
  page.on('dialog', (d) => { asked.push(d.message()); void d.dismiss(); });
  await page.goto('/');
  await toSplit(page);
  await id(page, 'model-input').setInputFiles({ name: 'post.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(POST) });
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 60_000 });
  await expect(id(page, 'model-busy')).toHaveCount(0);
  await side(page, 'cut', 'model-cut');
  await id(page, 'model-cut-flat').click();
  const cards = () => page.evaluate(() => new Promise<{ about: string }[]>((yes) => { indexedDB.open('charm-studio-models').onsuccess = (e) => { const db = (e.target as IDBOpenDBRequest).result; db.transaction('cards').objectStore('cards').getAll().onsuccess = (g) => { yes((g.target as IDBRequest).result as { about: string }[]); db.close(); }; }; }));
  await expect.poll(async () => (await cards()).map((c) => c.about)).toEqual(['Not cut yet']);
  // Something else is using the store, as another window may; and once it is done there is no room.
  await page.evaluate(() => new Promise<void>((yes) => {
    const w = window as Held, { put } = IDBObjectStore.prototype;
    let going = true;
    w.__go = () => { going = false; };
    w.__room = () => { IDBObjectStore.prototype.put = put; };
    IDBObjectStore.prototype.put = function (...a) { if (this.transaction.db.name === 'charm-studio-models') throw new DOMException('no room', 'QuotaExceededError'); return put.apply(this, a); };
    indexedDB.open('charm-studio-models').onsuccess = (e) => {
      const db = (e.target as IDBOpenDBRequest).result, store = db.transaction(['cards', 'recipes'], 'readwrite').objectStore('cards');
      const more = (): void => { store.count().onsuccess = () => { if (going) more(); else db.close(); }; };
      more();
      yes();
    };
  }));
  await id(page, 'model-cut-go').click();
  await expect(id(page, 'model-part')).toHaveCount(2);
  await id(page, 'model-close').click();
  // Nobody knows yet whether it is kept: it waits, and says so.
  await expect(page.locator('.toast', { hasText: 'still being kept' })).toBeVisible();
  expect(asked).toEqual([]);
  await expect(id(page, 'model-part')).toHaveCount(2);
  await page.evaluate(() => (window as Held).__go!());
  await expect.poll(() => asked).toHaveLength(1);
  expect(asked[0]).toContain('could not be kept');
  await expect(id(page, 'model-part')).toHaveCount(2);
  // With room again the next change is kept, and with it the cut.
  await page.evaluate(() => (window as Held).__room!());
  await id(page, 'undo').click();
  // A model without a cut has no list of parts; it is still open.
  await expect(id(page, 'model-part')).toHaveCount(0);
  await expect(id(page, 'model-close')).toBeVisible();
  await id(page, 'redo').click();
  await expect(id(page, 'model-part')).toHaveCount(2);
  await id(page, 'model-close').click();
  await expect(id(page, 'kept-model')).toContainText('2 parts');
  await id(page, 'kept-model').click();
  await expect(id(page, 'model-part')).toHaveCount(2, { timeout: 60_000 });
  expect(asked).toHaveLength(1);
});
