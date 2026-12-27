import type { Page } from '@playwright/test';

/** Shows the design on screen in the other workspace as well, from the menu of its tab. A design of Cookie Cutter is in another one only when that is asked for. */
export async function openIn(page: Page, space: 'cookie' | 'editor' | 'splitter'): Promise<void> {
  await page.locator('.doc-tab.on').click({ button: 'right' });
  await page.getByTestId(`doc-menu-${space}`).click();
}
export const openInEditor = (page: Page): Promise<void> => openIn(page, 'editor');
