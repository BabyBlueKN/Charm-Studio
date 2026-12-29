/** One split model (W-83 f): a part goes to another plate by hand and stays there, a plate is held, and one press brings back the app's plates. */
import { mkdirSync, readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { split } from './balls';
import { toPrint } from './places';
import { axe, reach, settle } from './reach';

test.use({ actionTimeout: 30_000 });
const id = (page: Page, name: string): Locator => page.getByTestId(name), SHOTS = process.env.PRINT_SHOTS;
const laid = async (page: Page): Promise<void> => { await expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 }); await expect(id(page, 'print-stage-note')).toBeHidden({ timeout: 90_000 }); };
async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}
/** How many parts each plate of the saved file has. */
async function saved(page: Page): Promise<number[]> {
  await laid(page);
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 90_000 }), id(page, 'print-save').click()]), cfg = strFromU8(unzipSync(readFileSync((await d.path())!))['Metadata/model_settings.config']!);
  const parts = new Map(cfg.split('<object ').slice(1).map((o) => [/id="(\d+)"/.exec(o)![1]!, o.split('subtype="normal_part"').length - 1]));
  return cfg.split('<plate>').slice(1).map((p) => [...p.matchAll(/key="object_id" value="(\d+)"/g)].reduce((n, m) => n + (parts.get(m[1]!) ?? 0), 0));
}

test('a part of a split model goes to another plate by mouse and by keys, stays there, and goes back with one press', async ({ page }) => {
  test.setTimeout(400_000);
  const errors: string[] = [], cards = id(page, 'all-plate'), parts = page.locator('.plate-part');
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await split(page);
  await toPrint(page);
  await id(page, 'print-printer').first().selectOption('N2S');
  await laid(page);
  expect(await saved(page)).toEqual([2]);
  await expect(id(page, 'hand-plates')).toHaveCount(0);
  await id(page, 'view-all').click();
  await expect(cards).toHaveCount(1);
  await expect(parts).toHaveCount(2);
  await expect(id(page, 'all-plate-takes')).toHaveText(/^≈ .*(min|h), \d+ g$/, { timeout: 60_000 });

  // With the mouse, to a plate that is not there yet.
  const name = (await parts.first().getAttribute('title'))!, part = page.locator(`.plate-part[title="${name}"]`);
  await part.dragTo(id(page, 'all-plate-new'));
  await expect(cards).toHaveCount(2, { timeout: 60_000 });
  await laid(page);
  await expect(id(page, 'hand-plates')).toContainText(`You moved ${name}.`);
  await expect(id(page, 'hand-plates')).toContainText('the print head has room');
  await expect(id(page, 'all-plate-takes').last()).toHaveText(/^≈ .*(min|h), \d+ g$/, { timeout: 60_000 });
  await settle(page);
  expect([...await axe(page), ...await reach(page)].map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);
  await shot(page, 'one-model-moved');
  // The file has it as the picture shows it.
  expect(await saved(page)).toEqual([1, 1]);

  // By keys to the other plate and back again, and the keys stay with it.
  const there = /Plate 1$/.test((await part.getAttribute('aria-label'))!) ? 'ArrowRight' : 'ArrowLeft';
  await part.focus();
  await page.keyboard.press(there);
  await expect(cards).toHaveCount(1, { timeout: 60_000 });
  await laid(page);
  await expect(part).toBeFocused();
  await part.dragTo(id(page, 'all-plate-new'));
  await expect(cards).toHaveCount(2, { timeout: 60_000 });
  await laid(page);

  // A held plate says so, here and beside the plates.
  await id(page, 'all-plate-open').first().click();
  await id(page, 'sheet-hold-plate').check();
  await expect(id(page, 'hand-plates')).toContainText('One plate is held.');
  await laid(page);
  await id(page, 'view-all').click();
  await expect(page.locator('.all-plate-held')).toHaveCount(1);
  await shot(page, 'one-model-held');

  // One press, and all is as the app lays it.
  await id(page, 'hand-back').click();
  await expect(cards).toHaveCount(1, { timeout: 60_000 });
  await expect(id(page, 'hand-plates')).toHaveCount(0);
  expect(await saved(page)).toEqual([2]);
  expect(errors).toEqual([]);
});
