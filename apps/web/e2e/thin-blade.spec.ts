/** A cutter whose wall would be 0.02 mm thick in one place: the app says what is wrong and where, does not save it, and one button puts it right. */
import { expect, test } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1280, height: 800 } });
test.setTimeout(180_000);

type W = { __charmStudio: { commands: { addCookieSet(s: unknown, o: unknown): { cutterId: string } }; docStore: object; kernel: { whenIdle(): Promise<boolean> }; actions: { setSelection(ids: string[]): void } } };

test('a wall that is too thin is told in plain words, stops the file, and a larger cookie puts it right', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window as unknown as Partial<W>).__charmStudio?.kernel);
  await page.getByTestId('tab-cookie').click();
  const id = await page.evaluate(() => {
    const cs = (window as unknown as W).__charmStudio, box = (x0: number, y0: number, x1: number, y1: number) => ({ outer: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], holes: [] });
    // A slit from above, as wide as the room round the picture and round the stamp on both sides, and 0.02 mm for the wall between them.
    const half = (0.0312 + 2 * (0.35 + 2.812264694988226)) / 2;
    const silhouette = [{ outer: [[-22, -22], [22, -22], [22, 22], [half, 22], [half, 4], [-half, 4], [-half, 22], [-22, 22]], holes: [] }];
    const { cutterId } = cs.commands.addCookieSet(cs.docStore, { name: 'Slit', hole: false, artwork: { detail: [box(-15, -15, 15, -8)], silhouette, source: null } });
    cs.actions.setSelection([cutterId]);
    return cutterId;
  });
  const issue = page.getByTestId('part-issues');
  await expect(issue).toContainText('The wall of the cutter is much too thin in one place', { timeout: 60_000 });
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/thin-blade.png` });
  await page.getByTestId('flow-export').click();
  const save = page.getByTestId('export-dialog');
  await expect(save.getByTestId('export-report')).toContainText('about 0.02 mm thick', { timeout: 60_000 });
  await expect(save.getByRole('button', { name: 'Show me' }).first()).toBeVisible();
  await expect(save.getByTestId('export-3mf')).toBeDisabled();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/thin-blade-save.png` });
  await save.getByRole('button', { name: 'Show me' }).first().click();
  await page.evaluate((c) => (window as unknown as W).__charmStudio.actions.setSelection([c]), id);
  const larger = issue.getByTestId('way-out-larger');
  await expect(larger).toHaveText(/^Make the cookie \d+% larger$/, { timeout: 60_000 });
  await larger.click();
  await expect(issue.getByText('much too thin')).toHaveCount(0, { timeout: 60_000 });
  await page.getByTestId('flow-export').click();
  await expect(save.getByTestId('export-3mf')).toBeEnabled({ timeout: 60_000 });
});

test('an older design with an opening in its stamp is told once that the plate is closed now', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window as unknown as Partial<W>).__charmStudio?.kernel);
  await page.evaluate(() => {
    const cs = (window as unknown as W).__charmStudio, store = cs.docStore as { project: object; load(p: object): void }, box = (h: number) => [[-h, -h], [h, -h], [h, h], [-h, h]];
    cs.commands.addCookieSet(store, { name: 'Ring', hole: false, artwork: { detail: [{ outer: [[-20, -28], [20, -28], [20, -22], [-20, -22]], holes: [] }], silhouette: [{ outer: box(30), holes: [box(10).reverse()] }], source: null } });
    store.load({ ...store.project, createdAt: '2026-12-20T10:00:00.000Z' });
  });
  const said = page.getByText('is closed now. Openings in the picture no longer go through it.');
  await expect(said).toBeVisible({ timeout: 60_000 });
  await page.reload();
  await page.waitForFunction(() => { const s = (window as unknown as { __charmStudio?: { useApp: { getState(): { project: { rootIds: string[] }; resultsProject: unknown } } } }).__charmStudio?.useApp.getState(); return !!s && s.project.rootIds.length > 1 && s.resultsProject === s.project; }, null, { timeout: 60_000 });
  await page.waitForTimeout(1000);
  await expect(said).toHaveCount(0);
});
