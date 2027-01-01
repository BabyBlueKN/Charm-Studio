/** What several tests do in the Inventory (W-71). */
import { expect, type Page } from '@playwright/test';

/** One of the ways to add filaments: a card while there are none, else in the menu "Add filaments". */
export async function toAdd(page: Page, way: string): Promise<void> {
  const menu = page.getByTestId('stock-add');
  await expect(menu.or(page.getByTestId('stock-none'))).toBeVisible();
  if (await menu.isVisible()) await menu.click();
  await page.getByTestId(way).click();
}

/** Add what this text names, through the table that checks it. The page of the filaments is open. */
export async function fromList(page: Page, text: string): Promise<void> {
  await toAdd(page, 'add-text');
  await page.getByTestId('mine-text').fill(text);
  await page.getByTestId('mine-read').click();
  await expect(page.getByTestId('stock-check')).toBeVisible({ timeout: 20_000 });
  await page.getByTestId('check-add').click();
  await expect(page.getByTestId('stock-done')).toContainText('added');
}
