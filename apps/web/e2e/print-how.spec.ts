/** How each part prints (W-83 c): chosen for all parts or for the one clicked on the plate, seen in colors on it, with what it takes before and after, and in the saved file. */
import { mkdirSync, readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { split } from './balls';
import { axe, reach, settle } from './reach';

test.use({ actionTimeout: 30_000 });
const id = (page: Page, name: string): Locator => page.getByTestId(name), SHOTS = process.env.PRINT_SHOTS;
const laid = (page: Page) => expect(id(page, 'print-stage-note')).toBeHidden({ timeout: 90_000 });
async function shots(page: Page, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  for (const [size, width, height] of [['1440', 1440, 900], ['768', 768, 1024]] as const) for (const theme of ['light', 'dark'] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
    await id(page, 'how').scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOTS}/${name}-${size}-${theme}.png` });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}
async function saved(page: Page): Promise<Record<string, string>> {
  await expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 });
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 90_000 }), id(page, 'print-save').click()]), z = unzipSync(readFileSync((await d.path())!));
  return Object.fromEntries(['Metadata/layer_heights_profile.txt', 'Metadata/model_settings.config'].map((n) => [n.split('/')[1]!, strFromU8(z[n] ?? new Uint8Array())]));
}
const clean = async (page: Page) => {
  await settle(page);
  expect((await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
};

test('layers by themselves: for all parts and for one, with the cost before and after', async ({ page }) => {
  test.setTimeout(400_000);
  await page.goto('/');
  await split(page);
  await id(page, 'tab-print').click();
  await id(page, 'print-printer').first().selectOption('N2S');
  await expect(id(page, 'print-part-on')).toHaveCount(2, { timeout: 90_000 });
  await laid(page);
  // Nothing changed: nothing to compare, and even layers in the file.
  await expect(id(page, 'how-cost')).toHaveCount(0);
  expect((await saved(page))['layer_heights_profile.txt']).toBe('');
  await id(page, 'how-layers-1').click();
  await expect(id(page, 'how-legend')).toBeVisible();
  await expect(page.locator('[data-testid=how-cost][data-known=true]')).toContainText(/Before.*Now.*(more|less|same)/, { timeout: 90_000 });
  const words = id(page, 'how-fine-words'), middle = await words.textContent();
  // The words follow the slider at once.
  await id(page, 'how-fine').focus();
  await page.keyboard.press('Home');
  await expect(words).not.toHaveText(middle!);
  await laid(page);
  await expect(page.locator('[data-testid=how-cost][data-known=true]')).toContainText('more', { timeout: 90_000 });
  await shots(page, 'layers-all');
  await clean(page);
  const all = (await saved(page))['layer_heights_profile.txt']!;
  // Both parts are of one color, so they are one object with one list.
  expect(all.split('\n').filter(Boolean)).toHaveLength(1);
  // One part alone goes back to even layers: said in words that the other one decides, as they are one object.
  const one = id(page, 'how-part');
  await one.selectOption({ index: 1 });
  await id(page, 'how-layers-0').click();
  await expect(id(page, 'how-others')).toContainText('has the same color');
  await laid(page);
  const mixed = (await saved(page))['layer_heights_profile.txt']!;
  expect(mixed.split('\n').filter(Boolean)).toHaveLength(1);
  expect(mixed).not.toBe(all);
  await expect(one.locator('option').nth(1)).toContainText('its own');
  await shots(page, 'layers-one');
});
