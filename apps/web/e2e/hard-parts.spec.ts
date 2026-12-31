/** Parts of a plan that may come out rough are told of before anything is cut, and left on with one press, or first by the slider (owner, 2026-12-31). The doll is made here. SHOTS=<folder> saves pictures. */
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
const id = (page: Page, i: string) => page.getByTestId(i);
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/hard-parts-${name}.png` }); };
const rows = (page: Page) => page.locator('[data-testid="plan-item"]').evaluateAll((l) => l.map((e) => ({ name: e.querySelector<HTMLInputElement>('.plan-name')!.value, on: e.querySelector<HTMLInputElement>('input[type=checkbox]')!.checked, hard: !!e.querySelector('[data-testid="plan-hard-mark"]') })));

/** The doll with a bright sash round its waist that has three claws up and down, so that it hooks whichever way it is taken off. */
async function doll(): Promise<Buffer> {
  const { mesh: { positions: p, indices: x }, rgb } = makeDoll(await loadEngine(), 'round', { edgeMm: 1.3 }), v: string[] = [], f: string[] = [];
  for (let t = 0; t < x.length / 3; t++) {
    const [a, b, up] = [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as [number, number, number], off = Math.abs(up - 68);
    if (Math.hypot(a, b) < 26 && (off < 4 || (off < 30 && Math.cos(3 * Math.atan2(b, a)) > 0.4))) rgb.set([250, 220, 60], 3 * t);
  }
  x.forEach((c, i) => {
    v.push(`v ${p[3 * c]!.toFixed(4)} ${p[3 * c + 2]!.toFixed(4)} ${(-p[3 * c + 1]!).toFixed(4)} ${[0, 1, 2].map((k) => (rgb[3 * Math.floor(i / 3) + k]! / 255).toFixed(4)).join(' ')}`);
    if (i % 3 === 2) f.push(`f ${i - 1} ${i} ${i + 1}`);
  });
  return Buffer.from([...v, ...f].join('\n'));
}

test('a part that hooks into its neighbors is marked, left on with one press or first by the slider, and comes back', async ({ page }) => {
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
  await expect(id(page, 'plan-hard')).toBeVisible({ timeout: 60_000 });
  const first = await rows(page), hard = first.filter((r) => r.hard).map((r) => r.name), number = Number(await id(page, 'plan-number').textContent());
  await shot(page, 'told');

  // Told of only: nothing is taken out of the plan by itself, and every hard part is named.
  expect(first.filter((r) => r.hard).every((r) => r.on)).toBe(true);
  for (const n of hard) await expect(id(page, 'plan-hard')).toContainText(n);
  expect(hard.length).toBeLessThan(first.length / 2);
  expect((await new AxeBuilder({ page }).include('.plan-hard-note').include('[data-testid="plan-list"]').analyze()).violations).toEqual([]);

  await id(page, 'plan-leave-on').click();
  await expect(id(page, 'plan-hard')).toHaveCount(0);
  expect(await rows(page)).toEqual(first.map((r) => ({ ...r, on: r.on && !hard.includes(r.name), hard: false })));
  await shot(page, 'left-on');
  for (const n of hard) await page.getByRole('checkbox', { name: `Cut off ${n}`, exact: true }).check();
  await expect.poll(() => rows(page)).toEqual(first);

  // One part fewer by keyboard: the hard one goes first, no other changes; one more brings it back.
  await id(page, 'plan-count').focus();
  await page.keyboard.press('ArrowLeft');
  await expect(id(page, 'plan-number')).toHaveText(String(number - 1));
  await expect.poll(async () => (await rows(page)).filter((r) => !r.on && first.find((o) => o.name === r.name)?.on).map((r) => r.name)).toHaveLength(1);
  const fewer = await rows(page), gone = fewer.find((r) => !r.on && first.find((o) => o.name === r.name)?.on)!;
  expect(hard).toContain(gone.name);
  expect(fewer.map((r) => r.name)).toEqual(first.map((r) => r.name));
  await expect(id(page, 'plan-changed')).toHaveText(`Left on: ${gone.name}.`);
  await shot(page, 'one-fewer');
  await page.keyboard.press('ArrowRight');
  await expect(id(page, 'plan-number')).toHaveText(String(number));
  await expect.poll(() => rows(page)).toEqual(first);

  // Readable in the dark theme and in a narrow window too, and nothing sticks out to the side.
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.setViewportSize({ width: 768, height: 900 });
  const note = id(page, 'plan-hard');
  await note.scrollIntoViewIfNeeded();
  await expect(id(page, 'plan-leave-on')).toBeInViewport();
  expect(await note.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  await shot(page, 'dark-narrow');
  expect((await new AxeBuilder({ page }).include('.plan-hard-note').include('[data-testid="plan-list"]').analyze()).violations).toEqual([]);
});
