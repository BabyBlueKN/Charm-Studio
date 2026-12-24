import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';

// Of a jumpsuit only 40 mm tall some details stay thinner than the 0.5 mm minimum (the gap rule stops
// them growing). The pieces panel says so and leaves out only those parts, as one undo step.
test('the pieces panel finds parts too thin to print and leaves them out', async ({ page }) => {
  test.setTimeout(5 * 60_000);
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
  await page.getByTestId('new-menu').click();
  await page.getByTestId('open-studio').click();
  await page.getByTestId('studio-picture').click();
  await page.getByTestId('import-file').setInputFiles(fileURLToPath(new URL('../../../fixtures/artwork/jumpsuit.jpg', import.meta.url)));
  await expect(page.getByTestId('import-summary')).not.toContainText('updating', { timeout: 120_000 });
  await page.getByTestId('import-longest').fill('40');
  await page.getByTestId('import-longest').press('Enter');
  await expect(page.getByTestId('import-summary')).toContainText('Stamp footprint 40.00 mm', { timeout: 120_000 });
  await page.getByTestId('import-add').click();
  await page.getByTestId('design-make-pieces').click();
  const notice = page.getByTestId('design-thin');
  await expect(notice).toContainText(/\d+ pieces have parts thinner than 0.5 mm/, { timeout: 60_000 });
  await page.getByTestId(/^tree-pieces-toggle-/).first().click();
  const pieces = page.locator('.piece-row');
  const count = await pieces.count();
  await page.getByTestId('design-fix-remove').click();
  await expect(notice).toBeHidden({ timeout: 60_000 });
  await expect(page.getByText(/Left out [\d.]+ mm² that could not print/)).toBeVisible();
  expect(await pieces.count()).toBeLessThanOrEqual(count);
  await page.getByTestId('undo').click();
  await expect(notice).toBeVisible({ timeout: 60_000 });
});

type Ring = [number, number][];
type W = { __charmStudio: { kernel: unknown; docStore: unknown; actions: { setSelection: (ids: string[]) => void }; commands: { addCookieSet: (s: unknown, o: unknown) => { stampId: string } } } };

test.describe('in simple mode', () => {
  test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 } });

  test('a thin line with no room to grow: the note says so once it was tried, and the Check step agrees with it', async ({ page }) => {
    await page.goto('/');
    await page.waitForFunction(() => !!(window as unknown as W).__charmStudio?.kernel);
    await page.evaluate(() => {
      const cs = (window as unknown as W).__charmStudio;
      const box = (x0: number, x1: number, y = 6): { outer: Ring; holes: Ring[] } => ({ outer: [[x0, -y], [x1, -y], [x1, y], [x0, y]], holes: [] });
      // 0.3 mm wide with 0.45 mm on both sides: it can grow to 0.4 mm, and 0.5 mm is needed.
      const r = cs.commands.addCookieSet(cs.docStore, { name: 'Bars', artwork: { detail: [box(-12, -0.6), box(-0.15, 0.15), box(0.6, 12)], silhouette: [box(-16, 16, 10)], source: null } });
      cs.actions.setSelection([r.stampId]);
    });
    const note = page.getByTestId('design-thin'), check = page.getByTestId('flow-check'), bar = page.getByTestId('problems');
    await expect(note).toContainText('One piece of the picture has lines too thin to print. Make them thicker, or make the cookie bigger.', { timeout: 60_000 });
    await expect(check).toContainText('1 thing to look at');
    await expect(bar).toHaveText('1 thing to look at');
    await page.getByTestId('design-fix-thicken').click();
    await expect(note).toContainText('there is no room to make them thicker. Leave them out, or make the cookie bigger.', { timeout: 60_000 });
    await expect(page.getByTestId('design-fix-thicken')).toHaveCount(0);
    await expect(check).toContainText('1 thing to look at');
    await page.getByTestId('design-fix-remove').click();
    await expect(note).toHaveCount(0, { timeout: 60_000 });
    await expect(check).toContainText('No problems found');
    await expect(bar).toHaveText('No problems found');
  });
});
