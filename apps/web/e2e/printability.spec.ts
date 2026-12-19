import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';

// After the jumpsuit import some details stay thinner than the 0.5 mm minimum (the gap rule stops
// them growing). The pieces panel says so and leaves out only those parts, as one undo step.
test('the pieces panel finds parts too thin to print and leaves them out', async ({ page }) => {
  test.setTimeout(5 * 60_000);
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
  await page.getByTestId('new-menu').click();
  await page.getByTestId('open-studio').click();
  await page.getByTestId('studio-picture').click();
  await page.getByTestId('import-file').setInputFiles(fileURLToPath(new URL('../../../fixtures/artwork/jumpsuit.jpg', import.meta.url)));
  await expect(page.getByTestId('import-summary')).not.toContainText('updating', { timeout: 120_000 });
  await page.getByTestId('import-add').click();
  await page.getByTestId('design-make-pieces').click();
  const notice = page.getByTestId('design-thin');
  await expect(notice).toContainText(/\d+ pieces have parts thinner than 0.5 mm/, { timeout: 60_000 });
  await page.getByTestId(/^tree-pieces-toggle-/).first().click();
  const pieces = page.locator('.piece-row');
  const count = await pieces.count();
  await page.getByTestId('design-fix-remove').click();
  await expect(notice).toBeHidden({ timeout: 60_000 });
  await expect(page.getByText(/Left out [\d.]+ mm² that could not print/)).toBeVisible();
  expect(await pieces.count()).toBeLessThanOrEqual(count);
  await page.getByTestId('undo').click();
  await expect(notice).toBeVisible({ timeout: 60_000 });
});
