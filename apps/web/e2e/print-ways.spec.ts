/** "How should the parts lie?" on the Print page (W-65, slice 6): one choice for all parts of a split, one part by hand, one step to undo, and kept with the split. */
import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { axe, reach, settle } from './reach';
test.use({ actionTimeout: 30_000 });
const id = (page: Page, name: string): Locator => page.getByTestId(name);
const SHOTS = process.env.PRINT_SHOTS;
/** A picture with its label in it. */
async function shot(page: Page, name: string, label: string) {
  if (!SHOTS) return;
  await page.waitForTimeout(500);
  const png = (await page.screenshot()).toString('base64'), p = await page.context().newPage(), size = page.viewportSize()!;
  await p.setViewportSize({ width: size.width, height: size.height + 44 });
  await p.setContent(`<body style="margin:0;background:#fff"><p style="margin:0;height:44px;font:600 20px/44px sans-serif;padding-left:12px;color:#111">${label}</p><img src="data:image/png;base64,${png}" style="display:block"></body>`);
  await p.screenshot({ path: `${SHOTS}/${name}.png` });
  await p.close();
}
async function file(page: Page, button: string): Promise<{ name: string; bytes: Buffer }> {
  await expect(id(page, button)).toBeEnabled({ timeout: 90_000 });
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 90_000 }), id(page, button).click()]);
  return { name: d.suggestedFilename(), bytes: readFileSync((await d.path())!) };
}
/** Without the hour in which the archive was written, which is all that two savings of the same differ in. */
function timeless(bytes: Buffer): Buffer {
  const b = Buffer.from(bytes), end = b.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
  let at = b.readUInt32LE(end + 16);
  for (let n = b.readUInt16LE(end + 10); n > 0; n--) {
    expect(b.readUInt32LE(at)).toBe(0x02014b50);
    b.fill(0, at + 12, at + 16);
    const local = b.readUInt32LE(at + 42);
    b.fill(0, local + 10, local + 14);
    at += 46 + b.readUInt16LE(at + 28) + b.readUInt16LE(at + 30) + b.readUInt16LE(at + 32);
  }
  return b;
}
function same(a: { name: string; bytes: Buffer }, b: { name: string; bytes: Buffer }) {
  expect(b.name).toBe(a.name);
  expect(a.bytes.length).toBeGreaterThan(1000);
  expect(timeless(b.bytes).equals(timeless(a.bytes)), `${a.name}: ${a.bytes.length} and ${b.bytes.length} bytes`).toBe(true);
}
/** Nothing covered, cut off or out of reach, in both themes. */
async function whole(page: Page, what: string) {
  await settle(page);
  expect((await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`), what).toEqual([]);
}
/** A round body with a red and a green ball in it, 40 mm tall. */
function balls(): string {
  const v: { at: string; colour: string }[] = [], out: string[] = [], f: string[] = [], n = 60, bumps = [{ at: [0, 0, 1], colour: '0.9 0.1 0.1' }, { at: [1, 0, 0], colour: '0.1 0.7 0.2' }];
  const far = (d: number[]) => bumps.reduce((r, b) => {
    const to = d.reduce((s, x, k) => s + x * b.at[k]!, 0), inside = 45 * 45 * (to * to - 1) + 400, l = inside > 0 && to > 0 ? 45 * to + Math.sqrt(inside) : 0;
    return l > r.l ? { l, colour: b.colour } : r;
  }, { l: 50, colour: '0.2 0.3 0.8' });
  for (let i = 0; i <= n; i++) for (let j = 0; j < 2 * n; j++) {
    const a = (Math.PI * i) / n, b = (Math.PI * j) / n, d = [Math.sin(a) * Math.cos(b), Math.sin(a) * Math.sin(b), Math.cos(a)], r = far(d);
    v.push({ at: `v ${d[0]! * r.l} ${d[2]! * r.l} ${-d[1]! * r.l}`, colour: r.colour });
  }
  // Every triangle has one colour, so that there are no mixed ones between them.
  const face = (a: number, b: number, c: number) => { const o = out.length; for (const k of [a, b, c]) out.push(`${v[k - 1]!.at} ${v[a - 1]!.colour}`); f.push(`f ${o + 1} ${o + 2} ${o + 3}`); };
  for (let i = 0; i < n; i++) for (let j = 0; j < 2 * n; j++) {
    const at = (a: number, b: number) => (a === 0 ? 1 : a === n ? n * 2 * n + 1 : a * 2 * n + (b % (2 * n)) + 1);
    if (i > 0) face(at(i, j), at(i + 1, j), at(i, j + 1));
    if (i < n - 1) face(at(i, j + 1), at(i + 1, j), at(i + 1, j + 1));
  }
  return [...out, ...f].join('\n');
}
async function split(page: Page) {
  await id(page, 'tab-splitter').click();
  await id(page, 'model-input').setInputFiles({ name: 'balls.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(balls()) });
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 60_000 });
  await id(page, 'model-height').fill('40');
  await id(page, 'model-height').press('Enter');
  await expect(id(page, 'model-busy')).toHaveCount(0);
  await id(page, 'model-cut-flat').click();
  await id(page, 'model-cut-go').click();
  await expect(id(page, 'model-part')).toHaveCount(2);
}
const laid = (page: Page) => expect(id(page, 'print-stage-note')).toBeHidden({ timeout: 90_000 });
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });
const way = (page: Page, of: 'looks' | 'simple' | 'strong') => id(page, `print-way-${of}`);
const chosen = (page: Page) => page.getByTestId('print-way').locator('[aria-checked=true]');
const known = (page: Page) => expect(id(page, 'print-ways-note')).toContainText('not tested in print', { timeout: 200_000 });
const toPrint = async (page: Page) => { await id(page, 'tab-print').click(); await id(page, 'print-printer').selectOption('N2S'); await laid(page); };

test('nothing changes before a choice; then all parts, one by hand, undo, keep and reopen', async ({ page }) => {
  test.setTimeout(600_000);
  await page.goto('/');
  await split(page);
  await toPrint(page);
  const before = await file(page, 'print-save');
  await known(page);
  await expect(chosen(page)).toHaveCount(0);
  await expect(id(page, 'print-ways-note')).toContainText('None is chosen');
  for (const of of ['looks', 'simple', 'strong'] as const) await expect(way(page, of)).toContainText(/of support.*Tallest part: about \d+ mm\./);
  await expect(way(page, 'strong')).not.toContainText(/\bkg\b|newton/i);
  await laid(page);
  same(await file(page, 'print-save'), before);

  await way(page, 'looks').click();
  await expect(chosen(page)).toHaveAttribute('data-testid', 'print-way-looks');
  await laid(page);
  const looks = await file(page, 'print-save');
  expect(timeless(looks.bytes).equals(timeless(before.bytes))).toBe(false);
  // One step back is as it was, to the byte.
  await page.getByRole('button', { name: /^Undo/ }).first().click();
  await expect(chosen(page)).toHaveCount(0);
  await laid(page);
  same(await file(page, 'print-save'), before);
  await page.getByRole('button', { name: /^Redo/ }).first().click();
  await expect(chosen(page)).toHaveAttribute('data-testid', 'print-way-looks');

  // One part by hand is left alone by the choice for all.
  await id(page, 'print-by-hand').locator('summary').click();
  const row = id(page, 'print-part-way').first(), pick = row.getByTestId('print-part-way-choice');
  await expect(pick).toHaveValue('all');
  await pick.selectOption('simple');
  await expect(row).toContainText('Chosen by hand');
  await expect(id(page, 'print-by-hand').locator('summary')).toContainText('1 chosen by hand');
  await way(page, 'strong').click();
  await expect(pick).toHaveValue('simple');
  await way(page, 'looks').click();
  await laid(page);
  const mixed = await file(page, 'print-save');
  expect(timeless(mixed.bytes).equals(timeless(looks.bytes))).toBe(false);

  // Kept with the split, and the same file after it was opened again.
  await page.waitForTimeout(3000);
  await page.reload();
  await id(page, 'tab-splitter').click();
  await id(page, 'kept-model').first().click();
  await expect(id(page, 'model-part')).toHaveCount(2, { timeout: 90_000 });
  await toPrint(page);
  await expect(chosen(page)).toHaveAttribute('data-testid', 'print-way-looks');
  await expect(id(page, 'print-by-hand').locator('summary')).toContainText('1 chosen by hand');
  same(await file(page, 'print-save'), mixed);
  await id(page, 'print-by-hand').locator('summary').click();
  await id(page, 'print-part-back').click();
  await expect(id(page, 'print-part-back')).toHaveCount(0);
  await laid(page);
  same(await file(page, 'print-save'), looks);
});

for (const theme of ['light', 'dark'] as const) test(`with the keyboard, in a small window and with wide letters, ${theme}`, async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width: 1024, height: 640 });
  await page.addInitScript((t) => localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })), theme);
  await page.goto('/');
  await split(page);
  await toPrint(page);
  await known(page);
  // The first can be reached though none is chosen, and the arrows go on from there.
  await way(page, 'looks').focus();
  await page.keyboard.press('Enter');
  await expect(chosen(page)).toHaveAttribute('data-testid', 'print-way-looks');
  await page.keyboard.press('ArrowDown');
  await expect(way(page, 'simple')).toBeFocused();
  await expect(way(page, 'simple')).toHaveAttribute('aria-checked', 'true');
  await id(page, 'print-by-hand').locator('summary').focus();
  await page.keyboard.press('Enter');
  await id(page, 'print-part-way-choice').first().selectOption('strong');
  await expect(id(page, 'print-part-back')).toBeVisible();
  await laid(page);
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
  await whole(page, '1024 x 640');
  await shot(page, `ways-${theme}`, `Print tab: how the parts lie (1024 x 640, ${theme})`);
  await page.addStyleTag({ content: '* { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' });
  await whole(page, '1024 x 640, Verdana');
  await shot(page, `ways-verdana-${theme}`, `Print tab: how the parts lie (1024 x 640, Verdana, ${theme})`);
});

test('a cookie set is not asked how its parts lie: the standard says it', async ({ page }) => {
  await page.goto('/');
  await expect(id(page, 'kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
  await page.evaluate(async () => {
    const { docStore, commands, kernel } = (window as unknown as { __charmStudio: { docStore: unknown; commands: Record<string, (...a: unknown[]) => unknown>; kernel: { whenIdle: () => Promise<boolean> } } }).__charmStudio;
    const r = (a: number, b: number, c: number, d: number) => ({ outer: [[a, b], [c, b], [c, d], [a, d]], holes: [] });
    commands.addCookieSet!(docStore, { name: 'Cross', artwork: { detail: [r(-1, -15, 1, 15), r(-12, -1, 12, 1)], silhouette: [r(-20, -25, 20, 25)], source: null } });
    await kernel.whenIdle();
  });
  await id(page, 'tab-print').click();
  await expect(id(page, 'print-tab')).toBeVisible();
  await expect(id(page, 'print-quality')).toBeVisible();
  await expect(id(page, 'print-ways')).toHaveCount(0);
});
