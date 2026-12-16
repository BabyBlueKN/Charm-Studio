import type { Page } from '@playwright/test';

/** Press a tool of the 3D Editor's ribbon, unfolding its group first where the window folds it. */
export async function ribbonTool(page: Page, group: string, testId: string): Promise<void> {
  const fold = page.getByTestId(`rb-fold-${group}`);
  if (await fold.count()) await fold.click();
  await page.getByTestId(testId).click();
}
