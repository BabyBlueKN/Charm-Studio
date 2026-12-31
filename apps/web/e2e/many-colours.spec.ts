/** Split it for me on a figure of several large colours (CX-68): each thing is a part with its name, the small rest stands under one line, and pointing at a row lights its part up. The doll is made here. SHOTS=<folder> saves pictures. */
import AxeBuilder from './axe';
import { expect, test, type Page } from '@playwright/test';
import { side } from './side';
import { loadEngine } from '@charm-studio/mesh';
import { makeDoll } from '../../../packages/mesh/test/doll';
import { toSplit } from './places';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1280, height: 800 } });
test.setTimeout(500_000);
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/many-colours-${name}.png` }); };
const id = (page: Page, i: string) => page.getByTestId(i);

/** The tall doll as an OBJ, y up, each triangle with corners of its own colour. */
async function doll(): Promise<Buffer> {
  const { mesh: { positions: p, indices: x }, rgb } = makeDoll(await loadEngine(), 'tall', { edgeMm: 1.3, buttons: true }), v: string[] = [], f: string[] = [];
  x.forEach((c, i) => {
    v.push(`v ${p[3 * c]!.toFixed(4)} ${p[3 * c + 2]!.toFixed(4)} ${(-p[3 * c + 1]!).toFixed(4)} ${[0, 1, 2].map((k) => (rgb[3 * Math.floor(i / 3) + k]! / 255).toFixed(4)).join(' ')}`);
    if (i % 3 === 2) f.push(`f ${i - 1} ${i} ${i + 1}`);
  });
  return Buffer.from([...v, ...f].join('\n'));
}
async function open(page: Page): Promise<void> {
  await page.goto('/');
  await toSplit(page);
  await id(page, 'model-input').setInputFiles({ name: 'doll.obj', mimeType: 'text/plain', buffer: await doll() });
  await side(page, 'ready', 'model-size');
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 100_000 });
  await expect(id(page, 'model-busy')).toHaveCount(0, { timeout: 100_000 });
}
const names = (page: Page) => page.locator('[data-testid="plan-item"] .plan-name').evaluateAll((l) => l.map((e) => (e as HTMLInputElement).value));

test('plans hair, face, arms and sleeves by name, lights up the row pointed at, and cuts', async ({ page }) => {
  await open(page);
  await side(page, 'cut', 'model-auto');
  await id(page, 'tool-split').click();
  await expect(id(page, 'plan-list')).toBeVisible({ timeout: 200_000 });
  await expect(id(page, 'model-busy')).toHaveCount(0, { timeout: 60_000 });
  const list = await names(page);
  for (const n of ['Hair', 'Face', 'Bodice', 'Left sleeve', 'Right sleeve', 'Left eye', 'Right eye']) expect(list).toContain(n);
  // Its hands touch: the arms are one part, with no seam through the bare skin between them.
  expect(list.filter((n) => /arm/i.test(n))).toEqual(['Arms']);
  expect(new Set(list).size).toBe(list.length);
  expect(list.join()).not.toMatch(/Area|Shell/);
  await expect(id(page, 'plan-list')).not.toContainText('Saves little');
  // A row of buttons is trim of the skirt, not eight parts, and there is no line of small ones (owner, 2026-12-27).
  expect(list.length).toBeLessThan(16);
  await expect(id(page, 'plan-rest')).toHaveCount(0);
  // Nothing is cut off, at any width, with wide letters, in both themes.
  const letters = await page.addStyleTag({ content: 'body, body * { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' });
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    for (const width of [768, 1024, 1152, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      await id(page, 'plan-list').scrollIntoViewIfNeeded();
      expect(await id(page, 'plan-list').locator('.plan-what').evaluateAll((l) => l.filter((e) => [...e.querySelectorAll('small, bdi')].some((t) => t.getBoundingClientRect().right > e.getBoundingClientRect().right + 1)).length), `${width}`).toBe(0);
      if (width === 1024) await shot(page, `list-${colorScheme}`);
    }
    expect((await new AxeBuilder({ page }).include('[data-testid="plan-list"]').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations.map((v) => v.id)).toEqual([]);
  }
  await page.emulateMedia({ colorScheme: 'light' });
  await letters.evaluate((e) => (e as HTMLElement).remove());
  await page.setViewportSize({ width: 1280, height: 800 });
  // Pointing at a row changes the picture of the model, and leaving it brings the plan back. The quick preview is put together and shown
  // whole first, so that the face is where the doll has it.
  await expect(id(page, 'quick-note')).toBeVisible({ timeout: 60_000 });
  await id(page, 'apart').fill('0');
  await id(page, 'cube-fit').click();
  const box = (await id(page, 'parts-view').boundingBox())!;
  /** The mean colour of a spot on the cheek of the doll. */
  const cheek = async (): Promise<number[]> => page.evaluate(async (src) => {
    const c = document.createElement('canvas'), g = c.getContext('2d')!, i = await createImageBitmap(new Blob([Uint8Array.from(atob(src), (q) => q.charCodeAt(0))]));
    [c.width, c.height] = [1, 1];
    g.drawImage(i, 0, 0, 1, 1);
    return [...g.getImageData(0, 0, 1, 1).data.subarray(0, 3)];
  }, (await page.screenshot({ clip: { x: box.x + box.width / 2 - 13, y: box.y + box.height * 0.26, width: 8, height: 8 } })).toString('base64'));
  const apart = (p: number[], q: number[]): number => Math.hypot(...p.map((v, k) => v - q[k]!));
  await page.mouse.move(5, 5);
  await page.locator('body').evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.waitForTimeout(1500);
  const plain = await cheek();
  // The hair lights up, and the face beside it goes faint.
  await id(page, 'plan-item').nth(list.indexOf('Hair')).hover();
  await expect.poll(async () => apart(await cheek(), plain), { timeout: 15_000 }).toBeGreaterThan(30);
  await shot(page, 'hair-lit');
  await page.mouse.move(5, 5);
  await expect.poll(async () => apart(await cheek(), plain), { timeout: 15_000 }).toBeLessThan(5);
  // Cut two that meet inside the head: each has its name, and no crumb from between them is a part.
  for (const [i, n] of list.entries()) await id(page, 'plan-item').nth(i).getByRole('checkbox').first().setChecked(n === 'Hair' || n === 'Face');
  await id(page, 'plan-cut').click();
  await expect(id(page, 'plan-list')).toHaveCount(0, { timeout: 400_000 });
  await expect(id(page, 'model-busy')).toHaveCount(0, { timeout: 200_000 });
  const parts = await id(page, 'model-part').allInnerTexts();
  await shot(page, 'cut');
  for (const n of ['Hair', 'Face']) expect(parts.join('\n')).toContain(n);
  expect(parts.length).toBe(3);
  for (const p of parts) expect(Math.max(...p.match(/([\d.]+) × ([\d.]+) × ([\d.]+)/)!.slice(1).map(Number)), p).toBeGreaterThan(4);
});

test('with the plan by shape switched off, the plan there was: the small ones under one line', async ({ page, context }) => {
  let off = 0;
  await context.route(/packages\/defaults\/src\/index\.ts/, async (route) => {
    const r = await route.fetch(), was = await r.text(), body = was.replace(/(shapeParts:\s*\{\s*on:\s*)true/, '$1false');
    if (body !== was) off++;
    await route.fulfill({ response: r, body });
  });
  await open(page);
  expect(off).toBeGreaterThan(0);
  await side(page, 'cut', 'model-auto');
  await id(page, 'tool-split').click();
  await expect(id(page, 'plan-list')).toBeVisible({ timeout: 300_000 });
  await expect(id(page, 'model-busy')).toHaveCount(0, { timeout: 60_000 });
  await expect(id(page, 'plan-parts')).toHaveCount(0);
  const list = await names(page);
  for (const n of ['Hair', 'Face', 'Arms', 'Left sleeve', 'Right sleeve', 'Left eye', 'Right eye']) expect(list).toContain(n);
  // The small ones under one line, by mouse and by key.
  const rest = id(page, 'plan-rest');
  await expect(rest).toHaveText(/^\s*\d+ small ones$/);
  await rest.focus();
  await page.keyboard.press('Enter');
  await expect(rest).toHaveAttribute('aria-expanded', 'true');
  const all = await names(page);
  expect(all.length).toBe(list.length + Number((await rest.innerText()).match(/\d+/)![0]));
  expect(new Set(all).size).toBe(all.length);
  // Nothing is cut off, at any width, with wide letters, in both themes.
  const letters = await page.addStyleTag({ content: 'body, body * { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' });
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    for (const width of [768, 1024, 1152, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      await rest.scrollIntoViewIfNeeded();
      expect(await rest.evaluate((e) => [e.scrollWidth - e.clientWidth, e.getBoundingClientRect().height < 48]), `${width}`).toEqual([0, true]);
      if (width === 1024) await shot(page, `list-${colorScheme}`);
    }
    expect((await new AxeBuilder({ page }).include('[data-testid="plan-list"]').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations.map((v) => v.id)).toEqual([]);
  }
  await page.emulateMedia({ colorScheme: 'light' });
  await letters.evaluate((e) => (e as HTMLElement).remove());
  await page.setViewportSize({ width: 1280, height: 800 });
  await rest.click();
});

test('Click a part takes the area that is clicked: the dress itself too', async ({ page }) => {
  await open(page);
  await id(page, 'tile-split').click();
  await id(page, 'tool-click').click();
  const named = id(page, 'tool-named');
  await expect(named).toBeVisible({ timeout: 100_000 });
  const listed = await named.locator('option').allInnerTexts();
  for (const n of ['Left sleeve', 'Hair', 'Body']) expect(listed).toContain(n);
  const box = (await id(page, 'parts-view').boundingBox())!;
  // The dress, low in the middle.
  await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.7);
  await expect(id(page, 'tool-chosen')).toContainText('Body', { timeout: 30_000 });
  await shot(page, 'click-dress');
});
