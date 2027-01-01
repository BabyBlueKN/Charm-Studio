/** Moving the seam of a finished joint: choose the part, drag a point on the model, let go. Only that joint is cut again, and Undo brings both parts back. SHOTS=<folder> saves pictures. */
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
  await page.evaluate(() => Promise.race([Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))), new Promise((r) => setTimeout(r, 1500))]));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
}
type Shown = { dots: ([number, number] | null)[] } | null;
/** Where the points are on the page, each with its number: also those behind the model, which the mouse does not take hold of. */
async function points(page: Page): Promise<{ i: number; x: number; y: number }[]> {
  const box = (await page.locator('.parts-canvas').boundingBox())!, shown = await page.evaluate(() => (window as never as { __charmStudio: { splitter: { dotsShown(): Shown } } }).__charmStudio.splitter.dotsShown());
  return (shown?.dots ?? []).flatMap((d, i) => (d ? [{ i, x: box.x + d[0], y: box.y + d[1] }] : []));
}

for (const [theme, width, height] of [['light', 1440, 900], ['dark', 768, 1024]] as const) {
  test(`a seam is moved by dragging a point (${theme}, ${width} px)`, async ({ page }) => {
    const shot = async (name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/seam-${name}-${theme}-${width}.png` }); };
    await page.setViewportSize({ width, height });
    await page.addInitScript((t) => { if (!localStorage.getItem('charm-studio:workspace')) localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })); }, theme);
    await openToy(page, 3);
    const parts = page.getByTestId('model-part'), sizes = page.getByTestId('part-size'), section = page.getByTestId('section-model-seam'), panel = page.getByTestId('seam-points'), soon = page.getByTestId('seam-soon');
    await expect(section).toHaveCount(0);
    // The head comes off at the neck, clear of the arms.
    await side(page, 'cut', 'model-cut');
    await page.getByTestId('model-cut-flat').click();
    await page.getByTestId('model-cut-slide').fill('690');
    await expect(page.getByTestId('model-cut-go')).toBeEnabled();
    await page.getByTestId('model-cut-go').click();
    await expect(parts).toHaveCount(2);
    await expect(page.getByTestId('model-busy')).toHaveCount(0);
    const before = await sizes.allTextContents();

    // Choose the part by its name. Cancel leaves everything as it is.
    await section.click();
    const choose = page.getByTestId('seam-of').first();
    await expect(choose).toBeEnabled();
    await shot('choose');
    await fits(page);
    await choose.click();
    await expect(panel).toBeVisible();
    await expect(page.getByTestId('seam-cut')).toBeDisabled();
    await page.getByTestId('seam-cancel').click();
    await expect(panel).toHaveCount(0);
    await expect(parts).toHaveCount(2);
    expect(await sizes.allTextContents()).toEqual(before);

    // A point is dragged down, and the joint is cut again by itself a moment after it is let go.
    await choose.click();
    await expect(panel).toBeVisible();
    await expect.poll(async () => (await points(page)).length, { timeout: 30_000 }).toBeGreaterThan(2);
    // Only what is needed: the list of points waits behind its button, and the seam goes along edges unless that is turned off.
    const list = page.getByTestId('dots-show');
    await expect(list).toHaveAttribute('aria-expanded', 'false');
    await list.click();
    await expect(list).toHaveAttribute('aria-expanded', 'true');
    await shot('list');
    await list.click();
    await expect(page.getByTestId('seam-snap')).toBeChecked();
    await page.getByTestId('seam-snap').uncheck();
    await expect(page.getByTestId('seam-snap')).not.toBeChecked();
    await page.getByTestId('seam-snap').check();
    await shot('points');
    await fits(page);
    // Seen a little from above, the front of the ring round the neck is lower on the page than its back.
    const canvas = (await page.locator('.parts-canvas').boundingBox())!, all = await points(page), low = all.reduce((n, p) => n + p.y / all.length, 0), seen = all.filter((p) => p.y > low), mid = canvas.x + canvas.width / 2, dot = seen.reduce((a, b) => (Math.abs(b.x - mid) < Math.abs(a.x - mid) ? b : a));
    await page.mouse.move(dot.x, dot.y);
    await page.mouse.down();
    await page.mouse.move(dot.x, dot.y + 10, { steps: 4 });
    await page.mouse.move(dot.x, dot.y + 24, { steps: 6 });
    await expect(soon).toHaveText('Not cut yet.');
    await shot('dragging');
    await page.mouse.up();
    await expect(soon).toContainText('Cuts in a moment');
    await expect(panel).toHaveCount(0, { timeout: 60_000 });
    await expect(page.getByTestId('model-busy')).toHaveCount(0, { timeout: 60_000 });
    await expect(page.getByTestId('model-problem')).toHaveCount(0);
    await expect(parts).toHaveCount(2);
    await expect(page.getByText(/^The seam of .* is moved/)).toBeVisible();
    await expect.poll(() => sizes.allTextContents()).not.toEqual(before);
    // The seam can be moved once more.
    await expect(choose).toBeEnabled({ timeout: 60_000 });
    await shot('moved');
    await fits(page);

    // One Undo brings both parts back.
    await page.getByTestId('parts-view').focus();
    await page.keyboard.press('Control+z');
    await expect.poll(() => sizes.allTextContents()).toEqual(before);
  });
}
