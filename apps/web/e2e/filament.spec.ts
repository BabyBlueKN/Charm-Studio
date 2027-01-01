/** A cut piece of 1.75 mm filament as the connector (owner, 2026-12-27): for one joint, for all, and why not where it does not fit. SHOTS=<folder> saves pictures. */
import AxeBuilder from './axe';
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { exportAs, toSplit } from './places';
import { side } from './side';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1024, height: 640 } });
test.setTimeout(150_000);
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/filament-${name}.png` }); };
/** A block of this width and depth, 50 mm tall. */
const block = (wide: number, deep: number): string => `${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => `v ${i & 1 ? wide : 0} ${i & 4 ? 50 : 0} ${i & 2 ? 0 : deep} ${i & 4 ? '1 0.5 0' : '0 0.5 1'}`).join('\n')}\nf 1 3 4 2\nf 5 6 8 7\nf 1 2 6 5\nf 3 7 8 4\nf 1 5 7 3\nf 2 4 8 6\n`;
const ready = (page: Page) => expect(page.getByTestId('peg-joints')).toHaveAttribute('aria-busy', 'false');
async function two(page: Page, theme: 'light' | 'dark', obj: string) {
  await page.addInitScript((t) => { if (!localStorage.getItem('charm-studio:workspace')) localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })); }, theme);
  await page.goto('/');
  await toSplit(page);
  await page.getByTestId('model-input').setInputFiles({ name: 'Block.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(obj) });
  await side(page, 'ready', 'model-size');
  await expect(page.getByTestId('model-height')).toBeVisible();
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
  await side(page, 'cut', 'model-cut');
  await page.getByTestId('model-cut-flat').click();
  await page.getByTestId('model-cut-go').click();
  await expect(page.getByTestId('model-part')).toHaveCount(2);
  await side(page, 'join', 'model-pegs');
  await page.getByTestId('join-all-peg').click();
  await ready(page);
}
async function fits(page: Page) {
  await page.evaluate(() => Promise.race([Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))), new Promise((r) => setTimeout(r, 1500))]));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
}

for (const theme of ['light', 'dark'] as const) test(`filament for one joint and for all, with what to cut (${theme})`, async ({ page }) => {
  if (theme === 'dark') await page.setViewportSize({ width: 768, height: 900 });
  await two(page, theme, block(30, 20));
  const found = page.getByTestId('pegs-found'), joint = page.getByTestId('peg-joint'), one = page.getByTestId('join-one-filament'), all = page.getByTestId('join-all-filament');
  await expect(found).toContainText('loose peg');
  await joint.click();
  // One of the kinds of round pin. By the keyboard, for this joint.
  await page.getByTestId('join-one-dowel').click();
  await ready(page);
  await one.focus();
  await page.keyboard.press('Enter');
  await ready(page);
  await expect(one).toHaveAttribute('aria-pressed', 'true');
  await expect(joint).toContainText(/2 pieces of 1\.75 mm filament, .* long.*set for this joint/);
  await expect(found).toHaveText(/^Cut 2 pieces of 1\.75 mm filament, [\d.]+ mm long\. \?$/);
  await expect(page.getByTestId('joint-roomy')).toHaveText('A printed peg fits here too, and holds more.');
  await page.getByTestId('peg-panel').scrollIntoViewIfNeeded();
  await shot(page, `one-${theme}`);
  await fits(page);
  // Undo gives the printed pins back, redo the filament.
  await page.getByTestId('undo').click();
  await expect(found).toContainText('in two halves');
  await page.getByTestId('redo').click();
  await expect(found).toContainText('Cut 2 pieces');
  // For all joints.
  await page.getByTestId('join-all-peg').click();
  await expect(found).toContainText('loose peg');
  await page.getByTestId('join-all-dowel').click();
  await all.click();
  await ready(page);
  await expect(all).toHaveAttribute('aria-pressed', 'true');
  await expect(found).toContainText('Cut 2 pieces');
  await all.scrollIntoViewIfNeeded();
  await shot(page, `all-${theme}`);
  // The file has the two parts and what to cut, and no peg.
  await side(page, 'save');
  const [file] = await Promise.all([page.waitForEvent('download'), exportAs(page)]), inside = unzipSync(readFileSync((await file.path())!));
  expect(Object.keys(inside).filter((n) => /\.stl$/.test(n))).toHaveLength(2);
  expect(strFromU8(inside['Filament to cut.txt']!)).toMatch(/^Cut 2 pieces of 1\.75 mm filament, .*\n.* and .*: 2 pieces, [\d.]+ mm long\.$/);
});

test('filament that does not fit stays in sight, off, with the reason and what fits instead', async ({ page }) => {
  await two(page, 'light', block(3.6, 3.6));
  await page.getByTestId('peg-joint').click();
  await page.getByTestId('join-one-dowel').click();
  const off = page.getByTestId('join-one-filament-off');
  await expect(off).toHaveText(/^Filament does not fit: a part is too thin here to keep 1\.2 mm of wall around its hole\. (“Slides in” fits|Flat and glued is best here)\.$/);
  await expect(page.getByTestId('join-one-filament')).toBeVisible();
  await expect(page.getByTestId('join-one-filament')).toBeDisabled();
  await off.scrollIntoViewIfNeeded();
  await shot(page, 'off');
  await fits(page);
});
