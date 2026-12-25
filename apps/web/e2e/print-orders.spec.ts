/**
 * What each print order takes before one chooses, the purge piece on the plate, and "Before you print" (W-65, slices 5 and 7). That the piece is
 * printed first after every change is checked by slicing (tools/bambu/purge-check.ts).
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { split } from './balls';
import { axe, reach, settle, textSize } from './reach';

test.use({ actionTimeout: 30_000 });
const id = (page: Page, name: string): Locator => page.getByTestId(name);
const SHOTS = process.env.PRINT_SHOTS;
/** A picture with its label in it. */
async function shot(page: Page, name: string, label: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(500);
  const png = (await page.screenshot()).toString('base64'), p = await page.context().newPage(), size = page.viewportSize()!;
  await p.setViewportSize({ width: size.width, height: size.height + 44 });
  await p.setContent(`<body style="margin:0;background:#fff"><p style="margin:0;height:44px;font:600 20px/44px sans-serif;padding-left:12px;color:#111">${label}</p><img src="data:image/png;base64,${png}" style="display:block"></body>`);
  await p.screenshot({ path: `${SHOTS}/${name}.png` });
  await p.close();
}
const laid = (page: Page) => expect(id(page, 'print-stage-note')).toBeHidden({ timeout: 90_000 });
const known = (page: Page) => expect(id(page, 'print-order-choice')).toHaveAttribute('data-known', 'true', { timeout: 120_000 });
/** What a row says: changes, seconds, grams. */
async function row(page: Page, order: string): Promise<{ changes: number; hours: number; grams: number }> {
  const words = (await id(page, `print-order-${order}`).getAttribute('aria-label'))!, of = (r: RegExp) => Number(r.exec(words)?.[1] ?? 0);
  return { changes: of(/(\d+) changes?/), hours: of(/(\d+) h/) + of(/(\d+) min/) / 60, grams: of(/(\d+) g/) };
}
/** The parts and purge pieces of the saved file, with where they stand. */
async function saved(page: Page) {
  await expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 });
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 90_000 }), id(page, 'print-save').click()]), z = unzipSync(readFileSync((await d.path())!)), cfg = strFromU8(z['Metadata/model_settings.config']!);
  const pieces = cfg.split('value="Purge piece"').length - 1, meshes = Object.keys(z).filter((n) => n.startsWith('3D/')).sort().map((n) => strFromU8(z[n]!)).join('');
  return { pieces, inTurn: cfg.includes('value="by object"'), meshes };
}
async function start(page: Page) {
  await page.goto('/');
  await split(page);
  await id(page, 'tab-print').click();
  await id(page, 'print-printer').first().selectOption('N2S');
  await expect(id(page, 'print-order-choice')).toBeVisible({ timeout: 90_000 });
  await laid(page);
}
async function whole(page: Page, what: string) {
  await settle(page);
  expect((await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`), what).toEqual([]);
}

test('with two nozzles, three filaments one part after another are said to take far more', async ({ page }) => {
  test.setTimeout(300_000);
  await start(page);
  await id(page, 'print-printer').first().selectOption('N6');
  await laid(page);
  await known(page);
  await expect(id(page, 'print-order-normal')).toContainText('over', { timeout: 90_000 });
  await expect(id(page, 'print-order-layers')).toContainText('≈');
  await expect(id(page, 'print-order-layers')).not.toContainText('over');
  await expect(id(page, 'need-warning')).toHaveCount(0);
  await id(page, 'print-order-normal').click();
  await laid(page);
  await expect(id(page, 'need-warning')).toContainText('“All together” takes far less.');
  await shot(page, 'far-too-low', 'X2D, one part after another');
  await whole(page, 'the warning');
  await id(page, 'print-order-layers').click();
  await expect(id(page, 'need-warning')).toHaveCount(0, { timeout: 60_000 });
});

test('each print order says what it takes, and the purge piece stands on the plate, can be moved and taken away', async ({ page }) => {
  test.setTimeout(400_000);
  await start(page);
  await known(page);
  // Before anything is chosen: one colour each is what is on, and all four are known.
  await expect(id(page, 'print-order-plain')).toHaveAttribute('aria-checked', 'true');
  const [layers, turns, plates, plain] = [await row(page, 'layers'), await row(page, 'normal'), await row(page, 'plates'), await row(page, 'plain')];
  expect(plain.changes).toBe(0);
  for (const o of [layers, turns, plates]) { expect(o.changes).toBeGreaterThan(20); expect(o.hours).toBeGreaterThan(plain.hours); expect(o.grams).toBeGreaterThan(plain.grams); }

  await expect(id(page, 'print-order-normal')).toContainText('≈');
  await expect(id(page, 'print-order-normal')).toHaveAttribute('data-about', 'true');
  // The profiles too, for the order that is on.
  await expect(id(page, 'print-quality').locator('.print-card-note')).toHaveCount(3, { timeout: 90_000 });
  await expect(id(page, 'print-quality-balanced-note')).toContainText(/^≈ .+ g$/);
  await expect(id(page, 'purge-card')).toHaveCount(0);

  // With the arrow keys, as every choice of one.
  await id(page, 'print-order-plain').focus();
  await page.keyboard.press('ArrowRight');
  await expect(id(page, 'print-order-layers')).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('ArrowRight');
  await expect(id(page, 'print-order-normal')).toBeFocused();
  await laid(page);
  await expect(id(page, 'print-view')).toHaveAttribute('data-pieces', '2');
  await expect(id(page, 'purge-size')).toHaveText(/^\d+ × \d+ × \d+ mm, \d+(\.\d+)? g, for \d+ changes$/);
  await expect(id(page, 'print-head-room')).toHaveText(/^The print head has its room: \d+ mm between parts\.$/);
  await shot(page, 'orders-turns', 'Print tab: what each order takes, and the purge pieces on the plate (1440 x 900, light)');
  const first = await saved(page);
  expect(first).toMatchObject({ inTurn: true });
  expect(first.pieces).toBeGreaterThan(1);

  // Moved with the arrows, and back in one click: the same file as before.
  await expect(id(page, 'purge-back')).toHaveCount(0);
  await id(page, 'purge-move-0,1').click();
  await expect(id(page, 'purge-back')).toBeVisible();
  await laid(page);
  const moved = await saved(page);
  expect(moved.pieces).toBe(first.pieces);
  expect(moved.meshes === first.meshes).toBe(false);
  await id(page, 'purge-back').click();
  await expect(id(page, 'purge-back')).toHaveCount(0);
  await laid(page);
  expect((await saved(page)).meshes === first.meshes).toBe(true);

  // Dragged on the plate with the mouse. Where the pieces are on the picture is found by the pointer, which says what can be held.
  const view = id(page, 'print-view'), box = (await view.boundingBox())!, held = async (x: number, y: number) => { await page.mouse.move(x, y); await page.waitForTimeout(30); return view.evaluate((e) => [e, ...e.querySelectorAll('*')].some((c) => (c as HTMLElement).style.cursor === 'grab')); };
  let at: [number, number] | null = null;
  for (let y = box.y + box.height * 0.3; !at && y < box.y + box.height - 10; y += 18) for (let x = box.x + box.width * 0.28; !at && x < box.x + box.width - 10; x += 18) if (await held(x, y)) at = [x, y];
  expect(at, 'a purge piece under the pointer').not.toBeNull();
  await page.mouse.down();
  await page.mouse.move(at![0] + 20, at![1] - 40, { steps: 5 });
  await page.mouse.move(at![0] + 40, at![1] - 70, { steps: 5 });
  await page.mouse.up();
  await laid(page);
  const chosen = id(page, 'purge-of');
  for (const v of await chosen.locator('option').evaluateAll((l) => l.map((o) => (o as HTMLOptionElement).value))) { await chosen.selectOption(v); if (await id(page, 'purge-back').count()) break; }
  await id(page, 'purge-back').click();
  await laid(page);
  expect((await saved(page)).meshes === first.meshes).toBe(true);

  // A smaller one, and none at all: in one click, and back.
  await known(page);
  const normal = await row(page, 'normal');
  await id(page, 'print-purge-small').click();
  await laid(page);
  await known(page);
  expect((await row(page, 'normal')).grams).toBeLessThan(normal.grams);
  await id(page, 'purge-off').click();
  await expect(id(page, 'print-purge-none')).toContainText('colours mix');
  await laid(page);
  await expect(id(page, 'purge-card')).toHaveCount(0);
  await expect(id(page, 'print-order-normal')).toHaveAttribute('aria-checked', 'true');
  expect(await saved(page)).toMatchObject({ pieces: 0, inTurn: true });
  await id(page, 'print-purge-normal').click();
  await laid(page);
  expect((await saved(page)).meshes === first.meshes).toBe(true);
});

test('before you print: plate, nozzle and drying come from the lists, and a filament says what matters about it', async ({ page }) => {
  test.setTimeout(300_000);
  await start(page);
  const card = id(page, 'print-first'), note = id(page, 'print-filament-note');
  await expect(card.locator('.print-row')).toHaveCount(4);
  await expect(card).toContainText('Textured PEI Plate');
  await expect(card).toContainText('0.4 mm');
  await expect(card).toContainText(/\d+\s°C, \d+\sh/);
  await id(page, 'print-order-layers').click();
  await laid(page);
  for (const [k, words, name] of [[0, 'matte dark blue', 'Bambu PLA Matte Dark Blue'], [1, 'petg hf red', 'Bambu PETG HF Red']] as const) {
    await id(page, 'print-filament').nth(k).click();
    await id(page, 'choice-search').fill(words);
    await id(page, 'filament-groups').getByRole('button', { name }).first().click();
    if (await id(page, 'choice-search').count()) await id(page, 'print-filament').nth(k).click();
  }
  await expect(note.filter({ hasText: 'PLA Matte: weak across the layers' })).toHaveCount(1, { timeout: 60_000 });
  await expect(note.filter({ hasText: 'PETG HF: not on the Cool Plate' })).toHaveCount(1);
  await expect(note.locator('visible=true').first()).not.toHaveClass(/bad/);
  await id(page, 'print-bed').selectOption('Cool Plate');
  await expect(note.filter({ hasText: 'PETG HF: not on the Cool Plate, choose another plate' })).toHaveClass(/bad/);
  await expect(card).toContainText('Cool Plate');
  // Two products dry differently: each by its name, those that dry alike together.
  await expect(card).toContainText(/PLA Matte, PLA Basic: \d+\s°C, \d+\sh/);
  await expect(card).toContainText(/PETG HF: \d+\s°C, \d+\sh/);
  await note.first().getByRole('button').click();
  await expect(id(page, 'help-text')).toContainText(/kJ\/m²|bed temperature/);
});

for (const theme of ['light', 'dark'] as const) test(`nothing is cut off, with larger letters and a wide font, ${theme}`, async ({ page }) => {
  test.setTimeout(400_000);
  await page.addInitScript((t) => localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })), theme);
  await start(page);
  await id(page, 'print-order-normal').click();
  await laid(page);
  await known(page);
  await expect(id(page, 'print-quality').locator('.print-card-note')).toHaveCount(3, { timeout: 90_000 });
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
  await whole(page, '1440');
  await page.addStyleTag({ content: '* { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' });
  await textSize(page, 1.25);
  await whole(page, '1440, Verdana, 125 %');
  await id(page, 'print-order-choice').scrollIntoViewIfNeeded();
  await shot(page, `orders-large-${theme}`, `Print tab: orders with Verdana and letters at 125 % (1440 x 900, ${theme})`);
  await page.setViewportSize({ width: 1024, height: 768 });
  await whole(page, '1024, Verdana, 125 %');
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
  await id(page, 'print-order-choice').evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await shot(page, `orders-1024-${theme}`, `Print tab: orders with Verdana and letters at 125 % (1024 x 768, ${theme})`);
  await id(page, 'print-first').evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await shot(page, `before-1024-${theme}`, `Print tab: before you print, Verdana and letters at 125 % (1024 x 768, ${theme})`);
});
