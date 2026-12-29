/** Even out wide surfaces in the tile Prepare: the slider, before and after, and keeping it. On a made-up ball with waves. SHOTS=<folder> saves pictures. */
import AxeBuilder from './axe';
import { expect, test, type Page } from '@playwright/test';
import { pictureBall } from './pictureBall';
import { toSplit } from './places';
import { side } from './side';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1024, height: 640 } });
test.setTimeout(150_000);
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });
const waves = (high: number): number => (Math.abs(high) < 9 ? 0.1 * Math.sin((2 * Math.PI * high) / 6) : 0);
async function open(page: Page, theme: 'light' | 'dark'): Promise<void> {
  await page.addInitScript((t) => { if (!localStorage.getItem('charm-studio:workspace')) localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })); }, theme);
  await page.goto('/');
  await toSplit(page);
  await page.getByTestId('model-input').setInputFiles({ name: 'ball.glb', mimeType: 'application/octet-stream', buffer: pictureBall(() => [70, 120, 200], waves) });
  await side(page, 'ready', 'model-ready');
  await expect(page.getByTestId('even-start')).toBeEnabled({ timeout: 60_000 });
  for (const x of (await page.getByLabel('Close this message').all()).reverse()) await x.click();
}

/** How far two pictures of the model are from each other, on the whole, 0 to 255. */
const picture = async (page: Page): Promise<string> => { await page.waitForTimeout(300); return (await page.getByTestId('parts-view').screenshot()).toString('base64'); };
const apart = (page: Page, a: string, b: string): Promise<number> => page.evaluate(async (both) => {
  const [p, q] = await Promise.all(both.map(async (u) => { const i = new Image(); i.src = `data:image/png;base64,${u}`; await i.decode(); const c = new OffscreenCanvas(i.width, i.height).getContext('2d')!; c.drawImage(i, 0, 0); return c.getImageData(0, 0, i.width, i.height).data; })) as [Uint8ClampedArray, Uint8ClampedArray];
  let sum = 0;
  for (let k = 0; k < p.length; k++) sum += Math.abs(p[k]! - q[k]!);
  return (1000 * sum) / p.length;
}, [a, b]);
for (const theme of ['light', 'dark'] as const) test(`a wavy surface is evened out by the slider, compared and kept as one step (${theme})`, async ({ page }) => {
  await open(page, theme);
  await page.getByTestId('even-start').click();
  const says = page.getByTestId('even-says'), share = page.getByTestId('even-share');
  await expect(says).toContainText('Moves the surface by up to', { timeout: 60_000 });
  const all = await says.textContent(), whole = await picture(page);
  // The ball has one colour, so hair and face could not be found on it: one line says so.
  await expect(page.getByTestId('even-one-color')).toContainText('One color: hair and face may change too.');
  await share.fill('50');
  await share.press('Enter');
  await expect(says).not.toHaveText(all!);
  await page.mouse.move(2, 2);
  const half = await picture(page);
  await page.getByTestId('even-before').click();
  await expect(says).toHaveText('This is how it was before.');
  const before = await picture(page);
  await page.getByTestId('even-after').click();
  // The view follows the slider: the waves go by half, and all of them at the end.
  const [little, much] = [await apart(page, before, half), await apart(page, before, whole)];
  expect(little).toBeGreaterThan(1);
  expect(much).toBeGreaterThan(1.3 * little);
  expect(await apart(page, half, await picture(page))).toBeLessThan(0.2 * little);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/even-${theme}.png` });
  await page.getByTestId('even-keep').click();
  await expect(page.locator('.toasts')).toContainText('Wide surfaces are even now', { timeout: 60_000 });
  await expect(page.getByTestId('even-start')).toBeFocused();
  await expect(page.getByTestId('undo')).toBeEnabled();
});
test('Escape leaves the model as it was', async ({ page }) => {
  await open(page, 'light');
  await page.getByTestId('even-start').click();
  await expect(page.getByTestId('even-share')).toBeEnabled({ timeout: 60_000 });
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('even-start')).toBeVisible();
  await expect(page.getByTestId('undo')).toBeDisabled();
});
