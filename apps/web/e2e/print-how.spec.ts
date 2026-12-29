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

test('filling that changes: a level, and a place of one’s own in the part that was clicked', async ({ page }) => {
  test.setTimeout(400_000);
  await page.goto('/');
  await split(page);
  await id(page, 'tab-print').click();
  await id(page, 'print-printer').first().selectOption('N2S');
  await expect(id(page, 'print-part-on')).toHaveCount(2, { timeout: 90_000 });
  await laid(page);
  const modifiers = (cfg: string): string[] => cfg.split('<part ').slice(1).filter((p) => p.includes('subtype="modifier_part"')).map((p) => /key="sparse_infill_density" value="([^"]*)"/.exec(p)![1]!);
  await id(page, 'how-fill-strong').click();
  await expect(id(page, 'how-fill-words')).toContainText('70 %');
  await expect(id(page, 'how-legend')).toContainText('25 %');
  const cost = page.locator('[data-testid=how-cost][data-known=true]');
  await expect(cost).toContainText('more', { timeout: 90_000 });
  await laid(page);
  await shots(page, 'filling-all');
  const strong = modifiers((await saved(page))['model_settings.config']!);
  expect(strong.length).toBeGreaterThan(0);
  expect(new Set(strong)).toEqual(new Set(['70%']));
  await id(page, 'how-fill-even').click();
  // A place of one's own asks for a part: a click on the plate chooses it.
  await id(page, 'how-more').locator('summary').click();
  await expect(id(page, 'how-more')).toContainText('Choose one part first');
  await laid(page);
  const view = (await page.locator('.print-view canvas').boundingBox())!;
  await expect(async () => {
    for (const x of [0.35, 0.4, 0.45, 0.3]) { await page.mouse.click(view.x + x * view.width, view.y + 0.52 * view.height); if ((await id(page, 'how-part').inputValue()) !== '') return; }
    throw new Error('no part was chosen');
  }).toPass({ timeout: 20_000 });
  await id(page, 'how-place-add').click();
  await expect(id(page, 'how-place-full-words')).toHaveText('50 %');
  await id(page, 'how-place-full').focus();
  await page.keyboard.press('End');
  await expect(id(page, 'how-place-full-words')).toHaveText('100 %');
  await laid(page);
  await expect(cost).toContainText('more', { timeout: 90_000 });
  await shots(page, 'filling-place');
  await clean(page);
  expect(modifiers((await saved(page))['model_settings.config']!)).toEqual(['100%']);
  await id(page, 'how-place-remove').click();
  await expect(id(page, 'how-cost')).toHaveCount(0);
  await laid(page);
  expect(modifiers((await saved(page))['model_settings.config']!)).toEqual([]);
});

test('print order: numbers on the parts, moved with the keys or dragged, and one press back', async ({ page }) => {
  test.setTimeout(400_000);
  await page.goto('/');
  await split(page);
  await id(page, 'tab-print').click();
  await id(page, 'print-printer').first().selectOption('N2S');
  await expect(id(page, 'print-part-on')).toHaveCount(2, { timeout: 90_000 });
  await laid(page);
  // One color is one object: there is no order to choose.
  await expect(id(page, 'how-order')).toHaveCount(0);
  await id(page, 'print-order-normal').click();
  await laid(page);
  await id(page, 'how-order').locator('summary').click();
  const rows = id(page, 'how-order-list').locator('li'), tags = page.locator('.parts-tag');
  await expect(rows).toHaveCount(2, { timeout: 90_000 });
  await expect(tags).toHaveText(['1', '2']);
  const order = async (): Promise<string[]> => [...((await saved(page))['model_settings.config']!).matchAll(/<object [^>]*>\s*<metadata key="name" value="([^"]*)"/g)].map((m) => m[1]!);
  const names = await rows.locator('span').allTextContents(), usual = await order();
  expect(usual).toEqual(names);
  await id(page, 'how-grip').first().focus();
  await page.keyboard.press('ArrowDown');
  await expect(rows.locator('span')).toHaveText([...names].reverse());
  await laid(page);
  await expect(rows.locator('span')).toHaveText([...names].reverse());
  expect(await order()).toEqual([...names].reverse());
  await shots(page, 'order');
  await clean(page);
  // Dragged back by its handle.
  const from = (await id(page, 'how-grip').nth(1).boundingBox())!, to = (await rows.first().boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2, to.y + to.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect(rows.locator('span')).toHaveText(names);
  await laid(page);
  expect(await order()).toEqual(usual);
});

test('print order: a warning at once when the printer would hit a part, no file, and one press puts it right', async ({ page }) => {
  test.setTimeout(400_000);
  // The figure is too low for the rod of any printer. Here the one on the right is in its way while the one on the left is not done; the rule itself has its own test (packages/bambu3mf/test/turns.test.ts).
  let taken = 0;
  await page.route('**/bambu3mf/src/turns.ts*', async (route) => {
    taken++;
    const r = await route.fetch(), text = await r.text(), changed = text.replace('a.high > underRodMm', 'a.x0 > order[order.length - 1].x0');
    expect(changed).not.toBe(text);
    await route.fulfill({ response: r, body: changed });
  });
  await page.goto('/');
  await split(page);
  await id(page, 'tab-print').click();
  await id(page, 'print-printer').first().selectOption('N2S');
  await expect(id(page, 'print-part-on')).toHaveCount(2, { timeout: 90_000 });
  await id(page, 'print-order-normal').click();
  await laid(page);
  await id(page, 'how-order').locator('summary').click();
  await expect(id(page, 'how-order-list').locator('li')).toHaveCount(2, { timeout: 90_000 });
  await expect(id(page, 'how-wrong')).toHaveCount(0);
  expect(taken).toBeGreaterThan(0);
  await id(page, 'how-grip').first().focus();
  await page.keyboard.press('ArrowDown');
  await expect(id(page, 'how-wrong')).toContainText('The rod of the print head would hit it');
  await expect(page.locator('.parts-tag[data-wrong]')).toHaveText(['1']);
  await laid(page);
  await expect(id(page, 'print-save')).toBeDisabled();
  await shots(page, 'order-wrong');
  await clean(page);
  await id(page, 'how-order-usual').click();
  await expect(id(page, 'how-wrong')).toHaveCount(0);
  await expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 });
});
