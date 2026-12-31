/** One 3D model in the 3D Editor and the 3D Splitter: opened once, changed in one and there in the other, and a split never lost without a question. On a made-up figure. SHOTS=<folder> saves pictures. */
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from './axe';
import { side } from './side';
import { openToy, toy } from './toy';
import { tile, toEdit, toSplit } from './places';
import { openCard } from './open';

test.use({ viewport: { width: 1440, height: 900 } });
interface Hook {
  viewport: unknown;
  useApp: { getState(): { results: Map<string, { bounds?: { min: number[]; max: number[] } }> }; setState(s: object): void };
  docStore: { project: { rootIds: string[]; nodes: Record<string, { name: string }> }; transact(label: string, change: (d: { rootIds: string[]; nodes: Record<string, { transform: { position: number[]; rotation: number[] } }> }) => void): void };
}
declare const window: Window & { __charmStudio: Hook };
const errors: string[] = [];
test.beforeEach(({ page }) => { errors.length = 0; page.on('pageerror', (e) => errors.push(e.message)); });
test.afterEach(() => { expect(errors, 'errors on the page').toEqual([]); });

const id = (page: Page, name: string) => page.getByTestId(name);
const shot = (page: Page, name: string) => (process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : null);
/** Names and outer sizes of the parts in the 3D Editor. */
const parts = (page: Page) => page.evaluate(() => {
  const cs = window.__charmStudio, { results } = cs.useApp.getState();
  return cs.docStore.project.rootIds.map((i) => { const b = results.get(i)?.bounds; return { name: cs.docStore.project.nodes[i]!.name, size: b ? b.max.map((v, k) => +(v - b.min[k]!).toFixed(1)) : null }; });
});
const size = async (page: Page) => (await parts(page)).map((p) => p.size);
const note = async (page: Page) => (await id(page, 'model-size-note').innerText()).replace(/\s+/g, ' ');
const toEditor = async (page: Page, count = 1) => {
  await toEdit(page);
  await expect.poll(async () => (await parts(page)).filter((p) => p.size).length, { timeout: 60_000 }).toBe(count);
  await expect(id(page, 'shared-busy')).toHaveCount(0);
};
const toSplitter = async (page: Page) => {
  await toSplit(page);
  await expect(id(page, 'model-split')).toBeVisible({ timeout: 60_000 });
  await expect(id(page, 'model-busy')).toHaveCount(0, { timeout: 60_000 });
  await expect(id(page, 'shared-busy')).toHaveCount(0);
};

test('a model opened in the 3D Splitter is in the 3D Editor, and what is changed there shows when one comes back', async ({ page }) => {
  test.setTimeout(240_000);
  await openToy(page);
  const before = await note(page);
  await id(page, 'view-left').click();
  await toEditor(page);
  await expect(page.locator('.doc-tab.on .doc-name')).toHaveText('Toy');
  const [first] = await size(page);
  expect(before).toContain(`${Math.round(first![2]!)} mm`);
  // Seen from the same side.
  const way = await page.evaluate(() => (window.__charmStudio.viewport as unknown as { cameraView(): { direction: number[] } }).cameraView().direction);
  expect(way[0]).toBeLessThan(-0.95);
  await shot(page, 'model-in-editor');
  // Nothing changed: back at once, and there again in the same tab.
  await toSplitter(page);
  expect(await note(page)).toBe(before);
  await expect(id(page, 'model-tab')).toHaveText(/Toy/);
  await toEditor(page);
  await expect(id(page, 'doc-tab')).toHaveCount(1);

  // Half as tall in the 3D Editor.
  await page.evaluate(() => { const cs = window.__charmStudio; cs.useApp.setState({ selection: [...cs.docStore.project.rootIds] }); });
  const tall = +(first![2]! / 2).toFixed(1);
  await openCard(page, 'Dimensions');
  await id(page, 'mesh-z').fill(String(tall));
  await id(page, 'mesh-z').press('Enter');
  await expect.poll(async () => (await size(page))[0]?.[2]).toBeCloseTo(tall, 0);
  await toSplitter(page);
  await expect(id(page, 'model-height')).toHaveValue(new RegExp(`^${Math.floor(tall)}`));
  await shot(page, 'half-in-splitter');

  // And the other way round.
  await tile(page, 'prepare');
  await id(page, 'model-height').fill('90');
  await id(page, 'model-height').press('Enter');
  await expect.poll(() => note(page)).toContain('90 mm');
  await expect(id(page, 'model-busy')).toHaveCount(0, { timeout: 60_000 });
  await toEditor(page);
  await expect.poll(async () => (await size(page))[0]?.[2]).toBeCloseTo(90, 1);
  // One step back brings the size from before.
  await id(page, 'undo').click();
  await expect.poll(async () => (await size(page))[0]?.[2]).toBeCloseTo(tall, 0);
  await id(page, 'redo').click();
  await expect.poll(async () => (await size(page))[0]?.[2]).toBeCloseTo(90, 1);
});

test('the parts of a split are in the 3D Editor, and a change there asks before the split is made again', async ({ page }) => {
  test.setTimeout(240_000);
  await openToy(page);
  // There before it is split too, so that the parts come into an open design.
  await toEditor(page);
  const [whole] = await size(page);
  await toSplitter(page);
  await side(page, 'cut', 'model-cut');
  await id(page, 'model-cut-flat').click();
  await expect(id(page, 'cut-place').first()).toBeVisible();
  await id(page, 'model-cut-go').click();
  await expect(id(page, 'model-part')).toHaveCount(3, { timeout: 60_000 });
  await expect(id(page, 'model-busy')).toHaveCount(0, { timeout: 60_000 });
  await toEditor(page, 3);
  // Each where it was in the model, not laid apart as parts that are added are.
  await page.waitForTimeout(1500);
  const all = await page.evaluate(() => { const b = [...window.__charmStudio.useApp.getState().results.values()].map((r) => r.bounds!); return [0, 1, 2].map((k) => Math.max(...b.map((x) => x.max[k]!)) - Math.min(...b.map((x) => x.min[k]!))); });
  all.forEach((v, k) => expect(v).toBeCloseTo(whole![k]!, 0));
  await shot(page, 'split-in-editor');
  // Laid apart in the 3D Editor: the split stays as it is.
  await page.evaluate(() => { const cs = window.__charmStudio; cs.docStore.transact('Move', (d) => { d.nodes[d.rootIds[1]!]!.transform.position[0] += 80; }); });
  await toSplitter(page);
  await expect(id(page, 'model-part')).toHaveCount(3);
  await expect(id(page, 'shared-ask')).toHaveCount(0);
  await toEditor(page, 3);
  // A part taken away goes along: it is deleted in the split as well, without a question.
  await page.evaluate(() => { const cs = window.__charmStudio; cs.useApp.setState({ selection: [cs.docStore.project.rootIds[1]!] }); });
  await id(page, 'viewport').press('Delete');
  await expect.poll(async () => (await parts(page)).length).toBe(2);
  await toSplitter(page);
  await expect(id(page, 'model-part')).toHaveCount(2, { timeout: 60_000 });
  await expect(id(page, 'shared-ask')).toHaveCount(0);
  await toEditor(page, 2);
  // One part mirrored: another shape, which the split cannot follow.
  await page.evaluate(() => { const cs = window.__charmStudio; cs.docStore.transact('Mirror', (d) => { d.nodes[d.rootIds[1]!]!.transform.mirror = [true, false, false]; }); });
  await toSplit(page);
  await expect(id(page, 'shared-ask')).toBeVisible({ timeout: 60_000 });
  expect((await new AxeBuilder({ page }).include('.shared-ask').analyze()).violations).toEqual([]);
  await shot(page, 'question');
  await id(page, 'shared-keep').click();
  await expect(id(page, 'model-part')).toHaveCount(2);
  // Not asked again for the same change, and asked for the next one.
  await toEditor(page, 2);
  await toSplitter(page);
  await expect(id(page, 'shared-ask')).toHaveCount(0);
  await toEditor(page, 2);
  await page.evaluate(() => { const cs = window.__charmStudio; cs.docStore.transact('Turn', (d) => { d.nodes[d.rootIds[0]!]!.transform.rotation = [0, 0, 90]; }); });
  await toSplit(page);
  await id(page, 'shared-use').click();
  // One piece again, so no list of parts; the one with the split is still in Your 3D models.
  await expect(id(page, 'model-parts')).toHaveCount(0, { timeout: 60_000 });
  await expect(id(page, 'model-busy')).toHaveCount(0, { timeout: 60_000 });
  await tile(page, 'prepare');
  await expect(id(page, 'model-size-note')).toBeVisible();
  await shot(page, 'changed-shape');
  await id(page, 'model-tab').click({ button: 'right' });
  await id(page, 'model-menu-close').click();
  await expect(id(page, 'kept-model')).toHaveCount(2);
});

test('a page that is closed before its design was stored has it again after the reload, not an empty plate', async ({ page }) => {
  test.setTimeout(240_000);
  await openToy(page);
  await toEditor(page);
  await toSplitter(page);
  await toEditor(page);
  const before = await page.evaluate(() => window.__charmStudio.docStore.project.rootIds), full = await size(page);
  // What a slow computer can do: neither the snapshot nor the last write of the closing page arrives.
  await page.evaluate(async () => {
    const { storage } = window.__charmStudio as unknown as { storage: { clearAutosave(): Promise<void>; endSession(): void } };
    storage.endSession = () => undefined;
    await storage.clearAutosave();
  });
  await page.reload();
  await toEditor(page);
  expect(await page.evaluate(() => window.__charmStudio.docStore.project.rootIds)).toEqual(before);
  expect(await size(page)).toEqual(full);
  await expect(id(page, 'doc-tab')).toHaveCount(1);
  await expect(id(page, 'welcome')).toHaveCount(0);
});

test('after a reload the newest is open: that of My designs when the last snapshot is from before it, also when the clock was set back', async ({ page }) => {
  test.setTimeout(240_000);
  await openToy(page);
  await toEditor(page);
  await page.evaluate(() => {
    const cs = window.__charmStudio as unknown as Hook & { was: unknown };
    cs.was = cs.docStore.project;
    cs.docStore.transact('Turn', (d) => { d.nodes[d.rootIds[0]!]!.transform.rotation = [0, 0, 30]; });
  });
  // Going to the other tab keeps it in My designs.
  await toSplitter(page);
  await toEditor(page);
  const turn = () => page.evaluate(() => { const { rootIds, nodes } = window.__charmStudio.docStore.project; return (nodes[rootIds[0]!] as unknown as { transform: { rotation: number[] } } | undefined)?.transform.rotation[2]; });
  expect(await turn()).toBe(30);
  await page.evaluate(async () => {
    const { storage, was } = window.__charmStudio as unknown as { was: unknown; storage: { cancelAutosave(): void; saveNow(p: unknown): Promise<string>; endSession(): void } };
    storage.cancelAutosave();
    storage.endSession = () => undefined;
    const savedAt = await storage.saveNow(was);
    await new Promise<void>((done, no) => {
      const open = indexedDB.open('web-cad');
      open.onerror = () => no(open.error);
      open.onsuccess = () => {
        const tx = open.result.transaction('autosave', 'readwrite'), store = tx.objectStore('autosave'), all = store.getAll();
        all.onsuccess = () => { for (const r of all.result) if (r.savedAt === savedAt) store.put({ ...r, savedAt: new Date(Date.now() + 3_600_000).toISOString() }); };
        tx.oncomplete = () => { open.result.close(); done(); };
      };
    });
  });
  await page.reload();
  await toEditor(page);
  await expect.poll(turn).toBe(30);
  await expect(id(page, 'doc-tab')).toHaveCount(1);
});

test('a full storage is said at once, and the last change is still there after a reload', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto('/');
  await toEdit(page);
  await page.evaluate(() => {
    const { put } = IDBObjectStore.prototype;
    IDBObjectStore.prototype.put = function (...a) { if (['web-cad', 'web-cad-designs'].includes(this.transaction.db.name)) throw new DOMException('no room', 'QuotaExceededError'); return put.apply(this, a); };
    const cs = window.__charmStudio as unknown as { docStore: unknown; commands: { addPrimitive(s: unknown, k: string, o: object): void } };
    cs.commands.addPrimitive(cs.docStore, 'box', {});
  });
  const said = page.locator('.toast', { hasText: 'storage for the app is full. Your last changes are not saved. Save a file now.' });
  await expect(said).toBeVisible();
  await expect(said.getByRole('button', { name: 'Save a file' })).toBeVisible();
  await shot(page, 'storage-full');
  const before = await page.evaluate(() => window.__charmStudio.docStore.project.rootIds);
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.__charmStudio.docStore.project.rootIds)).toEqual(before);
  await expect(said).toHaveCount(0);
});

test('a file opened in the 3D Editor is in the 3D Splitter without opening it again', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto('/');
  await toEdit(page);
  await id(page, 'open-input').setInputFiles({ name: 'Toy.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(await toy()) });
  await id(page, 'open-shapes').click();
  await expect.poll(async () => (await size(page))[0], { timeout: 60_000 }).toBeTruthy();
  const [was] = await size(page);
  await toSplitter(page);
  await expect(id(page, 'model-tab')).toHaveText(/Toy/);
  expect(await note(page)).toContain(`${Math.round(was![2]!)} mm`);
  // Turned in the 3D Editor: turned here.
  await toEditor(page);
  await page.evaluate(() => { const cs = window.__charmStudio; cs.docStore.transact('Turn', (d) => { d.nodes[d.rootIds[0]!]!.transform.rotation = [90, 0, 0]; }); });
  await expect.poll(async () => (await size(page))[0]?.[1]).toBeCloseTo(was![2]!, 0);
  await toSplitter(page);
  await expect.poll(() => note(page)).toContain(`${Math.round(was![1]!)} mm`);
  // After a reload both still belong together: the same part of the same size, not a new one.
  await expect(page.getByText('Kept on this computer')).toBeVisible();
  const said = await note(page);
  await toEditor(page);
  const before = await page.evaluate(() => window.__charmStudio.docStore.project.rootIds), full = await size(page);
  expect(full[0]![2]).toBeGreaterThan(10);
  await page.waitForTimeout(500);
  await page.reload();
  await toEditor(page);
  await toSplitter(page);
  await expect(id(page, 'model-tab')).toHaveText(/Toy/);
  await expect(id(page, 'model-size-note')).toHaveText(said);
  await toEditor(page);
  expect(await page.evaluate(() => window.__charmStudio.docStore.project.rootIds)).toEqual(before);
  expect(await size(page)).toEqual(full);
  await expect(id(page, 'doc-tab')).toHaveCount(1);
});

test('a part that is not wanted is deleted: gone from the list, the 3D Editor and after a reload, and Undo brings it back', async ({ page }) => {
  test.setTimeout(240_000);
  await openToy(page);
  // The only part cannot be taken away.
  await expect(id(page, 'part-delete')).toHaveCount(0);
  await side(page, 'cut', 'model-cut');
  await id(page, 'model-cut-flat').click();
  await expect(id(page, 'cut-place').first()).toBeVisible();
  await id(page, 'model-cut-go').click();
  await expect(id(page, 'model-part')).toHaveCount(3, { timeout: 60_000 });
  const still = () => expect(id(page, 'model-busy')).toHaveCount(0, { timeout: 60_000 }), names = () => id(page, 'model-part').locator('span:first-of-type').allInnerTexts(), sizes = () => id(page, 'part-size').allInnerTexts();
  await still();
  const before = await names(), was = await sizes();
  await id(page, 'part-delete').nth(1).click();
  await expect(id(page, 'model-part')).toHaveCount(2);
  await still();
  // The others are as they were, by name and size.
  expect(await names()).toEqual([before[0], before[2]]);
  expect(await sizes()).toEqual([was[0], was[2]]);
  await expect(page.getByText('Undo brings it back.')).toBeVisible();
  await shot(page, 'part-deleted');
  await expect(id(page, 'undo')).toHaveAccessibleName(/Bring the deleted part back/);
  await id(page, 'undo').click();
  await expect(id(page, 'model-part')).toHaveCount(3);
  await still();
  expect(await names()).toEqual(before);
  await expect(id(page, 'redo')).toHaveAccessibleName(/Delete the part again/);
  await id(page, 'redo').click();
  await expect(id(page, 'model-part')).toHaveCount(2);
  await still();
  // Two parts in the 3D Editor as well, and still two when one comes back, with no question.
  await toEditor(page, 2);
  await toSplitter(page);
  await expect(id(page, 'shared-ask')).toHaveCount(0);
  await expect(id(page, 'model-part')).toHaveCount(2);
  // Kept: made again from its steps after a reload, without the part.
  await page.waitForTimeout(1500);
  await page.reload();
  await toSplit(page);
  if (!(await id(page, 'model-part').first().isVisible().catch(() => false))) await id(page, 'kept-model').first().click({ timeout: 10_000 }).catch(() => undefined);
  await expect(id(page, 'model-part')).toHaveCount(2, { timeout: 90_000 });
  await still();
  expect(await sizes()).toEqual([was[0], was[2]]);
  // The last but one goes, and what is left is the only part again.
  // It was hidden: with no list to show it again it comes back by itself.
  await page.getByRole('button', { name: /^Hide / }).nth(1).click();
  await id(page, 'part-delete').first().click();
  await expect(id(page, 'part-delete')).toHaveCount(0);
  await still();
  // It can be cut on, and it is what the 3D Editor has.
  await expect(id(page, 'tool-click')).toBeEnabled({ timeout: 60_000 });
  await expect(id(page, 'part-delete')).toHaveCount(0);
  await page.waitForTimeout(1500); // the six small pictures follow
  await shot(page, 'one-part-left');
  await toEditor(page, 1);
});
