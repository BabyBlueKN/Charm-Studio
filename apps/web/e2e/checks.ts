import { expect, type Locator, type Page } from '@playwright/test';

/** On the Print page: opens the line of a check, as a person does, for what there is to do about it. */
export async function openCheck(page: Page, id: 'stands' | 'held' | 'air' | 'thin' | 'first' | 'brim' | 'room' | 'cool', timeout = 90_000): Promise<Locator> {
  const line = page.locator(`[data-check="${id}"]`), more = line.getByTestId('check-more');
  // A line whose answer is good shows with all of them.
  await expect(line.or(page.getByTestId('check-open')).first()).toBeVisible({ timeout });
  await line.waitFor({ timeout: 5000 }).catch(() => page.getByTestId('check-open').click());
  await more.waitFor({ timeout });
  if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
  return line;
}
