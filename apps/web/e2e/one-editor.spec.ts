/** One 3D Editor with tiles (W-82): the same object in every tile, one way in for every file, and what people have stored from before. */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { split } from './balls';
import { tile } from './places';
import { side } from './side';
import { openToy, toy } from './toy';
import { EDITOR_NAME } from '../src/state/uiMode';

const id = (page: Page, name: string) => page.getByTestId(name);
const open = (page: Page, name: string) => expect(id(page, `tile-${name}`)).toHaveAttribute('aria-selected', 'true');
/** As one had it who closed the app in that place. */
const stored = (page: Page, values: Record<string, string>) => page.addInitScript((v) => { if (!sessionStorage.getItem('once')) { sessionStorage.setItem('once', '1'); for (const [k, x] of Object.entries(v)) localStorage.setItem(k, x); } }, values);
const STL = 'solid a\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 20 0 0\nvertex 0 20 0\nendloop\nendfacet\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 0 0 20\nvertex 20 0 0\nendloop\nendfacet\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 0 20 0\nvertex 0 0 20\nendloop\nendfacet\nfacet normal 0 0 1\nouter loop\nvertex 20 0 0\nvertex 0 0 20\nvertex 0 20 0\nendloop\nendfacet\nendsolid a';
const stl = { name: 'Corner.stl', mimeType: 'model/stl', buffer: Buffer.from(STL) };
/** The same corner with its fourth side: nothing to repair. */
const corners = [[0, 0, 0], [20, 0, 0], [0, 20, 0], [0, 0, 20]], whole = { name: 'Whole.stl', mimeType: 'model/stl', buffer: Buffer.from(`solid a\n${[[0, 2, 1], [0, 1, 3], [0, 3, 2], [1, 2, 3]].map((f) => `facet normal 0 0 0\nouter loop\n${f.map((k) => `vertex ${corners[k]!.join(' ')}\n`).join('')}endloop\nendfacet\n`).join('')}endsolid a\n`) };

test('there is one tab, and what was stored as "splitter" opens in it at a tile for models', async ({ page }) => {
  await stored(page, { 'charm-studio:mode': 'splitter' });
  await page.goto('/');
  await expect(page.locator('.app-tab')).toHaveText(['Cookie Cutter', EDITOR_NAME, 'Inventory']);
  await expect(id(page, 'tab-editor')).toHaveAttribute('aria-selected', 'true');
  await expect(id(page, 'split-start')).toBeVisible();
  await expect(id(page, 'tile-edit')).toHaveAttribute('aria-selected', 'false');
});

test('Print that was opened from the 3D Splitter leads back to a tile for models', async ({ page }) => {
  await stored(page, { 'charm-studio:mode': 'print', 'charm-studio:print-from': 'splitter' });
  await page.goto('/');
  await expect(id(page, 'print-nothing')).toBeVisible();
  await open(page, 'print');
  await tile(page, 'split');
  await expect(id(page, 'split-start')).toBeVisible();
});

test('a 3D model opens at Prepare from Edit too; the tab leads back to the tile that was open; a new design starts at Edit', async ({ page }) => {
  await page.goto('/');
  await tile(page, 'edit');
  await id(page, 'welcome-open-input').setInputFiles(stl);
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 60_000 });
  await open(page, 'prepare');
  // One object is one entry, with no empty design beside it.
  await expect(page.locator('.doc-tab')).toHaveCount(1);
  await tile(page, 'join');
  await id(page, 'tab-cookie').click();
  await id(page, 'tab-editor').click();
  await open(page, 'join');
  await expect(id(page, 'model-split')).toBeVisible();
  await id(page, 'doc-new').click();
  await open(page, 'edit');
  await expect(id(page, 'welcome')).toBeVisible();
  await expect(id(page, 'kept-model')).toHaveCount(1);
});

test('what brings more than a shape asks first, whichever tile is open, and is then in Edit', async ({ page }) => {
  await page.goto('/');
  await tile(page, 'split');
  await id(page, 'model-input').setInputFiles([{ name: 'a.obj', mimeType: 'text/plain', buffer: Buffer.from('mtllib a.mtl\nusemtl red\nv 0 0 0\nv 20 0 0\nv 0 20 0\nv 0 0 20\nf 1 3 2\nf 1 2 4\nf 1 4 3\nf 2 3 4\n') }, { name: 'a.mtl', mimeType: 'text/plain', buffer: Buffer.from('newmtl red\nKd 1 0 0\n') }]);
  const dialog = page.locator('dialog.shape-open');
  await dialog.getByTestId('open-shapes').click({ timeout: 60_000 });
  await open(page, 'edit');
  await expect(page.locator('.tree-row')).toHaveCount(1);
});

test('the chosen part, the hidden part and the side one looks from stay when the tile changes, and nothing is asked', async ({ page }) => {
  await page.goto('/');
  await split(page);
  const row = (n: number) => page.locator('.model-parts li').nth(n);
  await id(page, 'model-part').nth(1).click();
  if ((await id(page, 'model-part').nth(1).getAttribute('aria-pressed')) !== 'true') await id(page, 'model-part').nth(1).click();
  await row(0).getByRole('button', { name: /^Hide/ }).click();
  await id(page, 'view-back').click();
  await page.waitForTimeout(600);
  await tile(page, 'edit');
  await expect(page.locator('.tree-row')).toHaveCount(2, { timeout: 60_000 });
  await expect(page.locator('.tree-row').nth(1)).toHaveClass(/selected/);
  await expect(page.locator('.tree-row').nth(0).getByRole('button', { name: /show/i })).toBeVisible();
  await expect(page.locator('.doc-tab')).toHaveCount(1);
  // Now the other way round.
  await page.locator('.tree-row').nth(0).getByRole('button', { name: /show/i }).click();
  await page.locator('.tree-row').nth(1).getByRole('button', { name: /hide/i }).click();
  await page.locator('.tree-row').nth(0).locator('.tree-label').click();
  await tile(page, 'join');
  await expect(row(1)).toHaveClass(/hidden-part/, { timeout: 60_000 });
  await expect(row(0)).not.toHaveClass(/hidden-part/);
  await expect(id(page, 'model-part').nth(0)).toHaveAttribute('aria-pressed', 'true');
  await expect(id(page, 'shared-ask')).toHaveCount(0);
  await expect(page.locator('.doc-tab')).toHaveCount(1);
});

test('from Print, Edit shows the model from the side one looked from last', async ({ page }) => {
  await openToy(page, 3);
  await id(page, 'view-left').click();
  await page.waitForTimeout(600);
  await tile(page, 'print');
  await expect(page.getByRole('heading', { name: 'Which printer do you have?' })).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(1000);
  await tile(page, 'edit');
  await expect(page.locator('.tree-row').first()).toBeVisible({ timeout: 60_000 });
  const across = () => page.evaluate(() => (window.__charmStudio.viewport as unknown as { cameraView(): { direction: number[] } }).cameraView().direction[0]!);
  await expect.poll(across).toBeLessThan(-0.95);
});

/** The file is chosen with the button, as a person does; the field has to offer it. */
const choose = async (page: Page, button: Locator, files: { name: string; mimeType: string; buffer: Buffer }[]) => {
  const asked = page.waitForEvent('filechooser');
  await button.click();
  const chooser = await asked;
  for (const kind of ['.stl', '.obj', '.glb', '.3mf', '.step']) expect(await chooser.element().getAttribute('accept')).toContain(kind);
  await chooser.setFiles(files);
};
const toyFile = async () => ({ name: 'Toy.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(await toy(3)) });
/** The model is on screen at Prepare, with its size, and goes on to Print. */
const shown = async (page: Page) => {
  await open(page, 'prepare');
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 60_000 });
  await expect(id(page, 'parts-view')).toBeVisible();
  await expect(page.locator('.doc-tab.on')).toContainText('Toy');
  await tile(page, 'print');
  await expect(page.getByRole('heading', { name: 'Which printer do you have?' })).toBeVisible({ timeout: 60_000 });
};
for (const from of ['prepare', 'edit'] as const) test(`the empty Print step, come to from ${from}, opens a 3D file and the model is shown`, async ({ page }) => {
  await page.goto('/');
  await tile(page, from);
  await tile(page, 'print');
  await choose(page, id(page, 'print-nothing').getByRole('button', { name: 'Open a 3D file' }), [await toyFile()]);
  await shown(page);
});

test('a gray step pressed on Print opens a 3D file too, and the shape that was there stays', async ({ page }) => {
  await page.goto('/');
  await tile(page, 'edit');
  await id(page, 'start-box').click();
  await expect(page.locator('.tree-row')).toHaveCount(1);
  await tile(page, 'print');
  await id(page, 'tile-prepare').click({ force: true });
  await choose(page, page.locator('.toast').getByRole('button', { name: 'Open a 3D file' }), [await toyFile()]);
  await shown(page);
  await expect(page.locator('.doc-tab').filter({ hasText: 'Box' })).toHaveCount(1);
});

test('files that are asked about first are asked about from Print as well', async ({ page }) => {
  await page.goto('/');
  await tile(page, 'edit');
  await tile(page, 'print');
  await choose(page, id(page, 'print-nothing').getByRole('button', { name: 'Open a 3D file' }), [await toyFile(), { name: 'Toy.mtl', mimeType: 'text/plain', buffer: Buffer.from('newmtl a\nKd 1 0 0\n') }]);
  await expect(id(page, 'shape-size')).toBeVisible({ timeout: 60_000 });
  await id(page, 'open-shapes').click();
  await open(page, 'edit');
  await expect(page.locator('.tree-row').first()).toBeVisible({ timeout: 60_000 });
});

test('a saved design and a 3D file chosen together on Print: the design opens, and the 3D file beside it', async ({ page }) => {
  await page.goto('/');
  await tile(page, 'edit');
  const saved = await page.evaluate(async () => {
    const { commands, createProject, DocumentStore, serializeProject } = await import(/* @vite-ignore */ '/@id/@charm-studio/document' as string) as typeof import('@charm-studio/document');
    const store = new DocumentStore(createProject('Kept'));
    commands.addPrimitive(store, 'box');
    return serializeProject(store.project);
  });
  await tile(page, 'print');
  await choose(page, id(page, 'print-nothing').getByRole('button', { name: 'Open a 3D file' }), [{ name: 'Kept.wcad', mimeType: 'application/json', buffer: Buffer.from(saved) }, await toyFile()]);
  await expect(id(page, 'shape-size')).toBeVisible({ timeout: 60_000 });
  await id(page, 'open-shapes').click();
  await expect(page.locator('.doc-tab').filter({ hasText: 'Toy' })).toHaveCount(1, { timeout: 60_000 });
  await expect(page.locator('.doc-tab')).toHaveCount(2);
  await id(page, 'doc-name').first().click();
  await expect(page.locator('.tree-row')).toHaveText([/Box/]);
});

test('a design that was emptied by mistake stays in the row, and Undo brings it back', async ({ page }) => {
  await page.goto('/');
  await tile(page, 'edit');
  await id(page, 'start-box').click();
  await expect(page.locator('.tree-row')).toHaveCount(1);
  await id(page, 'doc-new').click();
  await id(page, 'start-box').click();
  await expect(page.locator('.doc-tab')).toHaveCount(2);
  await page.locator('.tree-row').first().locator('.tree-label').click();
  await page.keyboard.press('Delete');
  await expect(page.locator('.tree-row')).toHaveCount(0);
  await id(page, 'doc-name').first().click();
  await expect(page.locator('.tree-row')).toHaveCount(1);
  await expect(page.locator('.doc-tab')).toHaveCount(2);
  await id(page, 'doc-name').nth(1).click();
  await expect(page.locator('.tree-row')).toHaveCount(0);
  await page.keyboard.press('Control+z');
  await expect(page.locator('.tree-row')).toHaveCount(1);
});

/** A box beside the parts, as the key for it does; then the parts are all there are plus one. */
const addBox = async (page: Page, rows: number) => {
  await page.evaluate(() => { const w = window as unknown as { __charmStudio: { commands: { addPrimitive(s: unknown, kind: string, o: object): void }; docStore: unknown } }; w.__charmStudio.commands.addPrimitive(w.__charmStudio.docStore, 'box', {}); });
  await expect(page.locator('.tree-row')).toHaveCount(rows);
};

test('a hidden part comes along in the changed shape, and the question says so', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto('/');
  await split(page);
  await page.locator('.model-parts li').nth(0).getByRole('button', { name: /^Hide/ }).click();
  await tile(page, 'edit');
  await expect(page.locator('.tree-row')).toHaveCount(2, { timeout: 60_000 });
  const parts = await page.evaluate(() => { const { docStore: d } = (window as unknown as { __charmStudio: { docStore: { project: { rootIds: string[]; nodes: Record<string, { visible: boolean }> } } } }).__charmStudio; return d.project.rootIds.map((i) => d.project.nodes[i]!.visible); });
  expect(parts).toEqual([false, true]);
  await addBox(page, 3);
  await tile(page, 'join');
  await expect(id(page, 'shared-ask')).toContainText('The hidden part comes along', { timeout: 60_000 });
  await expect(id(page, 'shared-ask')).toContainText('the cuts and connectors are gone');
  await id(page, 'shared-use').click();
  await expect(id(page, 'join-why')).toBeVisible({ timeout: 60_000 });
  await id(page, 'join-split').click();
  await open(page, 'split');
  // As tall as both halves together, not as the one that was in view.
  await side(page, 'ready', 'model-size');
  expect(Number(await id(page, 'model-height').inputValue())).toBeGreaterThan(35);
  // In Edit it is hidden as it was.
  await tile(page, 'edit');
  await expect(page.locator('.tree-row').nth(0).getByRole('button', { name: /show/i })).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('.tree-row')).toHaveCount(3);
});

test('the one entry of a model shows what was done last, in Edit and in the other tiles, and closes both', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto('/');
  await split(page);
  await tile(page, 'edit');
  await expect(page.locator('.tree-row')).toHaveCount(2, { timeout: 60_000 });
  await addBox(page, 3);
  await id(page, 'doc-new').click();
  await expect(page.locator('.doc-tab')).toHaveCount(2);
  // In Edit: the design with the box, and nothing is asked.
  await id(page, 'model-tab').locator('.doc-name').click();
  await expect(page.locator('.tree-row')).toHaveCount(3, { timeout: 60_000 });
  await expect(id(page, 'shared-ask')).toHaveCount(0);
  // From another tile: the design first, then the question, as when the tile is changed.
  await id(page, 'doc-new').click();
  await tile(page, 'split');
  await id(page, 'model-tab').locator('.doc-name').click();
  await expect(id(page, 'shared-ask')).toBeVisible({ timeout: 60_000 });
  await id(page, 'shared-keep').click();
  await expect(id(page, 'model-part')).toHaveCount(2);
  await id(page, 'model-close').click();
  await expect(page.locator('.doc-tab').filter({ hasNotText: 'New design' })).toHaveCount(0);
});

for (const step of ['prepare', 'split'] as const) test(`a split returns directly to ${step} after a reload`, async ({ page }) => {
  await page.goto('/');
  await split(page);
  await expect(page.getByText('Kept on this computer')).toBeVisible();
  await tile(page, step);
  await page.reload();
  await expect(id(page, 'model-split')).toBeVisible({ timeout: 60_000 });
  await open(page, step);
  await expect(id(page, 'model-part')).toHaveCount(2, { timeout: 60_000 });
  await tile(page, 'edit');
  await expect(page.locator('.tree-row')).toHaveCount(2, { timeout: 60_000 });
});

test('tiles that have nothing to do with exact shapes say so, and Split cuts them', async ({ page }) => {
  await page.goto('/');
  await tile(page, 'edit');
  await id(page, 'start-box').click();
  await expect(id(page, 'tile-join')).toBeDisabled();
  await expect(id(page, 'tile-join')).toHaveAttribute('title', /3D model from a file/);
  // Pressed all the same, it says so and offers the file it needs.
  await id(page, 'tile-join').click({ force: true });
  const said = page.locator('.toast').filter({ hasText: 'Join is for a 3D model from a file.' }), chooser = page.waitForEvent('filechooser');
  await said.getByRole('button', { name: 'Open a 3D file' }).click();
  await chooser;
  await tile(page, 'split');
  await expect(id(page, 'tool-cut')).toBeVisible();
  await tile(page, 'edit');
  await expect(page.locator('.tree-row')).toHaveCount(1);
});

test('Paint opens the filaments from Edit in one click, and offers to color a file without colors', async ({ page }) => {
  await openToy(page, 3);
  await tile(page, 'edit');
  await expect(page.locator('.tree-row').first()).toBeVisible({ timeout: 60_000 });
  await tile(page, 'paint');
  await expect(id(page, 'paint-panel')).toBeVisible({ timeout: 60_000 });
  await id(page, 'doc-new').click();
  await id(page, 'welcome-open-input').setInputFiles(stl);
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 60_000 });
  await tile(page, 'paint');
  await expect(id(page, 'paint-why')).toContainText('Repair the model first');
  await id(page, 'doc-new').click();
  await id(page, 'welcome-open-input').setInputFiles(whole);
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 60_000 });
  await tile(page, 'paint');
  await expect(id(page, 'paint-why')).toContainText('This file has no colors yet');
  await expect(id(page, 'groove-go')).toBeEnabled();
});

test('the keys go from tile to tile, and a cutting tool has the whole window', async ({ page }) => {
  await openToy(page, 3);
  await id(page, 'tile-prepare').click();
  await id(page, 'tile-prepare').focus();
  await page.keyboard.press('ArrowDown');
  await expect(id(page, 'tile-edit')).toBeFocused();
  await expect(page.locator('.tree-row').first()).toBeVisible({ timeout: 60_000 });
  await page.keyboard.press('ArrowDown');
  await expect(id(page, 'tile-split')).toBeFocused();
  await side(page, 'cut');
  await expect(id(page, 'tool-straight')).toBeEnabled({ timeout: 60_000 });
  await id(page, 'tool-straight').click();
  await expect(id(page, 'tool-top')).toBeVisible();
  expect(await id(page, 'tiles').evaluate((e) => (e as HTMLElement).inert)).toBe(true);
});
