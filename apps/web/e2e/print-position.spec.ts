/** "Position for me" at the top of Print (owner, 2026-12-29): one press lays every part, one Undo takes it back, and what a person laid by hand stays until it is asked for too. */
import { readFileSync, writeFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { axe, reach, settle } from './reach';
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
/** A figure in one color: a round skirt that stands on a flat bottom, a neck, and a head with a chin that leans out to the front. Up is Y in the file, and the front looks to +Z. */
function doll(): string {
  const n = 48, levels = [[0, 30, 30, 0], [50, 12, 12, 0], [62, 7, 7, 0], [72, 7, 7, 0], [77, 9, 14, 6], [92, 9, 14, 6], [100, 6, 8, 5]] as const, v = ['v 0 0 0 0.95 0.95 0.95', 'v 0 100 5 0.95 0.95 0.95'], f: string[] = [], at = (k: number, j: number): number => 3 + n * k + (j % n);
  for (const [z, rx, ry, c] of levels) for (let j = 0; j < n; j++) { const a = (2 * Math.PI * j) / n; v.push(`v ${(rx * Math.cos(a)).toFixed(4)} ${z} ${(c - ry * Math.sin(a)).toFixed(4)} 0.95 0.95 0.95`); }
  for (let j = 0; j < n; j++) {
    f.push(`f 1 ${at(0, j + 1)} ${at(0, j)}`, `f 2 ${at(levels.length - 1, j)} ${at(levels.length - 1, j + 1)}`);
    for (let k = 0; k + 1 < levels.length; k++) f.push(`f ${at(k, j)} ${at(k, j + 1)} ${at(k + 1, j + 1)}`, `f ${at(k, j)} ${at(k + 1, j + 1)} ${at(k + 1, j)}`);
  }
  return [...v, ...f].join('\n');
}
/** What the file says of its parts. `keep`: the file itself is kept under that name, to be sliced, only when pictures are asked for. */
async function parts(page: Page, keep?: string): Promise<string> {
  await expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 });
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 90_000 }), id(page, 'print-save').click()]), bytes = readFileSync((await d.path())!);
  if (SHOTS && keep) writeFileSync(`${SHOTS}/${keep}.3mf`, bytes);
  return strFromU8(unzipSync(bytes)['Metadata/model_settings.config']!);
}
test('a whole figure whose chin hangs is offered a tilt with a wide foot under it, and one press stands it up again', async ({ page }) => {
  test.setTimeout(400_000);
  await page.goto('/');
  await toSplit(page);
  await id(page, 'model-input').setInputFiles({ name: 'doll.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(doll()) });
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 60_000 });
  await id(page, 'model-height').fill('100');
  await id(page, 'model-height').press('Enter');
  await expect(id(page, 'model-busy')).toHaveCount(0);
  await toPrint(page);
  await id(page, 'print-printer').selectOption('N2S');
  await laid(page);
  await press(page, 'pose-all');
  // Never by itself: it stands upright, and the tilt is a button.
  const tilt = id(page, 'pose-tilt'), line = id(page, 'pose-part');
  await expect(tilt).toHaveText(/^Tilt back \d+°$/);
  await expect(line).toContainText('Upright');
  await expect(id(page, 'pose-tilt-words')).toContainText(/^Tilted back \d+°, (almost nothing|about \d+ % as much) hangs.* It then stands on a wide foot\./);
  await tilt.click();
  await laid(page);
  await expect(line).toHaveAttribute('data-stands', 'tilted');
  await expect(line).toContainText('Not proven by a print.');
  await expect(tilt).toHaveCount(0);
  await shot(page, 'pose-tilted');
  await settle(page);
  expect((await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
  const file = await parts(page);
  expect(file).toMatch(/value="[^"]+, foot"/);
  expect(file).toContain('key="brim_type" value="no_brim"');
  await id(page, 'pose-upright').click();
  await laid(page);
  await expect(tilt).toBeVisible();
  await expect(line).toContainText('Upright');
  expect(await parts(page)).not.toMatch(/value="[^"]+, foot"/);
});
/** A shallow bowl in one color, made up: 87 mm across, 15 deep, its wall 2 mm, lying with its rim down like a dome, so that its whole inside hangs. Up is Y in the file. `onEdge`: standing on its rim in the file.
 * `knob`: a round knob 6 mm across hangs 8 mm down from the middle of its inside, so that lying it begins in the air.
 */
function bowl(onEdge = false, knob = false): string {
  const R = 43.5, deep = 15, thick = 2, round = 96, rings = 24, profile: [number, number][] = [], v: string[] = [], f: string[] = [];
  for (let j = 0; j <= rings; j++) { const r = (R * j) / rings; profile.push([r, deep * (1 - (r / R) ** 2)]); }
  for (let j = rings; j >= 0; j--) { const r = (R * j) / rings; if (!knob || r > 3) profile.push([r, deep * (1 - (r / R) ** 2) - thick]); }
  if (knob) profile.push([3, deep * (1 - (3 / R) ** 2) - thick], [3, deep - thick - 8], [0, deep - thick - 8]);
  const m = profile.length, at = (i: number, j: number): number => 1 + (i % round) * m + j;
  for (let i = 0; i < round; i++) { const w = (2 * Math.PI * i) / round; for (const [r, y] of profile) { const p = [r * Math.cos(w), y, r * Math.sin(w)]; v.push(`v ${(onEdge ? [p[0]!, R - p[2]!, p[1]!] : p).map((q) => q.toFixed(4)).join(' ')} 0.95 0.95 0.95`); } }
  // Not the two pieces of the outline that lie on the axis; its skin looks outward.
  for (let i = 0; i < round; i++) for (let j = 0; j + 1 < m; j++) {
    if (profile[j]![0] || profile[j + 1]![0]) f.push(`f ${at(i, j)} ${at(i + 1, j + 1)} ${at(i, j + 1)}`);
    if (profile[j]![0]) f.push(`f ${at(i, j)} ${at(i + 1, j)} ${at(i + 1, j + 1)}`);
  }
  return [...v, ...f].join('\n');
}
test('a thin bowl is stood on its edge and gets thin fins that hold it by itself; laid back it has none', async ({ page }) => {
  test.setTimeout(400_000);
  await page.goto('/');
  await toSplit(page);
  await id(page, 'model-input').setInputFiles({ name: 'bowl.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(bowl()) });
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 60_000 });
  await id(page, 'model-height').fill('17');
  await id(page, 'model-height').press('Enter');
  await expect(id(page, 'model-busy')).toHaveCount(0);
  await toPrint(page);
  await id(page, 'print-printer').selectOption('N2S');
  await laid(page);
  expect(await parts(page)).not.toContain(', fin 1"');
  await shot(page, 'bowl-lying');
  await press(page, 'pose-all');
  const line = id(page, 'pose-part');
  // On its edge, which is tall on little: only with the fins is that the better side, so they come with it.
  await expect(line).toHaveAttribute('data-stands', 'fins');
  await expect(line).toContainText('On fins', { timeout: 90_000 });
  await expect(line).toContainText('Not proven by a print.');
  await expect(id(page, 'pose-fins')).toHaveCount(0);
  await shot(page, 'bowl-on-fins');
  // The checks of the page agree: it stands and holds, on its fins.
  await id(page, 'check-open').click();
  const lights = await id(page, 'check-line').evaluateAll((all) => all.map((li) => `${li.getAttribute('data-check')}: ${li.getAttribute('data-light')}: ${(li.textContent ?? '').trim().slice(0, 160)}`));
  if (SHOTS) writeFileSync(`${SHOTS}/bowl-checks.txt`, lights.join('\n'));
  for (const check of ['stands', 'held']) await expect(page.locator(`[data-check="${check}"]`)).toHaveAttribute('data-light', 'good');
  await shot(page, 'bowl-checks');
  await id(page, 'check-open').click();
  await settle(page);
  expect((await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
  const file = await parts(page, 'bowl-on-fins');
  expect(file).toMatch(/value="[^"]+, fin 1"/);
  expect(file).toMatch(/value="[^"]+, fin 2"/);
  expect(file).toContain('key="brim_type" value="no_brim"');
  expect(file).not.toContain('fin_hold');
  // One Undo lays it back; the choice stays "When it needs them", and lying it needs none.
  await id(page, 'pose-undo').click();
  await laid(page);
  expect(await parts(page)).not.toContain(', fin 1"');
});
test('a thin bowl that comes standing on its edge is offered fins where it is said to fall over', async ({ page }) => {
  test.setTimeout(400_000);
  await page.goto('/');
  await toSplit(page);
  await id(page, 'model-input').setInputFiles({ name: 'bowl.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(bowl(true)) });
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 60_000 });
  await id(page, 'model-height').fill('87');
  await id(page, 'model-height').press('Enter');
  await expect(id(page, 'model-busy')).toHaveCount(0);
  await toPrint(page);
  await id(page, 'print-printer').selectOption('N2S');
  await laid(page);
  // As it came it stands on its edge with nothing to hold it. Where that is said, fins are offered first: turning it would lay it down, with its whole inside over nothing.
  await expect(id(page, 'check-all')).toHaveText('1 of 8 checks needs a look', { timeout: 90_000 });
  await id(page, 'check-more').click();
  const fins = id(page, 'stand-fins');
  await expect(fins).toHaveText('Add fins');
  await expect(id(page, 'stand-turn')).toBeVisible();
  await shot(page, 'bowl-edge-before');
  await fins.click();
  await laid(page);
  await expect(id(page, 'check-all')).not.toHaveText('1 of 8 checks needs a look', { timeout: 90_000 });
  await expect(fins).toHaveCount(0);
  await shot(page, 'bowl-edge-after');
  const file = await parts(page);
  expect(file).toMatch(/value="[^"]+, fin 1"/);
  expect(file).toMatch(/value="[^"]+, fin 2"/);
  expect(file).toContain('key="brim_type" value="no_brim"');
});
test('a tall column is offered fins, and they stand at two corners of it in the place of a brim', async ({ page }) => {
  test.setTimeout(400_000);
  await page.goto('/');
  await toSplit(page);
  const at = [[-3, 0, -3], [3, 0, -3], [3, 0, 3], [-3, 0, 3], [-3, 71, -3], [3, 71, -3], [3, 71, 3], [-3, 71, 3]], faces = [[1, 2, 3, 4], [8, 7, 6, 5], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 8, 4], [4, 8, 5, 1]];
  await id(page, 'model-input').setInputFiles({ name: 'column.obj', mimeType: 'application/octet-stream', buffer: Buffer.from([...at.map((q) => `v ${q.join(' ')}`), ...faces.map((f) => `f ${f.join(' ')}`)].join('\n')) });
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 60_000 });
  await id(page, 'model-height').fill('71');
  await id(page, 'model-height').press('Enter');
  await expect(id(page, 'model-busy')).toHaveCount(0);
  await toPrint(page);
  await id(page, 'print-printer').selectOption('N2S');
  await laid(page);
  await id(page, 'check-more').click({ timeout: 90_000 });
  // A brim and a joined foot would do as well: both are offered where it is said that it may come off the plate.
  const fins = id(page, 'hold-fins');
  await expect(id(page, 'hold-fix')).toBeVisible();
  await expect(fins).toHaveText('Add fins');
  await shot(page, 'column-before');
  await fins.click();
  await laid(page);
  await expect(fins).toHaveCount(0);
  for (const gone of ['stand-warning', 'hold-warning']) await expect(id(page, gone)).toHaveCount(0);
  await expect(id(page, 'hold-fine')).toContainText('held by thin fins');
  await shot(page, 'column-after');
  // Taken away again, they are offered again.
  await id(page, 'hold-remove').click();
  await laid(page);
  await expect(fins).toBeVisible({ timeout: 90_000 });
  await fins.click();
  await laid(page);
  await expect(id(page, 'hold-fine')).toContainText('held by thin fins', { timeout: 90_000 });
  const file = await parts(page);
  expect(file).toMatch(/value="[^"]+, fin 2"/);
  expect(file).not.toMatch(/value="[^"]+, fin 3"/);
  expect(file).toContain('key="brim_type" value="no_brim"');
});
test('"Find a better side" stands a thin bowl on its edge and gives it its fins by itself', async ({ page }) => {
  test.setTimeout(400_000);
  await page.goto('/');
  await toSplit(page);
  await id(page, 'model-input').setInputFiles({ name: 'bowl.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(bowl(false, true)) });
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 60_000 });
  await id(page, 'model-height').fill('17');
  await id(page, 'model-height').press('Enter');
  await expect(id(page, 'model-busy')).toHaveCount(0);
  await toPrint(page);
  await id(page, 'print-printer').selectOption('N2S');
  await laid(page);
  // Lying, the app holds its inside with smooth support of its own. Without that, the knob inside it begins in the air: a check says so and offers to find a better side.
  const fix = id(page, 'check-fix').filter({ hasText: 'Find a better side' });
  await id(page, 'own-support-row').getByRole('checkbox').uncheck();
  await laid(page);
  await expect(id(page, 'check-all')).toHaveText(/needs? a look/, { timeout: 90_000 });
  if (SHOTS) writeFileSync(`${SHOTS}/bowl-knob-before.txt`, await id(page, 'check-list').innerText());
  if (!(await fix.count())) await id(page, 'check-more').first().click();
  await expect(fix).toBeVisible();
  await shot(page, 'bowl-knob-before');
  await fix.click();
  await expect(id(page, 'pose-said')).toBeVisible({ timeout: 120_000 });
  await laid(page);
  // On its edge nothing of it begins in the air, and the fins it is laid for come with it.
  const line = id(page, 'pose-part');
  await expect(line).toHaveAttribute('data-stands', 'fins');
  await expect(line).toContainText('On fins', { timeout: 90_000 });
  await expect(fix).toHaveCount(0);
  await shot(page, 'bowl-knob-after');
  const file = await parts(page, 'bowl-knob-on-fins');
  expect(file).toMatch(/value="[^"]+, fin 1"/);
  expect(file).toMatch(/value="[^"]+, fin 2"/);
});
/** A cone on its tip, in one color: 40 mm tall, and flat on top. */
function cone(): string {
  const n = 64, v = ['v 0 40 0 0.9 0.1 0.1', 'v 0 0 0 0.9 0.1 0.1'], f: string[] = [];
  for (let j = 0; j < n; j++) {
    const a = (2 * Math.PI * j) / n, k = 3 + ((j + 1) % n);
    v.push(`v ${(16 * Math.cos(a)).toFixed(4)} 40 ${(-16 * Math.sin(a)).toFixed(4)} 0.9 0.1 0.1`);
    f.push(`f 1 ${3 + j} ${k}`, `f 2 ${k} ${3 + j}`);
  }
  return [...v, ...f].join('\n');
}
test('a part on its tip holds the save back, and the way out stands right there; the model is found again in My designs and on the empty Print page', async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto('/');
  await toSplit(page);
  await id(page, 'model-input').setInputFiles({ name: 'cone.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(cone()) });
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 60_000 });
  await expect(id(page, 'model-kept')).toBeVisible({ timeout: 60_000 });
  await toPrint(page);
  await id(page, 'print-printer').selectOption('N2S');
  await laid(page);
  const got: string[] = [];
  page.on('download', (d) => got.push(d.suggestedFilename()));
  await expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 });
  await id(page, 'print-save').click();
  await expect(id(page, 'save-held')).toContainText('stands on a tip');
  expect(got).toEqual([]);
  await settle(page);
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
  expect((await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);
  // Nothing turns a part while support is painted on it.
  await id(page, 'split-paint').selectOption({ index: 1 });
  await expect(id(page, 'support-stage')).toBeVisible();
  await expect(id(page, 'save-lay')).toHaveCount(0);
  await id(page, 'support-cancel').click();
  await expect(id(page, 'support-stage')).toHaveCount(0);
  await id(page, 'save-lay').click();
  await expect(id(page, 'pose-said')).toContainText('Turned.', { timeout: 120_000 });
  await laid(page);
  await expect(id(page, 'save-held')).toHaveCount(0);
  await expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 });
  await id(page, 'print-save').click();
  await expect.poll(() => got.length, { timeout: 90_000 }).toBe(1);

  // Closed: it is in the list on the empty page of Print, and opens there.
  await id(page, 'model-close').click();
  await id(page, 'tile-print').click();
  await expect(id(page, 'print-start')).toBeVisible();
  await id(page, 'print-start').getByTestId('kept-model').click();
  await expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 });
  // The same while it is open already, beside a new design.
  await page.getByRole('button', { name: 'New design' }).click();
  await id(page, 'tile-print').click();
  await id(page, 'print-start').getByTestId('kept-model').click();
  await expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 });
  await expect(id(page, 'tile-print')).toHaveAttribute('aria-selected', 'true');
  // And in My designs, which does not say that there is nothing.
  await id(page, 'model-close').click();
  await page.getByRole('button', { name: 'My designs' }).first().click();
  const designs = id(page, 'designs-page');
  await expect(designs.getByTestId('kept-model')).toHaveCount(1);
  await expect(id(page, 'designs-none')).toHaveCount(0);
  await designs.getByTestId('kept-model').click();
  await expect(designs).toHaveCount(0);
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 60_000 });
  // The last one deleted there: it says at once that there is nothing.
  await id(page, 'model-close').click();
  await page.getByRole('button', { name: 'My designs' }).first().click();
  page.once('dialog', (d) => void d.accept());
  await designs.getByRole('button', { name: 'Delete cone' }).click();
  await expect(id(page, 'designs-none')).toBeVisible();
});
