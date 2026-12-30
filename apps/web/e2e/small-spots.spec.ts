/** Small details in the 3D Splitter (CX-86): Fix colours keeps a button of 0.6 mm and a thin stripe, and offers them to be cleaned away by a click. SHOTS=<folder> saves pictures. */
import AxeBuilder from './axe';
import { expect, test } from '@playwright/test';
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

/** A plate of 12 x 12 x 5 mm, half yellow and half blue with small teeth between them. On the yellow: black buttons of 0.6 and 0.4 mm and a red stripe of 0.2 x 6 mm. */
function plate(): Buffer {
  const N = 60, S = 0.2, points: string[] = [], faces: string[] = [], within = (v: number, a: number, b: number): boolean => v > a && v < b;
  let count = 0;
  const add = (q: number[][]): void => {
    const [x, y, z] = [0, 1, 2].map((k) => (q[0]![k]! + q[1]![k]! + q[2]![k]!) / 3) as [number, number, number], top = z > 4.99;
    const rgb = top && ((within(x, 2, 2.6) && within(y, 9, 9.6)) || (within(x, 2, 2.4) && within(y, 3, 3.4))) ? [20, 20, 20] : top && within(x, 4, 4.2) && within(y, 2, 8) ? [200, 30, 40] : x < 7 + 0.2 * (Math.floor(y / S + 1e-6) % 2) ? [250, 210, 60] : [40, 90, 200];
    for (const v of q) points.push(`v ${v.join(' ')} ${rgb.map((k) => k / 255).join(' ')}`);
    faces.push(`f ${++count} ${++count} ${++count}`);
  };
  const quad = (a: number[], b: number[], c: number[], d: number[]): void => { add([a, b, c]); add([a, c, d]); }, at = (i: number, j: number, z: number): number[] => [i * S, j * S, z];
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { quad(at(i, j, 5), at(i + 1, j, 5), at(i + 1, j + 1, 5), at(i, j + 1, 5)); quad(at(i, j, 0), at(i, j + 1, 0), at(i + 1, j + 1, 0), at(i + 1, j, 0)); }
  for (let i = 0; i < N; i++) { quad(at(i, 0, 0), at(i + 1, 0, 0), at(i + 1, 0, 5), at(i, 0, 5)); quad(at(i + 1, N, 0), at(i, N, 0), at(i, N, 5), at(i + 1, N, 5)); quad(at(0, i + 1, 0), at(0, i, 0), at(0, i, 5), at(0, i + 1, 5)); quad(at(N, i, 0), at(N, i + 1, 0), at(N, i + 1, 5), at(N, i, 5)); }
  return Buffer.from([...points, ...faces].join('\n'));
}

for (const [theme, width] of [['light', 1024], ['dark', 768]] as const) test(`small buttons and a thin stripe outlast Fix colours, and a button is cleaned away by a click and brought back (${theme})`, async ({ page }) => {
  await page.setViewportSize({ width, height: 760 });
  await page.addInitScript((t) => { if (!localStorage.getItem('charm-studio:workspace')) localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })); }, theme);
  await page.goto('/');
  await toSplit(page);
  await page.getByTestId('model-input').setInputFiles({ name: 'plate.obj', mimeType: 'application/octet-stream', buffer: plate() });
  await side(page, 'ready', 'model-ready');
  await expect(page.getByTestId('ready-colours-go')).toBeEnabled({ timeout: 60_000 });
  await page.getByTestId('ready-colours-go').click();
  await expect(page.getByTestId('ready-report')).toContainText('1 colour line made even', { timeout: 60_000 });
  await expect(page.getByTestId('ready-report')).not.toContainText('speck');
  await page.getByTestId('touch-start').click();
  await page.getByTestId('stray-find').click();
  const small = page.getByTestId('stray-small'), undo = page.getByTestId('undo');
  await expect(small).toContainText('2 small spots', { timeout: 60_000 });
  // The stripe is there too: the finder names it, as nothing else is red.
  await expect(page.getByTestId('stray-says')).toContainText('1 place looks wrong');
  await expect(small.locator('canvas')).toHaveCount(4);
  if (process.env.SHOTS) { await small.scrollIntoViewIfNeeded(); await page.screenshot({ path: `${process.env.SHOTS}/small-spots-${theme}.png` }); }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
  // Words of a button stay on one line and inside it.
  expect(await small.locator('button').evaluateAll((all) => all.filter((b) => b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1).map((b) => b.textContent))).toEqual([]);
  // With the keyboard: the larger button.
  await page.getByRole('button', { name: 'Clean small spot 1 away' }).press('Enter');
  await expect(small).toContainText('1 small spot', { timeout: 30_000 });
  await undo.click();
  await page.getByTestId('stray-find').click();
  await expect(small).toContainText('2 small spots', { timeout: 60_000 });
  // Kept, it is not listed again.
  await page.getByRole('button', { name: 'Keep small spot 2' }).click();
  await expect(small).toContainText('1 small spot');
  await page.getByTestId('touch-done').click();
  await page.getByTestId('touch-start').click();
  await page.getByTestId('stray-find').click();
  await expect(small).toContainText('1 small spot', { timeout: 60_000 });
});
