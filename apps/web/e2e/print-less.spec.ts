import { expect, test, type Locator, type Page } from '@playwright/test';
import { axe } from './reach';
import { toSplit } from './places';
import { side } from './side';

test.use({ actionTimeout: 30_000 });
const id = (page: Page, name: string): Locator => page.getByTestId(name);
/**
 * Two bars of 90 x 23 x 24 mm over each other, held together at their left ends: the left half red, the right one blue, so that both colors are on every layer
 * while they lie. A flat cut goes through the red end only.
 */
function bars(): string {
  const v: string[] = [], f: string[] = [], X = [-45, -30, 0, 45], Y = [0, 23, 25, 48], colour = ['0.9 0.1 0.1', '0.9 0.1 0.1', '0.2 0.3 0.8'];
  const solid = (i: number, j: number): boolean => i >= 0 && i < 3 && j >= 0 && j < 3 && !(i > 0 && j === 1);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    if (!solid(i, j)) continue;
    const [a, b, c, d] = [X[i]!, X[i + 1]!, Y[j]!, Y[j + 1]!], quad = (...p: [number, number, number][]): void => { const o = v.length; for (const q of [p[0]!, p[1]!, p[2]!, p[0]!, p[2]!, p[3]!]) v.push(`v ${q.join(' ')} ${colour[i]}`); f.push(`f ${o + 1} ${o + 2} ${o + 3}`, `f ${o + 4} ${o + 5} ${o + 6}`); };
    // Up is y in the file.
    quad([a, c, 12], [b, c, 12], [b, d, 12], [a, d, 12]);
    quad([b, c, -12], [a, c, -12], [a, d, -12], [b, d, -12]);
    if (!solid(i, j + 1)) quad([a, d, 12], [b, d, 12], [b, d, -12], [a, d, -12]);
    if (!solid(i, j - 1)) quad([a, c, -12], [b, c, -12], [b, c, 12], [a, c, 12]);
    if (!solid(i - 1, j)) quad([a, c, -12], [a, c, 12], [a, d, 12], [a, d, -12]);
    if (!solid(i + 1, j)) quad([b, c, 12], [b, c, -12], [b, d, -12], [b, d, 12]);
  }
  return [...v, ...f].join('\n');
}
test('says that another way up saves changes of color, and lays the parts so with one button', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto('/');
  await toSplit(page);
  await id(page, 'model-input').setInputFiles({ name: 'bars.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(bars()) });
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
  await expect(turn).toContainText(/another way up\. Saves about \d+ changes, .*(min|h)/, { timeout: 60_000 });
  // The time and the filament stand beside it, and the "?" says how sure that is.
  await expect(turn).toContainText(/\d+ g\./);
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
