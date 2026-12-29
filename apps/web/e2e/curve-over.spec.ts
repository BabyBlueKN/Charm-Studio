/**
 * Draw around it where something that is grown together with the part stands in the way: the line goes behind it, and that stays whole. By
 * real clicks, and with a finger, on a made-up post with an arm grown into its front. SHOTS=<folder> saves a picture of each step.
 */
import AxeBuilder from './axe';
import { expect, test, type Page } from '@playwright/test';
import { look, openObj, postWithArm, spot } from './toy';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 }, hasTouch: true });
test.setTimeout(300_000);
const id = (page: Page, name: string) => page.getByTestId(name);
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); } };
/** Each part: how far it reaches to the front (-y), down and up. */
const reach = (page: Page) => page.evaluate(() => (window as unknown as { __charmStudio: { splitter: { reach: () => { min: number[]; max: number[] }[] } } }).__charmStudio.splitter.reach());

for (const how of ['mouse, light', 'mouse, dark', 'finger'] as const) test(`a line behind an arm that is grown into a post (${how})`, async ({ page }) => {
  const touch = how === 'finger', name = how.replace('mouse, ', '');
  await page.emulateMedia({ colorScheme: name === 'dark' ? 'dark' : 'light' });
  const click = async (x: number, y: number) => { const at = await spot(page, x, y); await (touch ? page.touchscreen.tap(at.x, at.y) : page.mouse.click(at.x, at.y)); };
  await openObj(page, await postWithArm(-3));
  await id(page, 'tool-draw').click();
  await look(page, 'front');
  await id(page, 'tool-snap').uncheck();
  // One dot at either side of the arm: that something stands in the way is said by itself.
  for (const [i, x] of [0.43, 0.57].entries()) { await click(x, 0.58); await expect(id(page, 'tool-dots')).toContainText(`${i + 1} dot`); }
  const says = id(page, 'in-the-way'), behind = id(page, 'goes-behind-0');
  await expect(says).toContainText('Something stands in the way between dots 1 and 2.');
  await shot(page, `over-${name}`);
  await (touch ? behind.tap() : behind.check());
  await expect(says).toContainText('The dashed line goes behind it.');
  await shot(page, `goes-behind-${name}`);
  // One step to take back, and again.
  await id(page, 'tool-undo').click();
  await expect(behind).not.toBeChecked();
  await id(page, 'tool-redo').click();
  await expect(behind).toBeChecked();
  const { violations } = await new AxeBuilder({ page }).exclude('.view-cube').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
  await look(page, 'back');
  for (const [i, x] of [0.42, 0.5, 0.58].entries()) { await click(x, 0.58); await expect(id(page, 'tool-dots')).toHaveText(`${i + 3} dots`); }
  await id(page, 'tool-go').click();
  await expect(id(page, 'tool-edge')).toBeVisible({ timeout: 60_000 });
  await expect(behind).toBeChecked();
  await look(page, 'front');
  await shot(page, `behind-check-${name}`);
  // The cut itself takes its time: once is enough.
  if (name !== 'light') return;
  const arm = Math.min(...(await reach(page)).map((p) => p.min[1]!));
  await id(page, 'tool-go').click();
  await expect(id(page, 'tool-name')).toBeVisible({ timeout: 120_000 });
  const parts = await reach(page);
  expect(parts).toHaveLength(2);
  // The arm is on one of them, all of it, and the other has none of it.
  const armed = parts.find((p) => p.min[1]! < arm + 0.5)!, bare = parts.find((p) => p !== armed)!;
  expect(armed.min[2]!).toBeCloseTo(25, 0);
  expect(bare.min[1]! - arm).toBeGreaterThan(6);
  await shot(page, `behind-done-${name}`);
});
