/** The Print page (W-65, slice 1). The proof that counts: its file is the one the older windows give with the same choices, byte for byte. */
import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { axe, reach, settle, textSize } from './reach';

type W = { __charmStudio: { docStore: { project: { rootIds: string[]; nodes: Record<string, { support?: string }>; printing: Record<string, { strategy?: string }> } }; commands: Record<string, (...a: unknown[]) => unknown>; kernel: { whenIdle: () => Promise<boolean> } } };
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
const run = (page: Page, what: 'cross' | 'boxes') => page.evaluate(async (kind) => {
  const { docStore, commands, kernel } = (window as unknown as W).__charmStudio, r = (a: number, b: number, c: number, d: number) => ({ outer: [[a, b], [c, b], [c, d], [a, d]], holes: [] });
  if (kind === 'cross') commands.addCookieSet!(docStore, { name: 'Cross', artwork: { detail: [r(-1, -15, 1, 15), r(-12, -1, 12, 1)], silhouette: [r(-20, -25, 20, 25)], source: null } });
  else { commands.addPrimitive!(docStore, 'box'); commands.addPrimitive!(docStore, 'sphere'); }
  await kernel.whenIdle();
}, what);
const mine = (page: Page) => page.addInitScript(() => localStorage.setItem('charm-studio:my-filaments', JSON.stringify(['Black', 'Jade White', 'Red'].map((colour) => ({ productId: 'GFA00', colour, rolls: 1 })))));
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

test.describe('for someone new', () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  test('a cookie set: the same file as the older window, and the same choices in both', async ({ page }) => {
    test.setTimeout(300_000);
    await mine(page);
    await page.goto('/');
    await id(page, 'tab-print').click();
    await expect(id(page, 'print-nothing')).toContainText('Make something in Cookie Cutter first');
    await id(page, 'print-nothing').getByRole('button').click();
    await expect(id(page, 'tab-cookie')).toHaveAttribute('aria-selected', 'true');
    await run(page, 'cross');
    await id(page, 'tab-print').click();
    // The printer that new designs get is a choice for once in a while.
    await expect(id(page, 'print-more').locator('small')).toHaveText(/^Bambu Lab A1, /);
    await expect(id(page, 'print-printer')).toBeHidden();
    await expect(id(page, 'print-quality-fine')).toHaveAttribute('aria-checked', 'true');
    await expect(id(page, 'print-plate')).toHaveCount(1);
    await id(page, 'print-quality-fast').click();
    await shot(page, '1-cookie-set', 'Print tab: a cookie set (1440 x 900, light)');
    const tab = await file(page, 'print-save');
    expect(tab.name).toMatch(/Fast-NotSliced\.3mf$/);
    await expect(id(page, 'print-said')).toContainText(`Saved ${tab.name}`);
    // The older window, by its link from Save now: the same quality is chosen there.
    await id(page, 'print-back').click();
    await page.evaluate(async () => { const at = '/src/state/pages.ts'; ((await import(at)) as { openPage(p: string): void }).openPage('export'); });
    await expect(id(page, 'export-quality-fast')).toHaveAttribute('aria-checked', 'true');
    const old = await file(page, 'export-3mf');
    same(old, tab);
  });
});

test('a design of the 3D Editor: the same file as the older window', async ({ page }) => {
  test.setTimeout(300_000);
  await mine(page);
  await page.goto('/');
  await expect(id(page, 'kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
  await run(page, 'boxes');
  await id(page, 'tab-print').click();
  await id(page, 'print-more').locator('summary').click();
  await id(page, 'print-nozzle').selectOption('0.4');
  await expect(id(page, 'print-more').locator('small')).toHaveText('Bambu Lab A1, 0.4 mm');
  await id(page, 'print-quality-max-speed').click();
  await expect(id(page, 'print-quality-max-speed')).toHaveAttribute('aria-checked', 'true');
  await id(page, 'print-support').selectOption('normal');
  // A colour for both parts, from the list under its row.
  await id(page, 'print-filament').first().click();
  await expect(id(page, 'print-filament').first()).toHaveAttribute('aria-expanded', 'true');
  await id(page, 'print-filament').first().click();
  const now = await page.evaluate(() => { const p = (window as unknown as W).__charmStudio.docStore.project; return { support: p.rootIds.map((i) => p.nodes[i]!.support), strategy: p.printing.optimisation!.strategy }; });
  expect(now).toEqual({ support: ['normal', 'normal'], strategy: 'max-speed' });
  const tab = await file(page, 'print-save');
  await id(page, 'tab-editor').click();
  await id(page, 'export-menu').click();
  await id(page, 'export-bambu').click();
  const old = await file(page, 'export-3mf');
  same(old, tab);
  // And back by the link of the window.
  await id(page, 'export-dialog').getByTestId('to-print').click();
  await expect(id(page, 'print-tab')).toBeVisible();
  await expect(id(page, 'export-dialog')).toHaveCount(0);
});

test('a split figure: the same file as the 3D Splitter, together, one after another and without support', async ({ page }) => {
  test.setTimeout(400_000);
  await mine(page);
  await page.goto('/');
  await split(page);
  await id(page, 'tab-print').click();
  // Without a printer that comes first.
  await expect(id(page, 'print-said')).toHaveText('Choose your printer first.');
  await expect(id(page, 'print-save')).toBeDisabled();
  await id(page, 'print-printer').selectOption('N2S');
  // With one colour for each part only those are asked; painted, all three.
  await expect(id(page, 'print-colour')).toHaveCount(1, { timeout: 60_000 });
  await expect(id(page, 'print-colour')).toContainText('Part 1 and Part 2');
  await laid(page);
  await id(page, 'print-painted').selectOption('painted');
  await expect(id(page, 'print-colour')).toHaveCount(3);
  // Blue and green are not at home.
  await expect(id(page, 'print-missing').first()).toContainText('Not at home.');
  await laid(page);
  const together = await file(page, 'print-save');
  await id(page, 'print-order-choice').selectOption('normal');
  await laid(page);
  await expect(id(page, 'print-purge')).toHaveValue('normal');
  await expect(id(page, 'print-view')).toHaveAttribute('data-parts', '2');
  await shot(page, '2-split-one-after-another', 'Print tab: a split figure, one after another (1440 x 900, light)');
  const turns = await file(page, 'print-save');
  await expect(id(page, 'print-said')).toContainText('purge piece');
  await id(page, 'print-support').selectOption('none');
  await laid(page);
  const bare = await file(page, 'print-save');
  expect(timeless(bare.bytes).equals(timeless(turns.bytes))).toBe(false);

  await id(page, 'tab-splitter').click();
  await expect(id(page, 'project-colours')).toHaveValue('painted');
  await expect(id(page, 'project-purge')).toHaveValue('normal');
  same(await file(page, 'project-save'), bare);
  await id(page, 'project-support-on').click();
  same(await file(page, 'project-save'), turns);
  await id(page, 'project-order').selectOption('layers');
  same(await file(page, 'project-save'), together);
  // What is chosen there is what the page has.
  await id(page, 'project-save').scrollIntoViewIfNeeded();
  await id(page, 'to-print').last().click();
  await expect(id(page, 'print-order-choice')).toHaveValue('layers');
});

for (const theme of ['light', 'dark'] as const) test(`nothing is cut off in small windows, with large letters and a wide font, ${theme}`, async ({ page }) => {
  test.setTimeout(400_000);
  await mine(page);
  await page.addInitScript((t) => localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })), theme);
  await page.goto('/');
  await split(page);
  await id(page, 'tab-print').click();
  await id(page, 'print-printer').selectOption('N2S');
  await expect(id(page, 'print-colour').first()).toBeVisible({ timeout: 60_000 });
  await id(page, 'print-painted').selectOption('painted');
  await expect(id(page, 'print-colour')).toHaveCount(3);
  await id(page, 'print-order-choice').selectOption('normal');
  await laid(page);
  await id(page, 'print-more').locator('summary').click();
  await shot(page, `3-split-${theme}`, `Print tab: a split figure (1440 x 900, ${theme})`);
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
  await whole(page, '1440');
  await page.setViewportSize({ width: 1024, height: 768 });
  await whole(page, '1024');
  await shot(page, `4-split-1024-${theme}`, `Print tab: 1024 x 768, ${theme}`);
  await page.addStyleTag({ content: '* { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' });
  await whole(page, '1024 Verdana');
  await textSize(page, 2);
  await whole(page, '1024 Verdana, letters 200 %');
  await shot(page, `5-split-large-${theme}`, `Print tab: 1024 x 768, letters 200 %, Verdana, ${theme}`);
});

test('the choices can be made with the keyboard alone, and a phone has no Print tab', async ({ page }) => {
  test.setTimeout(200_000);
  await page.goto('/');
  await expect(id(page, 'kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
  await run(page, 'boxes');
  await id(page, 'tab-editor').focus();
  await page.keyboard.press('End');
  await expect(id(page, 'print-tab')).toBeVisible();
  await id(page, 'print-quality').locator('[aria-checked=true]').focus();
  // The last one is chosen; the next is the first.
  await page.keyboard.press('ArrowRight');
  await expect(id(page, 'print-quality-max-speed')).toBeFocused();
  await expect(id(page, 'print-quality-max-speed')).toHaveAttribute('aria-checked', 'true');
  // Undo is the one of the design.
  await page.keyboard.press('Control+z');
  await expect(id(page, 'print-quality-max-speed')).toHaveAttribute('aria-checked', 'false');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(id(page, 'tab-print')).toHaveCount(0);
  await expect(id(page, 'print-tab')).toHaveCount(0);
});
