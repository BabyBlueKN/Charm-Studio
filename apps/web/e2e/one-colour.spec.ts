/** Touch up colours in the 3D Splitter: a small part with patches on it is offered in one colour (CX-84). SHOTS=<folder> saves pictures. */
import AxeBuilder from './axe';
import { expect, test, type Page } from '@playwright/test';
import { sphere } from '../../../packages/mesh/test/shapes';
import { toSplit } from './places';
import { side } from './side';

test.use({ storageState: { cookies: [], origins: [] } });
test.setTimeout(150_000);
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });

type V = [number, number, number];
/** A cream ball beside a purple one; the purple fades out on the front of the cream one. */
function balls(): Buffer {
  const CREAM: V = [248, 214, 196], PURPLE: V = [184, 141, 217], points: string[] = [], faces: string[] = [];
  let count = 0;
  for (const [r, x0] of [[20, 0], [6, 40]] as const) {
    const { positions: p, indices: x } = sphere(r, 60);
    for (let t = 0; t < x.length / 3; t++) {
      const q = [0, 1, 2].map((k) => [0, 1, 2].map((a) => p[3 * x[3 * t + k]! + a]!) as V), c = [0, 1, 2].map((a) => (q[0]![a]! + q[1]![a]! + q[2]![a]!) / 3) as V, from = 6 * Math.acos(Math.min(1, -c[1] / Math.hypot(...c))), w = r === 6 ? Math.max(0, Math.min(1, (from - 2.2) / 1.5)) : 0;
      for (const v of q) points.push(`v ${v[0] + x0} ${v[1]} ${v[2]} ${PURPLE.map((n, k) => Math.round(n + w * (CREAM[k]! - n)) / 255).join(' ')}`);
      faces.push(`f ${++count} ${++count} ${++count}`);
    }
  }
  return Buffer.from([...points, ...faces].join('\n'));
}
/** Which colours a small picture has. */
const has = (page: Page, i: number): Promise<{ purple: number; cream: number }> => page.locator('.stray-part canvas').nth(i).evaluate((c: HTMLCanvasElement) => {
  const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data, n = { purple: 0, cream: 0 };
  for (let k = 0; k < d.length; k += 4) if (d[k + 3]) n[d[k + 2]! > d[k]! ? 'purple' : 'cream']++;
  return n;
});

for (const [theme, width, letters] of [['light', 1024, false], ['dark', 768, true]] as const) test(`a small part with a patch of another colour is offered in one colour, shown before and after, and made so with one press (${theme})`, async ({ page }) => {
  await page.setViewportSize({ width, height: 760 });
  await page.addInitScript((t) => { if (!localStorage.getItem('charm-studio:workspace')) localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })); }, theme);
  await page.goto('/');
  if (letters) await page.addStyleTag({ content: '* { font-family: Verdana, sans-serif !important; }' });
  await toSplit(page);
  await page.getByTestId('model-input').setInputFiles({ name: 'balls.obj', mimeType: 'application/octet-stream', buffer: balls() });
  await side(page, 'ready', 'model-ready');
  await expect(page.getByTestId('touch-start')).toBeEnabled({ timeout: 60_000 });
  await page.getByTestId('touch-start').click();
  await expect(page.getByTestId('touch-colour').first()).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('stray-find').click();
  await expect(page.getByTestId('stray-says')).toContainText('1 place looks wrong', { timeout: 30_000 });
  const undo = page.getByTestId('undo'), make = page.getByRole('button', { name: 'Make part 1 one colour' });
  await expect(page.locator('.stray-part canvas')).toHaveCount(2);
  const [now, then] = [await has(page, 0), await has(page, 1)];
  expect(now.purple).toBeGreaterThan(200);
  expect(then.purple).toBe(0);
  expect(then.cream).toBe(now.cream + now.purple);
  // It is only offered.
  await expect(undo).toBeDisabled();
  await page.getByTestId('stray-show').click();
  await expect(page.getByTestId('stray-show')).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(600);
  await make.scrollIntoViewIfNeeded();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/one-colour-${theme}.png` });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
  // Words of a button stay on one line and inside it.
  expect(await page.locator('.stray-part button').evaluateAll((all) => all.filter((b) => b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1).map((b) => b.textContent))).toEqual([]);
  await make.press('Enter');
  await expect(page.getByTestId('stray-says')).toContainText('No colour looks wrong', { timeout: 15_000 });
  await expect(undo).toBeEnabled();
  await undo.click();
  await expect(undo).toBeDisabled();
  await page.getByTestId('stray-find').click();
  await expect(make).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('stray-leave').click();
  await expect(page.getByTestId('stray-says')).toContainText('No colour looks wrong');
  await expect(undo).toBeDisabled();
});
