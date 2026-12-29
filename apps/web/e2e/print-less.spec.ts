import { expect, test, type Locator, type Page } from '@playwright/test';
import { axe } from './reach';
import { bars } from './bars';
import { toSplit } from './places';
import { side } from './side';

test.use({ actionTimeout: 30_000 });
const id = (page: Page, name: string): Locator => page.getByTestId(name);
test('says that another way up saves changes of color, and lays the parts so with one button', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto('/');
  await toSplit(page);
  await id(page, 'model-input').setInputFiles({ name: 'bars.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(bars(['red', 'red', 'blue'], ['red', 'red', 'blue'])) });
  await side(page, 'ready', 'model-size');
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 60_000 });
  await id(page, 'model-height').fill('48');
  await id(page, 'model-height').press('Enter');
  await expect(id(page, 'model-busy')).toHaveCount(0);
  await side(page, 'cut', 'model-cut');
  await id(page, 'model-cut-flat').click();
  await id(page, 'model-cut-go').click();
  await expect(id(page, 'model-busy')).toHaveCount(0, { timeout: 60_000 });
  await id(page, 'tab-print').click();
  await id(page, 'print-printer').first().selectOption('N2S');
  await expect(id(page, 'print-order-choice')).toBeVisible({ timeout: 90_000 });
  // Each link stands on a line of its own, not run together with what is before it.
  // Both are measured at the same moment, as the page still moves while the plates are worked out.
  const between = async (first: Locator, next: Locator): Promise<number> => next.evaluate((n, f) => n.getBoundingClientRect().top - f!.getBoundingClientRect().bottom, await first.elementHandle());
  for (const [first, next] of [[id(page, 'print-flat').locator('..'), id(page, 'print-to-sheet')], [id(page, 'print-fit'), id(page, 'print-let-go')]] as const) {
    await next.scrollIntoViewIfNeeded();
    expect(await between(first, next)).toBeGreaterThanOrEqual(-1);
  }
  if (process.env['CHARM_SHOTS']) { await id(page, 'print-to-sheet').evaluate((e) => e.scrollIntoView({ block: 'center' })); await page.screenshot({ path: `${process.env['CHARM_SHOTS']}/less-3.png` }); await id(page, 'print-let-go').evaluate((e) => e.scrollIntoView({ block: 'center' })); await page.screenshot({ path: `${process.env['CHARM_SHOTS']}/less-4.png` }); }
  await id(page, 'print-order-layers').click();
  const turn = id(page, 'less-turn');
  await expect(turn).toContainText(/another way up\. Now about .*(min|h) and \d+ g, then .*(min|h) and \d+ g\. \d+ changes fewer\./, { timeout: 60_000 });
  // The time and the filament stand beside it, and the "?" says how sure that is.
  if (process.env['CHARM_SHOTS']) { await turn.evaluate((e) => e.scrollIntoView({ block: 'center' })); await page.screenshot({ path: `${process.env['CHARM_SHOTS']}/less-1.png` }); }
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
  const words = await turn.innerText();
  await id(page, 'less-use-turn').press('Enter');
  // They lie so now: nothing more to save, and one step takes it back.
  await expect(async () => expect(await turn.count() ? await turn.innerText() : '').not.toBe(words)).toPass({ timeout: 60_000 });
  if (process.env['CHARM_SHOTS']) { await page.waitForTimeout(3000); await page.screenshot({ path: `${process.env['CHARM_SHOTS']}/less-2.png` }); }
  await page.keyboard.press('Control+z');
  await expect(turn).toContainText(words.split('\n')[0]!.slice(0, 20), { timeout: 60_000 });
});
