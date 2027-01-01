/**
 * The whole way of a 3D file on a phone, 390 px wide, with a finger, as somebody at home: opened from the phone page, split, looked at in
 * filaments, laid on the plates and saved. SHOTS=<folder> saves pictures.
 */
import { expect, test, type Page } from '@playwright/test';
import { toy } from './toy';

test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, storageState: { cookies: [], origins: [] } });
test.setTimeout(300_000);
const errors: string[] = [];
test.beforeEach(({ page }) => { errors.length = 0; page.on('pageerror', (e) => errors.push(e.message)); });
test.afterEach(() => { expect(errors, 'page errors').toEqual([]); });

const id = (page: Page, name: string) => page.getByTestId(name);
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); } };
const idle = async (page: Page) => { await expect(id(page, 'model-busy')).toHaveCount(0, { timeout: 120_000 }); await page.waitForTimeout(400); };
/** The middle of each of these is that thing and nothing that lies over it. */
const clear = (page: Page, ...what: string[]) => expect.poll(() => page.evaluate((all) => all.filter((q) => {
  const e = document.querySelector(q);
  if (!e) return false;
  const r = e.getBoundingClientRect(), on = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
  return !on || !(e.contains(on) || on.contains(e));
}), what), { timeout: 5000 }).toEqual([]);

test('a 3D file from the phone page: split, filaments, plates, saved', async ({ page }) => {
  const file = { name: 'Toy bear.obj', mimeType: '', buffer: Buffer.from(await toy(2)) };
  await page.goto('/');
  const choose = page.waitForEvent('filechooser');
  await id(page, 'phone-menu').tap();
  await page.getByRole('menuitem', { name: /Open a 3D model/ }).tap();
  await (await choose).setFiles(file);
  await expect(page.locator('.toast')).toContainText('3D models open in the computer layout');
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 90_000 });
  await idle(page);
  await expect(id(page, 'model-kept')).toHaveText('Kept on this phone');
  await clear(page, '[data-testid=open-assistant]', '[data-testid=see-inside]');
  await shot(page, 'opened');
  await id(page, 'tile-split').tap();
  await clear(page, '[data-testid=open-assistant]', '[data-testid=tool-split]', '[data-testid=see-inside]');

  await id(page, 'tool-split').tap();
  await expect(id(page, 'plan-cut')).toBeEnabled({ timeout: 90_000 });
  await id(page, 'plan-cut').tap();
  // What it does can be read and stopped: no cube and no button over it.
  await expect(id(page, 'model-busy').first()).toBeVisible();
  await clear(page, '[data-testid=model-busy]', '[data-testid=model-busy] button');
  await shot(page, 'cutting');
  await expect(id(page, 'model-part')).toHaveCount(5, { timeout: 200_000 });
  await idle(page);
  await clear(page, '[data-testid=open-assistant]', '[data-testid=see-inside]');
  await shot(page, 'cut');
  // The figure keeps its height however long the list below it is, also in what the bars of a browser leave of a phone; the tools scroll.
  for (const [width, height] of [[390, 664], [360, 640], [320, 568]] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(400);
    await shot(page, `cut-${width}x${height}`);
    const tall = async (what: string) => (await page.locator(what).boundingBox())!.height;
    expect.soft(await tall('.model-view'), `the figure at ${width} x ${height}`).toBeGreaterThanOrEqual(Math.min(204, 0.4 * height) - 1);
    expect.soft(await tall('.model-side:not(.parts-side)'), `the tools at ${width} x ${height}`).toBeGreaterThanOrEqual(100);
    expect.soft((await page.locator('.model-side:not(.parts-side)').boundingBox())!.y + await tall('.model-side:not(.parts-side)'), 'over the tabs').toBeLessThanOrEqual((await page.locator('.app-tabs').boundingBox())!.y + 1);
    await clear(page, '[data-testid=open-assistant]', '[data-testid=see-inside]', '.view-cube', '.cube-home');
  }
  await page.setViewportSize({ width: 390, height: 844 });

  await id(page, 'tile-paint').tap();
  await expect(id(page, 'paint-go')).toBeVisible({ timeout: 60_000 });
  await clear(page, '[data-testid=open-assistant]', '[data-testid=paint-go]');
  await shot(page, 'paint');

  await id(page, 'tile-print').tap();
  await id(page, 'print-printer').selectOption({ label: 'Bambu Lab A1' });
  const save = id(page, 'print-save');
  await expect(save).toBeEnabled({ timeout: 120_000 });
  // Its tiny parts have a file of their own, for the fine nozzle; Save waits until that is worked out.
  await expect(save).toHaveText('Save both files');
  const files: string[] = [];
  page.on('download', (d) => files.push(d.suggestedFilename()));
  await save.tap();
  await expect.poll(() => [...files].sort(), { timeout: 120_000 }).toEqual(['Toy bear 0.2 mm nozzle.3mf', 'Toy bear 0.4 mm nozzle.3mf']);
  await shot(page, 'saved');

  // And back to the cookies.
  await id(page, 'to-phone').tap();
  await expect(id(page, 'phone')).toBeVisible();
});

test('what is no 3D model is said so, and the phone page stays', async ({ page }) => {
  await page.goto('/');
  await id(page, 'phone-model').setInputFiles({ name: 'letter.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7') });
  await expect(page.locator('.toast')).toContainText('This is not a 3D model.');
  await expect(id(page, 'phone')).toBeVisible();
});
