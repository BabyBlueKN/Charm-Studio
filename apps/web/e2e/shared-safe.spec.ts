/**
 * Between the 3D Editor and the 3D Splitter nothing is lost: what was done on both sides since the last time, in two browser tabs, before
 * a reload or after Undo. What there was stays in Your 3D models or in a tab of its own. On a made-up figure.
 */
import { expect, test, type Page } from '@playwright/test';
import { side } from './side';
import { openToy } from './toy';
import { tile, toEdit, toSplit } from './places';

test.use({ viewport: { width: 1440, height: 900 } });
interface Node { name: string; transform: { position: number[]; mirror: boolean[] } }
interface Hook {
  useApp: { getState(): { results: Map<string, { bounds?: { min: number[]; max: number[] } }> }; setState(s: object): void };
  commands: { addPrimitive(store: unknown, kind: string, opts: object): void };
  docStore: { project: { rootIds: string[]; nodes: Record<string, Node> }; transact(label: string, change: (d: { rootIds: string[]; nodes: Record<string, Node> }) => void): void };
}
declare const window: Window & { __charmStudio: Hook };
const errors: string[] = [];
test.beforeEach(({ page }) => { test.setTimeout(300_000); errors.length = 0; page.on('pageerror', (e) => errors.push(e.message)); });
test.afterEach(() => { expect(errors, 'errors on the page').toEqual([]); });

const id = (page: Page, name: string) => page.getByTestId(name);
/** The parts in the 3D Editor: their places in the design, names and outer sizes. */
const parts = (page: Page) => page.evaluate(() => {
  const cs = window.__charmStudio, { results } = cs.useApp.getState();
  return cs.docStore.project.rootIds.map((i) => { const b = results.get(i)?.bounds; return { id: i, name: cs.docStore.project.nodes[i]!.name, size: b ? b.max.map((v, k) => +(v - b.min[k]!).toFixed(1)) : null }; });
});
const tall = async (page: Page) => (await parts(page))[0]?.size?.[2] ?? 0;
const calm = async (page: Page) => {
  await expect(id(page, 'shared-busy')).toHaveCount(0, { timeout: 60_000 });
  await expect(id(page, 'model-busy')).toHaveCount(0, { timeout: 60_000 });
};
const toEditor = async (page: Page, count = 1) => {
  await toEdit(page);
  await calm(page);
  await expect.poll(async () => (await parts(page)).filter((p) => p.size).length, { timeout: 60_000 }).toBe(count);
};
const toSplitter = async (page: Page) => {
  await toSplit(page);
  await expect(id(page, 'model-split')).toBeVisible({ timeout: 60_000 });
  await calm(page);
};
const height = async (page: Page, mm: number) => {
  await tile(page, 'prepare');
  await id(page, 'model-height').fill(String(mm));
  await id(page, 'model-height').press('Enter');
  await expect(id(page, 'model-size-note')).toContainText(`${mm} mm`, { timeout: 60_000 });
  await calm(page);
};
const cut = async (page: Page, way: 'flat' | 'side', count: number) => {
  await side(page, 'cut', 'model-cut');
  await id(page, `model-cut-${way}`).click();
  // A list of places is only there when there are several.
  await expect(id(page, 'model-cut-go')).toBeEnabled({ timeout: 60_000 });
  await id(page, 'model-cut-go').click();
  await expect(id(page, 'model-part')).toHaveCount(count, { timeout: 60_000 });
  await calm(page);
};
interface Kept { id: string; name: string; about: string; tallMm: number; cuts: { part: string; plane?: { normal: number[]; point: number[] } }[]; pose?: number[]; version: number }
/** What is stored in Your 3D models, the last used first. `change`: what to make of the steps first, as a program that cuts otherwise would find them. */
const kept = (page: Page, change?: 'cut goes nowhere'): Promise<Kept[]> => page.evaluate(async (what) => {
  const done = <T,>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const db = await done(indexedDB.open('charm-studio-models')), tx = db.transaction(['cards', 'recipes'], 'readwrite');
  const cards = await done(tx.objectStore('cards').getAll()) as { id: string; name: string; about: string; savedAt: string }[], recipes = await done(tx.objectStore('recipes').getAll()) as { id: string; recipe: Omit<Kept, 'id' | 'name' | 'about'> }[];
  if (what) for (const r of recipes) if (r.recipe.cuts[0]?.plane) { r.recipe.cuts[0].plane.point = [0, 0, 9999]; await done(tx.objectStore('recipes').put(r)); }
  db.close();
  return cards.sort((a, b) => b.savedAt.localeCompare(a.savedAt)).map((c) => ({ ...recipes.find((r) => r.id === c.id)!.recipe, id: c.id, name: c.name, about: c.about }));
}, change);
/** Until what is on screen is written down. */
const written = async (page: Page, ok: (list: Kept[]) => boolean) => expect.poll(async () => ok(await kept(page)), { timeout: 60_000 }).toBe(true);

test('a part mirrored in the 3D Editor and another cut in the 3D Splitter: both stay', async ({ page }) => {
  await openToy(page);
  await cut(page, 'flat', 3);
  await toEditor(page, 3);
  const [first, second] = await parts(page);
  await page.evaluate((x) => { const cs = window.__charmStudio; cs.docStore.transact('Mirror', (d) => { d.nodes[x]!.transform.mirror = [true, false, false]; }); }, second!.id);
  await toSplit(page);
  await id(page, 'shared-keep').click();
  await expect(id(page, 'model-part')).toHaveCount(3);
  await id(page, 'model-part').first().click();
  await cut(page, 'side', 4);
  await toEditor(page, 4);
  // The one with the mirrored part is in the tab beside it, as it was left.
  await expect(id(page, 'doc-tab')).toHaveCount(2);
  await id(page, 'doc-tab').first().click();
  await expect.poll(async () => (await parts(page)).length).toBe(3);
  expect((await parts(page))[0]!.id).toBe(first!.id);
  expect(await page.evaluate((x) => window.__charmStudio.docStore.project.nodes[x]!.transform.mirror, second!.id)).toEqual([true, false, false]);
});

test('a size taken back with Undo in the 3D Editor goes along, and nothing is there twice', async ({ page }) => {
  await openToy(page);
  await toEditor(page);
  const was = await tall(page);
  await toSplitter(page);
  await height(page, 90);
  await toEditor(page);
  await expect.poll(() => tall(page)).toBeCloseTo(90, 0);
  await id(page, 'undo').click();
  await expect.poll(() => tall(page)).toBeCloseTo(was, 0);
  await toSplitter(page);
  await expect(id(page, 'model-size-note')).toContainText(`${Math.round(was)} mm`);
  await height(page, 70);
  await toEditor(page);
  await expect.poll(() => tall(page)).toBeCloseTo(70, 0);
  await expect(id(page, 'doc-tab')).toHaveCount(1);
});

test('a split taken back with Undo in the 3D Editor is taken back in both, and Redo brings it back', async ({ page }) => {
  await openToy(page);
  await toEditor(page);
  await toSplitter(page);
  await cut(page, 'flat', 3);
  await toEditor(page, 3);
  await id(page, 'undo').click();
  await expect.poll(async () => (await parts(page)).length).toBe(1);
  await toSplitter(page);
  await expect(id(page, 'shared-ask')).toHaveCount(0);
  await expect(id(page, 'model-parts')).toHaveCount(0, { timeout: 60_000 });
  await written(page, (l) => l.length === 1 && l[0]!.cuts.length === 0);
  await id(page, 'redo').click();
  await expect(id(page, 'model-part')).toHaveCount(3, { timeout: 60_000 });
  await calm(page);
  await written(page, (l) => l.length === 1 && l[0]!.cuts.length === 1);
  await toEditor(page, 3);
  await expect(id(page, 'doc-tab')).toHaveCount(1);
});

test('a split taken back with Undo in the 3D Editor and cut another way in the 3D Splitter: no part is there twice', async ({ page }) => {
  await openToy(page);
  await toEditor(page);
  await toSplitter(page);
  await cut(page, 'flat', 3);
  await toEditor(page, 3);
  await id(page, 'undo').click();
  await expect.poll(async () => (await parts(page)).length).toBe(1);
  await toSplitter(page);
  await side(page, 'cut', 'model-cut');
  await id(page, 'model-cut-side').click();
  await expect(id(page, 'model-cut-go')).toBeEnabled({ timeout: 60_000 });
  await id(page, 'model-cut-go').click();
  await expect(id(page, 'model-part').nth(1)).toBeVisible({ timeout: 60_000 });
  await calm(page);
  const count = await id(page, 'model-part').count();
  await toEditor(page, count);
  expect(await parts(page)).toHaveLength(count);
  await expect(id(page, 'doc-tab')).toHaveCount(1);
});

test('names given in the 3D Splitter show in the 3D Editor', async ({ page }) => {
  await openToy(page);
  await cut(page, 'flat', 3);
  await toEditor(page, 3);
  const was = await parts(page);
  await toSplitter(page);
  await page.getByLabel(/^Change the name of/).first().click();
  await page.getByLabel('Name of the part').fill('Legs');
  await page.getByLabel('Name of the part').press('Enter');
  await toEditor(page, 3);
  const now = await parts(page);
  expect(now.filter((p) => p.name === 'Legs')).toHaveLength(1);
  // The same parts, only one with another name.
  expect(now.map((p) => p.id)).toEqual(was.map((p) => p.id));
});

test('a mirrored model goes along once, not as a new one each time', async ({ page }) => {
  await openToy(page);
  await toEditor(page);
  await page.evaluate(() => { const cs = window.__charmStudio; cs.docStore.transact('Mirror', (d) => { d.nodes[d.rootIds[0]!]!.transform.mirror = [true, false, false]; }); });
  await toSplitter(page);
  await written(page, (l) => l.length === 2);
  for (let i = 0; i < 2; i++) {
    await toEditor(page);
    await toSplitter(page);
  }
  expect(await kept(page)).toHaveLength(2);
});

test('a reload after a change in the 3D Splitter: the 3D Editor still gets it', async ({ page }) => {
  await openToy(page);
  await toEditor(page);
  await toSplitter(page);
  await height(page, 90);
  await written(page, (l) => Math.round(l[0]!.tallMm) === 90);
  await page.reload();
  await toEditor(page);
  await toSplitter(page);
  await expect(id(page, 'model-size-note')).toContainText('90 mm');
  await toEditor(page);
  await expect.poll(() => tall(page)).toBeCloseTo(90, 0);
  expect(await kept(page)).toHaveLength(1);
});

test('a kept cut that cannot be made again is not dropped by a change in the 3D Editor', async ({ page }) => {
  await openToy(page);
  await toEditor(page);
  await toSplitter(page);
  await cut(page, 'flat', 3);
  await written(page, (l) => l[0]!.cuts.length === 1);
  await kept(page, 'cut goes nowhere');
  await page.reload();
  await toEditor(page);
  const half = Math.round((await tall(page)) / 2);
  await page.evaluate(() => { const cs = window.__charmStudio; cs.useApp.setState({ selection: [...cs.docStore.project.rootIds] }); });
  await id(page, 'mesh-z').fill(String(half));
  await id(page, 'mesh-z').press('Enter');
  await expect.poll(() => tall(page)).toBeCloseTo(half, 0);
  await toSplit(page);
  await expect(id(page, 'shared-ask')).toBeVisible({ timeout: 60_000 });
  await id(page, 'shared-use').click();
  await expect(id(page, 'model-size-note')).toContainText(`${half} mm`, { timeout: 60_000 });
  await calm(page);
  await written(page, (l) => l.length === 2 && l.some((m) => m.cuts.length === 1) && l.some((m) => m.cuts.length === 0 && Math.round(m.tallMm) === half));
});

test('the same model in two browser tabs: a change in one does not write over the other', async ({ page, context }) => {
  await openToy(page);
  await written(page, (l) => l.length === 1);
  const other = await context.newPage();
  await other.goto('/');
  await toSplit(other);
  await id(other, 'kept-model').click();
  await expect(id(other, 'model-height')).toBeVisible({ timeout: 60_000 });
  await calm(other);
  await cut(page, 'flat', 3);
  await written(page, (l) => l.length === 1 && l[0]!.cuts.length === 1);
  await height(other, 70);
  await written(page, (l) => l.length === 2 && l.some((m) => m.cuts.length === 1) && l.some((m) => m.cuts.length === 0 && Math.round(m.tallMm) === 70));
  // The one that came second has a name of its own, and goes on being kept under it.
  expect(new Set((await kept(page)).map((m) => m.name)).size).toBe(2);
  await height(other, 60);
  await written(page, (l) => l.length === 2 && l.some((m) => Math.round(m.tallMm) === 60));
});

test('an exact shape added a moment ago goes along', async ({ page }) => {
  await openToy(page);
  await toEditor(page);
  await page.evaluate(() => {
    const cs = window.__charmStudio;
    cs.commands.addPrimitive(cs.docStore, 'box', { offset: [150, 0, 0] });
    document.querySelector<HTMLElement>('[data-testid="tile-split"]')!.click();
  });
  await expect(id(page, 'model-split')).toBeVisible({ timeout: 60_000 });
  await calm(page);
  await written(page, (l) => l.length === 2);
  // The figure and the box beside it.
  expect(parseFloat((await id(page, 'model-size-note').innerText()).replace(/^\D+/, ''))).toBeGreaterThan(150);
});

test('going to and fro faster than it can follow leaves one model and one design', async ({ page }) => {
  await openToy(page);
  await toEdit(page);
  await toSplit(page);
  await toEdit(page);
  await toEditor(page);
  await page.evaluate(() => { const cs = window.__charmStudio; cs.docStore.transact('Mirror', (d) => { d.nodes[d.rootIds[0]!]!.transform.mirror = [true, false, false]; }); });
  await toSplit(page);
  await toEdit(page);
  await toSplit(page);
  await calm(page);
  await toEditor(page);
  await expect(id(page, 'doc-tab')).toHaveCount(1);
  await toSplitter(page);
  await written(page, (l) => l.length === 2);
});

test('after a reload a split and its parts belong together: the same parts, sizes and cuts, nothing twice', async ({ page }) => {
  await openToy(page);
  await cut(page, 'flat', 3);
  await toEditor(page, 3);
  const was = await parts(page);
  await written(page, (l) => l.length === 1 && l[0]!.cuts.length === 1);
  const [stored] = await kept(page);
  await page.waitForTimeout(1500); // the design is kept a moment after its last change
  await page.reload();
  await toEditor(page, 3);
  for (let i = 0; i < 2; i++) {
    await toSplitter(page);
    await expect(id(page, 'model-part')).toHaveCount(3, { timeout: 60_000 });
    await expect(id(page, 'shared-ask')).toHaveCount(0);
    await toEditor(page, 3);
    expect(await parts(page)).toEqual(was);
    await expect(id(page, 'doc-tab')).toHaveCount(1);
  }
  const list = await kept(page);
  expect(list).toHaveLength(1);
  expect(list[0]).toMatchObject({ id: stored!.id, cuts: stored!.cuts, tallMm: stored!.tallMm });
});

test('a reload in the middle of going to the 3D Editor leaves the model whole', async ({ page }) => {
  await openToy(page);
  await cut(page, 'flat', 3);
  await written(page, (l) => l[0]!.cuts.length === 1);
  await toEdit(page);
  await page.reload();
  await toSplit(page);
  // Either still open, or in the list.
  await expect(id(page, 'kept-model').or(id(page, 'model-split')).first()).toBeVisible({ timeout: 60_000 });
  if (await id(page, 'kept-model').count()) await id(page, 'kept-model').first().click();
  await expect(id(page, 'model-part')).toHaveCount(3, { timeout: 60_000 });
  await calm(page);
  await toEditor(page, 3);
  const list = await kept(page);
  expect(list).toHaveLength(1);
  expect(list[0]!.cuts).toHaveLength(1);
});

test('a file that was repaired in the 3D Editor comes into the 3D Splitter repaired, not as it was', async ({ page }) => {
  // A tetrahedron with one face twice.
  const at = [[0, 0, 0], [20, 0, 0], [0, 20, 0], [0, 0, 20]], faces = [[0, 2, 1], [0, 1, 3], [0, 3, 2], [1, 2, 3], [0, 2, 1]];
  const stl = ['solid tip', ...faces.map((f) => ['facet normal 0 0 0', 'outer loop', ...f.map((i) => `vertex ${at[i]!.join(' ')}`), 'endloop', 'endfacet'].join('\n')), 'endsolid tip'].join('\n');
  await page.goto('/');
  await toEdit(page);
  await id(page, 'open-input').setInputFiles({ name: 'tip.stl', mimeType: 'application/octet-stream', buffer: Buffer.from(stl) });
  await expect(id(page, 'open-shapes')).toHaveText('Open repaired');
  await id(page, 'open-shapes').click();
  await expect.poll(() => tall(page)).toBeCloseTo(20, 0);
  await toSplitter(page);
  await written(page, (l) => l.length === 1);
  const stored = await page.evaluate(() => new Promise<string>((ok, no) => {
    const r = indexedDB.open('charm-studio-models');
    r.onerror = () => no(r.error);
    r.onsuccess = () => { const all = r.result.transaction('files').objectStore('files').getAll(); all.onsuccess = () => { r.result.close(); ok((all.result as { fileName: string }[]).map((f) => f.fileName).join()); }; };
  }));
  // The file as it was is an STL; what comes from the design is a GLB.
  expect(stored).toMatch(/\.glb$/);
});
