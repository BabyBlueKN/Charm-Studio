/** What goes where (W-65): the list of slots says the same as the saved file. */
import { mkdirSync, readFileSync } from 'node:fs';
import { expect, test, type Download, type Locator, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { split } from './balls';
import { openCheck } from './checks';
import { side } from './side';
import { axe, reach, settle } from './reach';
import { toSplit, toPrint } from './places';

test.use({ actionTimeout: 30_000 });
const id = (page: Page, name: string): Locator => page.getByTestId(name), SHOTS = process.env.PRINT_SHOTS;
async function shot(at: Locator, name: string) { if (!SHOTS) return; mkdirSync(SHOTS, { recursive: true }); await at.scrollIntoViewIfNeeded(); await at.page().waitForTimeout(400); await at.page().screenshot({ path: `${SHOTS}/${name}.png` }); }
const laid = (page: Page) => expect(id(page, 'print-stage-note')).toBeHidden({ timeout: 90_000 });
/** The filaments and the plates of the saved file. */
async function saved(page: Page) {
  await expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 });
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 90_000 }), id(page, 'print-save').click()]), z = unzipSync(readFileSync((await d.path())!)), cfg = strFromU8(z['Metadata/model_settings.config']!);
  return {
    colours: (JSON.parse(strFromU8(z['Metadata/project_settings.config']!)) as { filament_colour: string[] }).filament_colour.map((c) => c.slice(0, 7).toUpperCase()),
    plates: cfg.split('<plate>').slice(1).map((p) => ({ mode: /filament_map_mode" value="([^"]+)"/.exec(p)![1], maps: /filament_maps" value="([^"]+)"/.exec(p)![1]!.split(' ').map(Number) })),
  };
}
/** Of each row: the number of the filament in the file, where it goes, its colour. */
const rows = (page: Page) => id(page, 'goes-where-list').locator('tr').evaluateAll((all) => all.map((r) => {
  const [, a, b, c] = /(\d+), (\d+), (\d+)/.exec(getComputedStyle(r.querySelector('i')!).backgroundColor)!;
  return { filament: Number(r.getAttribute('data-filament')), at: r.querySelector('th')!.textContent, hex: `#${[a, b, c].map((v) => Number(v).toString(16).padStart(2, '0')).join('')}`.toUpperCase() };
}));

test('the slots of the A1 and the roll outside of the X2D are those of the saved file', async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await split(page);
  await toPrint(page);
  await id(page, 'print-printer').first().selectOption('N2S');
  await expect(id(page, 'print-order-choice')).toBeVisible({ timeout: 90_000 });
  await id(page, 'print-order-layers').click();
  await laid(page);
  await expect(id(page, 'goes-where')).toContainText('A1');
  const a1 = await rows(page), one = await saved(page);
  expect(a1.map((r) => r.at)).toEqual(['Slot 1', 'Slot 2', 'Slot 3']);
  expect(a1.map((r) => r.hex)).toEqual(one.colours);
  await shot(id(page, 'goes-where'), 'where-a1');

  await id(page, 'print-printer').first().selectOption('N6');
  await laid(page);
  // Not used until it is chosen, and remembered.
  await expect(id(page, 'second-nozzle')).toHaveValue('nothing');
  expect((await rows(page)).map((r) => r.at)).toEqual(['Slot 1', 'Slot 2', 'Slot 3']);
  expect((await saved(page)).plates[0]!.maps).toEqual([1, 1, 1]);
  await shot(id(page, 'goes-where'), 'where-x2d-main');
  await id(page, 'second-nozzle').selectOption('parts');
  await laid(page);
  await expect(id(page, 'goes-where')).toContainText('Roll outside');
  const x2d = await rows(page), two = await saved(page), out = x2d.filter((r) => r.at === 'Roll outside');
  expect(out).toHaveLength(1);
  for (const r of x2d) expect(two.colours[r.filament - 1]).toBe(r.hex);
  expect(two.plates.map((p) => p.mode)).toEqual(['Manual']);
  expect(two.plates[0]!.maps.flatMap((n, i) => (n === 2 ? [i + 1] : []))).toEqual([out[0]!.filament]);
  await shot(id(page, 'goes-where'), 'where-x2d');
  await settle(page);
  expect((await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
});

/** A post of 6 by 6 by 60 mm, or another size, its lower half blue and its upper half red. */
function post(W = 6, H = 60): string {
  const v: string[] = [], f: string[] = [], N = 6;
  const quad = (c: number[][], colour: string): void => { const o = v.length; for (const [x, y, z] of c) v.push(`v ${x} ${z} ${-y!} ${colour}`); f.push(`f ${o + 1} ${o + 2} ${o + 3}`, `f ${o + 1} ${o + 3} ${o + 4}`); };
  const ring = [[0, 0], [W, 0], [W, W], [0, W]] as const;
  for (let k = 0; k < N; k++) { const a = (H / N) * k, b = a + H / N; ring.forEach(([x, y], i) => { const [u, w] = ring[(i + 1) % 4]!; quad([[x, y, a], [u, w, a], [u, w, b], [x, y, b]], k < N / 2 ? '0.2 0.3 0.8' : '0.9 0.1 0.1'); }); }
  quad([[0, W, 0], [W, W, 0], [W, 0, 0], [0, 0, 0]], '0.2 0.3 0.8');
  quad([[0, 0, H], [W, 0, H], [W, W, H], [0, W, H]], '0.9 0.1 0.1');
  return [...v, ...f].join('\n');
}
test('a part that is tall on little is named, and one button gives it a brim and a joined foot', async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await toSplit(page);
  await id(page, 'model-input').setInputFiles({ name: 'post.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(post()) });
  await side(page, 'ready', 'model-size');
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 60_000 });
  await id(page, 'model-height').fill('60');
  await id(page, 'model-height').press('Enter');
  await expect(id(page, 'model-busy')).toHaveCount(0);
  await toPrint(page);
  await id(page, 'print-printer').first().selectOption('N2S');
  await laid(page);
  // Said once, by the button that saves.
  const warning = id(page, 'hold-warning');
  await expect(page.locator('[data-check="held"]')).toContainText('1 part may come off the plate', { timeout: 90_000 });
  await expect(page.getByText('may come off the plate')).toHaveCount(1);
  await expect(warning, 'what to do about it is one press away').toHaveCount(0);
  await openCheck(page, 'held');
  await expect(warning).toContainText('may come off the plate');
  await expect(warning).toHaveCount(1);
  // Its foot of 6 by 6 mm is small too: that brim comes by itself, and one line speaks of the part.
  await expect(id(page, 'small-brim')).toHaveCount(0);
  await expect(id(page, 'hold-fix')).toHaveText('Add a joined foot');
  await id(page, 'hold-why').click();
  await expect(id(page, 'help-text')).toContainText('60 mm tall, on about 6 mm of width');
  await page.keyboard.press('Escape');
  await shot(warning, 'hold-before');
  // The only part on the plate is marked too, though it filled the view before.
  const canvas = id(page, 'print-view').locator('canvas').first();
  await expect(canvas).toHaveAttribute('data-marked', '');
  await id(page, 'hold-show').click();
  await expect(canvas).toHaveAttribute('data-marked', /./);
  await shot(id(page, 'print-view'), 'hold-show-lone');
  await id(page, 'hold-fix').click();
  await expect(id(page, 'hold-fine')).toContainText('held by a joined foot', { timeout: 90_000 });
  await laid(page);
  await expect(id(page, 'print-view')).toHaveAttribute('data-feet', '1');
  await expect(id(page, 'hold-warning')).toHaveCount(0);
  await shot(id(page, 'hold-fine'), 'hold-after');
  await settle(page);
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
  await id(page, 'hold-remove').click();
  await expect(warning).toBeVisible({ timeout: 90_000 });
  await id(page, 'hold-fix').click();
  await expect(id(page, 'hold-fine')).toBeVisible({ timeout: 90_000 });
  await laid(page);
  await expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 });
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 90_000 }), id(page, 'print-save').click()]);
  if (SHOTS) await d.saveAs(`${SHOTS}/post.3mf`);
  const cfg = strFromU8(unzipSync(readFileSync((await d.path())!))['Metadata/model_settings.config']!);
  expect(cfg).toContain('value="Joined foot"');
  expect(cfg).toContain('key="brim_object_gap" value="0"');
});

test('a small part says that it gets a brim, and can go without', async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await toSplit(page);
  await id(page, 'model-input').setInputFiles({ name: 'knob.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(post(8, 6)) });
  await side(page, 'ready', 'model-size');
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 60_000 });
  await id(page, 'model-height').fill('6');
  await id(page, 'model-height').press('Enter');
  await expect(id(page, 'model-busy')).toHaveCount(0);
  await toPrint(page);
  await id(page, 'print-printer').first().selectOption('N2S');
  await laid(page);
  await openCheck(page, 'held');
  const line = id(page, 'small-brim');
  await expect(line).toContainText('it gets a brim that touches it', { timeout: 90_000 });
  await expect(id(page, 'hold-warning')).toHaveCount(0);
  await shot(line, 'small-brim');
  await id(page, 'small-brim-off').click();
  await expect(line).toHaveCount(0, { timeout: 90_000 });
  await laid(page);
  await expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 });
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 90_000 }), id(page, 'print-save').click()]);
  const cfg = strFromU8(unzipSync(readFileSync((await d.path())!))['Metadata/model_settings.config']!);
  expect(cfg).toContain('key="brim_type" value="no_brim"');
  expect(cfg).not.toContain('brim_object_gap');
});

test('without 3D the warning does not offer to show the part, and its other button works', async ({ page }) => {
  test.setTimeout(400_000);
  await page.goto('/');
  await toSplit(page);
  await id(page, 'model-input').setInputFiles({ name: 'post.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(post()) });
  await side(page, 'ready', 'model-size');
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 60_000 });
  await id(page, 'model-height').fill('60');
  await id(page, 'model-height').press('Enter');
  await expect(id(page, 'model-busy')).toHaveCount(0);
  // From here on this browser draws nothing.
  await page.evaluate(() => {
    const usual = HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, kind: string, ...more: unknown[]) => RenderingContext | null;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...more: unknown[]) { return kind.startsWith('webgl') ? null : usual.call(this, kind, ...more); } as typeof HTMLCanvasElement.prototype.getContext;
  });
  await toPrint(page);
  await id(page, 'print-printer').first().selectOption('N2S');
  await expect(id(page, 'print-view')).toContainText('no 3D here');
  await openCheck(page, 'held');
  await expect(id(page, 'hold-warning')).toBeVisible({ timeout: 90_000 });
  await expect(id(page, 'hold-show')).toHaveCount(0);
  await id(page, 'hold-fix').click();
  await expect(id(page, 'hold-fine')).toContainText('held by a joined foot', { timeout: 90_000 });
});

/** Two legs with a bar across, 40 mm tall; the lower half of one leg is cut off. What is left stands on the other, with a hidden face that hangs. */
async function gate(page: Page) {
  const x = [0, 10, 30, 40], z = [0, 30, 40], lines: string[] = [], at = (i: number, k: number, back: boolean) => 1 + 2 * (3 * i + k) + Number(back);
  for (const u of x) for (const w of z) for (const y of [0, 12]) lines.push(`v ${u} ${w} ${-y} 0.2 0.3 0.8`);
  const quad = (...q: number[]) => lines.push(`f ${q[0]} ${q[1]} ${q[2]}`, `f ${q[0]} ${q[2]} ${q[3]}`), cells = [[0, 0], [2, 0], [0, 1], [1, 1], [2, 1]] as const, has = (i: number, k: number) => cells.some(([a, b]) => a === i && b === k);
  for (const [i, k] of cells) {
    const f = [at(i, k, false), at(i + 1, k, false), at(i + 1, k + 1, false), at(i, k + 1, false)] as const, b = f.map((v) => v + 1);
    quad(...f); quad(b[3]!, b[2]!, b[1]!, b[0]!);
    if (!has(i, k - 1)) quad(b[0]!, b[1]!, f[1], f[0]);
    if (!has(i, k + 1)) quad(f[3], f[2], b[2]!, b[3]!);
    if (!has(i - 1, k)) quad(b[0]!, f[0], f[3], b[3]!);
    if (!has(i + 1, k)) quad(f[1], b[1]!, b[2]!, f[2]);
  }
  await toSplit(page);
  await id(page, 'model-input').setInputFiles({ name: 'gate.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(lines.join('\n')) });
  await side(page, 'ready', 'model-size');
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 60_000 });
  await id(page, 'model-height').fill('40');
  await id(page, 'model-height').press('Enter');
  await expect(id(page, 'model-busy')).toHaveCount(0);
  await side(page, 'cut', 'model-cut');
  await id(page, 'model-cut-flat').click();
  await expect(id(page, 'cut-place')).toHaveCount(2);
  await id(page, 'cut-place').first().uncheck();
  await id(page, 'model-cut-go').click();
  await expect(id(page, 'model-part')).toHaveCount(2);
}
test('smooth support is made by itself for parts that hang, goes into the file ironed, and can be switched off; thin ribs are under More options', async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await gate(page);
  await toPrint(page);
  await id(page, 'print-printer').first().selectOption('N2S');
  await laid(page);
  // On its flat side it needs none; as it stood it hangs.
  await expect(id(page, 'own-support-row')).toHaveCount(0);
  await id(page, 'print-flat').uncheck();
  await laid(page);
  const row = id(page, 'own-support-row').first();
  // Nothing was chosen, and Bambu Studio makes no support: the smooth support is there by itself.
  await expect(row).toHaveAttribute('data-on', 'true', { timeout: 90_000 });
  await expect(row).toHaveAttribute('data-made', 'true', { timeout: 90_000 });
  await expect(row.getByTestId('own-support-says')).toContainText(/^Smooth support, made to lift off: about [\d.]+ g, \d+ min\./);
  await expect(id(page, 'own-support')).not.toContainText('hard to take off');
  await laid(page);
  await shot(id(page, 'own-support'), 'own-support');
  await settle(page);
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
  await expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 });
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 90_000 }), id(page, 'print-save').click()]), cfg = strFromU8(unzipSync(readFileSync((await d.path())!))['Metadata/model_settings.config']!).split('<object ').find((o) => o.includes(', support"'))!;
  // The slicer makes none for it, and only the lid is ironed.
  expect(cfg).toContain('key="enable_support" value="0"');
  expect(cfg.split('<part ').filter((p) => p.includes('key="ironing_type" value="top"'))).toHaveLength(1);
  expect(cfg.split('<part ').find((p) => p.includes('ironing_type'))).toContain(', support"');
  const [piece] = await Promise.all([page.waitForEvent('download', { timeout: 90_000 }), id(page, 'own-support-test').click()]);
  expect(strFromU8(unzipSync(readFileSync((await piece.path())!))['Metadata/model_settings.config']!)).toContain('value="G, support"');
  // Switched off it stays off, and the row says what it could do.
  await row.getByTestId('own-support-on').uncheck();
  await expect(row).toHaveAttribute('data-made', 'false', { timeout: 90_000 });
  await expect(row.getByTestId('own-support-says')).toContainText('Smooth support could go below it.');
  // The thin ribs of before are under More options: they say what they cost, or that the slicer's support does better here.
  const more = id(page, 'own-support-more');
  await expect(more.getByTestId('ribs-on').first()).toBeHidden();
  await more.locator('summary').click();
  await expect(more.getByTestId('ribs-says').first()).toContainText('Not printed yet.');
  await more.getByTestId('ribs-on').first().check();
  await expect(more.getByTestId('ribs-says').first()).toContainText(/Bambu Studio (at least|supports)|no support/, { timeout: 90_000 });
  await shot(id(page, 'own-support'), 'thin-ribs');
  await more.getByTestId('ribs-on').first().uncheck();
  await row.getByTestId('own-support-on').check();
  await expect(row).toHaveAttribute('data-made', 'true', { timeout: 90_000 });
  // The row says what the thin lid on thin walls would cost, and one press changes to it and back.
  await expect(row.getByTestId('own-support-says')).toContainText(/On thin walls: about [\d.]+ g, \d+ min\./, { timeout: 90_000 });
  await row.getByTestId('own-support-kind').click();
  await expect(row.getByTestId('own-support-says')).toContainText(/^Smooth support on thin walls, made to lift off: about [\d.]+ g, \d+ min\. As a closed block: /, { timeout: 90_000 });
  await expect(row.getByTestId('own-support-kind')).toHaveText('Use a closed block');
  await row.getByTestId('own-support-kind').click();
  await expect(row.getByTestId('own-support-says')).toContainText(/^Smooth support, made to lift off: /, { timeout: 90_000 });
  // The samples, and what was found with them.
  await id(page, 'print-let-go').click();
  const [samples] = await Promise.all([page.waitForEvent('download', { timeout: 90_000 }), id(page, 'let-go-save').click()]);
  expect(strFromU8(unzipSync(readFileSync((await samples.path())!))['Metadata/model_settings.config']!)).toContain('Sample 7');
  for (const [n, easy, smooth, weak] of [[1, '2', '3', '2'], [2, '5', '4', '5']] as const) { await id(page, `let-go-${n}-easy`).selectOption(easy); await id(page, `let-go-${n}-smooth`).selectOption(smooth); await id(page, `let-go-${n}-weak`).selectOption(weak); }
  await expect(id(page, 'let-go-says')).toContainText('came off better in your print');
  // A sample that came loose while it printed is no success.
  await id(page, 'let-go-2-moved').check();
  await expect(id(page, 'let-go-says')).toContainText('stays the better choice');
  await id(page, 'let-go-2-moved').uncheck();
  await shot(id(page, 'let-go-test'), 'let-go-test');
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
  await id(page, 'let-go-done').click();
});

test('a figure is shared over two printers, a part moves with one click, and each printer has a file of its own', async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await split(page);
  // With loose pegs, as splits from before 2026-12-22 have them.
  await side(page, 'join', 'model-pegs');
  await id(page, 'join-all-peg').click();
  await page.evaluate(async () => { const at = '/src/split/model.ts', { useModel } = (await import(/* @vite-ignore */ at)) as { useModel: { setState: (f: (s: { pegs: object }) => object) => void } }; useModel.setState((s) => ({ pegs: { ...s.pegs, layout: 1 } })); });
  await expect(id(page, 'pegs-found')).toContainText(/loose peg/, { timeout: 90_000 });
  await toPrint(page);
  await id(page, 'print-printer').first().selectOption('N2S');
  await laid(page);
  // The smooth support below a part is saved with it and belongs to it: it is not counted here, its own test looks at it.
  const file = async (count: number) => {
    const got: { name: string; printer: string; parts: string[] }[] = [], take = async (d: Download) => { const z = unzipSync(readFileSync((await d.path())!)); got.push({ name: d.suggestedFilename(), printer: (JSON.parse(strFromU8(z['Metadata/project_settings.config']!)) as { printer_settings_id: string }).printer_settings_id, parts: strFromU8(z['Metadata/model_settings.config']!).split('<part ').slice(1).map((o) => /key="name" value="([^"]+)"/.exec(o)![1]!).filter((n) => !n.endsWith(', support')) }); };
    const all: Promise<void>[] = [], on = (d: Download) => void all.push(take(d));
    page.on('download', on);
    await expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 });
    await id(page, 'print-save').click();
    await expect.poll(() => all.length, { timeout: 120_000 }).toBe(count);
    await Promise.all(all);
    page.off('download', on);
    return got;
  };
  // The loose pegs only when they are ticked.
  expect((await file(1))[0]!.parts.sort()).toEqual(['Part 1', 'Part 2']);
  await id(page, 'print-pegs').check();
  await laid(page);
  // Everything that is printed, the loose pegs among it: nothing may be lost or made twice.
  const whole = (await file(1))[0]!.parts.sort();
  expect(whole).toHaveLength(3);
  expect(whole.some((n) => n.startsWith('Pegs ('))).toBe(true);
  await expect(id(page, 'goes-where')).toHaveCount(1);
  await id(page, 'two-on').check();
  const sides = id(page, 'two-side'), count = (k: number) => sides.nth(k).getByTestId('two-part').count();
  await expect(sides).toHaveCount(2, { timeout: 120_000 });
  const [a, b] = [await count(0), await count(1)];
  expect(Math.min(a, b)).toBeGreaterThan(0);
  await expect(sides.nth(0).getByTestId('two-time')).toContainText('≈', { timeout: 90_000 });
  await expect(sides.nth(1).getByTestId('goes-where')).toBeVisible({ timeout: 90_000 });
  // One list for each printer, none for all parts together, and one button.
  await expect(id(page, 'goes-where')).toHaveCount(2);
  await expect(id(page, 'print-save')).toHaveText('Save both files');
  await expect(page.getByRole('button', { name: /^Save (for|both|the file)/ })).toHaveCount(1);
  await laid(page);
  await expect(id(page, 'print-plate').first()).toContainText('A1, plate 1');
  await expect(id(page, 'print-plate').last()).toContainText('X2D, plate');
  await id(page, 'print-plate').last().click();
  await shot(id(page, 'two-printers'), 'two-printers');
  await settle(page);
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
  const both = await file(2);
  expect(both.map((f) => f.printer)).toEqual(['Bambu Lab A1 0.4 nozzle', 'Bambu Lab X2D 0.4 nozzle']);
  expect(both[0]!.name).not.toBe(both[1]!.name);
  expect(both.flatMap((f) => f.parts).sort()).toEqual(whole);
  // Both wait to be printed: that of the A1 took the place of the whole one before, and the other stands beside it.
  await expect(id(page, 'wait-one')).toHaveText([/Saved, not printed yet: (A1|X2D)/, /Saved, not printed yet: (A1|X2D)/]);
  for (const name of ['A1', 'X2D']) await expect(id(page, 'wait-one').filter({ hasText: `: ${name}` })).toHaveCount(1);
  await sides.nth(0).getByTestId('two-move').first().click();
  await expect(sides.nth(0).getByTestId('two-part')).toHaveCount(a - 1);
  await expect(sides.nth(1).getByTestId('two-part')).toHaveCount(b + 1);
  await expect(id(page, 'print-save')).toHaveText(a > 1 ? 'Save both files' : 'Save the file');
  const after = await file(a > 1 ? 2 : 1);
  expect(after.flatMap((f) => f.parts).sort()).toEqual(whole);
  // Another cut makes other parts: the page goes on with those.
  await id(page, 'two-on').uncheck();
  await expect(id(page, 'print-save')).toHaveText('Save for Bambu Studio');
  await expect(id(page, 'goes-where')).toHaveCount(1);
});

test('prints that came loose bring the warning earlier on that printer, and it goes back only when asked', async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  const known = async (loose: number, held: number) => {
    await page.evaluate(([l, h]) => {
      const one = (n: number, kept: string) => ({ about: 'held-on-plate', of: `p-${n}`, when: 1000 + n, app: '1.0.0', from: 'print', situation: { case: `p-${n}`, printer: 'bambu-lab-a1', brim: 'no', lever: 2.1 }, usual: 'held', proposed: 'held', kept });
      localStorage.setItem('charm-studio:learning', JSON.stringify({ version: 2, on: true, shared: false, forgotten: {}, decisions: [...Array.from({ length: l! }, (_, i) => one(i, 'came-loose')), ...Array.from({ length: h! }, (_, i) => one(50 + i, 'held'))] }));
    }, [loose, held]);
    await page.reload();
    await toSplit(page);
    await id(page, 'model-input').setInputFiles({ name: 'block.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(post(20, 46)) });
    await side(page, 'ready', 'model-size');
    await expect(id(page, 'model-height')).toBeVisible({ timeout: 60_000 });
    await id(page, 'model-height').fill('46');
    await id(page, 'model-height').press('Enter');
    await expect(id(page, 'model-busy')).toHaveCount(0);
    await toPrint(page);
    await id(page, 'print-printer').first().selectOption('N2S');
    await laid(page);
    await expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 });
  };
  await page.goto('/');
  // 46 mm tall on 20 mm: the usual rule leaves it alone, and one print that came loose changes nothing.
  const warning = id(page, 'hold-warning');
  await known(1, 0);
  await openCheck(page, 'held');
  await expect(warning).toHaveCount(0);
  // It is only said that a part like it came off, without a button as nothing is known that helped.
  await expect(id(page, 'came-off-before')).toContainText('a part came off the plate once before.');
  await expect(id(page, 'came-off-help')).toHaveCount(0);
  await known(2, 0);
  await openCheck(page, 'held');
  await expect(id(page, 'came-off-before')).toHaveCount(0);
  await expect(warning).toContainText('may come off the plate');
  await expect(id(page, 'hold-usual')).toHaveCount(0);
  await id(page, 'hold-why').click();
  await expect(id(page, 'help-text')).toContainText('This warning comes earlier than usual: 2 prints came loose on this printer.');
  await page.keyboard.press('Escape');
  // Many that held do not take it away. They make it an offer.
  await known(2, 4);
  await openCheck(page, 'held');
  await expect(warning).toContainText('may come off the plate');
  await shot(warning, 'hold-usual');
  await settle(page);
  expect((await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
  // What came loose on the A1 says nothing about another printer.
  await id(page, 'print-printer').first().selectOption('N6');
  await laid(page);
  await expect(warning).toHaveCount(0);
  await id(page, 'print-printer').first().selectOption('N2S');
  await laid(page);
  await id(page, 'hold-usual').click();
  await expect(warning).toHaveCount(0);
});

test('tiny parts go into a file of their own for a 0.2 mm nozzle, and never to the second nozzle', async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await toSplit(page);
  await id(page, 'model-input').setInputFiles({ name: 'post.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(post()) });
  await side(page, 'ready', 'model-size');
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 60_000 });
  await id(page, 'model-height').fill('60');
  await id(page, 'model-height').press('Enter');
  await expect(id(page, 'model-busy')).toHaveCount(0);
  // 10 mm and 50 mm long.
  await side(page, 'cut', 'model-cut');
  await id(page, 'model-cut-flat').click();
  await id(page, 'model-cut-at').fill('10');
  await id(page, 'model-cut-at').press('Enter');
  await id(page, 'model-cut-go').click();
  await expect(id(page, 'model-part')).toHaveCount(2);
  await toPrint(page);
  await id(page, 'print-printer').first().selectOption('N6');
  await laid(page);
  const files = async (count: number) => {
    const all: Download[] = [], on = (d: Download) => void all.push(d);
    page.on('download', on);
    await expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 });
    await id(page, 'print-save').click();
    await expect.poll(() => all.length, { timeout: 120_000 }).toBe(count);
    page.off('download', on);
    return Promise.all(all.map(async (d) => { const z = unzipSync(readFileSync((await d.path())!)), cfg = strFromU8(z['Metadata/model_settings.config']!), project = JSON.parse(strFromU8(z['Metadata/project_settings.config']!)) as { printer_settings_id: string }; return { name: d.suggestedFilename(), printer: project.printer_settings_id, parts: cfg.split('<object ').length - 1, maps: [...cfg.matchAll(/filament_maps" value="([^"]+)"/g)].map((m) => m[1]!) }; }));
  };
  // On by itself (owner, 2026-12-28), and off with one click.
  await expect(id(page, 'tiny-on')).toBeChecked();
  // The save button says why there are two files, and goes back to one.
  await expect(id(page, 'tiny-note')).toContainText(/from a second file, with a 0\.2 mm nozzle/);
  await id(page, 'tiny-one').click();
  await expect(id(page, 'tiny-on')).not.toBeChecked();
  await expect(id(page, 'tiny-note')).toHaveCount(0);
  await laid(page);
  // Also where the second nozzle may print parts.
  await id(page, 'second-nozzle').selectOption('parts');
  await laid(page);
  await expect(id(page, 'print-save')).toHaveText('Save for Bambu Studio');
  const whole = await files(1);
  await id(page, 'tiny-on').check();
  await expect(id(page, 'tiny-side')).toHaveCount(2, { timeout: 120_000 });
  await laid(page);
  await expect(id(page, 'print-save')).toHaveText('Save both files');
  await expect(id(page, 'print-plate').last()).toContainText('0.2 mm nozzle');
  await shot(id(page, 'tiny-file'), 'tiny-file');
  await settle(page);
  expect((await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
  const both = await files(2);
  expect(both.map((f) => f.printer)).toEqual(['Bambu Lab X2D 0.4 nozzle', 'Bambu Lab X2D 0.2 nozzle']);
  expect(both.map((f) => f.parts)).toEqual([1, 1]);
  expect(whole[0]!.parts).toBe(2);
  expect(both[0]!.name).not.toBe(both[1]!.name);
  for (const m of both[1]!.maps) expect(m).not.toContain('2');
  // Both wait, each by its own name.
  await expect(id(page, 'wait-one')).toHaveCount(2);
  await expect(id(page, 'wait-one').filter({ hasText: 'X2D, 0.2 mm nozzle' })).toHaveCount(1);
  // One or the other: over two printers they are not split by size.
  await id(page, 'two-on').check();
  await expect(id(page, 'tiny-on')).not.toBeChecked();
  await id(page, 'two-on').uncheck();
  await expect(id(page, 'print-save')).toHaveText('Save both files');
});

for (const [name, width, height, dark] of [['1440', 1440, 900, false], ['1440-dark', 1440, 900, true], ['768', 768, 1024, false], ['768-dark', 768, 1024, true]] as const) test(`the whole panel, ${name}`, async ({ page }) => {
  test.setTimeout(400_000);
  await page.addInitScript((t) => localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })), dark ? 'dark' : 'light');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await gate(page);
  await page.setViewportSize({ width, height });
  await toPrint(page);
  await id(page, 'print-printer').first().selectOption('N2S');
  await laid(page);
  await id(page, 'print-flat').uncheck();
  await laid(page);
  await expect(id(page, 'own-support-row').first()).toBeVisible({ timeout: 90_000 });
  await shot(id(page, 'print-quality'), `panel-top-${name}`);
  await shot(id(page, 'own-support'), `panel-support-${name}`);
  await id(page, 'two-on').check();
  await expect(id(page, 'two-side').getByTestId('goes-where').first()).toBeVisible({ timeout: 120_000 });
  await laid(page);
  await shot(id(page, 'two-printers'), `panel-two-${name}`);
  // Whichever plate is on view, the warning brings the part it names and its plate.
  const plates = id(page, 'print-plate'), view = id(page, 'print-view');
  await openCheck(page, 'held');
  await expect(plates).toHaveCount(2);
  for (const k of [0, 1]) {
    await plates.nth(k).click();
    await expect(view).not.toHaveAttribute('data-seen', /.*/);
    await id(page, 'hold-show').click();
    await expect(view).toHaveAttribute('data-seen', /./);
    const seen = (await view.getAttribute('data-seen'))!;
    await expect(id(page, 'hold-warning')).toContainText(seen);
    await expect(id(page, 'print-plates').getByRole('radio', { checked: true })).toHaveAttribute('title', new RegExp(seen));
  }
  await shot(id(page, 'hold-warning'), `hold-show-${name}`);
  await settle(page);
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
  expect((await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);
  // Read once, "Before you print" is closed the next time.
  await id(page, 'print-first').locator('summary').click();
  await id(page, 'print-back').click();
  await toPrint(page);
  await expect(id(page, 'print-first').locator('details')).not.toHaveAttribute('open', /.*/, { timeout: 30_000 });
  // The slicer makes support only when it is picked: its settings come with that, and closed.
  await expect(id(page, 'print-support')).toHaveValue('none');
  await expect(id(page, 'support-more')).toHaveCount(0);
  await id(page, 'print-support').selectOption('studio');
  await expect(id(page, 'support-more')).toBeVisible({ timeout: 30_000 });
  await expect(id(page, 'support-more')).not.toHaveAttribute('open', /.*/);
});
