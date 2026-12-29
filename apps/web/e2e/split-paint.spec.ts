/** Painting support on a part of a split figure (W-83 d): it goes into the file, stays with the part, and is looked at again once the part lies another way. */
import { mkdirSync, readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { toSplit } from './places';
import { axe, reach, settle } from './reach';
import { side } from './side';

test.use({ actionTimeout: 30_000 });
const id = (page: Page, name: string): Locator => page.getByTestId(name), SHOTS = process.env.PRINT_SHOTS;
async function shot(page: Page, name: string) { if (!SHOTS) return; mkdirSync(SHOTS, { recursive: true }); await page.waitForTimeout(400); await page.screenshot({ path: `${SHOTS}/${name}.png` }); }
const laid = (page: Page) => expect(id(page, 'print-stage-note')).toBeHidden({ timeout: 90_000 });
/** How many triangles of the saved file were painted in part, as a brush does. A part that gets no support at all beside others of its color is marked in whole triangles. */
async function marks(page: Page): Promise<number> {
  await expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 });
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 90_000 }), id(page, 'print-save').click()]), z = unzipSync(readFileSync((await d.path())!));
  return Object.entries(z).filter(([n]) => n.endsWith('.model')).reduce((s, [, b]) => s + (strFromU8(b).match(/paint_supports="[^"]{2,}"/g)?.length ?? 0), 0);
}
/** A gate of 40 by 12 by 40 mm, one leg of it cut off: standing, the beam hangs where the leg was, and between the legs it hangs and shows. */
async function gate(page: Page) {
  const ring = [[0, 0], [10, 0], [10, 30], [30, 30], [30, 0], [40, 0], [40, 30], [40, 40], [30, 40], [10, 40], [0, 40], [0, 30]], n = ring.length, lines = [12, 0].flatMap((y) => ring.map(([x, z]) => `v ${x} ${z} ${y} 0.2 0.3 0.8`)), f = (...q: number[]) => { for (let k = 2; k < q.length; k++) lines.push(`f ${q[0]! + 1} ${q[k - 1]! + 1} ${q[k]! + 1}`); };
  for (const q of [[0, 1, 2, 11], [4, 5, 6, 3], [11, 2, 9, 10], [2, 3, 8, 9], [3, 6, 7, 8]]) { f(...q); f(...q.map((i) => i + n).reverse()); }
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; f(i + n, j + n, j, i); }
  await toSplit(page);
  await id(page, 'model-input').setInputFiles({ name: 'gate.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(lines.join('\n')) });
  await side(page, 'ready', 'model-size');
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 60_000 });
  await id(page, 'model-height').fill('40');
  await id(page, 'model-height').press('Enter');
  await expect(id(page, 'model-busy')).toHaveCount(0);
  await side(page, 'cut', 'model-cut');
  await id(page, 'model-cut-flat').click();
  await expect(id(page, 'cut-place')).toHaveCount(2);
  await id(page, 'cut-place').first().uncheck();
  await id(page, 'model-cut-go').click();
  await expect(id(page, 'model-part')).toHaveCount(2);
}

test('support is painted on a part of a split figure, stays with it, and is looked at again once it is turned', async ({ page }) => {
  test.setTimeout(400_000);
  const errors: string[] = [], painted = async () => Number(await id(page, 'support-view').getAttribute('data-painted'));
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await gate(page);
  await id(page, 'tab-print').click();
  await id(page, 'print-printer').first().selectOption('N2S');
  await laid(page);
  // Bambu Studio makes none unless it is asked to, and red is about what it would make.
  await id(page, 'print-support').selectOption('studio');
  await laid(page);
  await id(page, 'print-flat').uncheck();
  await laid(page);
  expect(await marks(page)).toBe(0);
  // The part that hangs.
  const row = id(page, 'own-support-row').first();
  await expect(row).toBeVisible({ timeout: 90_000 });
  const said = await row.innerText(), names = await id(page, 'split-paint').locator('option').allInnerTexts(), name = names.slice(1).find((o) => said.startsWith(o))!;
  await id(page, 'split-paint').selectOption({ label: name });
  await expect(id(page, 'support-stage')).toBeVisible();
  await expect(id(page, 'support-done')).toBeEnabled({ timeout: 60_000 });
  await expect(id(page, 'split-paint-colours')).toContainText('hidden later');
  await expect(id(page, 'print-save')).toBeDisabled();
  // Nothing turns or changes the part meanwhile, and Undo takes back no cut.
  for (const t of ['print-flat', 'print-support', 'print-printer', 'print-nozzle']) await expect(id(page, t).first()).toBeDisabled();
  await page.keyboard.press('Control+z');
  await settle(page);
  await shot(page, 'split-paint-begin');
  const stroke = async () => { const box = (await id(page, 'support-view').boundingBox())!, x = box.x + box.width / 2, y = box.y + box.height / 2 - 72; await page.mouse.move(x - 12, y); await page.mouse.down(); await page.mouse.move(x, y, { steps: 4 }); await page.mouse.move(x + 12, y, { steps: 4 }); await page.mouse.up(); };
  // Green between the legs, which shows: said at once.
  await id(page, 'support-brush').getByRole('radio', { name: 'Support here', exact: true }).click();
  await stroke();
  await expect.poll(painted, { timeout: 30_000 }).toBeGreaterThan(0);
  await expect(id(page, 'split-paint-seen')).toContainText('that shows later', { timeout: 60_000 });
  await expect(id(page, 'support-cost')).toContainText('This part alone', { timeout: 60_000 });
  await settle(page);
  await shot(page, 'split-paint-seen');
  expect([...await axe(page), ...await reach(page)].map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);
  await id(page, 'support-undo').click();
  await expect(id(page, 'split-paint-seen')).toBeEmpty({ timeout: 60_000 });
  await id(page, 'support-brush').getByRole('radio', { name: 'No support here', exact: true }).click();
  await stroke();
  await expect.poll(painted, { timeout: 30_000 }).toBeGreaterThan(0);
  await expect(id(page, 'split-paint-seen')).toBeEmpty();
  // Another page in the middle of it: what was painted is there afterwards.
  await toSplit(page);
  await expect(id(page, 'model-part')).toHaveCount(2);
  await id(page, 'tab-print').click();
  await laid(page);
  await expect(id(page, 'support-stage')).toHaveCount(0);
  const kept = id(page, 'split-paint-row');
  await expect(kept).toHaveCount(1);
  await expect(kept).toContainText('No support where you painted it red.');
  await laid(page);
  expect(await marks(page)).toBeGreaterThan(0);
  // The plates are arranged another way: it stays as it was.
  await id(page, 'print-support').selectOption('none');
  await laid(page);
  await expect(kept).toHaveAttribute('data-fit', 'same');
  await id(page, 'print-support').selectOption('studio');
  await laid(page);
  await id(page, 'print-flat').check();
  await expect(kept).toHaveAttribute('data-fit', 'turned', { timeout: 90_000 });
  await expect(kept).toContainText('Look at it again');
  await laid(page);
  await kept.scrollIntoViewIfNeeded();
  await shot(page, 'split-paint-turned');
  // Still there after the page was opened anew.
  await page.waitForTimeout(3000);
  await page.reload();
  await toSplit(page);
  await id(page, 'kept-model').first().click();
  await expect(id(page, 'model-part')).toHaveCount(2, { timeout: 90_000 });
  await id(page, 'tab-print').click();
  await laid(page);
  // Which support is wanted begins anew at none; what was painted does not.
  await id(page, 'print-support').selectOption('studio');
  await laid(page);
  await expect(kept).toHaveAttribute('data-fit', 'turned', { timeout: 90_000 });
  expect(await marks(page)).toBeGreaterThan(0);
  await kept.getByTestId('split-paint-drop').click();
  await expect(kept).toHaveCount(0);
  await laid(page);
  expect(await marks(page)).toBe(0);
  expect(errors).toEqual([]);
});
