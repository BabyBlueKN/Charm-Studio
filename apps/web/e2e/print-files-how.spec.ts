/** Layers, filling and print order for parts of several files (W-83 c): at the name of a part in at most three clicks, seen on the part, and in the saved file. */
import { mkdirSync, readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { toPrint } from './places';
import { axe, reach, settle } from './reach';

test.use({ actionTimeout: 30_000 });
const id = (page: Page, name: string): Locator => page.getByTestId(name), SHOTS = process.env.PRINT_SHOTS;
const FACES = [[1, 3, 4], [1, 4, 2], [5, 6, 8], [5, 8, 7], [1, 2, 6], [1, 6, 5], [3, 7, 8], [3, 8, 4], [1, 5, 7], [1, 7, 3], [2, 4, 8], [2, 8, 6]], RED = '0.9 0.1 0.1', BLUE = '0.1 0.2 0.9';
/** Blocks beside each other, wide, deep and high, each an object of its own. */
const file = (name: string, blocks: readonly (readonly [string, readonly [number, number, number], string])[]) => ({
  name, mimeType: 'application/octet-stream',
  buffer: Buffer.from(blocks.flatMap(([called, size, rgb], k) => [`o ${called}`, ...Array.from({ length: 8 }, (_, i) => `v ${k * 80 + (i & 1 ? size[0] : 0)} ${i & 2 ? size[2] : 0} ${i & 4 ? -size[1] : 0} ${rgb}`), ...FACES.map(([a, b, c]) => `f ${a! + 8 * k} ${c! + 8 * k} ${b! + 8 * k}`)]).join('\n')),
});
const FILES = [file('Robot.obj', [['body', [30, 30, 20], RED], ['foot', [14, 14, 8], BLUE]]), file('House.obj', [['roof', [40, 30, 12], RED], ['foot', [30, 20, 10], BLUE]])];
const row = (page: Page, of: string, part: string): Locator => id(page, 'sheet-file').filter({ hasText: of }).getByTestId('sheet-part').filter({ has: page.getByTestId('sheet-name').filter({ hasText: part }) });
const ready = (page: Page) => expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 });
async function saved(page: Page): Promise<{ layers: string; settings: string }> {
  await ready(page);
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 90_000 }), id(page, 'print-save').click()]), z = unzipSync(new Uint8Array(readFileSync((await d.path())!))), text = (n: string): string => strFromU8(z[n] ?? new Uint8Array());
  return { layers: text('Metadata/layer_heights_profile.txt'), settings: text('Metadata/model_settings.config') };
}
async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  for (const theme of ['light', 'dark']) for (const [width, height] of [[1440, 900], [1024, 768]] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${SHOTS}/${name}-${width}-${theme}.png` });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
}
const clean = async (page: Page) => {
  await settle(page);
  expect((await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
};
async function start(page: Page) {
  await page.addInitScript(() => localStorage.setItem('charm-studio:splitter-printer', 'N2S'));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await toPrint(page);
}

test('one press opens the window for files, and files that are dropped on the empty page are printed together', async ({ page }) => {
  test.setTimeout(200_000);
  await start(page);
  const chooser = page.waitForEvent('filechooser');
  await id(page, 'sheet-open').click();
  expect((await chooser).isMultiple()).toBe(true);
  await (await chooser).setFiles(FILES.slice(0, 1));
  await expect(id(page, 'sheet-file')).toHaveCount(1, { timeout: 60_000 });
  await page.getByRole('button', { name: 'Remove Robot.obj' }).click();
  await id(page, 'sheet-back').click();
  const data = await page.evaluateHandle((files) => { const t = new DataTransfer(); for (const f of files) t.items.add(new File([f.text], f.name)); return t; }, FILES.map((f) => ({ name: f.name, text: f.buffer.toString() })));
  await id(page, 'print-start').dispatchEvent('drop', { dataTransfer: data });
  await expect(id(page, 'sheet-file')).toHaveCount(2, { timeout: 60_000 });
  await ready(page);
  // Both files have a part of this name: away from the list it is said whose it is.
  await expect(id(page, 'print-colours')).toContainText('foot (Robot) and 1 more');
  await expect(id(page, 'print-colours')).toContainText('body and 1 more');
});

test('layers and filling of one part or of all, and what is printed first', async ({ page }) => {
  test.setTimeout(400_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await start(page);
  await id(page, 'sheet-open').click();
  await id(page, 'sheet-input').setInputFiles(FILES);
  await expect(id(page, 'sheet-file')).toHaveCount(2, { timeout: 60_000 });
  const plain = await saved(page);
  // What each of the four profiles takes is there before one is chosen.
  await expect(id(page, 'print-quality').locator('.print-card-note')).toHaveCount(4, { timeout: 90_000 });
  await expect(id(page, 'print-quality-figure-ultra-note')).toContainText(/^≈ .+ g$/);
  // The profile lets the layers follow the shape by itself.
  expect(plain.layers).not.toBe('');

  // Two clicks: the part, and Even. The plate shows its layers, and the row what that takes.
  await row(page, 'Robot', 'body').getByTestId('sheet-name').click();
  await id(page, 'sheet-prints').getByRole('radio', { name: 'Even' }).first().click();
  await id(page, 'how-view').getByRole('radio', { name: /Layers/ }).click();
  await expect(id(page, 'how-legend')).toHaveText('Same everywhere, 0.16 mm');
  await expect(row(page, 'Robot', 'body')).toContainText('own settings');
  await expect(id(page, 'how-cost')).toHaveAttribute('data-known', 'true', { timeout: 60_000 });
  await ready(page);
  await clean(page);
  await shot(page, 'layers');
  // Three clicks for a height range: the part, the row, the button.
  await id(page, 'how-more').locator('summary').click();
  await id(page, 'how-place-add').click();
  await expect(id(page, 'how-legend')).toContainText('50 %');
  await ready(page);
  await clean(page);
  await shot(page, 'filling');
  const one = await saved(page);
  expect(one.layers).not.toBe(plain.layers);
  expect(one.settings).toContain('value="50%"');
  // Clicked on the plate it is the same part; for all parts the rows are under the quality.
  await id(page, 'how-in-list').getByRole('button').click();
  await expect(id(page, 'sheet-prints')).toHaveCount(0);
  await id(page, 'how').getByRole('radiogroup', { name: 'Filling of all parts' }).getByRole('radio', { name: 'Variable' }).click();
  await ready(page);

  // The turn of each color, lowest first until somebody chooses.
  await id(page, 'how-order').locator('summary').click();
  const list = id(page, 'how-order-list').locator('li');
  await expect(list).toHaveCount(2);
  await expect(list.first()).toContainText('10');
  await id(page, 'how').scrollIntoViewIfNeeded();
  await shot(page, 'order');
  const order = async (): Promise<string[]> => [...(await saved(page)).settings.matchAll(/<object id="[^"]+">\s*<metadata key="name" value="([^"]+)"/g)].map((m) => m[1]!), usual = await order();
  await id(page, 'how-grip').first().focus();
  await page.keyboard.press('ArrowDown');
  await expect(id(page, 'how-order-now')).toHaveText('your own');
  expect(await order()).toEqual([...usual].reverse());
  await clean(page);
  await id(page, 'how-order-usual').click();
  await expect(id(page, 'how-order-now')).toHaveText('lowest first');
  await ready(page);
  expect(errors).toEqual([]);
});
