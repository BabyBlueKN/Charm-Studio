/** What the changes of color cost, and what would save them (W-70d), on two bars made here. CHARM_SHOTS=<folder> saves pictures. */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { axe } from './reach';
import { bars } from './bars';
import { toPrint, toSplit } from './places';
import { side } from './side';
import { setTheme } from './theme';

test.use({ actionTimeout: 30_000, ...(process.env['CHARM_SHOTS'] && { deviceScaleFactor: 2 }) });
const id = (page: Page, name: string): Locator => page.getByTestId(name);
const NUMBERS = /Now about .*(min|h) and \d+ g, then .*(min|h) and \d+ g\./;
const shot = async (page: Page, at: Locator, name: string): Promise<void> => {
  if (!process.env['CHARM_SHOTS']) return;
  await at.evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: `${process.env['CHARM_SHOTS']}/${name}.png` });
};
const changes = async (page: Page): Promise<number> => Number(/(\d+) changes? of filament/.exec((await id(page, 'print-order-layers').getAttribute('aria-label'))!)?.[1] ?? NaN);

test('says what the changes of color cost, and offers ways to save them with the figures before and after, each with Undo', async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto('/');
  await toSplit(page);
  await id(page, 'model-input').setInputFiles({ name: 'bars.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(bars(['white', 'white', 'green'], ['red', 'red', 'blue'])) });
  await side(page, 'ready', 'model-size');
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 60_000 });
  await id(page, 'model-height').fill('48');
  await id(page, 'model-height').press('Enter');
  await expect(id(page, 'model-busy')).toHaveCount(0);
  await side(page, 'cut', 'model-cut');
  await id(page, 'model-cut-flat').click();
  await id(page, 'model-cut-go').click();
  await expect(id(page, 'model-busy')).toHaveCount(0, { timeout: 60_000 });
  await toPrint(page);
  await id(page, 'print-printer').first().selectOption('N2S');
  await expect(id(page, 'print-order-choice')).toBeVisible({ timeout: 90_000 });
  await id(page, 'print-order-layers').click();

  // One line; the parts and what is counted are behind its "?".
  const waste = id(page, 'print-waste');
  await expect(waste).toContainText(/^About \d+ color changes cost .*(min|h) and \d+ g/, { timeout: 60_000 });
  await id(page, 'print-waste-help').click();
  await expect(id(page, 'help-text')).toContainText(/about \d+ changes, .*until a real print confirms it/s);
  await shot(page, waste, 'waste-1-line');
  await page.keyboard.press('Escape');

  // Three offers, with minutes and grams before and after: two are open, the other order, which is in the list above too, is folded. None is taken by itself.
  const more = id(page, 'print-less-more'), unfold = async (): Promise<void> => { if (!(await id(page, 'less-order').isVisible())) await more.locator('summary').click(); };
  await expect(more.locator('summary')).toHaveText('1 more way to save', { timeout: 90_000 });
  await expect(id(page, 'less-order')).toBeHidden();
  await expect(id(page, 'print-less').locator('.alike-row').filter({ visible: true })).toHaveCount(2);
  await unfold();
  for (const row of ['order', 'turn', 'away']) await expect(id(page, `less-${row}`)).toContainText(NUMBERS, { timeout: 90_000 });
  await expect(id(page, 'print-order-layers')).toHaveAttribute('aria-checked', 'true');
  for (const theme of ['light', 'dark'] as const) {
    await setTheme(page, theme);
    expect((await axe(page)).map((f) => `${theme} ${f.what}: ${f.why}`)).toEqual([]);
    await shot(page, id(page, 'less-turn'), `waste-2-offers-${theme}`);
  }
  await setTheme(page, 'light');

  // A plate of their own, and back.
  const before = await changes(page);
  await id(page, 'less-use-away').click();
  await expect(id(page, 'less-done-away')).toContainText(/is on another plate/);
  await expect.poll(() => changes(page), { timeout: 60_000 }).toBeLessThan(before);
  await expect(id(page, 'less-away')).toHaveCount(0);
  await shot(page, id(page, 'less-done-away'), 'waste-3-away');
  await id(page, 'less-undo-away').click();
  await expect.poll(() => changes(page), { timeout: 60_000 }).toBe(before);

  // Another way up, and back.
  await expect(id(page, 'less-turn')).toContainText(NUMBERS, { timeout: 90_000 });
  await id(page, 'less-use-turn').click();
  await expect(id(page, 'less-done-turn')).toBeVisible();
  await expect.poll(() => changes(page), { timeout: 90_000 }).toBeLessThan(before);
  await shot(page, id(page, 'less-done-turn'), 'waste-4-turned');
  await id(page, 'less-undo-turn').click();
  await expect(id(page, 'less-done-turn')).toHaveCount(0);
  await expect.poll(() => changes(page), { timeout: 90_000 }).toBe(before);

  // Another order, and back.
  await expect(more).toBeVisible({ timeout: 90_000 });
  await unfold();
  await expect(id(page, 'less-order')).toContainText(NUMBERS, { timeout: 90_000 });
  await id(page, 'less-use-order').click();
  await expect(id(page, 'print-order-layers')).toHaveAttribute('aria-checked', 'false');
  await id(page, 'less-undo-order').click();
  await expect(id(page, 'print-order-layers')).toHaveAttribute('aria-checked', 'true');

  // Fine everywhere against fine only where it shows: not where parts share a tower, whose layers stay even.
  await id(page, 'print-order-plain').click();
  await expect(waste).toHaveCount(0);
  await id(page, 'print-quality-figure-ultra').click();
  const fine = id(page, 'less-fine');
  await expect(fine).toContainText(NUMBERS, { timeout: 90_000 });
  await expect(fine).toContainText(/(min|h) less\./);
  for (const theme of ['light', 'dark'] as const) {
    await setTheme(page, theme);
    expect((await axe(page)).map((f) => `${theme} ${f.what}: ${f.why}`)).toEqual([]);
    await shot(page, fine, `waste-5-fine-${theme}`);
  }
  await id(page, 'less-use-fine').click();
  await expect(id(page, 'print-quality-figure-quality')).toHaveAttribute('aria-checked', 'true');
  await id(page, 'less-undo-fine').click();
  await expect(id(page, 'print-quality-figure-ultra')).toHaveAttribute('aria-checked', 'true');
  await expect(fine).toContainText(NUMBERS, { timeout: 60_000 });
});
