/** Print as the last tile of the 3D Editor and the last step of the Cookie Cutter (W-82): the whole Print page, and no tab of its own. */
import { expect, test, type Page } from '@playwright/test';
import { split } from './balls';
import { tile, toPrint } from './places';
import { side } from './side';

const id = (page: Page, name: string) => page.getByTestId(name);
type Hook = { actions: { addPrimitive(k: string): void; newProject(): void } };
const box = (page: Page) => page.evaluate(() => (window as unknown as { __charmStudio: Hook }).__charmStudio.actions.addPrimitive('box'));
const parts = (page: Page, n: number) => expect(id(page, 'print-view')).toHaveAttribute('data-parts', `${n}`, { timeout: 90_000 });

test('the Cookie Cutter: its last step, with the open designs and the other steps above it', async ({ page }) => {
  await page.goto('/');
  await id(page, 'tab-cookie').click();
  await expect(id(page, 'tab-print')).toHaveCount(0);
  await id(page, 'flow-print').click();
  await expect(id(page, 'print-nothing')).toContainText('Make something in Cookie Cutter first');
  await expect(id(page, 'tab-cookie')).toHaveAttribute('aria-selected', 'true');
  await expect(id(page, 'flow-print')).toHaveAttribute('aria-current', 'step');
  await expect(id(page, 'print-halves')).toHaveCount(0);
  await page.reload();
  await expect(id(page, 'print-nothing')).toBeVisible();
  await id(page, 'flow-start').click();
  await expect(id(page, 'studio')).toBeVisible();
  await expect(id(page, 'print-tab')).toHaveCount(0);
});

test('a design of exact shapes prints from its tile; another design is printed when it is chosen above; a new one starts at Edit', async ({ page }) => {
  await page.goto('/');
  await tile(page, 'edit');
  await box(page);
  await id(page, 'tile-print').click();
  await parts(page, 1);
  await expect(id(page, 'print-halves')).toHaveCount(0);
  await expect(id(page, 'tile-print')).toHaveAttribute('aria-selected', 'true');
  await id(page, 'doc-new').click();
  await expect(id(page, 'tile-edit')).toHaveAttribute('aria-selected', 'true');
  await box(page);
  await box(page);
  await toPrint(page);
  await parts(page, 2);
  await id(page, 'doc-name').first().click();
  await parts(page, 1);
  await expect(id(page, 'tile-print')).toHaveAttribute('aria-selected', 'true');
  // The same Undo as in every tile.
  await id(page, 'undo').click();
  await expect(id(page, 'print-nothing')).toBeVisible();
  await id(page, 'redo').click();
  await parts(page, 1);
});

test('a 3D model: the plates and the parts are two halves of one tile, and the inventory leads back to it', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto('/');
  await split(page);
  await id(page, 'tile-print').click();
  await expect(id(page, 'print-tab')).toBeVisible();
  await expect(id(page, 'print-half-plates')).toHaveAttribute('aria-checked', 'true');
  // Both words can be read whole.
  expect(await id(page, 'print-halves').locator('button').evaluateAll((all) => all.filter((b) => b.scrollWidth > b.clientWidth).map((b) => b.textContent))).toEqual([]);
  await id(page, 'print-half-parts').click();
  await expect(id(page, 'section-model-before-print')).toBeVisible();
  await expect(id(page, 'tile-print')).toHaveAttribute('aria-selected', 'true');
  await expect(id(page, 'model-part')).toHaveCount(2);
  await id(page, 'print-half-plates').click();
  await expect(id(page, 'print-tab')).toBeVisible();
  // The tile itself leads back to the plates too.
  await id(page, 'print-half-parts').click();
  await expect(id(page, 'print-tab')).toHaveCount(0);
  await id(page, 'tile-print').click();
  await expect(id(page, 'print-tab')).toBeVisible();
  // What is at home is looked up without losing the place.
  await id(page, 'tab-inventory').click();
  await expect(id(page, 'inventory')).toBeVisible();
  await id(page, 'tab-editor').click();
  await expect(id(page, 'print-tab')).toBeVisible();
  // A tile for models leads back to the model as it is.
  await tile(page, 'join');
  await expect(id(page, 'model-split')).toBeVisible();
  await expect(id(page, 'print-halves')).toHaveCount(0);
  // The Undo in Print is the one of the model.
  await toPrint(page);
  await id(page, 'undo').click();
  await side(page, 'save');
  await expect(id(page, 'model-split')).toBeVisible();
  await expect(id(page, 'model-part')).toHaveCount(0);
  // The model and a design beside it: each is printed when it is chosen above, and it stays Print.
  await id(page, 'doc-new').click();
  await box(page);
  await toPrint(page);
  await parts(page, 1);
  await id(page, 'model-tab').locator('.doc-name').click();
  await expect(id(page, 'print-half-plates')).toBeVisible({ timeout: 60_000 });
  await expect(id(page, 'print-half-plates')).toHaveAttribute('aria-checked', 'true');
});

/** A block 20 mm wide, as a file. */
const block = (name: string) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from([...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => `v ${i & 1 ? 20 : 0} ${i & 2 ? 20 : 0} ${i & 4 ? 20 : 0}`),
  'f 1 3 4', 'f 1 4 2', 'f 5 6 8', 'f 5 8 7', 'f 1 2 6', 'f 1 6 5', 'f 3 7 8', 'f 3 8 4', 'f 1 5 7', 'f 1 7 3', 'f 2 4 8', 'f 2 8 6'].join('\n')) });

test('several files: a design that is chosen above comes instead of them, and Undo there changes no design behind them', async ({ page }) => {
  test.setTimeout(240_000);
  await page.addInitScript(() => localStorage.setItem('charm-studio:splitter-printer', 'N2S'));
  const inDesign = () => page.evaluate(() => (window as unknown as { __charmStudio: { docStore: { project: { rootIds: string[] } } } }).__charmStudio.docStore.project.rootIds.length);
  await page.goto('/');
  await tile(page, 'edit');
  await box(page);
  await id(page, 'doc-new').click();
  await box(page);
  await id(page, 'undo').click();
  expect(await inDesign()).toBe(0);
  await toPrint(page);
  await id(page, 'sheet-open').click();
  await id(page, 'sheet-input').setInputFiles([block('One.obj'), block('Two.obj')]);
  await expect(id(page, 'sheet-file')).toHaveCount(2, { timeout: 60_000 });
  await parts(page, 2);
  // The step that waits in the empty design is not done again unseen.
  await expect(id(page, 'undo')).toBeDisabled();
  await expect(id(page, 'redo')).toBeDisabled();
  await page.keyboard.press('Control+Shift+z');
  await page.keyboard.press('Control+y');
  await page.keyboard.press('Control+z');
  expect(await inDesign()).toBe(0);
  await expect(id(page, 'files-tab').locator('.doc-name')).toHaveAttribute('aria-current', 'page');
  // The other design is what is printed then, and the files are kept.
  await id(page, 'doc-name').first().click();
  await expect(id(page, 'sheet-file')).toHaveCount(0);
  await parts(page, 1);
  await id(page, 'files-tab').locator('.doc-name').click();
  await expect(id(page, 'sheet-file')).toHaveCount(2);
  await parts(page, 2);
  // A new design is about itself too.
  await id(page, 'doc-new').click();
  await box(page);
  await toPrint(page);
  await expect(id(page, 'sheet-file')).toHaveCount(0);
  await parts(page, 1);
});

test('a narrow window: the plate, the settings and the button to save are all there', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('charm-studio:computer-layout', 'yes'));
  await page.goto('/');
  await tile(page, 'edit');
  await box(page);
  await toPrint(page);
  await parts(page, 1);
  const stage = (await id(page, 'print-view').boundingBox())!, save = (await id(page, 'print-save').boundingBox())!, side = (await page.locator('.print-choices').boundingBox())!;
  expect(stage.width).toBeGreaterThan(280);
  expect(stage.height).toBeGreaterThan(180);
  expect(side.height).toBeGreaterThan(120);
  expect(save.x + save.width).toBeLessThanOrEqual(390);
  expect(save.y + save.height).toBeLessThanOrEqual(844);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  // Nothing lies over it.
  await id(page, 'print-save').click({ trial: true });
  // The way back to the phone layout is there too, below the page and over nothing of it.
  const way = (await page.locator('.to-phone').boundingBox())!, below = (await page.locator('.print-side').boundingBox())!;
  expect(way.y).toBeGreaterThanOrEqual(below.y + below.height - 0.5);
  expect(way.y + way.height).toBeLessThanOrEqual(844);
  await page.locator('.to-phone').click({ trial: true });
  await tile(page, 'edit');
  await expect(page.locator('.to-phone')).toBeVisible();
});
