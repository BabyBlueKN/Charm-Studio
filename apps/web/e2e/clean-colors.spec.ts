/** Clean colours after a cut (owner, 2026-12-27): the box, one colour for a part, Undo, and what goes into the project. SHOTS=<folder> saves pictures. */
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import Module from 'manifold-3d';
import AxeBuilder from './axe';
import { checkColours, side } from './side';
import { toSplit } from './places';

test.use({ storageState: { cookies: [], origins: [] } });
test.setTimeout(180_000);
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });

/** A ball, red above and blue below, with red marks reaching a little under the line: the cut fixes the color along its seam by itself, but not these. */
async function ball(stripe = false): Promise<string> {
  const marks = Array.from({ length: 8 }, (_, i): number[] => [19.9 * Math.cos((i * Math.PI) / 4), 19.9 * Math.sin((i * Math.PI) / 4), -2]), red = (q: number[]): boolean => q[2]! > 0.01 || (stripe && Math.abs(q[0]!) < 1.5 && q[1]! < 0 && q[2]! > -11) || marks.some((m) => Math.hypot(...m.map((v, k) => v - q[k]!)) < 1.6);
  const engine = await Module();
  engine.setup();
  const m = engine.Manifold.sphere(20, 128).refineToLength(0.5).getMesh(), v: string[] = [], f: string[] = [], p = m.vertProperties;
  for (let i = 0; i < p.length; i += m.numProp) v.push(`v ${p[i]} ${p[i + 2]} ${-p[i + 1]!} ${red([p[i]!, p[i + 1]!, p[i + 2]!]) ? '0.9 0.1 0.1' : '0.2 0.3 0.8'}`);
  for (let t = 0; t < m.triVerts.length; t += 3) f.push(`f ${m.triVerts[t]! + 1} ${m.triVerts[t + 1]! + 1} ${m.triVerts[t + 2]! + 1}`);
  return [...v, ...f].join('\n');
}
async function fits(page: Page) {
  await page.evaluate(() => Promise.race([Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))), new Promise((r) => setTimeout(r, 1500))]));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
}
const undo = async (page: Page) => { await page.getByTestId('parts-view').focus().catch(() => undefined); await page.keyboard.press('Control+z'); };

for (const [theme, width, height] of [['light', 1440, 900], ['dark', 768, 1024], ['dark', 1024, 768]] as const) {
  test(`the box, one color and Undo (${theme}, ${width} px)`, async ({ page }) => {
    const shot = async (name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/clean-colors-${name}-${theme}-${width}.png` }); };
    await page.setViewportSize({ width, height });
    await page.addInitScript((t) => { if (!localStorage.getItem('charm-studio:workspace')) localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })); }, theme);
    await page.goto('/');
    await toSplit(page);
    await page.getByTestId('model-input').setInputFiles({ name: 'ball.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(await ball()) });
    await side(page, 'ready', 'model-size');
    await expect(page.getByTestId('model-height')).toBeVisible();
    await expect(page.getByTestId('model-busy')).toHaveCount(0);
    await side(page, 'cut', 'model-cut');
    const box = page.getByTestId('clean-colors'), dots = page.getByTestId('part-dots'), one = page.getByTestId('one-color');
    await expect(box).toBeChecked();
    await page.getByTestId('model-cut-flat').click();
    await expect(page.getByTestId('model-cut-go')).toBeEnabled();
    await page.getByTestId('model-cut-go').click();
    await expect(page.getByTestId('model-part')).toHaveCount(2);

    // Both parts are clean by themselves: one dot each, nothing to choose.
    await expect(dots).toHaveCount(2);
    for (const i of [0, 1]) await expect(dots.nth(i)).toHaveAttribute('aria-label', /One color/);
    await expect(one).toHaveCount(0);
    await side(page, 'cut', 'model-cut');
    await shot('on');
    await fits(page);

    // The small views show the clean colors too, and follow the switch.
    const small = page.getByTestId('view-front').locator('img'), clean = await small.getAttribute('src');
    // Off with the keyboard: at once, and the choice of one colour is there for every part.
    await box.focus();
    await page.keyboard.press('Space');
    await expect(box).not.toBeChecked();
    await expect(dots).toHaveCount(0);
    await expect(one).toHaveCount(2);
    await expect.poll(() => small.getAttribute('src')).not.toBe(clean);
    await shot('off');
    await one.first().click();
    await expect(one.first()).toHaveAttribute('aria-pressed', 'true');
    await expect(dots).toHaveCount(1);
    await fits(page);
    await undo(page);
    await expect(one.first()).toHaveAttribute('aria-pressed', 'false');
    await undo(page);
    await expect(box).toBeChecked();
    await expect(dots).toHaveCount(2);
    await expect(page.getByTestId('model-part')).toHaveCount(2);

    // Every part of the project is of one filament: no triangle is painted.
    await side(page, 'save', 'model-filaments');
    await checkColours(page);
    await expect(page.getByTestId('ink')).toHaveCount(2);
    await page.getByTestId('project-printer').selectOption('N2S');
    await page.getByTestId('project-colours').selectOption('painted');
    const marks = async (): Promise<number> => {
      const [d] = await Promise.all([page.waitForEvent('download'), page.getByTestId('project-save').click()]), z = unzipSync(new Uint8Array(readFileSync((await d.path())!)));
      return Object.entries(z).filter(([n]) => n.endsWith('.model')).reduce((n, [, b]) => n + (strFromU8(b).match(/paint_color=/g)?.length ?? 0), 0);
    };
    expect(await marks()).toBe(0);
    await side(page, 'cut');
    await box.uncheck();
    await side(page, 'save', 'model-filaments');
    await expect.poll(async () => page.getByTestId('ink').count()).toBeGreaterThanOrEqual(2);
    expect(await marks()).toBeGreaterThan(20);

    // Kept with the model, and remembered for the next one.
    await expect.poll(() => page.evaluate(() => localStorage.getItem('charm-studio:splitter-clean-colors'))).toBe('off');
    await page.getByTestId('model-close').click();
    await page.getByTestId('kept-model').click();
    await expect(page.getByTestId('model-part')).toHaveCount(2, { timeout: 60_000 });
    await side(page, 'cut', 'model-cut');
    await expect(box).not.toBeChecked();
  });
}

test('a named place: shown by its name, cleaned by its own button, undone, and kept with the model', async ({ page }) => {
  const shot = async (name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/clean-spot-${name}.png` }); };
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto('/');
  await toSplit(page);
  await page.getByTestId('model-input').setInputFiles({ name: 'stripe.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(await ball(true)) });
  await side(page, 'ready', 'model-size');
  await expect(page.getByTestId('model-height')).toBeVisible();
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
  await side(page, 'cut', 'model-cut');
  await page.getByTestId('model-cut-flat').click();
  await expect(page.getByTestId('model-cut-go')).toBeEnabled();
  await page.getByTestId('model-cut-go').click();
  await expect(page.getByTestId('model-part')).toHaveCount(2);

  // A red stripe runs down from the cut: too long for a streak, so it stays and has a row.
  const row = page.getByTestId('left-place'), clean = page.getByTestId('clean-spot');
  await side(page, 'cut', 'model-cut');
  await expect(row).toHaveCount(1);
  await fits(page);
  const seen = async () => (await page.getByTestId('parts-view').screenshot()).toString('base64'), whole = await seen();
  await row.locator('.link-btn').click();
  await expect.poll(seen).not.toBe(whole);
  await page.waitForTimeout(600);
  await shot('shown');
  // With the keyboard: only that place, and the row goes.
  await clean.focus();
  await page.keyboard.press('Enter');
  await expect(row).toHaveCount(0);
  await expect(page.getByTestId('part-dots').nth(1)).toHaveAttribute('aria-label', /One color/);
  await expect(page.getByTestId('part-dots').nth(0)).toHaveAttribute('aria-label', /One color/);
  await shot('cleaned');
  await undo(page);
  await expect(row).toHaveCount(1);
  await clean.click();
  await expect(row).toHaveCount(0);

  // Closed and opened again: still clean.
  await page.getByTestId('model-close').click();
  await page.getByTestId('kept-model').click();
  await expect(page.getByTestId('model-part')).toHaveCount(2, { timeout: 60_000 });
  await side(page, 'cut', 'model-cut');
  await expect(page.getByTestId('part-dots')).toHaveCount(2);
  for (const i of [0, 1]) await expect(page.getByTestId('part-dots').nth(i)).toHaveAttribute('aria-label', /One color/);
  await expect(row).toHaveCount(0);
});
