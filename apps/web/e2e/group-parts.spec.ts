/** Parts of a plan chosen on the model or in the list, made one, taken apart again and divided, before anything is cut (owner, 2026-12-28). The doll is made here. SHOTS=<folder> saves pictures. */
import AxeBuilder from './axe';
import { expect, test, type Page } from '@playwright/test';
import { planCut, side } from './side';
import { reloadForLibrary, toSplit } from './places';
import { loadEngine } from '@charm-studio/mesh';
import { makeDoll } from '../../../packages/mesh/test/doll';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1280, height: 800 } });
test.setTimeout(500_000);
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/group-parts-${name}.png` }); };
const id = (page: Page, i: string) => page.getByTestId(i);
const names = (page: Page) => page.locator('[data-testid="plan-item"] .plan-name').evaluateAll((l) => l.map((e) => (e as HTMLInputElement).value));
const pick = async (page: Page, name: string, more = false) => id(page, 'plan-item').nth((await names(page)).indexOf(name)).getByTestId('plan-pick').click(more ? { modifiers: ['Control'] } : {});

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
}

test('parts are selected, grouped, ungrouped as they were, divided, and still there after opening the model again', async ({ page }) => {
  await plan(page);
  const rest = id(page, 'plan-rest');
  if (await rest.count()) await rest.click();
  const first = await names(page);

  // On the model: a click chooses what is there, with Ctrl another one beside it; Escape and a click beside the model let go.
  const box = (await page.locator('.parts-canvas').boundingBox())!, mid = box.x + box.width / 2, press = (y: number, more = false) => page.mouse.click(mid, box.y + y * box.height).then(() => more);
  // The quick preview stands there pulled apart: its pieces are what is clicked.
  await expect(id(page, 'quick-note')).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(1500); // the pieces move and the view follows
  await shot(page, 'start');
  await press(0.74);
  await expect(id(page, 'plan-chosen')).toBeVisible({ timeout: 20_000 });
  await shot(page, 'one-on-the-model');
  await page.keyboard.down('Control');
  await press(0.42);
  await page.keyboard.up('Control');
  await expect(id(page, 'plan-chosen')).toHaveText('2 parts selected', { timeout: 20_000 });
  await shot(page, 'two-on-the-model');
  await page.keyboard.press('Escape');
  await expect(id(page, 'plan-chosen')).toHaveCount(0);
  await expect(id(page, 'plan-list')).toBeVisible();
  await press(0.74);
  await expect(id(page, 'plan-chosen')).toBeVisible({ timeout: 20_000 });
  await page.mouse.click(box.x + 200, box.y + 0.8 * box.height);
  await expect(id(page, 'plan-chosen')).toHaveCount(0);

  // Two that do not touch: what lies between them is named, and goes along when that is wanted.
  await pick(page, 'Left sleeve');
  await pick(page, 'Right sleeve', true);
  await id(page, 'plan-make-group').click();
  await expect(id(page, 'plan-between')).toContainText('“Arms” lies between them. Take it too?', { timeout: 20_000 });
  await shot(page, 'between');
  await id(page, 'plan-leave-between').click();
  await expect(id(page, 'plan-between')).toHaveCount(0);
  expect(await names(page)).toEqual(first);
  await id(page, 'plan-make-group').click();
  await id(page, 'plan-take-between').click();
  await expect(id(page, 'plan-item')).toHaveCount(first.length - 2, { timeout: 20_000 });
  await id(page, 'plan-ungroup').click();
  await expect(id(page, 'plan-item')).toHaveCount(first.length, { timeout: 20_000 });
  expect(await names(page)).toEqual(first);
  await id(page, 'plan-choose-none').click();

  // Grouped in the list, more and fewer parts, and back again.
  await pick(page, 'Hair');
  await pick(page, 'Face', true);
  await expect(id(page, 'plan-chosen')).toHaveText('2 parts selected');
  await id(page, 'plan-make-group').click();
  await expect.poll(async () => (await names(page)).length, { timeout: 30_000 }).toBe(first.length - 1);
  await expect(id(page, 'plan-ungroup')).toBeVisible();
  const one = (await names(page)).find((n) => n === 'Hair' || n === 'Face')!;
  await shot(page, 'grouped');
  await id(page, 'plan-more-parts').click();
  await expect.poll(async () => (await names(page)).length, { timeout: 30_000 }).toBe(first.length);
  await id(page, 'plan-fewer').click();
  await expect.poll(async () => (await names(page)).length, { timeout: 30_000 }).toBe(first.length - 1);
  expect(await names(page)).toContain(one);
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await names(page)).length, { timeout: 30_000 }).toBe(first.length - 1);

  // The model is closed and opened again: the group is there, and comes apart as before.
  await expect.poll(() => page.evaluate(() => new Promise((r) => setTimeout(() => r(true), 2500)))).toBe(true);
  await reloadForLibrary(page);
  await toSplit(page);
  await id(page, 'kept-model').first().click();
  await expect(id(page, 'plan-list')).toBeVisible({ timeout: 100_000 });
  await expect(id(page, 'model-busy')).toHaveCount(0, { timeout: 60_000 });
  if (await id(page, 'plan-rest').count()) await id(page, 'plan-rest').click();
  expect((await names(page)).length).toBe(first.length - 1);
  await expect(id(page, 'plan-levels-back')).toBeVisible();
  await pick(page, one);
  await id(page, 'plan-ungroup').click();
  await expect.poll(async () => (await names(page)).join(), { timeout: 30_000 }).toBe(first.join());

  // A line across one part, with a drag on the model.
  await pick(page, 'Bodice');
  await id(page, 'plan-by-straight').click();
  await expect(id(page, 'plan-line-hint')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(id(page, 'plan-line-hint')).toHaveCount(0);
  await id(page, 'plan-by-straight').click();
  await page.waitForTimeout(1500); // the model is whole again, and the view follows
  await shot(page, 'line');
  let done = false;
  for (const y of [0.5, 0.45, 0.55, 0.4, 0.6]) {
    await page.mouse.move(mid - 90, box.y + y * box.height);
    await page.mouse.down();
    await page.mouse.move(mid, box.y + y * box.height, { steps: 5 });
    await page.mouse.move(mid + 90, box.y + y * box.height, { steps: 5 });
    await page.mouse.up();
    done = await expect.poll(async () => (await names(page)).length, { timeout: 4000 }).toBe(first.length + 1).then(() => true, () => false);
    if (done) break;
  }
  expect(done).toBe(true);
  expect(await names(page)).toContain('Bodice 2');
  await shot(page, 'divided');
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await names(page)).join(), { timeout: 30_000 }).toBe(first.join());

  // The numbers of parts come back when they are asked for, and then what a part can be split into.
  await id(page, 'plan-levels-back').click();
  await expect(id(page, 'plan-count')).toBeVisible({ timeout: 200_000 });
  await pick(page, 'Hair');
  await expect(id(page, 'plan-looking')).toHaveCount(0, { timeout: 60_000 });

  // In both themes and at every width: nothing cut off, and readable.
  const letters = await page.addStyleTag({ content: 'body, body * { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' });
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    for (const width of [768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      await id(page, 'plan-group').scrollIntoViewIfNeeded();
      const wide = await id(page, 'plan-group').evaluate((e) => [e, ...e.querySelectorAll('.btn')].filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent));
      expect(wide, `${width}`).toEqual([]);
      await shot(page, `${colorScheme}-${width}`);
    }
    expect((await new AxeBuilder({ page }).include('[data-testid="plan-group"]').include('[data-testid="plan-list"]').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations.map((v) => v.id)).toEqual([]);
  }
  await letters.evaluate((e) => (e as HTMLElement).remove());
});

test('a group is cut as one part, and one part can be divided after the cut as well', async ({ page }) => {
  await plan(page);
  const rest = id(page, 'plan-rest');
  if (await rest.count()) await rest.click();
  // A crumb of a fiftieth of a mm³ that a cut leaves beside a part is not counted.
  const first = await names(page), parts = () => page.evaluate(async () => { const { useModel } = await import('/src/split/model.ts' as string), m = useModel.getState(); return m.now.parts.filter((p: { volumeMm3: number }) => p.volumeMm3 > 1).map((p: { key: string; volumeMm3: number }) => [m.names[p.key] ?? '', p.volumeMm3] as [string, number]); });
  await pick(page, 'Hair');
  await pick(page, 'Face', true);
  await id(page, 'plan-make-group').click();
  await expect.poll(async () => (await names(page)).length, { timeout: 30_000 }).toBe(first.length - 1);
  const list = await names(page), one = list.find((n) => n === 'Hair' || n === 'Face')!;
  await id(page, 'plan-cut').click();
  await planCut(page);
  const was = await parts();
  expect(was).toHaveLength(list.length + 1);
  expect(was.map((p) => p[0])).toContain(one);
  await shot(page, 'cut');

  await side(page, 'cut', 'model-auto');
  await id(page, 'walk-cut').click();
  await expect(id(page, 'walk')).toBeVisible();
  await expect(id(page, 'walk-recut')).toHaveText(/Done/, { timeout: 60_000 });
  for (let i = 0; i < 40 && ((await id(page, 'walk-name').inputValue()) !== 'Bodice' || (await id(page, 'walk-doubt').count())); i++) await id(page, 'walk-next').click();
  await page.waitForTimeout(1500); // the view turns
  await id(page, 'plan-by-straight').click();
  const box = (await page.locator('.parts-canvas').boundingBox())!, [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.waitForTimeout(1500); // the model is whole again, and the view follows
  await shot(page, 'before-the-line');
  await page.mouse.move(x - 150, y);
  await page.mouse.down();
  await page.mouse.move(x + 150, y, { steps: 6 });
  await page.mouse.up();
  await expect(id(page, 'walk-recut')).toHaveText(/Cut \d+ again/, { timeout: 60_000 });
  await shot(page, 'divided-after-the-cut');
  await id(page, 'walk-recut').click();
  await expect(id(page, 'walk')).toHaveCount(0, { timeout: 60_000 });
  await expect(id(page, 'model-busy')).toHaveCount(0, { timeout: 300_000 });
  await expect(id(page, 'model-problem')).toHaveCount(0);
  const now = await parts();
  expect(now).toHaveLength(was.length + 1);
  expect(now.map((p) => p[0])).toContain('Bodice 2');
  expect(now.find((p) => p[0] === one)).toEqual(was.find((p) => p[0] === one));
  await shot(page, 'cut-again');
});
