/** "How should the parts lie?" on the Print page (W-65, slice 6): one choice for all parts of a split, one part by hand, one step to undo, and kept with the split. */
import { readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { axe, reach, settle } from './reach';
import { openCheck } from './checks';
import { side } from './side';
import { reloadForLibrary, toSplit, toPrint } from './places';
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
/** Where the first press only says what cannot stand. */
async function twice(page: Page) {
  await expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 });
  await id(page, 'print-save').click();
  await expect(id(page, 'save-risky')).toBeVisible();
  return file(page, 'print-save');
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
/** A flat pebble, 22 mm tall: cut through the middle it gives two low domes, which look better tilted or with a brace than flat. Red above and blue below. */
function pebble(): string {
  const n = 48, v = Array.from({ length: (n + 1) * 2 * n }, (_, i) => { const a = (Math.PI * Math.floor(i / (2 * n))) / n, b = (Math.PI * (i % (2 * n))) / n; return `v ${26 * Math.sin(a) * Math.cos(b)} ${11 * Math.cos(a)} ${-26 * Math.sin(a) * Math.sin(b)}`; }), out: string[] = [], f: string[] = [];
  // The ring at a pole is one point.
  const at = (a: number, b: number) => (a === 0 ? 1 : a === n ? n * 2 * n + 1 : a * 2 * n + (b % (2 * n)) + 1);
  // Every triangle has one colour, so that there are no mixed ones between them.
  const face = (i: number, ...of: number[]) => { const o = out.length; for (const k of of) out.push(`${v[k - 1]!} ${i < n / 2 ? '0.9 0.1 0.1' : '0.2 0.3 0.8'}`); f.push(`f ${o + 1} ${o + 2} ${o + 3}`); };
  for (let i = 0; i < n; i++) for (let j = 0; j < 2 * n; j++) {
    if (i > 0) face(i, at(i, j), at(i + 1, j), at(i, j + 1));
    if (i < n - 1) face(i, at(i, j + 1), at(i + 1, j), at(i + 1, j + 1));
  }
  return [...out, ...f].join('\n');
}
async function split(page: Page, shape = pebble(), tallMm = 22) {
  await toSplit(page);
  await id(page, 'model-input').setInputFiles({ name: 'pebble.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(shape) });
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 60_000 });
  await id(page, 'model-height').fill(String(tallMm));
  await id(page, 'model-height').press('Enter');
  await expect(id(page, 'model-busy')).toHaveCount(0);
  await side(page, 'cut', 'model-cut');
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
const COST = / g support(, .*)?, \d+ mm high$/;
const known = (page: Page) => expect(id(page, 'print-ways-note')).toHaveText(COST, { timeout: 200_000 });
/** The explanations, behind the question mark. */
const help = async (page: Page): Promise<string> => { await id(page, 'print-ways-help').click(); const text = await id(page, 'help-text').innerText(); await page.keyboard.press('Escape'); await expect(id(page, 'help-text')).toHaveCount(0); return text; };
const printing = async (page: Page) => { await toPrint(page); await id(page, 'print-printer').selectOption('N2S'); await laid(page); };

test('nothing changes before a choice; then all parts, one by hand, undo, keep and reopen', async ({ page }) => {
  test.setTimeout(600_000);
  await page.goto('/');
  await split(page);
  await printing(page);
  const before = await file(page, 'print-save');
  await known(page);
  await expect(chosen(page)).toHaveCount(0);
  // Three names in one row, the cost of the chosen one in one line, and the rest behind "?".
  const rows = await Promise.all((['looks', 'simple', 'strong'] as const).map(async (of) => (await way(page, of).boundingBox())!.y));
  expect(new Set(rows).size).toBe(1);
  expect((await id(page, 'print-ways-note').boundingBox())!.height, 'one line').toBeLessThan(30);
  const text = await help(page);
  for (const name of ['Best looking', 'Simple', 'Strong']) expect(text).toMatch(new RegExp(`${name}: .* g support.* mm high\\.`));
  expect(text).toContain('Nothing was tested in print yet');
  expect(text).not.toMatch(/\bkg\b|newton/i);
  await laid(page);
  same(await file(page, 'print-save'), before);

  await way(page, 'looks').click();
  await expect(chosen(page)).toHaveAttribute('data-testid', 'print-way-looks');
  await laid(page);
  await known(page);
  await expect(id(page, 'print-ways-falls')).toHaveCount(0);
  // Nothing of ours is under a part until it is asked for, and then it says how that went in print.
  await expect(id(page, 'print-support')).toHaveValue('none');
  await expect(id(page, 'print-own')).toHaveCount(0);
  await id(page, 'print-support').selectOption('own');
  await laid(page);
  await expect(id(page, 'print-own')).toContainText('In prints so far it was hard to take off and left rough skin.');
  const looks = await file(page, 'print-save');
  expect(timeless(looks.bytes).equals(timeless(before.bytes))).toBe(false);
  // Two steps back is as it was, to the byte.
  await page.getByRole('button', { name: /^Undo/ }).first().click();
  await expect(id(page, 'print-support')).toHaveValue('none');
  await page.getByRole('button', { name: /^Undo/ }).first().click();
  await expect(chosen(page)).toHaveCount(0);
  await laid(page);
  same(await file(page, 'print-save'), before);
  await page.getByRole('button', { name: /^Redo/ }).first().click();
  await page.getByRole('button', { name: /^Redo/ }).first().click();
  await expect(id(page, 'print-support')).toHaveValue('own');
  await expect(chosen(page)).toHaveAttribute('data-testid', 'print-way-looks');

  // One part by hand is left alone by the choice for all.
  // One thing is folded and no other: what to look at before printing. This choice is in sight.
  await expect(page.locator('.print-choices details > summary > span')).toHaveText(['Before you print']);
  await expect(page.locator('.print-choices details').getByTestId('set-part-choice')).toHaveCount(0);
  await id(page, 'set-part-choice').selectOption({ index: 1 });
  const row = id(page, 'print-part-way'), pick = row.getByTestId('print-part-way-choice');
  await expect(pick).toHaveValue('all');
  await pick.selectOption('simple');
  await expect(row.getByTestId('print-part-back')).toBeVisible();
  await expect(id(page, 'print-by-hand')).toContainText('Part 1 lies as chosen under “For one part only”.');
  await way(page, 'strong').click();
  await expect(pick).toHaveValue('simple');
  await way(page, 'looks').click();
  await laid(page);
  const mixed = await file(page, 'print-save');
  expect(timeless(mixed.bytes).equals(timeless(looks.bytes))).toBe(false);

  // Kept with the split, and the same file after it was opened again.
  await page.waitForTimeout(3000);
  await reloadForLibrary(page);
  await toSplit(page);
  await id(page, 'kept-model').first().click();
  await expect(id(page, 'model-part')).toHaveCount(2, { timeout: 90_000 });
  // The printer is remembered.
  await toPrint(page);
  await laid(page);
  await expect(chosen(page)).toHaveAttribute('data-testid', 'print-way-looks');
  await expect(id(page, 'print-by-hand')).toContainText('Part 1 lies as chosen under “For one part only”.');
  same(await file(page, 'print-save'), mixed);
  await id(page, 'set-part-choice').selectOption({ index: 1 });
  await id(page, 'print-part-back').click();
  await expect(id(page, 'print-part-back')).toHaveCount(0);
  await laid(page);
  same(await file(page, 'print-save'), looks);

  // Another support for all is one step, and one Undo gives the same file as before: what the row says is what is in it.
  for (const other of ['none', 'studio']) {
    await id(page, 'print-support').selectOption(other);
    await expect(id(page, 'print-support')).toHaveValue(other);
    await page.getByRole('button', { name: /^Undo/ }).first().click();
    await expect(id(page, 'print-support')).toHaveValue('own');
    await laid(page);
    same(await file(page, 'print-save'), looks);
  }
});

test('our own support that only touches keeps its own outline beside its part, and only when it is asked for', async ({ page }) => {
  test.setTimeout(400_000);
  const objects = (bytes: Buffer) => strFromU8(unzipSync(new Uint8Array(bytes))['Metadata/model_settings.config']!).split('<object ').slice(1).map((o) => ({ parts: o.split('<part ').slice(1).map((p) => /key="name" value="([^"]+)"/.exec(p)![1]!), support: /key="enable_support" value="([^"]+)"/.exec(o.split('<part ')[0]!)?.[1] }));
  await page.goto('/');
  await split(page);
  await printing(page);
  // Nothing of ours is there to hold by anything.
  await expect(id(page, 'print-touch')).toHaveCount(0);
  await known(page);
  await way(page, 'looks').click();
  await laid(page);
  await expect(id(page, 'print-touch')).toHaveCount(0);
  await id(page, 'print-support').selectOption('own');
  await laid(page);
  // By itself it only touches; necks that are one with the part come only when they are chosen.
  await expect(id(page, 'print-touch')).toHaveValue('touch');
  await id(page, 'print-touch').selectOption('necks');
  const necks = await file(page, 'print-save');
  expect(objects(necks.bytes).flatMap((o) => o.parts)).not.toContain('Part 1, support');
  await id(page, 'print-touch').selectOption('touch');
  await expect(id(page, 'print-touch-note')).toContainText('not yet proven by a print');
  await whole(page, 'touching only');
  await id(page, 'print-touch-note').scrollIntoViewIfNeeded();
  await shot(page, 'touch', 'Print tab: our own support only touches the parts (a try-out)');
  // All of one colour is one object that is printed at once, so the support is in the object of its part, as a volume of its own.
  const touch = objects((await file(page, 'print-save')).bytes).filter((o) => o.parts.includes('Part 1'));
  expect(touch).toHaveLength(1);
  expect(touch[0]!.parts).toContain('Part 1, support');
  expect(touch[0]!.support).toBe('0');
  await id(page, 'print-touch').selectOption('necks');
  same(await file(page, 'print-save'), necks);
});

for (const theme of ['light', 'dark'] as const) test(`with the keyboard, in a small window and with wide letters, ${theme}`, async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width: 1024, height: 640 });
  await page.addInitScript((t) => localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })), theme);
  await page.goto('/');
  await split(page);
  await printing(page);
  await known(page);
  // The first can be reached though none is chosen, and the arrows go on from there.
  await way(page, 'looks').focus();
  await page.keyboard.press('Enter');
  await expect(chosen(page)).toHaveAttribute('data-testid', 'print-way-looks');
  await page.keyboard.press('ArrowRight');
  await expect(way(page, 'simple')).toBeFocused();
  await expect(way(page, 'simple')).toHaveAttribute('aria-checked', 'true');
  await id(page, 'print-ways-help').focus();
  await page.keyboard.press('Enter');
  await expect(id(page, 'help-text')).toContainText('Best looking');
  await shot(page, `ways-help-${theme}`, `Print tab: what the three ways are, behind the question mark (1024 x 640, ${theme})`);
  await page.keyboard.press('Escape');
  await id(page, 'set-part-choice').selectOption({ index: 1 });
  await id(page, 'print-part-way-choice').selectOption('strong');
  await expect(id(page, 'print-part-back')).toBeVisible();
  await laid(page);
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
  await whole(page, '1024 x 640');
  await shot(page, `ways-${theme}`, `Print tab: how the parts lie (1024 x 640, ${theme})`);
  await page.addStyleTag({ content: '* { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' });
  await whole(page, '1024 x 640, Verdana');
  await shot(page, `ways-verdana-${theme}`, `Print tab: how the parts lie (1024 x 640, Verdana, ${theme})`);
});

/** 40 mm high on a point, and 24 mm wide at its top. In this kind of file y is up. */
function tip(): string {
  const v = Array.from({ length: 8 }, (_, i) => { const top = !!(i & 4), w = top ? 12 : 0.4; return `v ${i & 1 ? w : -w} ${top ? 40 : 0} ${i & 2 ? -w : w} 0.9 0.1 0.1`; });
  return [...v, ...[[1, 3, 2], [2, 3, 4], [5, 6, 7], [6, 8, 7], [1, 2, 5], [2, 6, 5], [3, 7, 4], [4, 7, 8], [1, 5, 3], [3, 5, 7], [2, 4, 6], [4, 8, 6]].map((f) => `f ${f.join(' ')}`)].join('\n');
}
test('a part of a split that was left on its tip is turned by one press, which one step takes back', async ({ page }) => {
  test.setTimeout(400_000);
  await page.goto('/');
  await split(page, tip(), 40);
  await side(page, 'save', 'model-print');
  if (!(await id(page, 'lay-on').isChecked())) await id(page, 'lay-on').setChecked(true, { force: true });
  await expect(id(page, 'lay-show')).toBeVisible({ timeout: 60_000 });
  const leave = id(page, 'lay-turn').filter({ hasText: 'Leave it' });
  await expect(leave.first()).toBeVisible();
  while (await leave.count()) await leave.first().click();
  await printing(page);
  await openCheck(page, 'stands');
  await expect(id(page, 'stand-warning')).toContainText('stands on a tip, 20 mm tall. It may fall over.', { timeout: 90_000 });
  await laid(page);
  await id(page, 'stand-turn').click();
  await expect(id(page, 'stand-warning')).toHaveCount(0, { timeout: 90_000 });
  await expect(id(page, 'print-by-hand'), 'the app found this side, not a person').toHaveCount(0);
  await laid(page);
  await shot(page, 'ways-turned', 'Print tab: a part that stood on its tip, turned');
  const turned = await file(page, 'print-save');
  await page.getByRole('button', { name: /^Undo/ }).first().click();
  await expect(id(page, 'stand-warning')).toBeVisible({ timeout: 90_000 });
  await laid(page);
  expect(timeless((await twice(page)).bytes).equals(timeless(turned.bytes))).toBe(false);
  await page.getByRole('button', { name: /^Redo/ }).first().click();
  await expect(id(page, 'stand-warning')).toHaveCount(0, { timeout: 90_000 });
  await laid(page);
  same(await file(page, 'print-save'), turned);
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
  await toPrint(page);
  await expect(id(page, 'print-tab')).toBeVisible();
  await expect(id(page, 'print-quality')).toBeVisible();
  await expect(id(page, 'print-ways')).toHaveCount(0);
});
