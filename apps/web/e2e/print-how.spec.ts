/** How each part prints (W-83 c): chosen for all parts or for the one clicked on the plate, seen in colors on it, with what it takes before and after, and in the saved file. */
import { mkdirSync, readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { split } from './balls';
import { toPrint, toSplit } from './places';
import { axe, reach, settle, textSize } from './reach';

test.use({ actionTimeout: 30_000 });
const id = (page: Page, name: string): Locator => page.getByTestId(name), SHOTS = process.env.PRINT_SHOTS;
const laid = (page: Page) => expect(id(page, 'print-stage-note')).toBeHidden({ timeout: 90_000 });
async function shots(page: Page, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  for (const [size, width, height] of [['1440', 1440, 900], ['768', 768, 1024]] as const) for (const theme of ['light', 'dark'] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
    await id(page, 'how').scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOTS}/${name}-${size}-${theme}.png` });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}
async function saved(page: Page): Promise<Record<string, string>> {
  await expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 });
  // A thin neck under a heavy top may be asked about once, before the file is made.
  const file = page.waitForEvent('download', { timeout: 90_000 }), anyway = page.getByRole('button', { name: 'Save anyway' }), asked = anyway.waitFor({ timeout: 90_000 }).then(() => true, () => false);
  await id(page, 'print-save').click();
  if (await Promise.race([file.then(() => false), asked])) await anyway.click();
  const z = unzipSync(readFileSync((await (await file).path())!));
  return Object.fromEntries(['Metadata/layer_heights_profile.txt', 'Metadata/model_settings.config'].map((n) => [n.split('/')[1]!, strFromU8(z[n] ?? new Uint8Array())]));
}
const clean = async (page: Page) => {
  await settle(page);
  expect((await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
};
/** With letters twice as large, a wide font and a small window nothing is cut off. */
async function large(page: Page) {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.addStyleTag({ content: '* { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' });
  await textSize(page, 2);
  await settle(page);
  expect((await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);
}

test('layers by themselves: for all parts and for one, with the cost before and after', async ({ page }) => {
  test.setTimeout(400_000);
  // A mistake in what the graphics card is told shows here.
  const wrong: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error' && m.text().includes('THREE')) wrong.push(m.text()); });
  await page.goto('/');
  await split(page);
  await toPrint(page);
  await id(page, 'print-printer').first().selectOption('N2S');
  await expect(id(page, 'print-part-on')).toHaveCount(2, { timeout: 90_000 });
  await laid(page);
  // Nothing changed: nothing to compare, and even layers in the file.
  await expect(id(page, 'how-cost')).toHaveCount(0);
  expect((await saved(page))['layer_heights_profile.txt']).toBe('');
  // What variable layers would take is said before they are switched on.
  await expect(id(page, 'how-layer-time')).toContainText(/^Variable: (≈ .* more|hardly any more time)/, { timeout: 90_000 });
  await shots(page, 'layers-before');
  await clean(page);
  await id(page, 'how-layers-1').click();
  await expect(id(page, 'how-legend')).toBeVisible();
  await expect(page.locator('[data-testid=how-cost][data-known=true]')).toContainText(/Before.*Now.*(more|less)|About the same time and filament/, { timeout: 90_000 });
  const words = id(page, 'how-fine-words'), middle = await words.textContent();
  // The words follow the slider at once.
  // So do the colors on the parts, before the slider is let go and anything is laid out again. The graphics card draws them.
  await laid(page);
  const view = id(page, 'print-view'), slider = (await id(page, 'how-fine').boundingBox())!, before = await view.screenshot();
  await page.mouse.move(slider.x + slider.width / 2, slider.y + slider.height / 2);
  await page.mouse.down();
  await page.mouse.move(slider.x + 2, slider.y + slider.height / 2, { steps: 4 });
  await expect(words).not.toHaveText(middle!);
  await expect.poll(async () => (await view.screenshot()).equals(before)).toBe(false);
  await expect(id(page, 'print-stage-note')).toBeHidden();
  await page.mouse.up();
  await id(page, 'how-fine').focus();
  await page.keyboard.press('Home');
  await laid(page);
  await expect(page.locator('[data-testid=how-cost][data-known=true]')).toContainText('more', { timeout: 90_000 });
  await shots(page, 'layers-all');
  await clean(page);
  const all = (await saved(page))['layer_heights_profile.txt']!;
  // Both parts are of one color, so they are one object with one list.
  expect(all.split('\n').filter(Boolean)).toHaveLength(1);
  // One part alone goes back to even layers: said in words that the other one decides, as they are one object.
  const one = id(page, 'how-part');
  await one.selectOption({ index: 1 });
  await id(page, 'how-layers-0').click();
  await expect(id(page, 'how-others')).toContainText('has the same color');
  await laid(page);
  const mixed = (await saved(page))['layer_heights_profile.txt']!;
  expect(mixed.split('\n').filter(Boolean)).toHaveLength(1);
  expect(mixed).not.toBe(all);
  await expect(one.locator('option').nth(1)).toContainText('its own');
  await shots(page, 'layers-one');
  // One part left with settings of its own: still said which of them is meant.
  await id(page, 'print-part-on').nth(1).uncheck();
  await expect(one).toBeVisible();
  await expect(one.locator('option')).toHaveCount(2);
  // With nothing of its own and all chosen there is nothing to choose between, and a click on it changes nothing.
  await id(page, 'set-back-all').click();
  await one.selectOption('');
  await expect(one).toHaveCount(0);
  await laid(page);
  const box = (await view.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await id(page, 'how-layers-1').click();
  await expect(one).toHaveCount(0);
  await expect(id(page, 'set-changed')).toContainText('Save as my settings');
  await laid(page);
  // Shared over two printers, the parts are not shown in colors: no switch that does nothing.
  await id(page, 'print-part-on').nth(1).check();
  await laid(page);
  await expect(id(page, 'how-view')).toHaveCount(1);
  await id(page, 'two-on').check();
  await expect(id(page, 'how-view')).toHaveCount(0);
  await id(page, 'how-more').locator('summary').click();
  await expect(id(page, 'how-apart')).toBeVisible();
  expect(wrong).toEqual([]);
});

test('layers chosen by themselves, and hidden edges on the plate set back', async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto('/');
  await split(page);
  await toPrint(page);
  await id(page, 'print-printer').first().selectOption('N2S');
  await expect(id(page, 'print-part-on')).toHaveCount(2, { timeout: 90_000 });
  await laid(page);
  await expect(id(page, 'how-edges-words')).toHaveCount(0);
  await id(page, 'how-layers-2').click();
  await expect(id(page, 'how-legend')).toBeVisible();
  // Nothing to set: it is chosen by the part.
  await expect(id(page, 'how-fine')).toHaveCount(0);
  await laid(page);
  await id(page, 'how-edges-1').click();
  await expect(id(page, 'how-edges-words')).toContainText(/Set back|No hidden edge|trim the edge/);
  await laid(page);
  await shots(page, 'layers-automatic');
  await clean(page);
  const file = await saved(page);
  expect(file['layer_heights_profile.txt']!.split('\n').filter(Boolean)).toHaveLength(1);
  await id(page, 'set-back-all').click();
  await expect(id(page, 'how-edges-words')).toHaveCount(0);
  await laid(page);
  expect((await saved(page))['layer_heights_profile.txt']).toBe('');
});

test('fine layers from a height up, in the part that was chosen', async ({ page }) => {
  test.setTimeout(400_000);
  await page.goto('/');
  await split(page);
  await toPrint(page);
  await id(page, 'print-printer').first().selectOption('N2S');
  await expect(id(page, 'print-part-on')).toHaveCount(2, { timeout: 90_000 });
  await laid(page);
  const above = id(page, 'how-above'), from = id(page, 'how-above-from'), cost = page.locator('[data-testid=how-cost][data-known=true]');
  const lists = (text: string) => text.split('\n').filter(Boolean).map((l) => l.split('|')[1]!.split(';').map(Number)), thick = (list: readonly number[], up: boolean, at: number) => list.filter((_, i) => i % 2 === 1 && (up ? list[i - 1]! > at + 0.01 : list[i - 1]! <= at));
  await above.locator('summary').click();
  await expect(above).toContainText('Choose one part first');
  await id(page, 'how-part').selectOption({ index: 1 });
  await id(page, 'how-above-add').click();
  await expect(from).toBeVisible();
  await expect(id(page, 'how-above-words')).toContainText('Above it layers of 0.08 mm');
  await expect(id(page, 'how-legend')).toContainText('Thin, 0.08 mm');
  await laid(page);
  await expect(cost).toContainText('more', { timeout: 90_000 });
  await from.focus();
  await page.keyboard.press('ArrowRight');
  await laid(page);
  await shots(page, 'fine-from');
  await clean(page);
  const at = Number(await from.inputValue()), one = lists((await saved(page))['layer_heights_profile.txt']!);
  expect(one).toHaveLength(1);
  expect(new Set(thick(one[0]!, false, at))).toEqual(new Set([0.2]));
  expect(new Set(thick(one[0]!, true, at))).toEqual(new Set([0.08]));
  await id(page, 'how-above-remove').click();
  await expect(id(page, 'how-cost')).toHaveCount(0);
  await laid(page);
  expect((await saved(page))['layer_heights_profile.txt']).toBe('');
});

/** Turned about the vertical, y up: a foot, a neck 7 mm thick and a head, 70 mm high. */
function lamp(rows: readonly (readonly [r: number, y: number])[] = [[14, 0], [14, 10], [3.5, 12], [3.5, 26], [11, 36], [11, 70]]): string {
  const n = 40, v = rows.flatMap(([r, y]) => Array.from({ length: n }, (_, j) => `v ${r * Math.cos((2 * Math.PI * j) / n)} ${y} ${-r * Math.sin((2 * Math.PI * j) / n)} 0.2 0.4 0.8`)), f: string[] = [], low = v.length + 1, top = (rows.length - 1) * n;
  v.push('v 0 0 0 0.2 0.4 0.8', `v 0 ${rows.at(-1)![1]} 0 0.2 0.4 0.8`);
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < n; j++) { const a = i * n + j + 1, b = i * n + ((j + 1) % n) + 1; f.push(`f ${a} ${b} ${b + n}`, `f ${a} ${b + n} ${a + n}`); }
  for (let j = 0; j < n; j++) { const k = (j + 1) % n; f.push(`f ${low} ${k + 1} ${j + 1}`, `f ${low + 1} ${top + j + 1} ${top + k + 1}`); }
  return [...v, ...f].join('\n');
}
test('weak places with care: more walls in a thin neck and slower above it, said with the reason, and in the file', async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto('/');
  await toSplit(page);
  await id(page, 'model-input').setInputFiles({ name: 'lamp.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(lamp()) });
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 60_000 });
  await toPrint(page);
  await id(page, 'print-printer').first().selectOption('N2S');
  await laid(page);
  await expect(id(page, 'how-care-0')).toHaveAttribute('aria-checked', 'true');
  await expect(id(page, 'how-care-words')).toHaveCount(0);
  expect((await saved(page))['model_settings.config']).not.toContain('modifier_part');
  await id(page, 'how-care-1').click();
  await expect(id(page, 'how-care-words')).toHaveText(/^4 walls in thin places, as they break first\. Slower from \d+ mm up, as it sways there\.$/, { timeout: 90_000 });
  // So small a layer waits to cool anyway, so it may take no longer.
  await expect(page.locator('[data-testid=how-cost][data-known=true]')).toContainText(/Before.*Now.*more|About the same time and filament/, { timeout: 90_000 });
  await laid(page);
  await shots(page, 'care');
  await clean(page);
  const helpers = (await saved(page))['model_settings.config']!.split('<part ').slice(1).map((p) => p.split('</part>')[0]!).filter((p) => p.includes('subtype="modifier_part"'));
  expect(helpers.map((p) => /key="(outer_wall_speed|wall_loops)"/.exec(p)?.[1])).toEqual(['outer_wall_speed', 'wall_loops']);
  await id(page, 'how-care-0').click();
  await expect(id(page, 'how-care-words')).toHaveCount(0);
  await laid(page);
  expect((await saved(page))['model_settings.config']).not.toContain('modifier_part');
});

/** A head, 16 mm wide, on a neck of 10 mm that widens fast below it, as a chin does. */
const head = (): string => lamp([[12, 0], [12, 3], [5, 5], [5, 20], [5.5, 20.25], [6, 20.6], [6.5, 21], [7, 21.6], [7.5, 22.4], [8, 24], [8, 34]]);
test('smooth undersides: off at first, then small ramps, said in words and in the file', async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto('/');
  await toSplit(page);
  await id(page, 'model-input').setInputFiles({ name: 'head.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(head()) });
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 60_000 });
  await toPrint(page);
  await id(page, 'print-printer').first().selectOption('N2S');
  await laid(page);
  await expect(id(page, 'how-under-0')).toHaveAttribute('aria-checked', 'true');
  await expect(id(page, 'how-under-words')).toHaveCount(0);
  await id(page, 'how-under-1').click();
  await expect(id(page, 'how-under-words')).toHaveText(/^Small ramps at \d+ places?, the longest \d\.\d mm\.$/, { timeout: 90_000 });
  await laid(page);
  await shots(page, 'under');
  await clean(page);
  const pieces = [...(await saved(page))['model_settings.config']!.matchAll(/<part id="\d+" subtype="(\w+)">/g)].map((m) => m[1]);
  expect(pieces).toEqual(['normal_part', 'negative_part', 'normal_part']);
  await id(page, 'how-under-0').click();
  await expect(id(page, 'how-under-words')).toHaveCount(0);
  await laid(page);
  expect((await saved(page))['model_settings.config']).not.toContain('negative_part');
});

test('filling that changes: a level, and a place of one’s own in the part that was clicked', async ({ page }) => {
  test.setTimeout(400_000);
  await page.goto('/');
  await split(page);
  await toPrint(page);
  await id(page, 'print-printer').first().selectOption('N2S');
  await expect(id(page, 'print-part-on')).toHaveCount(2, { timeout: 90_000 });
  await laid(page);
  const modifiers = (cfg: string): string[] => cfg.split('<part ').slice(1).filter((p) => p.includes('subtype="modifier_part"')).map((p) => /key="sparse_infill_density" value="([^"]*)"/.exec(p)![1]!);
  // Variable is the normal one first; how much is one more click.
  await id(page, 'how-fill-on').click();
  await expect(id(page, 'how-level-normal')).toHaveAttribute('aria-checked', 'true');
  await id(page, 'how-level-strong').click();
  await expect(id(page, 'how-fill-words')).toContainText('70 %');
  await expect(id(page, 'how-legend')).toContainText('25 %');
  const cost = page.locator('[data-testid=how-cost][data-known=true]');
  await expect(cost).toContainText('more', { timeout: 90_000 });
  await laid(page);
  await shots(page, 'filling-all');
  const strong = modifiers((await saved(page))['model_settings.config']!);
  expect(strong.length).toBeGreaterThan(0);
  expect(new Set(strong)).toEqual(new Set(['70%']));
  await id(page, 'how-fill-even').click();
  // A place of one's own asks for a part: a click on the plate chooses it.
  await id(page, 'how-more').locator('summary').click();
  await expect(id(page, 'how-more')).toContainText('Choose one part first');
  await laid(page);
  const view = (await page.locator('.print-view canvas').boundingBox())!;
  await expect(async () => {
    for (const x of [0.35, 0.4, 0.45, 0.3]) { await page.mouse.click(view.x + x * view.width, view.y + 0.52 * view.height); if ((await id(page, 'how-part').inputValue()) !== '') return; }
    throw new Error('no part was chosen');
  }).toPass({ timeout: 20_000 });
  await id(page, 'how-place-add').click();
  await expect(id(page, 'how-place-full-words')).toHaveText('50 %');
  await id(page, 'how-place-full').focus();
  await page.keyboard.press('End');
  await expect(id(page, 'how-place-full-words')).toHaveText('100 %');
  await laid(page);
  await expect(cost).toContainText('more', { timeout: 90_000 });
  await shots(page, 'filling-place');
  await clean(page);
  expect(modifiers((await saved(page))['model_settings.config']!)).toEqual(['100%']);
  await id(page, 'how-place-remove').click();
  await expect(id(page, 'how-cost')).toHaveCount(0);
  await laid(page);
  expect(modifiers((await saved(page))['model_settings.config']!)).toEqual([]);
  await id(page, 'how-place-add').click();
  await id(page, 'how-layers-1').click();
  await expect(id(page, 'how-fine')).toBeVisible();
  await large(page);
});

test('print order: numbers on the parts, moved with the keys or dragged, and one press back', async ({ page }) => {
  test.setTimeout(400_000);
  await page.goto('/');
  await split(page);
  await toPrint(page);
  await id(page, 'print-printer').first().selectOption('N2S');
  await expect(id(page, 'print-part-on')).toHaveCount(2, { timeout: 90_000 });
  await laid(page);
  // One color is one object: there is no order to choose.
  await expect(id(page, 'how-order')).toHaveCount(0);
  await expect(id(page, 'how-together')).toContainText('one color on each plate');
  // Printed all together there is none either, and one click changes that.
  await id(page, 'print-order-layers').click();
  await laid(page);
  await expect(id(page, 'how-together')).toContainText('all together');
  await id(page, 'how-in-turn').click();
  await expect(id(page, 'print-order-normal')).toHaveAttribute('aria-checked', 'true');
  await laid(page);
  await expect(id(page, 'how-order-now')).toHaveText('lowest first');
  await id(page, 'how-order').locator('summary').click();
  const rows = id(page, 'how-order-list').locator('li'), tags = page.locator('.parts-tag');
  await expect(rows).toHaveCount(2, { timeout: 90_000 });
  await expect(tags).toHaveText(['1', '2']);
  const order = async (): Promise<string[]> => [...((await saved(page))['model_settings.config']!).matchAll(/<object [^>]*>\s*<metadata key="name" value="([^"]*)"/g)].map((m) => m[1]!);
  const names = await rows.locator('span').allTextContents(), usual = await order();
  expect(usual).toEqual(names);
  await id(page, 'how-grip').first().focus();
  await page.keyboard.press('ArrowDown');
  await expect(rows.locator('span')).toHaveText([...names].reverse());
  await laid(page);
  await expect(rows.locator('span')).toHaveText([...names].reverse());
  expect(await order()).toEqual([...names].reverse());
  await expect(id(page, 'how-order-now')).toHaveText('your own');
  await shots(page, 'order');
  await clean(page);
  // Shared over two printers it counts there too, and the page says so.
  await id(page, 'two-on').check();
  await expect(id(page, 'how-shared-order')).toContainText('Your own print order counts in both files', { timeout: 90_000 });
  await id(page, 'two-on').uncheck();
  await id(page, 'how-order').locator('summary').click();
  await expect(rows.locator('span')).toHaveText([...names].reverse(), { timeout: 90_000 });
  // Dragged back by its handle.
  const from = (await id(page, 'how-grip').nth(1).boundingBox())!, to = (await rows.first().boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2, to.y + to.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect(rows.locator('span')).toHaveText(names);
  await laid(page);
  expect(await order()).toEqual(usual);
});

test('print order: a warning at once when the printer would hit a part, no file, and one press puts it right', async ({ page }) => {
  test.setTimeout(400_000);
  // The figure is too low for the rod of any printer. Here the one on the right is in its way while the one on the left is not done; the rule itself has its own test (packages/bambu3mf/test/turns.test.ts).
  let taken = 0;
  await page.route('**/bambu3mf/src/turns.ts*', async (route) => {
    taken++;
    const r = await route.fetch(), text = await r.text(), changed = text.replace('a.high > underRodMm', 'a.x0 > order[order.length - 1].x0');
    expect(changed).not.toBe(text);
    await route.fulfill({ response: r, body: changed });
  });
  await page.goto('/');
  await split(page);
  await toPrint(page);
  await id(page, 'print-printer').first().selectOption('N2S');
  await expect(id(page, 'print-part-on')).toHaveCount(2, { timeout: 90_000 });
  await id(page, 'print-order-normal').click();
  await laid(page);
  await id(page, 'how-order').locator('summary').click();
  await expect(id(page, 'how-order-list').locator('li')).toHaveCount(2, { timeout: 90_000 });
  await expect(id(page, 'how-wrong')).toHaveCount(0);
  expect(taken).toBeGreaterThan(0);
  await id(page, 'how-grip').first().focus();
  await page.keyboard.press('ArrowDown');
  await expect(id(page, 'how-wrong')).toContainText('The rod of the print head would hit it');
  await expect(page.locator('.parts-tag[data-wrong]')).toHaveText(['1']);
  await laid(page);
  await expect(id(page, 'print-save')).toBeDisabled();
  await shots(page, 'order-wrong');
  await clean(page);
  await id(page, 'how-order-usual').click();
  await expect(id(page, 'how-wrong')).toHaveCount(0);
  await expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 });
  await id(page, 'how-grip').first().focus();
  await page.keyboard.press('ArrowDown');
  await expect(id(page, 'how-wrong')).toBeVisible();
  await large(page);
});

test('a change taken back while its plates are laid out: what the way takes is still worked out', async ({ page }) => {
  test.setTimeout(240_000);
  // The answers of the workers can be kept waiting, so that there is time to take the change back.
  await page.addInitScript(() => {
    const w = window as unknown as { looks: number; slowMs: number }, send = Worker.prototype.postMessage as (m: unknown, t: Transferable[]) => void, listen = Worker.prototype.addEventListener as (k: string, f: (e: Event) => void, o?: unknown) => void;
    w.looks = w.slowMs = 0;
    Worker.prototype.postMessage = function (this: Worker, m: unknown, t: Transferable[]) { if ((m as { path?: string[] } | null)?.path?.[0] === 'figureLook') w.looks++; send.call(this, m, t); } as Worker['postMessage'];
    Worker.prototype.addEventListener = function (this: Worker, k: string, f: (e: Event) => void, o?: unknown) { listen.call(this, k, k === 'message' && typeof f === 'function' ? (e: Event) => { if (w.slowMs) setTimeout(() => f(e), w.slowMs); else f(e); } : f, o); } as Worker['addEventListener'];
  });
  await page.goto('/');
  await split(page);
  await toPrint(page);
  await id(page, 'print-printer').first().selectOption('N2S');
  await laid(page);
  await id(page, 'how-fill-on').click();
  await expect(page.locator('[data-testid=how-cost][data-known=true]')).toHaveCount(1, { timeout: 90_000 });
  await laid(page);
  const looks = () => page.evaluate(() => (window as unknown as { looks: number }).looks), slow = (ms: number) => page.evaluate((v) => { (window as unknown as { slowMs: number }).slowMs = v; }, ms);
  const names = (what: 'new' | 'other' | 'back') => page.evaluate(async (what) => {
    const { useModel } = await import('/src/split/model.ts' as string), w = window as unknown as { kept: object };
    if (what === 'new') w.kept = { ...useModel.getState().names, new: 'new' };
    useModel.setState({ names: what === 'other' ? { ...w.kept, new: 'other' } : w.kept });
  }, what);
  // Another name asks for the plates again; what it takes is not told yet when the next change comes.
  let before = await looks();
  await names('new');
  await expect.poll(looks, { timeout: 60_000 }).toBeGreaterThan(before);
  await laid(page);
  await slow(3000);
  before = await looks();
  await names('other');
  await expect.poll(looks, { timeout: 60_000 }).toBeGreaterThan(before);
  await names('back');
  await slow(0);
  await expect(page.locator('[data-testid=how-cost][data-known=true]')).toHaveCount(1, { timeout: 60_000 });
  await laid(page);
});
