/** Filling a stripe up to its grooves (CX-67), on a puffed sleeve that was painted wrongly. SHOTS=<folder> saves pictures. */
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from './axe';
import { right, sleeve, wrongly } from '../../../packages/mesh/test/sleeve';
import { bare } from './bare';
import { side } from './side';
import { reloadForLibrary, toSplit } from './places';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1100, height: 640 } }); // 1024 for the view and the panel, and the column of tiles
test.setTimeout(150_000);
const shot = async (page: Page, name: string): Promise<void> => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/stripe-${name}.png` }); };
const STRIPES = 12;
/** Its file, with a colour at each corner of each triangle. */
function file(): Buffer {
  const { mesh: { positions: p, indices: x }, stripe } = sleeve(STRIPES), out: string[] = [], n = x.length / 3;
  for (let t = 0; t < n; t++) {
    const q = [0, 1, 2].map((k) => [...p.subarray(3 * x[3 * t + k]!, 3 * x[3 * t + k]! + 3)]), c = wrongly([0, 1, 2].map((k) => (q[0]![k]! + q[1]![k]! + q[2]![k]!) / 3) as [number, number, number], stripe, STRIPES).map((v) => (v / 255).toFixed(3)).join(' ');
    for (const [a, b, d] of q) out.push(`v ${a!.toFixed(5)} ${d!.toFixed(5)} ${(-b!).toFixed(5)} ${c}`);
  }
  for (let t = 0; t < n; t++) out.push(`f ${3 * t + 1} ${3 * t + 2} ${3 * t + 3}`);
  return Buffer.from(out.join('\n'));
}
/** The colours in a row of dots across the view, at this share of its height: `P` purple, `r` rose; each once in a row. */
async function row(page: Page, at: number): Promise<string> {
  const url = `data:image/png;base64,${(await page.getByTestId('parts-view').screenshot(bare)).toString('base64')}`;
  return page.evaluate(async ([u, at]) => {
    const i = new Image(); i.src = u as string; await i.decode();
    const c = new OffscreenCanvas(i.width, i.height).getContext('2d')!; c.drawImage(i, 0, 0);
    const d = c.getImageData(Math.round(0.415 * i.width), Math.round((at as number) * i.height), Math.round(0.15 * i.width), 1).data; let out = '', was = '', times = 0;
    for (let k = 0; k < d.length; k += 4) { const [r, g, b] = [d[k]!, d[k + 1]!, d[k + 2]!], is = b > 1.1 * r && b > 1.25 * g ? 'P' : r > 1.05 * b && b > 1.05 * g ? 'r' : '.'; times = is === was ? times + 1 : 1; was = is; if (is !== '.' && times === 6 && !out.endsWith(is)) out += is; }
    return out;
  }, [url, at] as const);
}

test('a click fills a stripe up to its grooves; the slider, undo, and kept', async ({ page }) => {
  await page.goto('/');
  await toSplit(page);
  await page.getByTestId('model-input').setInputFiles({ name: 'sleeve.obj', mimeType: 'application/octet-stream', buffer: file() });
  await side(page, 'ready', 'model-ready');
  await expect(page.getByTestId('touch-start')).toBeEnabled({ timeout: 60_000 });
  for (const close = page.locator('.toasts').getByRole('button', { name: 'Close this message' }); await close.count();) await close.first().click();
  await page.getByTestId('view-front').click();
  await page.waitForTimeout(600);
  await page.getByTestId('touch-start').click();
  await page.getByTestId('touch-way-fill').click();
  const says = page.getByTestId('touch-says'), undo = page.getByTestId('undo');
  await expect(says).toContainText('Choose a colour, then click a stripe.', { timeout: 30_000 });
  await expect(page.getByTestId('touch-colour').first()).toBeVisible({ timeout: 30_000 });
  await shot(page, 'open');
  const names = await page.getByTestId('touch-colour').evaluateAll((l) => l.map((e) => e.getAttribute('aria-label')!.slice(-6))), of = (c: readonly number[]): number => {
    const off = names.map((h) => Math.hypot(...[0, 1, 2].map((k) => parseInt(h.slice(2 * k, 2 * k + 2), 16) - c[k]!)));
    return off.indexOf(Math.min(...off));
  };
  // The stripes seen from the front, the 9th and the 10th on both sides of its middle: where each shows on the screen.
  const box = (await page.getByTestId('parts-view').boundingBox())!, y = box.y + 0.52 * box.height, was = [await row(page, 0.45), await row(page, 0.52)];
  await page.mouse.move(box.x + 0.47 * box.width, y);
  await page.waitForTimeout(1200);
  await shot(page, 'lit');
  const x0 = [0.425, 0.472, 0.528, 0.575];
  for (const [i, x] of x0.entries()) {
    await page.getByTestId('touch-colour').nth(of(right(7 + i))).click();
    await page.mouse.click(box.x + x * box.width, y);
    await expect(says).toContainText('Choose a colour', { timeout: 20_000 });
    await expect(page.getByTestId('model-busy')).toHaveCount(0);
  }
  await page.mouse.move(5, 5);
  await shot(page, 'filled');
  const now = [await row(page, 0.45), await row(page, 0.52)];
  // The same stripes at the shoulder as in the middle.
  expect(now[0]).toBe(now[1]);
  expect(was[0]).not.toBe(was[1]);
  // The slider: a groove has to be deeper, and the area is larger.
  await page.getByTestId('touch-area').focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
  await expect(says).toContainText('Choose a colour', { timeout: 30_000 });
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map((v) => v.id)).toEqual([]);
  await undo.click();
  await expect.poll(() => row(page, 0.45)).not.toBe(now[0]);
  await page.getByTestId('redo').click();
  await expect.poll(() => row(page, 0.45)).toBe(now[0]);
  await page.waitForTimeout(1500);
  await reloadForLibrary(page);
  await toSplit(page);
  await page.getByTestId('kept-model').click();
  await expect(undo).toBeEnabled({ timeout: 60_000 });
  await page.getByTestId('view-front').click();
  await page.waitForTimeout(600);
  await expect.poll(() => row(page, 0.45)).toBe(now[0]);
  await expect(page.getByTestId('model-problem')).toHaveCount(0);
});
