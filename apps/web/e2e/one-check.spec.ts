/** The one check before saving (owner, 2026-12-29): eight questions in one line, red only where a print has failed that way, and one button for each thing that can be put right. */
import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { openCheck } from './checks';
import { axe, reach, settle } from './reach';
import { toPrint, toSplit } from './places';
test.use({ actionTimeout: 30_000 });
const id = (page: Page, name: string): Locator => page.getByTestId(name);
const shot = async (page: Page, name: string): Promise<void> => { if (process.env.PRINT_SHOTS) { await page.waitForTimeout(400); await page.screenshot({ path: `${process.env.PRINT_SHOTS}/${name}.png` }); } };
const file = (name: string, lines: readonly string[]) => ({ name: `${name}.obj`, mimeType: 'application/octet-stream', buffer: Buffer.from(lines.join('\n')) });
/** A bar of four sides, y up: so wide below and so wide above. */
const bar = (name: string, below: number, above: number, high: number) => file(name, [
  ...Array.from({ length: 8 }, (_, i) => { const w = i & 4 ? above : below; return `v ${i & 1 ? w : -w} ${i & 4 ? high : 0} ${i & 2 ? -w : w} 0.9 0.1 0.1`; }),
  ...[[1, 3, 2], [2, 3, 4], [5, 6, 7], [6, 8, 7], [1, 2, 5], [2, 6, 5], [3, 7, 4], [4, 7, 8], [1, 5, 3], [3, 5, 7], [2, 4, 6], [4, 8, 6]].map((f) => `f ${f.join(' ')}`),
]);
/** A block 30 mm high with an arm at its top, from which a leg hangs down to 8 mm above the plate: one closed shape, made of boxes in a grid. */
function hook() {
  const x = [0, 20, 32, 36], y = [0, 8, 12, 20], z = [0, 8, 24, 30], v: string[] = [], f: string[] = [], ids = new Map<string, number>();
  const full = (i: number, j: number, k: number): boolean => [i, j, k].every((n) => n >= 0 && n < 3) && (i === 0 || (j === 1 && (k === 2 || (i === 2 && k === 1))));
  const at = (p: readonly number[]): number => { const key = p.join(); if (!ids.has(key)) { v.push(`v ${x[p[0]!]} ${z[p[2]!]} ${-y[p[1]!]!} 0.2 0.4 0.8`); ids.set(key, v.length); } return ids.get(key)!; };
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) for (const a of [0, 1, 2]) for (const s of [0, 1]) {
    const c = [i, j, k], next = c.map((n, b) => (b === a ? n + (s ? 1 : -1) : n)) as [number, number, number];
    if (!full(i, j, k) || full(...next)) continue;
    const u = (a + 1) % 3, w = (a + 2) % 3, q = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([p, r]) => at(c.map((n, b) => n + (b === a ? s : b === u ? p! : b === w ? r! : 0)))), [A, B, C, D] = s ? q : [...q].reverse();
    f.push(`f ${A} ${B} ${C}`, `f ${A} ${C} ${D}`);
  }
  return file('Hook', [...v, ...f]);
}
/** A shirt: round, on its waist, with a hem that reaches 3 mm out at 5 mm up and rises by 0.4 mm on its way, so that it hangs with layers of 0.08 mm too: one that rises by 1 mm is held by the fine layers of the four profiles. Nothing of it starts in the air. */
function shirt() {
  const rings = [[8, 0], [8, 5], [11, 5.4], [11, 15]] as const, n = 48, v = rings.flatMap(([r, h]) => Array.from({ length: n }, (_, i) => `v ${r * Math.cos((2 * Math.PI * i) / n)} ${h} ${-r * Math.sin((2 * Math.PI * i) / n)} 0.8 0.3 0.5`)), f: string[] = [], low = rings.length * n + 1;
  for (let k = 0; k + 1 < rings.length; k++) for (let i = 0; i < n; i++) { const a = k * n + i + 1, b = k * n + ((i + 1) % n) + 1; f.push(`f ${a} ${b} ${a + n}`, `f ${b} ${b + n} ${a + n}`); }
  for (let i = 0; i < n; i++) { const j = (i + 1) % n, k = low - 1 - n; f.push(`f ${low} ${j + 1} ${i + 1}`, `f ${low + 1} ${k + i + 1} ${k + j + 1}`); }
  return file('Shirt', [...v, 'v 0 0 0 0.8 0.3 0.5', 'v 0 15 0 0.8 0.3 0.5', ...f]);
}
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });
const light = (page: Page, is: string) => expect(id(page, 'one-check')).toHaveAttribute('data-light', is, { timeout: 90_000 });
const whole = async (page: Page) => { await settle(page); expect([...await axe(page), ...await reach(page)].map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]); };

test('a leg that begins in the air is said in one line, and one press finds the side on which nothing does', async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto('/');
  await toSplit(page);
  await id(page, 'model-input').setInputFiles(hook());
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 60_000 });
  await toPrint(page);
  await id(page, 'print-printer').selectOption('N2S');
  // Nothing is chosen for support, so the smooth support comes by itself and stands below the leg: nothing begins in the air.
  await light(page, 'good');
  await expect(id(page, 'check-row')).toHaveCount(0);
  // Without it the leg does.
  await id(page, 'own-support-on').first().uncheck();
  await light(page, 'look');
  await expect(id(page, 'check-all')).toHaveText('1 of 8 checks needs a look');
  // One line for what was found; what there is to do about it opens under it.
  await expect(id(page, 'check-line')).toHaveCount(1);
  await expect(id(page, 'check-row')).toHaveCount(0);
  await openCheck(page, 'air');
  await expect(id(page, 'check-row')).toHaveCount(1);
  await expect(id(page, 'check-row')).toContainText('begins in the air, 8 mm up.');
  // All eight, the one that needs a look first, each with its word beside the color.
  await id(page, 'check-open').click();
  const all = id(page, 'check-line');
  await expect(all).toHaveCount(8);
  await expect(all.first()).toHaveAttribute('data-check', 'air');
  await expect(all.first().getByRole('img', { name: 'Needs a look' })).toBeVisible();
  await expect(page.locator('[data-check="cool"]')).toHaveAttribute('data-light', 'later');
  await whole(page);
  await shot(page, 'check-air');
  // The samples that show whether the limits are right on this printer, and what was found with them.
  await id(page, 'check-test').click();
  const [piece] = await Promise.all([page.waitForEvent('download', { timeout: 90_000 }), id(page, 'limits-save').click()]), file = strFromU8(unzipSync(readFileSync((await piece.path())!))['Metadata/model_settings.config']!);
  expect(file).toContain('Sample 10');
  expect(file.match(/subtype="modifier_part"/g)?.length).toBeGreaterThanOrEqual(3);
  await id(page, 'limits-3-came').selectOption('failed');
  await expect(id(page, 'limits-says')).toHaveText('Parts that stand on less than 3.2 mm² are red now, before it was 1.6 mm².');
  await whole(page);
  await shot(page, 'limits-test');
  await id(page, 'limits-done').click();
  await expect(id(page, 'check-fix')).toHaveText('Find a better side');
  await id(page, 'check-fix').click();
  await light(page, 'good');
  await expect(id(page, 'check-all')).toHaveText('7 of 8 checks good so far');
  await expect(id(page, 'check-row')).toHaveCount(0);
  await expect(page.locator('[data-check="air"]')).toHaveAttribute('data-light', 'good');
  await expect(id(page, 'pose-part')).toHaveAttribute('data-light', 'green');
  await shot(page, 'check-good');
  await id(page, 'pose-undo').click();
  await light(page, 'look');
});

test('a hem that hangs out over nothing is said before saving, and not once our support is below it', async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto('/');
  await toSplit(page);
  await id(page, 'model-input').setInputFiles(shirt());
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 60_000 });
  await toPrint(page);
  await id(page, 'print-printer').selectOption('N2S');
  // The smooth support comes by itself and reaches all of it.
  await light(page, 'good');
  await id(page, 'own-support-on').first().uncheck();
  // Without it every one of the eight was good, and the hem came out in loops.
  await light(page, 'look');
  await openCheck(page, 'air');
  await expect(id(page, 'check-row')).toHaveText(/The underside of .+ hangs over nothing, \d+ mm up\. It comes out in loops there\./);
  await whole(page);
  await shot(page, 'check-hem');
  await id(page, 'check-fix').click();
  await light(page, 'good');
});

test('of several files, red is only the one on a tip; each button puts its own thing right', async ({ page }) => {
  test.setTimeout(300_000);
  await page.addInitScript(() => localStorage.setItem('charm-studio:splitter-printer', 'N2S'));
  await page.goto('/');
  await toPrint(page);
  await id(page, 'sheet-open').click();
  await id(page, 'sheet-input').setInputFiles([bar('Tip', 0.4, 12, 40), hook(), bar('Post', 6, 6, 60)]);
  await expect(id(page, 'sheet-file')).toHaveCount(3, { timeout: 60_000 });
  // Each is laid the best way as it comes in.
  await light(page, 'good');
  // Now as they stand in their files.
  for (const name of ['Tip', 'Hook', 'Post']) {
    await id(page, 'sheet-part').filter({ hasText: name }).getByTestId('sheet-name').click();
    await id(page, 'sheet-flat').click();
    await expect(id(page, 'sheet-flat')).not.toBeChecked();
  }
  await light(page, 'stop');
  await expect(id(page, 'check-all')).toHaveText('2 of 8 checks need a look');
  // Two lines and no more, and the button that saves in sight, before anything is opened.
  await expect(id(page, 'check-line')).toHaveCount(2);
  await expect(id(page, 'check-says')).toHaveCount(0);
  await openCheck(page, 'stands');
  await expect(id(page, 'stand-warning')).toContainText('Tip stands on a tip, 40 mm tall. It may fall over.');
  const row = (says: string) => id(page, 'check-row').filter({ hasText: says });
  await expect(row('Post is tall for its foot and may fall over.')).toHaveCount(1);
  await expect(row('Hook'), 'one is open at a time').toHaveCount(0);
  await expect(id(page, 'print-save'), 'the button that saves stays in sight').toBeInViewport();
  await whole(page);
  await shot(page, 'check-sheet');
  await row('Post').getByRole('button', { name: 'Add a joined foot' }).click();
  await expect(row('Post')).toHaveCount(0, { timeout: 90_000 });
  await openCheck(page, 'air');
  await expect(row('A piece of Hook begins in the air, 8 mm up.')).toHaveCount(1);
  await row('Hook').getByRole('button', { name: 'Find a better side' }).click();
  await expect(row('Hook')).toHaveCount(0, { timeout: 90_000 });
  await light(page, 'stop');
  await openCheck(page, 'stands');
  await id(page, 'stand-turn').click();
  await light(page, 'good');
  await expect(id(page, 'check-all')).toHaveText('7 of 8 checks good so far');
});
