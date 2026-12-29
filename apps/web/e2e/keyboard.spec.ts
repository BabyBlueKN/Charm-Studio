/**
 * The keyboard keeps its place (W-12): a control that goes away when it is pressed takes the focus
 * to where the work goes on, a page gives it back, and Escape closes one thing at a time. Every step
 * is reached with Tab alone; `a11y-flow.spec.ts` walks through the bars and panels as well.
 */
import { expect, test, type Page } from '@playwright/test';
import { side } from './side';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1024, height: 768 } });
test.setTimeout(240_000);

const id = (page: Page, name: string) => page.getByTestId(name).first();
const nowhere = (page: Page) => page.evaluate(() => !document.activeElement || document.activeElement === document.body);

/** Press Tab until the control has the focus, see that the focus shows, then press the key. */
async function press(page: Page, name: string, key = 'Enter') {
  const target = id(page, name);
  await expect(target).toBeEnabled({ timeout: 90_000 });
  for (let i = 0; i < 220 && !(await target.evaluate((e) => e === document.activeElement)); i++) await page.keyboard.press('Tab');
  await expect(target).toBeFocused();
  expect(await target.evaluate((e) => {
    const shows = (x: Element | null) => !!x && (getComputedStyle(x).outlineStyle !== 'none' || getComputedStyle(x).boxShadow !== 'none');
    const r = e.getBoundingClientRect();
    return (shows(e) || shows(e.parentElement)) && r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1;
  }), `the focus shows on ${name}`).toBe(true);
  await page.keyboard.press(key);
}
const goesOn = (page: Page, after: string) => expect.poll(() => nowhere(page), { message: `the focus after ${after}` }).toBe(false);

test('from the empty start to a saved cookie, with Tab alone', async ({ page }) => {
  await page.goto('/');
  await press(page, 'welcome-shape');
  await press(page, 'studio-shape-heart');
  await press(page, 'studio-create');
  await expect(id(page, 'flow-export')).toContainText('Next step', { timeout: 90_000 });
  await goesOn(page, 'making the cookie');
  await expect(page.getByRole('textbox', { name: 'Cookie size mm', exact: true })).toHaveValue('65');
  await press(page, 'set-more-sizes');
  await expect(id(page, 'sizes-page')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(id(page, 'set-more-sizes')).toBeFocused();
  await press(page, 'set-edit-artwork');
  await expect(id(page, 'artwork-done')).toBeVisible();
  await goesOn(page, 'Edit');
  await press(page, 'artwork-done');
  await goesOn(page, 'Done');
  await press(page, 'flow-export');
  await expect(id(page, 'export-dialog')).toBeFocused();
  const file = page.waitForEvent('download');
  await press(page, 'export-3mf');
  await file;
  await expect(id(page, 'export-finish')).toBeVisible();
  await goesOn(page, 'saving');
  await press(page, 'export-finish');
  await goesOn(page, 'closing the page');
});

test('one straight cut in the 3D Splitter, with Tab alone', async ({ page }) => {
  await page.goto('/');
  await press(page, 'tab-cookie', 'End');
  await press(page, 'tab-inventory', 'ArrowLeft');
  await expect(id(page, 'print-nothing')).toBeVisible();
  await press(page, 'tab-print', 'ArrowLeft');
  await expect(id(page, 'welcome')).toBeVisible();
  // A block of 20 x 20 x 40 mm.
  const at = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => `v ${i & 1 ? 20 : 0} ${i & 4 ? 40 : 0} ${i & 2 ? 0 : 20}`).join('\n');
  const chooser = page.waitForEvent('filechooser');
  await press(page, 'welcome-open');
  await (await chooser).setFiles({ name: 'Block.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(`${at}\nf 1 3 4 2\nf 5 6 8 7\nf 1 2 6 5\nf 3 7 8 4\nf 1 5 7 3\nf 2 4 8 6\n`) });
  await side(page, 'ready', 'model-size');
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 60_000 });
  await goesOn(page, 'opening the model');
  await side(page, 'cut', 'model-cut');
  await press(page, 'model-cut-flat');
  await press(page, 'model-cut-go');
  await expect(page.getByTestId('model-part')).toHaveCount(2);
  await goesOn(page, 'the cut');
  const file = page.waitForEvent('download');
  await press(page, 'export-menu');
  await expect(id(page, 'save-parts')).toBeFocused();
  await page.keyboard.press('Enter');
  await file;
  await goesOn(page, 'saving the parts');
});
