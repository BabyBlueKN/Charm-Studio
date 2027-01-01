/** Round pins in holes of drill sizes (owner, 2026-12-29): the kind, its sliders, what to print and which bit cleans the holes. SHOTS=<folder> saves pictures. */
import AxeBuilder from './axe';
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { unzipSync } from 'fflate';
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
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/round-pins-${name}.png` }); };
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

for (const theme of ['light', 'dark'] as const) test(`round pins for one joint and for all, by drill size (${theme})`, async ({ page }) => {
  if (theme === 'dark') await page.setViewportSize({ width: 768, height: 900 });
  await two(page, theme, block(30, 20));
  const found = page.getByTestId('pegs-found'), joint = page.getByTestId('peg-joint'), size = page.getByTestId('joint-dowel-widthMm'), bit = page.getByTestId('joint-dowel-bit');
  // Five kinds, the taper first as in every version since 2026-12-28, and the same for one joint.
  await expect(page.getByTestId('join-all').getByRole('radio')).toHaveText(['Slides in', 'Peg', 'Round pin', 'Magnet', 'None']);
  await joint.click();
  // All in one row.
  expect(new Set(await page.getByTestId('join-one').getByRole('radio').evaluateAll((all) => all.map((b) => Math.round(b.getBoundingClientRect().top)))).size).toBe(1);
  await expect(page.getByTestId('join-one').getByRole('radio')).toHaveText(['Slides in', 'Peg', 'Round pin', 'Magnet', 'None']);
  await page.getByTestId('join-one-dowel').focus();
  await page.keyboard.press('Enter');
  await ready(page);
  await expect(page.getByTestId('join-one-dowel')).toHaveAttribute('aria-checked', 'true');
  await expect(joint).toContainText(/2 round pins, 4 mm drill bit.*set for this joint/);
  await expect(found).toContainText('2 round pins of 4 mm, each in two halves. Clean with a 4 mm drill bit.');
  await expect(page.getByTestId('joint-dowel-count-2')).toHaveAttribute('aria-checked', 'true');
  await expect(bit).toHaveText('Clean the holes with a 4 mm drill bit (nearest inch bit: 5/32 inch, 0.03 mm narrower).');
  await page.getByTestId('peg-panel').scrollIntoViewIfNeeded();
  await shot(page, `one-${theme}`);
  await fits(page);
  // Only sizes that bits have: 3.5 mm is none.
  await size.fill('3.5');
  await size.press('Enter');
  await ready(page);
  await expect(size).toHaveValue('3');
  await expect(bit).toContainText('1/8 inch, 0.18 mm wider');
  // One can turn, and a square peg is one press away.
  await page.getByTestId('joint-dowel-count-1').click();
  await ready(page);
  await expect(joint).toContainText('1 round pin, 3 mm drill bit, line up the edges, it can turn');
  await page.getByTestId('joint-dowel-count-3').click();
  await ready(page);
  await expect(found).toContainText('3 round pins of 3 mm');
  // One that the part is to turn on: glued into one part, and there is no count of it.
  await page.getByTestId('joint-dowel-pivot').check();
  await ready(page);
  await expect(joint).toContainText(/One round pin, 3 mm drill bit, glued into .+ only, so that it can turn/);
  await expect(found).toContainText('glue it into that part only');
  await expect(page.getByTestId('joint-dowel-count-1')).toHaveCount(0);
  await shot(page, `turns-${theme}`);
  await fits(page);
  // Tighter than its hole, as the second pin of the test piece is.
  await page.getByTestId('joint-dowel-gapMm').fill('-0.05');
  await page.getByTestId('joint-dowel-gapMm').press('Enter');
  await ready(page);
  await expect(page.getByTestId('joint-dowel-gapMm')).toHaveValue('-0.05');
  await page.getByTestId('joint-dowel-pivot').uncheck();
  await ready(page);
  await page.getByTestId('joint-dowel-count-1').click();
  await ready(page);
  await page.getByTestId('joint-square').click();
  await ready(page);
  await expect(joint).toContainText('square peg');
  // The test piece, for all joints, and the file with the halves in it.
  await page.getByTestId('join-all-dowel').click();
  await ready(page);
  await expect(page.getByTestId('join-all-dowel')).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('joint-more').click();
  const [piece] = await Promise.all([page.waitForEvent('download'), page.getByTestId('joint-pin-test').click()]);
  expect(piece.suggestedFilename()).toBe('Round pin test 4 mm.stl');
  await side(page, 'save');
  const [file] = await Promise.all([page.waitForEvent('download'), exportAs(page)]), inside = unzipSync(readFileSync((await file.path())!));
  expect(Object.keys(inside).filter((n) => /\.stl$/.test(n))).toHaveLength(3);
});
