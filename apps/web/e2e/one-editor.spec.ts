/** One 3D Editor with tiles (W-82): the same object in every tile, one way in for every file, and what people have stored from before. */
import { expect, test, type Page } from '@playwright/test';
import { split } from './balls';
import { tile } from './places';
import { side } from './side';
import { openToy } from './toy';
import { EDITOR_NAME } from '../src/state/uiMode';

const id = (page: Page, name: string) => page.getByTestId(name);
const open = (page: Page, name: string) => expect(id(page, `tile-${name}`)).toHaveAttribute('aria-selected', 'true');
/** As one had it who closed the app in that place. */
const stored = (page: Page, values: Record<string, string>) => page.addInitScript((v) => { if (!sessionStorage.getItem('once')) { sessionStorage.setItem('once', '1'); for (const [k, x] of Object.entries(v)) localStorage.setItem(k, x); } }, values);
const STL = 'solid a\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 20 0 0\nvertex 0 20 0\nendloop\nendfacet\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 0 0 20\nvertex 20 0 0\nendloop\nendfacet\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 0 20 0\nvertex 0 0 20\nendloop\nendfacet\nfacet normal 0 0 1\nouter loop\nvertex 20 0 0\nvertex 0 0 20\nvertex 0 20 0\nendloop\nendfacet\nendsolid a';
const stl = { name: 'Corner.stl', mimeType: 'model/stl', buffer: Buffer.from(STL) };

test('there is one tab, and what was stored as "splitter" opens in it at a tile for models', async ({ page }) => {
  await stored(page, { 'charm-studio:mode': 'splitter' });
  await page.goto('/');
  await expect(page.locator('.app-tab')).toHaveText(['Cookie Cutter', EDITOR_NAME, 'Print', 'Inventory']);
  await expect(id(page, 'tab-editor')).toHaveAttribute('aria-selected', 'true');
  await expect(id(page, 'split-start')).toBeVisible();
  await expect(id(page, 'tile-edit')).toHaveAttribute('aria-selected', 'false');
});

test('Print that was opened from the 3D Splitter leads back to a tile for models', async ({ page }) => {
  await stored(page, { 'charm-studio:mode': 'print', 'charm-studio:print-from': 'splitter' });
  await page.goto('/');
  await expect(id(page, 'print-nothing')).toBeVisible();
  await id(page, 'tab-editor').click();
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

test('a split with its tiles is there again after a reload, from the start page too', async ({ page }) => {
  await page.goto('/');
  await split(page);
  await expect(page.getByText('Kept on this computer')).toBeVisible();
  await page.reload();
  await open(page, 'prepare');
  await id(page, 'kept-model').click();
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
  await tile(page, 'split');
  await expect(id(page, 'tool-cut')).toBeVisible();
  await tile(page, 'edit');
  await expect(page.locator('.tree-row')).toHaveCount(1);
});

test('Paint opens the filaments from Edit in one click, and says why when a file has no colours', async ({ page }) => {
  await openToy(page, 3);
  await tile(page, 'edit');
  await expect(page.locator('.tree-row').first()).toBeVisible({ timeout: 60_000 });
  await tile(page, 'paint');
  await expect(id(page, 'paint-panel')).toBeVisible({ timeout: 60_000 });
  await id(page, 'doc-new').click();
  await id(page, 'welcome-open-input').setInputFiles(stl);
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 60_000 });
  await tile(page, 'paint');
  await expect(id(page, 'paint-why')).toBeVisible();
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
