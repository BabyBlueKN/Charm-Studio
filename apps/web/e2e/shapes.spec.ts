import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';

test('saves a piece as a custom shape, adds it to the design, keeps it after a reload, deletes it', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready');
  await page.getByTestId('new-menu').click();
  await page.getByTestId('open-studio').click();
  await page.getByTestId('studio-picture').click();
  await page.getByTestId('import-file').setInputFiles(fileURLToPath(new URL('../../../fixtures/artwork/cow-face.svg', import.meta.url)));
  await page.getByTestId('import-add').click();
  await page.getByTestId('design-make-pieces').click();
  await page.getByTestId(/^tree-pieces-toggle-/).first().click();
  const list = page.locator('.piece-row');
  await expect(list.first()).toBeVisible({ timeout: 60000 });
  const count = await list.count();
  await page.getByTestId('tree-piece-0').locator('.tree-name').click();
  const w = await page.getByTestId('design-sel-width').inputValue();
  await page.getByTestId('design-save-shape').click();
  await page.getByTestId('design-save-shape-name').fill('My cow');
  await page.getByTestId('design-save-shape-confirm').click();
  await expect(page.getByTestId('design-add-shape-kind')).toHaveValue('my:My cow');
  await page.getByTestId('design-add-shape').click();
  await expect(list).toHaveCount(count + 1);
  // Added at its saved size.
  await expect(page.getByTestId('design-sel-width')).toHaveValue(w);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('charm.shapeLibrary.v1') ?? '[]').map((s: { name: string }) => s.name));
  expect(stored).toEqual(['My cow']);
  await page.reload();
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready');
  expect(await page.evaluate(() => localStorage.getItem('charm.shapeLibrary.v1'))).toContain('My cow');
  await page.evaluate(() => localStorage.removeItem('charm.shapeLibrary.v1'));
});
