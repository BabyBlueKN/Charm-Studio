/** The switch "Hide the other parts while cutting" (W-76): for the cuts on the side too, and kept for the next visit. SHOTS=<folder> saves pictures. */
import { expect, test, type Page } from '@playwright/test';
import { side } from './side';
import { look, openToy, spot } from './toy';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 } });
test.setTimeout(240_000);
const id = (page: Page, name: string) => page.getByTestId(name);
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) { await page.waitForTimeout(900); await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); } };

test('only the part that is cut is on the screen, from the side too, and the switch is remembered', async ({ page }) => {
  const shown = (n: number) => expect(id(page, 'parts-view')).toHaveAttribute('data-shown', String(n));
  await openToy(page);
  await side(page, 'cut');
  // One part only: there is nothing to hide.
  await expect(id(page, 'hide-others')).toHaveCount(0);
  await id(page, 'tool-click').click();
  await look(page, 'front');
  const arm = await spot(page, 0.7, 0.45);
  await page.mouse.click(arm.x, arm.y);
  await expect(id(page, 'tool-chosen')).toHaveText('Left arm is chosen.', { timeout: 60_000 });
  await id(page, 'tool-go').click();
  await expect(id(page, 'tool-join')).toBeVisible();
  await expect(id(page, 'tool-working')).toHaveCount(0);
  await expect(id(page, 'tool-go')).toBeEnabled();
  await id(page, 'tool-go').click();
  await expect(id(page, 'tool-name')).toBeVisible();
  await id(page, 'tool-back').click();
  await expect(id(page, 'tool-back')).toHaveCount(0);

  await side(page, 'cut', 'model-cut');
  await expect(id(page, 'hide-others')).toBeChecked();
  await shown(2);
  await id(page, 'model-cut-flat').click();
  await shown(1);
  await shot(page, 'hide-on');
  await id(page, 'hide-others').uncheck();
  await shown(2);
  await shot(page, 'hide-off');
  await id(page, 'hide-others').check();
  await shown(1);
  await page.keyboard.press('Escape');
  await shown(2);

  await side(page, 'cut', 'model-object');
  await id(page, 'model-choose').click();
  // An object may be on any part: they all stay until one is chosen.
  await shown(2);
  await look(page, 'front');
  const on = await spot(page, 0.7, 0.45);
  await page.mouse.click(on.x, on.y);
  await expect(id(page, 'choice')).toHaveCount(1, { timeout: 60_000 });
  await shown(1);
  await id(page, 'choose-stop').click();
  await shown(2);

  // Off, and still off on the next visit.
  await id(page, 'hide-others').uncheck();
  await id(page, 'model-choose').click();
  await shown(2);
  await page.reload();
  expect(await page.evaluate(() => localStorage.getItem('charm-studio:splitter-hide-others'))).toBe('off');
});
