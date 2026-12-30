/**
 * Draw around it where something stands in the way: look behind it by the key, by the button with the mouse, and with a finger. By real
 * clicks on a made-up post with an arm before it. SHOTS=<folder> saves a picture of each step.
 */
import AxeBuilder from './axe';
import { expect, test, type Page } from '@playwright/test';
import { look, openObj, postWithArm, spot } from './toy';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 }, hasTouch: true });
test.setTimeout(240_000);
const id = (page: Page, name: string) => page.getByTestId(name);
const behind = (page: Page, name: string) => id(page, 'tool-panel').getByTestId(name);
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) { await page.waitForTimeout(400); await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); } };
const points = (page: Page) => page.evaluate(() => (window as unknown as { __charmStudio: { splitter: { dots: () => { points: number[][] } } } }).__charmStudio.splitter.dots().points);
const click = async (page: Page, x: number, y: number) => { const at = await spot(page, x, y); await page.mouse.click(at.x, at.y); };
/** How far a place lies from the middle of the post, 8 mm behind that of the whole: 20 mm on its skin, more on the arm. */
const off = (p: number[]): number => Math.hypot(p[0]!, p[1]! - 8);

for (const theme of ['light', 'dark'] as const) test(`dots on the skin behind an arm (${theme})`, async ({ page }) => {
  await page.emulateMedia({ colorScheme: theme });
  await openObj(page, await postWithArm(6));
  await id(page, 'tool-draw').click();
  await look(page, 'front');
  await id(page, 'tool-snap').uncheck();
  const canvas = page.locator('.parts-canvas');
  // On the arm itself, as before.
  await click(page, 0.5, 0.5);
  await expect.poll(() => points(page)).toHaveLength(1);
  expect(off((await points(page))[0]!)).toBeGreaterThan(25);
  await id(page, 'tool-undo').click();
  await expect.poll(() => points(page)).toHaveLength(0);
  // With the key held.
  const at = await spot(page, 0.5, 0.5);
  await page.mouse.move(at.x, at.y);
  await page.keyboard.down('b');
  await expect(canvas).toHaveAttribute('data-behind', 'on');
  await shot(page, `behind-${theme}`);
  await page.mouse.click(at.x, at.y);
  await expect.poll(() => points(page)).toHaveLength(1);
  await page.keyboard.up('b');
  await expect(canvas).not.toHaveAttribute('data-behind', 'on');
  expect(off((await points(page))[0]!)).toBeCloseTo(20, 0);
  // By the button: the first click says what is in the way and puts no dot.
  await behind(page, 'look-behind').click();
  await expect(behind(page, 'look-behind-says')).toHaveText('Click what is in the way.');
  await click(page, 0.5, 0.45);
  await expect(canvas).toHaveAttribute('data-behind', 'on');
  expect(await points(page)).toHaveLength(1);
  await click(page, 0.52, 0.5);
  await expect.poll(() => points(page)).toHaveLength(2);
  expect(off((await points(page))[1]!)).toBeCloseTo(20, 0);
  const { violations } = await new AxeBuilder({ page }).exclude('.view-cube').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
  await behind(page, 'look-behind').click();
  await expect(canvas).not.toHaveAttribute('data-behind', 'on');
  // Nothing behind the post itself.
  await behind(page, 'look-behind').click();
  await click(page, 0.42, 0.5);
  await expect(behind(page, 'look-behind-says')).toContainText('Nothing was found behind');
  expect(await points(page)).toHaveLength(2);
});

test('with a finger', async ({ page }) => {
  await openObj(page, await postWithArm(6));
  await id(page, 'tool-draw').tap();
  await look(page, 'front');
  await behind(page, 'look-behind').tap();
  const at = await spot(page, 0.5, 0.5);
  await page.touchscreen.tap(at.x, at.y);
  await expect(page.locator('.parts-canvas')).toHaveAttribute('data-behind', 'on');
  await page.touchscreen.tap(at.x, at.y);
  await expect.poll(() => points(page)).toHaveLength(1);
  expect(off((await points(page))[0]!)).toBeCloseTo(20, 0);
});

test('looking behind something ends Look inside', async ({ page }) => {
  await openObj(page, await postWithArm(6));
  await look(page, 'front');
  const canvas = page.locator('.parts-canvas'), inside = page.locator('.inside-panel');
  // Before the drawing tool is open: its bar takes the place of the menu.
  await id(page, 'rb-fold-view').click();
  await id(page, 'look-inside').click();
  await expect(inside).toBeVisible();
  await id(page, 'tool-draw').click();
  await id(page, 'tool-snap').uncheck();
  await expect(inside).toBeVisible();
  await behind(page, 'look-behind').click();
  await expect(inside).toHaveCount(0);
  await expect(page.getByText('Look inside is off while you look behind something.').first()).toBeVisible();
  await click(page, 0.5, 0.45);
  await expect(canvas).toHaveAttribute('data-behind', 'on');
  await click(page, 0.52, 0.5);
  await expect.poll(() => points(page)).toHaveLength(1);
  expect(off((await points(page))[0]!)).toBeCloseTo(20, 0);
});
