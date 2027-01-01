/** Beside a whole figure on a printer that changes tools: a pencil cup, a castle or a plant pot in place of the usual tower. What is printed first after each change is read from sliced files: tools/bambu/useful-tower.ts. */
import { mkdirSync, readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { openBalls } from './balls';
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
/** The parts of the saved file, and whether it is printed by object. The smooth support that comes by itself below the figure is counted on its own, and a brim of ours beside it is left out: they are not what this file is about. */
async function saved(page: Page): Promise<{ parts: number; supports: number; turns: boolean }> {
  await expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 });
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 90_000 }), id(page, 'print-save').click()]), z = unzipSync(readFileSync((await d.path())!)), set = strFromU8(z['Metadata/model_settings.config']!);
  const parts = set.split('<part ').slice(1).filter((p) => !p.includes(', brim"')), supports = parts.filter((p) => p.includes(', support"')).length;
  return { parts: parts.length - supports, supports, turns: set.includes('value="by object"') };
}

test('the tower of a whole figure can be something to keep, and the usual one stays the first choice', async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await openBalls(page);
  await id(page, 'model-height').fill('90');
  await id(page, 'model-height').press('Enter');
  await expect(id(page, 'model-busy')).toHaveCount(0);
  await toPrint(page);
  // One extruder that flushes: nothing of it.
  await id(page, 'print-printer').first().selectOption('N2S');
  await laid(page);
  await expect(id(page, 'print-support').first()).toBeVisible({ timeout: 90_000 });
  await expect(id(page, 'tower-use')).toHaveCount(0);

  await id(page, 'print-printer').first().selectOption('N10');
  await laid(page);
  const pick = (s: string) => id(page, `tower-use-${s}`);
  await expect(pick('tower')).toHaveAttribute('aria-checked', 'true');
  for (const s of ['cup', 'castle', 'planter']) await expect(id(page, `tower-use-${s}-note`)).toHaveText(/^≈ .+ more$/, { timeout: 120_000 });
  expect(await saved(page)).toEqual({ parts: 1, supports: 1, turns: false });

  await pick('tower').focus();
  await page.keyboard.press('ArrowRight');
  await expect(pick('cup')).toHaveAttribute('aria-checked', 'true');
  await laid(page);
  await expect(id(page, 'purge-card')).toContainText('Pencil cup as the tower');
  await expect(id(page, 'tower-use-said')).toHaveText('Not tried in print yet.');
  await pick('cup').scrollIntoViewIfNeeded();
  await settle(page);
  await shot(page, 'tower-cup');
  expect((await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
  // The figure and one ring for each of its three colors.
  expect(await saved(page)).toEqual({ parts: 4, supports: 1, turns: true });
  await expect(page.getByText('A pencil cup of about')).toBeVisible();

  await pick('castle').click();
  await laid(page);
  await expect(id(page, 'purge-card')).toContainText('Castle as the tower');
  await shot(page, 'tower-castle');
  // Kept for the next time, and taken away on the plate.
  expect(await page.evaluate(() => localStorage.getItem('charm-studio:tower-use'))).toBe('castle');
  await id(page, 'purge-off').click();
  await expect(pick('tower')).toHaveAttribute('aria-checked', 'true');
  await laid(page);
  await expect(id(page, 'purge-card')).toHaveCount(0);
});
