import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { makeAndShowInEditor, pictureSet } from './cookiePages';

test('saves a piece as a custom shape, adds it to the design, keeps it after a reload, deletes it', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready');
  await pictureSet(page, fileURLToPath(new URL('../../../fixtures/artwork/cow-face.svg', import.meta.url)));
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
  // Kept after a reload, and shown in the Add panel too.
  await page.reload();
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready');
  await page.getByTestId('tree-cow-face stamp').click();
  await page.getByTestId('design-add-shape-kind').selectOption('my:My cow');
  await page.getByTestId('design-delete-saved-shape').click();
  await expect(page.getByTestId('design-add-shape-kind')).toHaveValue('heart');
  await page.getByRole('button', { name: 'Undo', exact: true }).last().click();
  await expect(page.getByTestId('design-add-shape-kind').locator('option', { hasText: 'My cow' })).toHaveCount(1);
  if (!(await page.getByTestId('add-panel').isVisible())) await page.getByTestId('add-panel-open').click();
  await expect(page.getByTestId('mine-add')).toHaveText(['My cow']);
});

test('shapes saved by an earlier version are taken over once and still work', async ({ page }) => {
  const heart = { name: 'Old square', savedAt: 1_700_000_000_000, regions: [{ outer: [[-6, -4], [6, -4], [6, 4], [-6, 4]], holes: [[[-2, 2], [2, 2], [2, -2], [-2, -2]]] }] };
  await page.addInitScript((v) => {
    if (sessionStorage.getItem('put')) return;
    sessionStorage.setItem('put', '1');
    localStorage.setItem('charm.shapeLibrary.v1', v);
  }, JSON.stringify([heart]));
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready');
  await page.getByTestId('tab-cookie').click();
  await page.getByTestId('new-menu').click();
  await page.getByTestId('new-shape').click();
  await expect(page.getByTestId('mine-add')).toHaveText(['Old square']);
  expect(await page.evaluate(() => localStorage.getItem('charm.shapeLibrary.v1'))).toBeNull();
  await page.reload();
  // It comes back in the Cookie Cutter, whose words are shorter.
  await expect(page.getByTestId('kernel-status')).toHaveText(/^Ready/);
  await page.getByTestId('new-menu').click();
  await page.getByTestId('new-shape').click();
  await expect(page.getByTestId('mine-add')).toHaveText(['Old square']);
  // In an empty design it becomes a cookie, the way a ready-made shape does.
  await page.getByTestId('mine-add').click();
  await expect(page.getByTestId('import-add')).toBeEnabled({ timeout: 60_000 });
  await makeAndShowInEditor(page);
  await expect(page.getByTestId('tree-Old square stamp')).toBeVisible();
  // And on that stamp it is a piece, at its own size.
  await page.getByTestId('design-make-pieces').click();
  await page.getByTestId('design-add-shape-kind').selectOption('my:Old square');
  await page.getByTestId('design-add-shape').click();
  await expect(page.getByTestId('design-sel-width')).toHaveValue(/^12(\.0+)?$/);
});
