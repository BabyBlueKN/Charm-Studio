/** Split it for me with every colour its own part (owner, 2026-12-27): the choice, what keeps a second colour and why, and taking that off all the same. The doll is made here. SHOTS=<folder> saves pictures. */
import AxeBuilder from './axe';
import { expect, test, type Page } from '@playwright/test';
import { side } from './side';
import { toSplit } from './places';
import { loadEngine } from '@charm-studio/mesh';
import { makeDoll } from '../../../packages/mesh/test/doll';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1280, height: 800 } });
test.setTimeout(400_000);
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/every-colour-${name}.png` }); };
const id = (page: Page, i: string) => page.getByTestId(i);
const names = (page: Page) => page.locator('[data-testid="plan-item"] .plan-name').evaluateAll((l) => l.map((e) => (e as HTMLInputElement).value));

/** The tall doll as an OBJ, y up, with a green patch and a green dot, too small to hold, on the front of its skirt. */
async function doll(): Promise<Buffer> {
  const { mesh: { positions: p, indices: x }, rgb, truth } = makeDoll(await loadEngine(), 'tall', { edgeMm: 1 }), v: string[] = [], f: string[] = [];
  const mid = (t: number): number[] => [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3), mids = Array.from(truth, (_, t) => mid(t)), skirt = mids.flatMap((m, t) => (truth[t] === 0 ? [m[2]!] : [])), low = Math.min(...skirt), high = Math.max(...skirt);
  for (const [share, r] of [[0.35, 7], [0.7, 1.7]] as const) {
    const z = low + share * (high - low), at = mids.filter((m, t) => truth[t] === 0 && Math.abs(m[2]! - z) < 2 && Math.abs(m[0]!) < 2).reduce((a, b) => (b[1]! < a[1]! ? b : a));
    mids.forEach((m, t) => { if (truth[t] === 0 && Math.hypot(m[0]! - at[0]!, m[1]! - at[1]!, m[2]! - at[2]!) < r) rgb.set([40, 150, 60], 3 * t); });
  }
  x.forEach((c, i) => {
    v.push(`v ${p[3 * c]!.toFixed(4)} ${p[3 * c + 2]!.toFixed(4)} ${(-p[3 * c + 1]!).toFixed(4)} ${[0, 1, 2].map((k) => (rgb[3 * Math.floor(i / 3) + k]! / 255).toFixed(4)).join(' ')}`);
    if (i % 3 === 2) f.push(`f ${i - 1} ${i} ${i + 1}`);
  });
  return Buffer.from([...v, ...f].join('\n'));
}

test('every colour its own part: what stays is listed with its reason, and can be taken off anyway', async ({ page }) => {
  await page.goto('/');
  await toSplit(page);
  await id(page, 'model-input').setInputFiles({ name: 'doll.obj', mimeType: 'text/plain', buffer: await doll() });
  await side(page, 'ready', 'model-size');
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 100_000 });
  await expect(id(page, 'model-busy')).toHaveCount(0, { timeout: 100_000 });
  await side(page, 'cut', 'model-auto');
  // The most parts of a usual plan have no meaning here.
  await expect(id(page, 'parts-natural')).toHaveAttribute('aria-pressed', 'true');
  await expect(id(page, 'auto-most')).toBeVisible();
  await id(page, 'parts-every').focus();
  await page.keyboard.press('Enter');
  await expect(id(page, 'auto-most')).toHaveCount(0);
  // Its whole name is there to read, with wide letters too.
  const wide = await page.addStyleTag({ content: 'body, body * { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' });
  expect(await id(page, 'parts-every').evaluate((e) => [e.scrollWidth - e.clientWidth, e.scrollHeight - e.clientHeight])).toEqual([0, 0]);
  await wide.evaluate((e) => (e as HTMLElement).remove());
  await shot(page, 'choice');
  await id(page, 'tool-split').click();
  await expect(id(page, 'plan-list')).toBeVisible({ timeout: 200_000 });
  const first = await names(page), list = id(page, 'plan-colours');
  expect(first.some((n) => /green/.test(n))).toBe(true);
  await expect(list).toBeVisible({ timeout: 30_000 });
  await list.locator('summary').first().focus();
  await page.keyboard.press('Enter');
  const dot = list.locator('.plan-mixed-area', { hasText: 'Green. Too small to hold' });
  await expect(dot).toHaveCount(1);
  // At every width with wide letters, in both themes: nothing cut off.
  const letters = await page.addStyleTag({ content: 'body, body * { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' });
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    for (const width of [768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await list.evaluate((e) => e.scrollWidth - e.clientWidth), `${width}`).toBe(0);
    }
    expect((await new AxeBuilder({ page }).include('[data-testid="plan-colours"]').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations.map((v) => v.id)).toEqual([]);
    await shot(page, `list-${colorScheme}`);
  }
  await letters.evaluate((e) => (e as HTMLElement).remove());
  await dot.getByTestId('plan-mixed-take').click();
  await expect.poll(async () => (await names(page)).length, { timeout: 20_000 }).toBe(first.length + 1);
  await expect(dot).toHaveCount(0, { timeout: 20_000 });
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await names(page)).length, { timeout: 20_000 }).toBe(first.length);
  await expect(dot).toHaveCount(1, { timeout: 20_000 });
  // What is not ticked is a second colour of the part it stays on, and is said so.
  await id(page, 'plan-item').nth(first.findIndex((n) => /green/.test(n))).getByRole('checkbox').first().uncheck();
  await expect(list.locator('.plan-mixed-area', { hasText: 'Green. Left on' })).toHaveCount(1, { timeout: 20_000 });
});
