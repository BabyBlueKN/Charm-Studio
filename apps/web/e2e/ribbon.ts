import type { Page } from '@playwright/test';

const port = Number(process.env.CHARM_DEV_PORT ?? process.env.PORT) || 5173;
/** The 3D Editor with the cookie cutter steps under its bar, which are off for everyone who has not asked for them. */
export const WITH_STEPS = { cookies: [], origins: [{ origin: `http://localhost:${port}`, localStorage: [{ name: 'charm-studio:mode', value: 'full' }, { name: 'charm-studio:workspace', value: '{"stepsOpen":true}' }] }] };

/** Show the tools of a group: beside the slim column, unfolded with names, or already there. */
export async function openTools(page: Page, group: string, testId: string): Promise<void> {
  if (await page.getByTestId(testId).isVisible()) return;
  const button = page.getByTestId(`rb-fold-${group}`);
  await ((await button.count()) ? button : page.getByTestId(`rb-head-${group}`)).click();
}

/** Press a tool of the 3D Editor, whatever its group looks like now. */
export async function ribbonTool(page: Page, group: string, testId: string): Promise<void> {
  await openTools(page, group, testId);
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

/** The grid and where a new shape lands: behind one button in the line at the bottom, or in that line where a design has a stamp. */
export async function buildingAids(page: Page): Promise<void> {
  const button = page.getByTestId('building-aids');
  if (await button.count() && !(await page.getByTestId('place-mode').isVisible())) await button.click();
}

/** The tools that change only the view: open their button in the top bar, if it is not open. */
export async function openView(page: Page): Promise<void> {
  if (!(await page.getByTestId('layouts').isVisible())) await page.getByTestId('rb-fold-view').click();
}
