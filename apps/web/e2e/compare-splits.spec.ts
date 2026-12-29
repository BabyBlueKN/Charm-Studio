/** Two splits of one figure: kept, compared side by side, taken and undone. What is saved, mixed and made again is in compare.test.ts. SHOTS=<folder> saves pictures. */
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from './axe';
import { side } from './side';
import { openToy } from './toy';

test.use({ storageState: { cookies: [], origins: [] } });
test.setTimeout(240_000);
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });

async function fits(page: Page) {
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
}
/** A straight cut through the chosen part. */
async function cut(page: Page, way: 'flat' | 'side') {
  await side(page, 'cut', 'model-cut');
  await page.getByTestId(`model-cut-${way}`).click();
  await expect(page.getByTestId('model-cut-go')).toBeEnabled();
  await page.getByTestId('model-cut-go').click();
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
}

for (const [theme, width, height] of [['light', 1440, 900], ['dark', 768, 1024]] as const) {
  test(`two splits side by side (${theme}, ${width} px)`, async ({ page }) => {
    const shot = async (name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/compare-${name}-${theme}-${width}.png` }); };
    await page.setViewportSize({ width, height });
    await page.addInitScript((t) => { if (!localStorage.getItem('charm-studio:workspace')) localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })); }, theme);
    await openToy(page, 3);
    const parts = page.getByTestId('model-part'), dialog = page.getByTestId('compare-splits'), facts = page.getByTestId('compare-facts');
    // The upper half, the lower half and the tip of the tail.
    await cut(page, 'flat');
    await expect(parts).toHaveCount(3);
    await expect(page.getByTestId('split-compare')).toHaveCount(0);
    await page.getByTestId('split-keep').click();
    await expect(page.getByTestId('split-compare')).toBeEnabled();
    // Another split: the lower half once more.
    await parts.nth(1).click();
    await cut(page, 'side');
    await expect.poll(() => parts.count()).toBeGreaterThan(3);
    const many = await parts.count();
    await shot('list');

    await page.getByTestId('split-compare').click();
    await expect(dialog).toBeVisible();
    await expect(facts.getByRole('row', { name: `Parts ${many} 3`, exact: true })).toBeVisible();
    await expect(facts.getByText('Looking…')).toHaveCount(0, { timeout: 60_000 });
    await expect(dialog.locator('canvas')).toHaveCount(2);
    await shot('front');
    await page.getByTestId('compare-back').click();
    await page.getByTestId('compare-by-part').check();
    await fits(page);
    // All of it is in sight, with nothing to scroll.
    expect(await dialog.evaluate((d) => d.scrollHeight - d.clientHeight)).toBeLessThanOrEqual(1);
    await shot('back');

    // Looking changes nothing, and Escape leaves.
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(parts).toHaveCount(many);

    await page.getByTestId('split-compare').click();
    await page.getByTestId('split-take').click();
    await expect(dialog).toHaveCount(0);
    await expect(parts).toHaveCount(3);
    await page.getByTestId('parts-view').focus();
    await page.keyboard.press('Control+z');
    await expect(parts).toHaveCount(many);

    // The one in view was kept as well: both are in the list, and one can be deleted.
    await page.getByTestId('split-compare').click();
    await expect(page.getByTestId('split-which').getByRole('option')).toHaveCount(2);
    await page.getByTestId('split-drop').click();
    await page.getByTestId('split-drop-sure').click();
    await expect(page.getByTestId('split-which')).toHaveText(/Split/);
    await expect(page.getByTestId('split-which').getByRole('option')).toHaveCount(0);
  });
}
