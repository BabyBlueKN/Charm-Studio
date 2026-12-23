import type { Page } from '@playwright/test';

/** Press a tool of the 3D Editor. View is one button in the top bar; a group that is folded or hidden is opened first. */
export async function ribbonTool(page: Page, group: string, testId: string): Promise<void> {
  const button = page.getByTestId(`rb-fold-${group}`), head = page.getByTestId(`rb-head-${group}`);
  if (await button.count()) await button.click();
  else if ((await head.getAttribute('aria-expanded')) === 'false') await head.click();
  await page.getByTestId(testId).click();
}

/** Draw a sketch, loft or sweep: Sketch in the tools, then the way to draw. */
export async function openSketch(page: Page, id: 'sketch' | 'loft' | 'sweep'): Promise<void> {
  await page.getByTestId('tab-sketch').click();
  await page.getByTestId(`sketch-${id}`).click();
}

/** Exact sizes and rules of the drawing window are behind More. */
export async function openRules(page: Page): Promise<void> {
  if (!(await page.getByTestId('sk-constraints').isVisible())) await page.getByTestId('sk-more').click();
}

/** The tools that change only the view: open their button in the top bar, if it is not open. */
export async function openView(page: Page): Promise<void> {
  if (!(await page.getByTestId('layouts').isVisible())) await page.getByTestId('rb-fold-view').click();
}
