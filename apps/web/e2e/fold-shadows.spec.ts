/** Shadow painted into a fold, in the 3D Splitter (CX-85): Fix colours takes a soft one and says so, it can be put back, and a dark line with an edge stays and is offered. SHOTS=<folder> saves pictures. */
import AxeBuilder from './axe';
import { expect, test } from '@playwright/test';
import { slab } from '../../../packages/mesh/test/shapes';
import { toSplit } from './places';
import { side } from './side';

test.use({ storageState: { cookies: [], origins: [] } });
test.setTimeout(180_000);
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });

/** A yellow plate with blue sides and three grooves: two have a brown line that fades out, one has a brown belt. */
function plate(): Buffer {
  const YELLOW = [254, 208, 88], BROWN = [150, 107, 22], BLUE = [40, 90, 200], SOFT = [5, 12], fold = (x: number, at: number): number => 0.5 * Math.exp(-(((x - at) / 0.45) ** 2)), { positions: p, indices: x } = slab((q) => fold(q, 5) + fold(q, 12) + fold(q, 19)), points: string[] = [], faces: string[] = [];
  let count = 0;
  for (let t = 0; t < x.length / 3; t++) {
    const q = [0, 1, 2].map((k) => [0, 1, 2].map((a) => p[3 * x[3 * t + k]! + a]!)), c = [0, 1, 2].map((a) => (q[0]![a]! + q[1]![a]! + q[2]![a]!) / 3), w = Math.min(1, Math.max(0, Math.min(...SOFT.map((s) => Math.abs(c[0]! - s))) - 0.1) / 0.6);
    const rgb = c[2]! < 5 ? BLUE : Math.abs(c[1]! - 12) > 11 ? YELLOW : Math.abs(c[0]! - 19) < 0.46 ? BROWN : BROWN.map((v, k) => Math.round(v + w * (YELLOW[k]! - v)));
    for (const v of q) points.push(`v ${v.join(' ')} ${rgb.map((k) => k / 255).join(' ')}`);
    faces.push(`f ${++count} ${++count} ${++count}`);
  }
  return Buffer.from([...points, ...faces].join('\n'));
}

for (const [theme, width] of [['light', 1024], ['dark', 768]] as const) test(`soft shadows in folds are cleaned away, named, and put back one by one or all; a belt in a groove is only offered (${theme})`, async ({ page }) => {
  await page.setViewportSize({ width, height: 760 });
  await page.addInitScript((t) => { if (!localStorage.getItem('charm-studio:workspace')) localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })); }, theme);
  await page.goto('/');
  await toSplit(page);
  await page.getByTestId('model-input').setInputFiles({ name: 'plate.obj', mimeType: 'application/octet-stream', buffer: plate() });
  await side(page, 'ready', 'model-ready');
  await expect(page.getByTestId('ready-colours-go')).toBeEnabled({ timeout: 60_000 });
  await page.getByTestId('ready-colours-go').click();
  await expect(page.getByTestId('ready-report')).toContainText('2 shadows in folds cleaned away', { timeout: 60_000 });
  await page.getByTestId('ready-shadows').click();
  const taken = page.getByTestId('stray-taken'), dark = page.getByTestId('stray-dark'), undo = page.getByTestId('undo');
  await expect(taken).toContainText('2 shadows cleaned away', { timeout: 60_000 });
  await expect(dark).toContainText('1 dark line in a fold');
  await expect(taken.locator('canvas')).toHaveCount(4);
  if (process.env.SHOTS) { await taken.scrollIntoViewIfNeeded(); await page.screenshot({ path: `${process.env.SHOTS}/fold-shadows-${theme}.png` }); }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
  // Words of a button stay on one line and inside it.
  expect(await page.locator('.stray-part button').evaluateAll((all) => all.filter((b) => b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1).map((b) => b.textContent))).toEqual([]);
  // One by one, with the keyboard.
  await page.getByRole('button', { name: 'Put shadow 1 back' }).press('Enter');
  await expect(taken).toContainText('1 shadow cleaned away', { timeout: 30_000 });
  await undo.click();
  // All.
  await page.getByTestId('stray-find').click();
  await expect(taken).toContainText('2 shadows cleaned away', { timeout: 60_000 });
  await page.getByTestId('stray-all-back').click();
  await expect(taken).toHaveCount(0, { timeout: 30_000 });
  await expect(dark).toContainText('1 dark line in a fold');
});
