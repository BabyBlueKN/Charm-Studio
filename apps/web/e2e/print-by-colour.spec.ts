/** The plates by the owner's rules (2026-12-28): each colour is one object, a part that is printed already is left out with one click, and parts of another figure share the plates. */
import { mkdirSync, readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { split } from './balls';
import { axe, reach, settle } from './reach';
import { toPrint } from './places';

test.use({ actionTimeout: 30_000 });
const id = (page: Page, name: string): Locator => page.getByTestId(name), SHOTS = process.env.PRINT_SHOTS;
const laid = (page: Page) => expect(id(page, 'print-stage-note')).toBeHidden({ timeout: 90_000 });
async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}
/** The objects of the saved file with their parts. */
async function saved(page: Page): Promise<{ inTurn: boolean; objects: number[] }> {
  await expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 });
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 90_000 }), id(page, 'print-save').click()]), cfg = strFromU8(unzipSync(readFileSync((await d.path())!))['Metadata/model_settings.config']!);
  return { inTurn: cfg.includes('value="by object"'), objects: cfg.split('<object ').slice(1).map((o) => o.split('subtype="normal_part"').length - 1) };
}

test('plates by colour: what is printed already is left out, and another figure shares the plates', async ({ page }) => {
  test.setTimeout(400_000);
  await page.goto('/');
  await split(page);
  await toPrint(page);
  await id(page, 'print-printer').first().selectOption('N2S');
  const parts = id(page, 'print-part-on');
  await expect(parts).toHaveCount(2, { timeout: 90_000 });
  await laid(page);
  // The best way up without being asked.
  await expect(id(page, 'print-flat')).toBeChecked();
  // Support of the slicer only when somebody picks it.
  await expect(id(page, 'print-support')).toHaveValue('none');
  const both = await saved(page);
  expect(both.objects.reduce((n, k) => n + k, 0)).toBe(2);
  for (const [name, width, height] of [['1440', 1440, 900], ['768', 768, 1024]] as const) for (const theme of ['light', 'dark'] as const) {
    if (!SHOTS) break;
    await page.setViewportSize({ width, height });
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
    await id(page, 'print-parts').scrollIntoViewIfNeeded();
    await shot(page, `parts-${name}-${theme}`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await settle(page);
  expect((await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
  // One click leaves a part out; the last one stays.
  await parts.first().uncheck();
  await expect(id(page, 'print-parts').getByRole('heading')).toHaveText('Parts to print: 1 of 2');
  await expect(parts.last()).toBeDisabled();
  await laid(page);
  expect((await saved(page)).objects).toEqual([1]);
  await parts.first().check();
  await laid(page);
  // Kept for the next figure. The same one again takes its place.
  await expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 });
  await id(page, 'print-keep').click();
  await expect(page.getByText('its parts go on the same plates')).toBeVisible();
  await expect(id(page, 'print-with')).toHaveCount(0);
});
