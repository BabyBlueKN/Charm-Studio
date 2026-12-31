/** One press for the fewest plates and filament changes (W-83 c): what it takes before and after, alike shades of two files in one filament, small parts for a finer nozzle, one Undo. */
import { mkdirSync, readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { toPrint } from './places';
import { axe, reach, settle } from './reach';

test.use({ actionTimeout: 30_000, viewport: { width: 1440, height: 900 } });
const id = (page: Page, name: string): Locator => page.getByTestId(name), SHOTS = process.env.PRINT_SHOTS;
const FACES = [[1, 3, 4], [1, 4, 2], [5, 6, 8], [5, 8, 7], [1, 2, 6], [1, 6, 5], [3, 7, 8], [3, 8, 4], [1, 5, 7], [1, 7, 3], [2, 4, 8], [2, 8, 6]];
/** Blocks beside each other: name, size, color. */
const obj = (name: string, blocks: readonly (readonly [string, readonly [number, number, number], string])[]) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(blocks.map(([called, [w, d, h], rgb], k) => [`o ${called}`, ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => `v ${70 * k + (i & 1 ? w : 0)} ${i & 2 ? d : 0} ${i & 4 ? h : 0} ${rgb}`), ...FACES.map((f) => `f ${f.map((v) => v + 8 * k).join(' ')}`)].join('\n')).join('\n')) });
const FILES = [obj('Truck.obj', [['cab', [40, 30, 30], '0 0.5255 0.8392'], ['wheel', [12, 8, 12], '0.757 0.18 0.122']]), obj('Barn.obj', [['wall', [50, 45, 40], '0 0.4706 0.749'], ['roof', [50, 35, 20], '0.95 0.95 0.95']])];
const ready = (page: Page) => expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 }), plates = (page: Page) => page.locator('.plate-list button');
async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  for (const theme of ['light', 'dark']) for (const [width, height] of [[1440, 900], [1024, 768], [768, 1024]] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
    await page.waitForTimeout(600);
    await id(page, 'arrange').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOTS}/${name}-${width}-${theme}.png` });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
}

test('one press for the fewest plates and changes, with what it takes before and after, and one Undo', async ({ page }) => {
  test.setTimeout(400_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => localStorage.setItem('charm-studio:splitter-printer', 'N2S'));
  await page.goto('/');
  await toPrint(page);
  await id(page, 'sheet-open').click();
  await id(page, 'sheet-input').setInputFiles(FILES);
  await expect(id(page, 'sheet-file')).toHaveCount(2, { timeout: 60_000 });
  await ready(page);
  await id(page, 'arrange-colour').click();
  await ready(page);
  const take = id(page, 'fewest-take'), costs = id(page, 'fewest-costs').locator('tbody tr'), before = await plates(page).count();
  expect(before).toBeGreaterThan(2);
  await expect(take).toBeEnabled({ timeout: 120_000 });
  await expect(costs).toHaveCount(2);
  await expect(costs.first()).toContainText(new RegExp(`^Now${before}0`));
  await expect(costs.last()).toContainText(/^Then12/);
  await expect(id(page, 'fewest-shade')).toHaveText('Cyan prints in Marine Blue too.');
  await settle(page);
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
  expect((await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);
  await shot(page, 'fewest-before');
  await take.click();
  await expect(plates(page)).toHaveCount(1, { timeout: 60_000 });
  await ready(page);
  await expect(costs.first()).toContainText(new RegExp(`^Before${before}0`));
  await expect(costs.last()).toContainText(/^Now12/);
  await expect(id(page, 'fewest-shade')).toHaveText('Cyan prints in Marine Blue too.');
  await expect(take).toHaveCount(0);
  await expect(id(page, 'fewest-small')).toContainText('One small part comes out sharper with the 0.2 mm nozzle.');
  await settle(page);
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
  expect((await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);
  await shot(page, 'fewest-after');
  // One object for each filament, the lowest first and the tallest last.
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 90_000 }), id(page, 'print-save').click()]), z = unzipSync(new Uint8Array(readFileSync((await d.path())!)));
  const objects = strFromU8(z['Metadata/model_settings.config']!).split('<object id=').slice(1).map((o) => [...o.matchAll(/<part [\s\S]*?key="name" value="([^"]+)"/g)].map((m) => m[1]));
  expect(objects).toEqual([['wheel'], ['roof'], ['cab', 'wall']]);
  // One Undo, also after the small parts went to a plate for the finer nozzle.
  await id(page, 'fewest-small-take').click();
  await expect(plates(page).filter({ hasText: '0.2 mm nozzle' })).toHaveCount(1, { timeout: 60_000 });
  await ready(page);
  await id(page, 'arrange-undo').click();
  await expect(plates(page)).toHaveCount(before, { timeout: 60_000 });
  await expect(id(page, 'arrange-colour')).toHaveAttribute('aria-checked', 'true');
  await expect(id(page, 'arrange-undo')).toHaveCount(0);
  expect(errors).toEqual([]);
});
