/** What several tests do in the Inventory (W-71). */
import { expect, type Page } from '@playwright/test';

/** Add what this text names, through the table that checks it. The page of the filaments is open. */
export async function fromList(page: Page, text: string): Promise<void> {
  await page.getByTestId('stock-add').click();
  await page.getByTestId('add-text').click();
  await page.getByTestId('mine-text').fill(text);
  await page.getByTestId('mine-read').click();
  await expect(page.getByTestId('stock-check')).toBeVisible({ timeout: 20_000 });
  await page.getByTestId('check-add').click();
  await expect(page.getByTestId('stock-done')).toContainText('added');
}
