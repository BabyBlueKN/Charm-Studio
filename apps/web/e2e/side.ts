import type { Page } from '@playwright/test';

/**
 * Goes to a step on the right of the 3D Splitter, as a person does, and opens a folded card in it. Nothing is clicked when it shows
 * already, nor while no model is open.
 */
export async function side(page: Page, step: 'ready' | 'cut' | 'join' | 'save', card?: string) {
  if (!(await page.getByTestId('model-split').waitFor({ timeout: 2000 }).then(() => true, () => false))) return;
  const tab = page.getByTestId(`side-${step}`), top = card ? page.getByTestId(`section-${card}`) : null;
  await tab.waitFor({ timeout: 60_000 });
  if ((await tab.getAttribute('aria-selected')) !== 'true') await tab.click();
  // On a slow computer the step shows a moment after the click.
  if (top) await top.waitFor({ timeout: 2000 }).catch(() => undefined);
  if (top && (await top.count()) && (await top.getAttribute('aria-expanded')) === 'false') await top.click();
}
