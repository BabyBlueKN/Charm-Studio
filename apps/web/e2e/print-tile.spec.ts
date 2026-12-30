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
