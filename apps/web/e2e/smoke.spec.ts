/**
 * Release smoke test: the main paths work and nothing is blocked by the Content Security Policy.
 * Runs against the dev server with the other tests, and against the production build with
 * `npm run test:e2e:prod` (build + preview, strict production CSP).
 */
import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { openView } from './ribbon';
const openAdd = async (p: import('@playwright/test').Page) => { if (!(await p.getByTestId('add-panel').isVisible())) await p.getByTestId('add-panel-open').click(); };

test('kernel, modelling, STL export, text and photorealistic rendering work without console errors', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 90_000 });
  await openAdd(page);
  await page.getByTestId('add-box').press('Enter');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready');
  await page.getByTestId('export-menu').click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-stl').click()]);
  const stl = await readFile((await download.path())!);
  expect(stl.length).toBe(84 + 50 * stl.readUInt32LE(80));
  // Text uses the HarfBuzz WebAssembly module and a bundled font.
  await page.getByTestId('new-menu').click();
  await page.getByTestId('add-text').click();
  await expect(page.getByTestId('text-dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await openView(page);
  await page.getByTestId('render-mode').click();
  await page.getByTestId('render-photoreal').click();
  await page.getByTestId('photoreal-samples').selectOption('64');
  await page.getByTestId('photoreal-make').click();
  await expect(page.getByTestId('photoreal-progress')).toContainText('Picture ready', { timeout: 60_000 });
  expect(errors).toEqual([]);
});
