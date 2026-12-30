/** "Position for me" at the top of Print (owner, 2026-12-29): one press lays every part, one Undo takes it back, and what a person laid by hand stays until it is asked for too. */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { reach, settle } from './reach';
import { side } from './side';
import { toSplit, toPrint } from './places';
test.use({ actionTimeout: 30_000 });
const id = (page: Page, name: string): Locator => page.getByTestId(name);
const SHOTS = process.env.PRINT_SHOTS;
/** An egg on its tip, red above and blue below: cut through the middle, each half has a flat side to lie on and a round one that it would roll on. Rounded, so that each tip is one point and the egg is closed. */
function egg(): string {
  const n = 32, out: string[] = [], f: string[] = [], at = (i: number, j: number): string => { const a = (Math.PI * i) / n, b = (Math.PI * j) / n; return `v ${[15 * Math.sin(a) * Math.cos(b), 24 * Math.cos(a), -15 * Math.sin(a) * Math.sin(b)].map((v) => Math.round(v * 1e5) / 1e5 + 0).join(' ')}`; };
  const face = (i: number, ...of: string[]) => { const o = out.length; for (const v of of) out.push(`${v} ${i < n / 2 ? '0.9 0.1 0.1' : '0.2 0.3 0.8'}`); f.push(`f ${o + 1} ${o + 2} ${o + 3}`); };
  for (let i = 0; i < n; i++) for (let j = 0; j < 2 * n; j++) {
    const k = (j + 1) % (2 * n);
    if (i > 0) face(i, at(i, j), at(i + 1, j), at(i, k));
    if (i < n - 1) face(i, at(i, k), at(i + 1, j), at(i + 1, k));
  }
  return [...out, ...f].join('\n');
}
const laid = (page: Page) => expect(id(page, 'print-stage-note')).toBeHidden({ timeout: 90_000 });
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });
async function shot(page: Page, name: string): Promise<void> { if (SHOTS) { await page.waitForTimeout(400); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } }
const press = async (page: Page, button: string): Promise<void> => { await id(page, button).click(); await expect(id(page, 'pose-said')).toBeVisible({ timeout: 120_000 }); await laid(page); };

test('one press lays all parts, one Undo takes it back, and a part laid by hand stays until it is asked for', async ({ page }) => {
  test.setTimeout(400_000);
  await page.goto('/');
  await toSplit(page);
  await id(page, 'model-input').setInputFiles({ name: 'egg.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(egg()) });
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 60_000 });
  await id(page, 'model-height').fill('48');
  await id(page, 'model-height').press('Enter');
  await expect(id(page, 'model-busy')).toHaveCount(0);
  await side(page, 'cut', 'model-cut');
  await id(page, 'model-cut-flat').click();
  await id(page, 'model-cut-go').click();
  await expect(id(page, 'model-part')).toHaveCount(2);
  await toPrint(page);
  await id(page, 'print-printer').selectOption('N2S');
  await laid(page);

  // Laid on their flat sides already: it says so, and makes no step.
  await press(page, 'pose-all');
  await expect(id(page, 'pose-said')).toHaveText('No part had to be turned. All stand by themselves.');
  await expect(id(page, 'pose-undo')).toHaveCount(0);
  await expect(id(page, 'pose-look')).toHaveCount(0);
  await id(page, 'pose-good').click();
  await expect(id(page, 'pose-part')).toHaveCount(2);
  for (const line of await id(page, 'pose-part').all()) { await expect(line).toHaveAttribute('data-light', 'green'); await expect(line).toContainText(/Good.* mm², \d+ mm high/); }
  await shot(page, 'pose-good');

  // The lower half as it stands in the figure, on its round end, left so by hand.
  await side(page, 'save', 'model-print');
  if (!(await id(page, 'lay-on').isChecked())) await id(page, 'lay-on').setChecked(true, { force: true });
  await expect(id(page, 'lay-show')).toBeVisible({ timeout: 60_000 });
  const leave = id(page, 'lay-turn');
  await expect(leave, 'the upper half stands on its flat side in the figure already').toHaveCount(1);
  const name = /^Leave (.+) as it stands$/.exec((await leave.getAttribute('aria-label'))!)![1]!;
  await leave.click();
  await expect(leave).toHaveText('Turn it');
  await toPrint(page);
  await laid(page);
  await expect(id(page, 'pose-said'), 'it is said of the parts as they lay').toHaveCount(0);
  await press(page, 'pose-all');
  await expect(id(page, 'pose-by-hand')).toContainText(/stays as you laid it/);
  await expect(id(page, 'print-by-hand')).toBeVisible();
  await id(page, 'pose-also').click();
  await expect(id(page, 'pose-by-hand')).toHaveCount(0, { timeout: 120_000 });
  await expect(id(page, 'pose-said')).toContainText('1 of 2 parts turned.', { timeout: 120_000 });
  await laid(page);
  await shot(page, 'pose-turned');
  await expect(id(page, 'print-by-hand'), 'the app laid it now, not a person').toHaveCount(0);
  await settle(page);
  expect((await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);
  // One step back: it lies by hand again, and nothing is said that is no longer true.
  await id(page, 'pose-undo').click();
  await expect(id(page, 'pose-said')).toHaveCount(0);
  await expect(id(page, 'print-by-hand')).toBeVisible();
  await laid(page);

  // Only the one that was clicked, though it was laid by hand: it was asked for by name.
  await id(page, 'set-part-choice').selectOption({ label: name });
  await press(page, 'pose-one');
  await expect(id(page, 'pose-said')).toContainText('Turned.');
  await expect(id(page, 'pose-part')).toHaveCount(1);
  await expect(id(page, 'pose-part')).toHaveAttribute('data-light', 'green');
  await id(page, 'pose-help').click();
  await expect(id(page, 'help-text')).toContainText('not proven by a print');
  await expect(id(page, 'help-text')).toContainText('The support of Bambu Studio is not counted');
});
