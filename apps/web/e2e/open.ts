import type { Page } from '@playwright/test';

/** Opens a folded card of a panel by its id; one that is open stays open. */
export async function openCard(page: Page, ...ids: string[]) {
  for (const id of ids) {
    const card = page.getByTestId(`section-${id}`);
    if (await card.getAttribute('aria-expanded', { timeout: 60_000 }) === 'false') await card.click();
  }
}
