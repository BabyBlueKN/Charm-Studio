/** Split it for me by shape and colour (owner, 2026-12-27): more or fewer parts at once, one part split further, and what a person changed stays. The doll is made here. SHOTS=<folder> saves pictures. */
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
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/shape-parts-${name}.png` }); };
const id = (page: Page, i: string) => page.getByTestId(i);
const number = async (page: Page): Promise<number> => Number(await id(page, 'plan-number').innerText());
/** Every row, the small ones too, by name. */
const names = (page: Page) => page.locator('[data-testid="plan-item"] .plan-name').evaluateAll((l) => l.map((e) => (e as HTMLInputElement).value));

/** The tall doll as an OBJ, y up, each triangle with corners of its own colour. Its bodice has the colour of its skirt. */
async function doll(): Promise<Buffer> {
  const { mesh: { positions: p, indices: x }, rgb } = makeDoll(await loadEngine(), 'tall', { edgeMm: 1.3 }), v: string[] = [], f: string[] = [];
  x.forEach((c, i) => {
    v.push(`v ${p[3 * c]!.toFixed(4)} ${p[3 * c + 2]!.toFixed(4)} ${(-p[3 * c + 1]!).toFixed(4)} ${[0, 1, 2].map((k) => (rgb[3 * Math.floor(i / 3) + k]! / 255).toFixed(4)).join(' ')}`);
    if (i % 3 === 2) f.push(`f ${i - 1} ${i} ${i + 1}`);
  });
  return Buffer.from([...v, ...f].join('\n'));
}
async function plan(page: Page): Promise<void> {
  await page.goto('/');
  await toSplit(page);
  await id(page, 'model-input').setInputFiles({ name: 'doll.obj', mimeType: 'text/plain', buffer: await doll() });
  await side(page, 'ready', 'model-size');
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 100_000 });
  await expect(id(page, 'model-busy')).toHaveCount(0, { timeout: 100_000 });
  await side(page, 'cut', 'model-auto');
  await id(page, 'tool-split').click();
  await expect(id(page, 'plan-list')).toBeVisible({ timeout: 200_000 });
  await expect(id(page, 'model-busy')).toHaveCount(0, { timeout: 60_000 });
  const rest = id(page, 'plan-rest');
  if (await rest.count()) await rest.click();
}

test('more or fewer parts at once by keyboard, one part split further, and what was changed by hand stays', async ({ page }) => {
  await plan(page);
  const first = await names(page), slider = id(page, 'plan-count');
  for (const n of ['Hair', 'Face', 'Bodice', 'Left sleeve', 'Right sleeve', 'Left eye', 'Right eye']) expect(first).toContain(n);
  expect(await number(page)).toBe(first.length + 1);
  // One part is renamed: it stays through everything below.
  await page.locator('[data-testid="plan-item"] .plan-name').nth(first.indexOf('Bodice')).fill('My top');
  await page.keyboard.press('Enter');
  await slider.focus();
  await page.keyboard.press('ArrowLeft');
  await expect.poll(async () => (await names(page)).length, { timeout: 20_000 }).toBe(first.length - 1);
  expect(await number(page)).toBe(first.length);
  await page.keyboard.press('Home');
  const least = Number(await slider.getAttribute('min'));
  await expect.poll(async () => (await names(page)).length + 1, { timeout: 20_000 }).toBe(least);
  expect(await names(page)).toContain('My top');
  await expect(id(page, 'plan-fewer')).toBeDisabled();
  // It says by name which parts that changed; none of this doll is told as rough and left on instead.
  await expect(id(page, 'plan-changed')).toContainText(/Joined to another part: .*Face/);
  await expect(id(page, 'plan-changed')).not.toContainText('Left on');
  await shot(page, 'fewest');
  await page.keyboard.press('End');
  await expect.poll(async () => (await names(page)).length + 1, { timeout: 20_000 }).toBe(Number(await slider.getAttribute('max')));
  expect(await names(page)).toContain('My top');
  await expect(id(page, 'plan-changed')).toContainText(/^New: .*Left eye.* Divided: /);
  await shot(page, 'most');
  // Each key was a step to take back, and to do again.
  const most = Number(await slider.getAttribute('max'));
  for (const n of [least, first.length, first.length + 1]) { await page.keyboard.press('Control+z'); await expect.poll(async () => (await names(page)).length + 1, { timeout: 20_000 }).toBe(n); }
  for (const n of [first.length, least, most]) { await page.keyboard.press('Control+y'); await expect.poll(async () => (await names(page)).length + 1, { timeout: 20_000 }).toBe(n); }
  // A whole drag is one; while its list is worked out nothing can be cut.
  await slider.scrollIntoViewIfNeeded();
  const b = (await slider.boundingBox())!;
  await page.mouse.move(b.x + b.width - 8, b.y + b.height / 2);
  await page.mouse.down();
  for (const k of [0.8, 0.6, 0.5, 0.4]) await page.mouse.move(b.x + k * b.width, b.y + b.height / 2);
  await page.mouse.up();
  await expect(id(page, 'plan-cut')).toBeEnabled({ timeout: 20_000 });
  expect((await names(page)).length + 1).toBe(await number(page));
  expect(await number(page)).toBeLessThan(most);
  await slider.focus();
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await names(page)).length + 1, { timeout: 20_000 }).toBe(most);
  // Back to the first number: the same list as before, but for the new name.
  await slider.fill(String(first.length + 1));
  await expect.poll(async () => (await names(page)).slice().sort().join(), { timeout: 20_000 }).toBe(first.map((n) => (n === 'Bodice' ? 'My top' : n)).sort().join());
  // A part that is not ticked is no part of the number, and stays unticked.
  const eye = (await names(page)).indexOf('Left eye'), box = id(page, 'plan-item').nth(eye).getByRole('checkbox').first();
  await box.uncheck();
  expect(await number(page)).toBe(first.length);
  await id(page, 'plan-fewer').click();
  await expect.poll(async () => (await names(page)).length, { timeout: 20_000 }).toBe(first.length - 1);
  await expect(id(page, 'plan-item').nth((await names(page)).indexOf('Left eye')).getByRole('checkbox').first()).not.toBeChecked();
  // One part further, and taken back.
  const before = await names(page);
  await id(page, 'plan-pick-body').click();
  await expect(id(page, 'plan-looking')).toHaveCount(0, { timeout: 60_000 });
  const split = id(page, 'plan-by-shape');
  if (await split.count()) {
    await split.focus();
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await names(page)).length, { timeout: 60_000 }).toBe(before.length + 1);
    await expect(id(page, 'plan-unsplit')).toBeEnabled({ timeout: 20_000 });
    await id(page, 'plan-unsplit').click();
    await expect.poll(async () => (await names(page)).join(), { timeout: 20_000 }).toBe(before.join());
  }
  // At every width with wide letters, in both themes: each line on one line, nothing cut off.
  const letters = await page.addStyleTag({ content: 'body, body * { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' });
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    for (const width of [768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      await id(page, 'plan-parts').scrollIntoViewIfNeeded();
      expect(await id(page, 'plan-parts').evaluate((e) => [e.scrollWidth - e.clientWidth, [...e.children].every((c) => c.getBoundingClientRect().height < 50)]), `${width}`).toEqual([0, true]);
      if (width === 1024) await shot(page, `line-${colorScheme}`);
    }
    expect((await new AxeBuilder({ page }).include('[data-testid="plan-parts"]').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations.map((v) => v.id)).toEqual([]);
  }
  await letters.evaluate((e) => (e as HTMLElement).remove());
});
