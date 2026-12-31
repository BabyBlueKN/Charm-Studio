/** Touch up colours (CX-66) in the 3D Splitter, on a ball painted by a picture. SHOTS=<folder> saves pictures. */
import AxeBuilder from './axe';
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { bare } from './bare';
import { pictureBall } from './pictureBall';
import { checkColours, side } from './side';
import { reloadForLibrary, toSplit } from './places';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1024, height: 640 } });
test.setTimeout(150_000);
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });
const shot = async (page: Page, name: string): Promise<void> => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/touch-${name}.png` }); };

type Rgb = readonly [number, number, number];
const BROWN: Rgb = [92, 45, 32], YELLOW: Rgb = [245, 205, 90], PINK: Rgb = [235, 170, 190];
const from = (turn: number, up: number, turn0: number, up0: number): number => 20 * Math.acos(Math.min(1, Math.sin(up) * Math.sin(up0) + Math.cos(up) * Math.cos(up0) * Math.cos(turn - turn0)));
/** Brown, pink below; in front a yellow patch with a dark smudge, and one on the line between the two. The front is at -y: three quarters round. */
const front = 1.5 * Math.PI, LINE = -0.45;
const patched = (turn: number, up: number): Rgb => {
  const a = from(turn, up, front, 0.1), b = from(turn, up, front + 0.5, LINE);
  return a < 2.5 ? YELLOW : a < 3.7 ? [138, 93, 49] : b < 2.2 ? YELLOW : up < LINE ? PINK : BROWN;
};
/** Brown over yellow, with two yellow patches of different size on the brown, not at one height, and a blue eye that is nowhere else. */
const spilled = (turn: number, up: number): Rgb => (up < -0.2 || from(turn, up, front, 0.5) < 2.5 || from(turn, up, front + 1.2, 1.15) < 1.6 ? YELLOW : from(turn, up, front + 0.6, 0.3) < 2.2 ? [40, 90, 200] : BROWN);
async function open(page: Page, theme: 'light' | 'dark', letters = false, paint = patched): Promise<void> {
  await page.addInitScript((t) => { if (!localStorage.getItem('charm-studio:workspace')) localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })); }, theme);
  await page.goto('/');
  if (letters) await page.addStyleTag({ content: '* { font-family: Verdana, sans-serif !important; }' });
  await toSplit(page);
  await page.getByTestId('model-input').setInputFiles({ name: 'patched ball.glb', mimeType: 'application/octet-stream', buffer: pictureBall(paint) });
  await side(page, 'ready', 'model-ready');
  await expect(page.getByTestId('touch-start')).toBeEnabled({ timeout: 60_000 });
  for (const close = page.locator('.toasts').getByRole('button', { name: 'Close this message' }); await close.count();) await close.first().click();
  await page.getByTestId('view-front').click();
  await page.waitForTimeout(600);
}
/** The yellow dots of the model: how many, and the middle of the upper patch of them. */
async function seen(page: Page): Promise<{ n: number; x: number; y: number }> {
  const box = (await page.getByTestId('parts-view').boundingBox())!, url = `data:image/png;base64,${(await page.getByTestId('parts-view').screenshot(bare)).toString('base64')}`;
  const at = await page.evaluate(async (u) => {
    const i = new Image(); i.src = u; await i.decode();
    const c = new OffscreenCanvas(i.width, i.height).getContext('2d')!; c.drawImage(i, 0, 0);
    const d = c.getImageData(0, 0, i.width, i.height).data; let first = -1, x = 0, y = 0, near = 0, n = 0;
    for (let k = 0; k < d.length; k += 4) {
      const px = (k / 4) % i.width, py = Math.floor(k / 4 / i.width);
      // The buttons at the edge of the view are not the model.
      if (px < 0.2 * i.width || px > 0.8 * i.width || !(d[k]! > 140 && d[k + 1]! > 0.7 * d[k]! && d[k + 2]! < 0.62 * d[k]!)) continue;
      n++;
      if (first < 0) first = py;
      if (py < first + 40) { x += px; y += py; near++; }
    }
    return { n, x: x / near / i.width, y: y / near / i.height };
  }, url);
  return { n: at.n, x: box.x + at.x * box.width, y: box.y + at.y * box.height };
}
const yellow = async (page: Page): Promise<number> => (await seen(page)).n;
async function fits(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
}
/** Words that are cut off, or stand out of their button. */
const cutOff = (page: Page): Promise<string[]> => page.locator('[data-testid="split-rail"], .side-step:not([hidden])').evaluateAll((all) => all.flatMap((s) => [...s.querySelectorAll<HTMLElement>('button, p, label')]).filter((e) => e.offsetParent && !e.closest('.tool-about') && !(e.matches('p') && e.querySelector('button')) && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1)).map((e) => e.textContent!));
const quiet = async (page: Page): Promise<void> => { await expect(page.getByTestId('model-busy')).toHaveCount(0); await page.mouse.move(5, 5); };

for (const theme of ['light', 'dark'] as const) test(`two patches are healed by a click each, undone one by one, seen before and after, and kept (${theme})`, async ({ page }) => {
  await open(page, theme);
  const undo = page.getByTestId('undo'), all = await yellow(page);
  expect(all).toBeGreaterThan(300);
  await page.getByTestId('touch-start').click();
  await expect(page.getByTestId('touch-colour')).toHaveCount(4, { timeout: 30_000 });
  await expect(page.getByTestId('touch-round')).toHaveAttribute('aria-checked', 'true');
  const first = await seen(page), plain = await page.getByTestId('parts-view').screenshot(bare);
  // It lights up under the pointer.
  await page.mouse.move(first.x, first.y);
  await expect.poll(async () => (await page.getByTestId('parts-view').screenshot(bare)).equals(plain), { timeout: 15_000 }).toBe(false);
  await shot(page, `lit-${theme}`);
  await fits(page);
  await page.mouse.click(first.x, first.y);
  await expect(undo).toBeEnabled({ timeout: 15_000 });
  await quiet(page);
  await expect.poll(() => yellow(page)).toBeLessThan(0.7 * all);
  const one = await yellow(page), second = await seen(page);
  expect(one).toBeGreaterThan(100);
  await page.mouse.click(second.x, second.y);
  await expect(page.getByTestId('touch-says')).toContainText('Click the wrong colour', { timeout: 15_000 });
  await quiet(page);
  await shot(page, `healed-${theme}`);
  await expect.poll(() => yellow(page)).toBeLessThan(5);
  expect(await cutOff(page)).toEqual([]);
  await page.getByTestId('touch-before').click();
  await expect.poll(() => yellow(page)).toBe(all);
  await page.getByTestId('touch-after').click();
  await expect.poll(() => yellow(page)).toBeLessThan(5);
  // One place at a time.
  await undo.click();
  await expect.poll(() => yellow(page)).toBe(one);
  await undo.click();
  await expect.poll(() => yellow(page)).toBe(all);
  await expect(undo).toBeDisabled();
  for (let i = 0; i < 2; i++) await page.getByTestId('redo').click();
  await expect.poll(() => yellow(page)).toBeLessThan(5);
  // A large area is no patch.
  await page.mouse.click(first.x, first.y - 60);
  await expect(page.getByTestId('touch-says')).toContainText('goes on over a larger area', { timeout: 15_000 });
  await page.getByTestId('touch-done').click();
  await expect(page.getByTestId('touch-start')).toBeFocused();
  // Opened again the same, and still undone one by one.
  await page.waitForTimeout(1500);
  await reloadForLibrary(page);
  await toSplit(page);
  await page.getByTestId('kept-model').click();
  await expect(undo).toBeEnabled({ timeout: 60_000 });
  await quiet(page);
  await expect(page.getByTestId('model-problem')).toHaveCount(0);
  await page.getByTestId('view-front').click();
  await page.waitForTimeout(600);
  await expect.poll(() => yellow(page)).toBeLessThan(5);
  await undo.click();
  await expect.poll(() => yellow(page)).toBeGreaterThan(100);
  await undo.click();
  await expect(undo).toBeDisabled();
});

for (const [theme, letters] of [['light', false], ['dark', true]] as const) test(`places whose colour looks wrong are named, shown, and only the one asked for is fixed (${theme})`, async ({ page }) => {
  await open(page, theme, letters, spilled);
  await page.getByTestId('touch-start').click();
  await expect(page.getByTestId('touch-colour').first()).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('stray-find').click();
  // Two yellow ones, and the blue one: whether that is an eye is for the user to say.
  await expect(page.getByTestId('stray-says')).toContainText('3 places look wrong', { timeout: 30_000 });
  const shows = page.getByTestId('stray-show'), fixes = page.getByTestId('stray-fix'), undo = page.getByTestId('undo'), looks = (): Promise<number[]> => page.evaluate(() => (window as unknown as { __charmStudio: { splitter: { lookingFrom(): { way: number[] } } } }).__charmStudio.splitter.lookingFrom().way);
  // The app changes nothing by itself.
  await expect(undo).toBeDisabled();
  const was = await looks();
  await shows.nth(1).click();
  await expect(shows.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(600);
  expect(await looks()).not.toEqual(was);
  await shot(page, `strays-${theme}`);
  expect(await cutOff(page)).toEqual([]);
  await fits(page);
  // Worst first: the larger yellow patch. Fixed from the front, where all of them are seen.
  await page.getByTestId('view-front').click();
  await page.waitForTimeout(600);
  const before = await yellow(page);
  await fixes.first().click();
  await expect(page.getByTestId('stray-says')).toContainText('2 places look wrong', { timeout: 15_000 });
  await quiet(page);
  await expect(page.getByTestId('stray-says')).toBeFocused();
  // Undone, what was found is out of date: it is looked for again.
  await undo.click();
  await expect(undo).toBeDisabled();
  // Fix turned the model to the place it put right.
  await page.getByTestId('view-front').click();
  await page.waitForTimeout(600);
  await expect.poll(() => yellow(page)).toBe(before);
  await page.getByTestId('stray-find').click();
  await expect(fixes).toHaveCount(3, { timeout: 30_000 });
  for (let left = 3; left; left--) {
    await fixes.first().click();
    await expect(fixes).toHaveCount(left - 1, { timeout: 15_000 });
    await quiet(page);
  }
  await expect(page.getByTestId('stray-says')).toContainText('No colour looks wrong');
  await page.getByTestId('view-front').click();
  await page.waitForTimeout(600);
  // Both patches are gone, about 1,100 dots; the ball stays yellow below.
  const without = await yellow(page);
  expect(before - without).toBeGreaterThan(900);
  expect(before - without).toBeLessThan(1400);
  // Each is undone by itself.
  await undo.click();
  await expect(undo).toBeEnabled();
  await undo.click();
  await expect(undo).toBeEnabled();
  await undo.click();
  await expect(undo).toBeDisabled();
  // One that is right as it is goes from the list, the model stays, and it is not named again.
  await page.getByTestId('stray-find').click();
  await expect(fixes).toHaveCount(3, { timeout: 30_000 });
  await page.getByTestId('stray-leave').nth(2).press('Enter');
  await expect(fixes).toHaveCount(2);
  await expect(page.getByTestId('stray-says')).toBeFocused();
  await expect(undo).toBeDisabled();
  await page.getByTestId('touch-done').click();
  await page.getByTestId('touch-start').click();
  await page.getByTestId('stray-find').click();
  await expect(page.getByTestId('stray-says')).toContainText('2 places look wrong', { timeout: 30_000 });
  // Changed by hand, a place is no longer on the list, and there may be others: it can be looked over once more.
  await fixes.first().click();
  await expect(page.getByTestId('stray-says')).toContainText('1 place looks wrong', { timeout: 15_000 });
  await page.getByTestId('stray-again').click();
  await expect(page.getByTestId('stray-again')).toHaveCount(0);
  await expect(fixes).toHaveCount(1, { timeout: 30_000 });
});

test('the parts and their files have the new colours', async ({ page }) => {
  await open(page, 'light');
  const inks = async (): Promise<number> => { await side(page, 'save', 'model-filaments'); await checkColours(page); await expect(page.getByTestId('ink').first()).toBeVisible({ timeout: 60_000 }); return page.getByTestId('ink').count(); };
  const isYellow = (h: string): boolean => { const [r, g, b] = [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16)) as [number, number, number]; return r > 140 && g > 0.7 * r && b < 0.62 * r; };
  await side(page, 'ready', 'model-ready');
  await page.getByTestId('touch-start').click();
  await expect(page.getByTestId('touch-colour').first()).toBeVisible({ timeout: 30_000 });
  for (let i = 0; i < 2; i++) {
    const { n, x, y } = await seen(page);
    await page.mouse.click(x, y);
    await expect.poll(() => yellow(page), { timeout: 15_000 }).toBeLessThan(0.7 * n);
    await quiet(page);
  }
  await page.getByTestId('touch-done').click();
  await side(page, 'cut', 'model-cut');
  await page.getByTestId('model-cut-flat').click();
  await page.getByTestId('model-cut-go').click();
  await expect(page.getByTestId('model-part')).toHaveCount(2, { timeout: 60_000 });
  await page.waitForTimeout(600);
  expect(await yellow(page)).toBeLessThan(5);
  // Yellow and its smudge are no colours to buy any more: brown and pink are.
  expect(await inks()).toBe(2);
  await page.getByTestId('project-printer').selectOption('N2S');
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByTestId('project-save').click()]), z = unzipSync(new Uint8Array(readFileSync((await d.path())!)));
  const { filament_colour } = JSON.parse(strFromU8(z['Metadata/project_settings.config']!)) as { filament_colour: string[] };
  expect(filament_colour.filter(isYellow)).toEqual([]);
});

test('the brush: over the model it paints, beside it the model turns; a chosen colour; by keyboard', async ({ page }) => {
  await open(page, 'light');
  const undo = page.getByTestId('undo'), all = await yellow(page), at = await seen(page), look = () => page.evaluate(() => (window as unknown as { __charmStudio: { splitter: { lookingFrom(): { way: number[] } } } }).__charmStudio.splitter.lookingFrom().way.map((v) => +v.toFixed(6)));
  await page.getByTestId('tile-prepare').click();
  await page.getByTestId('touch-start').click();
  await page.getByTestId('touch-way-brush').click();
  await expect(page.getByTestId('touch-size')).toHaveValue('4');
  await page.getByTestId('touch-size').fill('6');
  await page.getByTestId('touch-size').press('Enter');
  const from0 = await look();
  await page.mouse.move(at.x - 14, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + 14, at.y, { steps: 6 });
  await expect(page.locator('.parts-brushed')).toHaveCount(1);
  await shot(page, 'brush');
  await page.mouse.up();
  await expect(undo).toBeEnabled({ timeout: 15_000 });
  await expect(page.locator('.parts-brushed')).toHaveCount(0);
  await quiet(page);
  await expect.poll(() => yellow(page)).toBeLessThan(0.7 * all);
  expect(await look()).toEqual(from0);
  // Beside the model, and with the right button on it.
  const box = (await page.getByTestId('parts-view').boundingBox())!;
  for (const [x, button] of [[box.x + box.width - 60, 'left'], [at.x, 'right']] as const) {
    const was = await look();
    await page.mouse.move(x, at.y);
    await page.mouse.down({ button });
    await page.mouse.move(x - 30, at.y, { steps: 4 });
    await page.mouse.up({ button });
    expect(await look()).not.toEqual(was);
  }
  await undo.click();
  await expect(undo).toBeDisabled();
  // Yellow by hand, in the middle of the view, with the keys only.
  await page.getByTestId('view-front').click();
  await page.waitForTimeout(600);
  await page.getByTestId('touch-round').focus();
  const names = await page.getByTestId('touch-colour').evaluateAll((l) => l.map((e) => e.getAttribute('aria-label')!)), hex = names.map((n) => n.slice(-6)), lightest = hex.findIndex((h) => parseInt(h.slice(0, 2), 16) > 200 && parseInt(h.slice(4), 16) < 140);
  for (let i = 0; i <= lightest; i++) await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('touch-colour').nth(lightest)).toHaveAttribute('aria-checked', 'true');
  await page.locator('.parts-canvas').focus();
  await page.keyboard.press('Enter');
  await expect(undo).toBeEnabled({ timeout: 15_000 });
  await quiet(page);
  await expect.poll(() => yellow(page)).toBeGreaterThan(all + 100);
  // Escape closes it.
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('touch-done')).toHaveCount(0);
});

for (const [width, letters] of [[768, false], [1024, true], [1152, true], [1440, false]] as const) test(`nothing is cut off at ${width} px${letters ? ' in wide letters' : ''}`, async ({ page }) => {
  await page.setViewportSize({ width, height: 640 });
  await open(page, 'light', letters);
  expect(await cutOff(page)).toEqual([]);
  await page.getByTestId('touch-start').click();
  await expect(page.getByTestId('touch-colour')).toHaveCount(4, { timeout: 30_000 });
  for (const way of ['click', 'brush']) {
    await page.getByTestId(`touch-way-${way}`).click();
    expect(await cutOff(page)).toEqual([]);
  }
  await expect(page.getByTestId('touch-done')).toBeInViewport();
  // All stripes by turns: a second row of colours, each row with its name.
  await page.getByTestId('touch-way-fill').click();
  await expect(page.getByTestId('touch-second-colour')).toHaveCount(0);
  await page.getByTestId('touch-turns').check();
  await expect(page.getByRole('radiogroup', { name: 'The stripe you click' })).toBeVisible();
  await page.getByTestId('touch-second-colour').nth(1).click();
  await expect(page.getByTestId('touch-second-colour').nth(1)).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('touch-round')).toHaveAttribute('aria-checked', 'true');
  expect(await cutOff(page)).toEqual([]);
  await page.getByTestId('touch-done').scrollIntoViewIfNeeded();
  await expect(page.getByTestId('touch-done')).toBeInViewport();
  await fits(page);
  await shot(page, `${width}`);
});

test.describe('on a tablet', () => {
  test.use({ hasTouch: true, viewport: { width: 820, height: 1100 } });
  test('one finger brushes, two turn the model', async ({ page }) => {
    await open(page, 'light');
    const all = await yellow(page), at = await seen(page), undo = page.getByTestId('undo'), cdp = await page.context().newCDPSession(page);
    const look = () => page.evaluate(() => (window as unknown as { __charmStudio: { splitter: { lookingFrom(): { way: number[] } } } }).__charmStudio.splitter.lookingFrom().way.map((v) => +v.toFixed(6)));
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: [number, number][]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
    await page.getByTestId('touch-start').click();
    await page.getByTestId('touch-way-brush').click();
    const was = await look();
    await touch('touchStart', [[at.x, at.y]]);
    await touch('touchStart', [[at.x, at.y], [at.x + 60, at.y]]);
    for (let i = 1; i < 6; i++) await touch('touchMove', [[at.x + 8 * i, at.y], [at.x + 60 + 8 * i, at.y]]);
    await touch('touchEnd', []);
    expect(await look()).not.toEqual(was);
    await expect(undo).toBeDisabled();
    await page.getByTestId('view-front').click();
    await page.waitForTimeout(600);
    const from1 = await look();
    await touch('touchStart', [[at.x - 5, at.y]]);
    for (let i = 0; i < 5; i++) await touch('touchMove', [[at.x - 5 + 2 * i, at.y]]);
    await touch('touchEnd', []);
    await expect(undo).toBeEnabled({ timeout: 15_000 });
    await expect.poll(() => yellow(page)).toBeLessThan(0.7 * all);
    expect(await look()).toEqual(from1);
    await shot(page, 'tablet');
  });
});
