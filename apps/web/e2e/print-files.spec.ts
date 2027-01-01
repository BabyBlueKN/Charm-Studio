/** Many files, many plates (W-83 a): parts of several files on shared plates, moved, held and left out, in one project. */
import { readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { expect, test, type Download, type Locator, type Page } from '@playwright/test';
import { openCheck } from './checks';
import { axe, reach, settle } from './reach';
import { toPrint } from './places';
test.use({ actionTimeout: 30_000 });
const id = (page: Page, name: string): Locator => page.getByTestId(name);
const shot = async (page: Page, name: string) => { if (process.env.PRINT_SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.PRINT_SHOTS}/${name}.png` }); } };
const CORNERS = [0, 1, 2, 3, 4, 5, 6, 7], FACES = [[1, 3, 4], [1, 4, 2], [5, 6, 8], [5, 8, 7], [1, 2, 6], [1, 6, 5], [3, 7, 8], [3, 8, 4], [1, 5, 7], [1, 7, 3], [2, 4, 8], [2, 8, 6]];
const corner = (i: number, [w, d, h]: number[]): number[] => [i & 1 ? w! : 0, i & 2 ? d! : 0, i & 4 ? h! : 0];
const obj = (name: string, size: number[], rgb: string) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from([...CORNERS.map((i) => `v ${corner(i, size).join(' ')} ${rgb}`), ...FACES.map((f) => `f ${f.join(' ')}`)].join('\n')) });
const stl = (name: string, size: number[]) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(`solid a\n${FACES.map((f) => `facet normal 0 0 0\nouter loop\n${f.map((v) => `vertex ${corner(v - 1, size).join(' ')}`).join('\n')}\nendloop\nendfacet`).join('\n')}\nendsolid a`) });
/** A table on one leg: its top hangs over all round. In this kind of file y is up. */
const TABLE = { name: 'Red table.obj', mimeType: 'application/octet-stream', buffer: Buffer.from([[[-6, -6, 0], [12, 12, 20]], [[-25, -25, 19], [50, 50, 5]]].map(([at, size], k) => [...CORNERS.map((i) => corner(i, size!).map((v, a) => v + at![a]!)).map(([x, y, z]) => `v ${x} ${z} ${-y!} 0.9 0.1 0.1`), ...FACES.map((f) => `f ${f.map((v) => v + 8 * k).join(' ')}`)].join('\n')).join('\n')) };
const FILES = [obj('Red box.obj', [30, 30, 12], '0.9 0.1 0.1'), obj('Blue box.obj', [20, 40, 8], '0.1 0.2 0.9'), stl('Plain block.stl', [25, 25, 20])];
const ready = (page: Page) => expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 });
/** By its name alone: an open row also names the parts that print as one object with it. */
const row = (page: Page, name: string) => id(page, 'sheet-part').filter({ has: id(page, 'sheet-name').filter({ hasText: name }) });
const plates = (page: Page) => page.locator('.plate-list button');
async function saved(page: Page): Promise<Record<string, Uint8Array>> {
  await ready(page);
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 90_000 }), id(page, 'print-save').click()]);
  return unzipSync(new Uint8Array(readFileSync((await d.path())!)));
}
async function names(page: Page): Promise<string[]> {
  const z = await saved(page);
  return strFromU8(z['Metadata/model_settings.config']!).split('<part ').slice(1).map((p) => /key="name" value="([^"]+)"/.exec(p)![1]!).sort();
}
/** What a saved file says it is for. */
async function madeFor(d: Download): Promise<{ file: string; printer: string; nozzles: string[]; types: string[]; layer: string }> {
  const s = JSON.parse(strFromU8(unzipSync(new Uint8Array(readFileSync((await d.path())!)))['Metadata/project_settings.config']!)) as Record<string, string | string[]>, list = (v: string | string[] | undefined): string[] => [...new Set([v ?? []].flat())];
  return { file: d.suggestedFilename(), printer: String(s.printer_model), nozzles: list(s.nozzle_diameter), types: list(s.filament_type), layer: String(s.layer_height) };
}
/** Saves, and opens every file that comes. */
async function savedFor(page: Page, count: number) {
  await ready(page);
  const got: Download[] = [], take = (d: Download): void => void got.push(d);
  page.on('download', take);
  await id(page, 'print-save').click();
  await expect.poll(() => got.length, { timeout: 90_000 }).toBe(count);
  page.off('download', take);
  return (await Promise.all(got.map(madeFor))).sort((a, b) => a.file.localeCompare(b.file));
}
async function open(page: Page, theme = 'light') {
  await page.addInitScript((t) => { localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })); localStorage.setItem('charm-studio:splitter-printer', 'N2S'); }, theme);
  await page.goto('/');
  await toPrint(page);
  await id(page, 'sheet-open').click();
  await expect(id(page, 'sheet-start')).toBeVisible();
}

test('several files at once: one project, a part on another plate, held there, copies, and one that is printed already', async ({ page }) => {
  test.setTimeout(400_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page);
  await id(page, 'sheet-input').setInputFiles([...FILES, { name: 'Notes.txt', mimeType: 'text/plain', buffer: Buffer.from('no') }]);
  await expect(id(page, 'sheet-file')).toHaveCount(3, { timeout: 60_000 });
  await expect(id(page, 'sheet-problem')).toContainText('Notes.txt');
  await expect(id(page, 'print-filament')).toHaveCount(3);
  await ready(page);
  await expect(plates(page)).toHaveCount(1);
  await shot(page, 'files-light');
  const all = await names(page);
  expect(all).toHaveLength(3);

  // To a plate of its own, and it stays there when the rest is arranged again.
  await row(page, 'Red box').getByTestId('sheet-name').click();
  await id(page, 'sheet-plate').selectOption({ label: 'New plate' });
  await expect(plates(page)).toHaveCount(2, { timeout: 60_000 });
  await ready(page);
  const red = plates(page).nth(Number((await row(page, 'Red box').innerText()).match(/plate (\d)/)![1]) - 1);
  await red.click();
  await id(page, 'sheet-hold-plate').check();
  await id(page, 'sheet-arrange').click();
  await ready(page);
  await expect(plates(page)).toHaveCount(2);
  await expect(row(page, 'Red box')).toContainText('held');
  await shot(page, 'files-held');
  // Only the part is held: the others come beside it again.
  await id(page, 'sheet-hold-plate').uncheck();
  await id(page, 'sheet-hold').check();
  await id(page, 'sheet-arrange').click();
  await expect(plates(page)).toHaveCount(1, { timeout: 60_000 });

  // Three of one, none of another.
  await id(page, 'sheet-copies').fill('3');
  await id(page, 'sheet-copies').press('Enter');
  await row(page, 'Blue box').getByTestId('sheet-print').uncheck();
  await expect(row(page, 'Blue box')).toContainText('not printed');
  const some = await names(page);
  expect(some).toHaveLength(4);
  expect(some.some((n) => n.includes('Blue box'))).toBe(false);

  await page.getByRole('button', { name: 'Remove Plain block.stl' }).click();
  await expect(id(page, 'sheet-file')).toHaveCount(2);
  await id(page, 'print-back').click();
  await expect(id(page, 'print-nothing')).toBeVisible();
  expect(errors).toEqual([]);
});

test('a part is moved by dragging its name to another plate, and on the plate itself', async ({ page }) => {
  test.setTimeout(300_000);
  await open(page);
  await id(page, 'sheet-input').setInputFiles(FILES);
  await expect(id(page, 'sheet-file')).toHaveCount(3, { timeout: 60_000 });
  await ready(page);
  await row(page, 'Red box').getByTestId('sheet-name').click();
  await id(page, 'sheet-plate').selectOption({ label: 'New plate' });
  await expect(plates(page)).toHaveCount(2, { timeout: 60_000 });
  await ready(page);
  const at = (await row(page, 'Red box').innerText()).match(/plate (\d)/)![1]!, blue = (await row(page, 'Blue box').innerText()).match(/plate (\d)/)![1]!;
  expect(at).not.toBe(blue);
  // By itself on a plate it stands in the middle, and goes where the mouse takes it.
  await plates(page).nth(Number(at) - 1).click();
  const places = async () => { const z = await saved(page); return [...strFromU8(z['3D/3dmodel.model']!).matchAll(/<item [^>]*transform="([^"]+)"/g)].map((m) => m[1]!).sort(); }, before = await places(), box = (await page.locator('.print-stage canvas').first().boundingBox())!, x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 60, y + 10, { steps: 6 });
  await page.mouse.move(x + 120, y + 20, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(600);
  const after = await places();
  expect(after).toHaveLength(3);
  expect(after.filter((t) => !before.includes(t)), 'only the one that was dragged').toHaveLength(1);
  await row(page, 'Blue box').locator('.sheet-line').dragTo(plates(page).nth(Number(at) - 1));
  await expect.poll(async () => { const of = async (n: string) => (await row(page, n).innerText()).match(/plate (\d)/)?.[1]; return (await of('Blue box')) === (await of('Red box')); }, { timeout: 60_000 }).toBe(true);
  await ready(page);
});

test('all plates beside each other: what each takes, and a part goes to another by mouse and by keys', async ({ page }) => {
  test.setTimeout(400_000);
  const errors: string[] = [], cards = id(page, 'all-plate'), on = (name: string) => cards.filter({ has: page.locator(`.plate-part[aria-label^="${name}"]`) }), part = (name: string) => page.locator(`.plate-part[aria-label^="${name}"]`);
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page, process.env.PRINT_THEME ?? 'light');
  await id(page, 'sheet-input').setInputFiles([...FILES, TABLE]);
  await expect(id(page, 'sheet-file')).toHaveCount(4, { timeout: 60_000 });
  await ready(page);
  await id(page, 'view-all').click();
  await expect(cards).toHaveCount(1);
  await expect(page.locator('.plate-part')).toHaveCount(4);
  await expect(id(page, 'all-plate-takes')).toHaveText(/^≈ .*(min|h), \d+ g$/);
  await expect(cards.locator('.print-dots i')).toHaveCount(3);
  const before = await id(page, 'all-plate-takes').innerText();

  // With the mouse, to a plate that is not there yet.
  await part('Blue box').dragTo(id(page, 'all-plate-new'));
  await expect(cards).toHaveCount(2, { timeout: 60_000 });
  await ready(page);
  await expect(on('Blue box').locator('.plate-part')).toHaveCount(1);
  await expect(on('Blue box').locator('.print-dots i')).toHaveCount(1);
  await expect(on('Red box').locator('.plate-part')).toHaveCount(3);
  expect(await on('Red box').getByTestId('all-plate-takes').innerText()).not.toBe(before);
  // And from one picture to the other.
  await part('Plain block').dragTo(on('Blue box'));
  await expect(on('Blue box').locator('.plate-part')).toHaveCount(2, { timeout: 60_000 });
  await ready(page);
  await settle(page);
  expect([...await axe(page), ...await reach(page)].map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);
  await shot(page, 'all-plates');

  // The arrow keys do the same, and stay with the part: back to where it was before, and here again.
  const first = (await on('Red table').getByTestId('all-plate-open').innerText()) === 'Plate 1', there = first ? 'ArrowLeft' : 'ArrowRight', back = first ? 'ArrowRight' : 'ArrowLeft';
  await part('Plain block').focus();
  await page.keyboard.press(there);
  await expect(on('Blue box').locator('.plate-part')).toHaveCount(1, { timeout: 60_000 });
  await ready(page);
  await expect(part('Plain block')).toBeFocused();
  await page.keyboard.press(back);
  await expect(on('Blue box').locator('.plate-part')).toHaveCount(2, { timeout: 60_000 });
  await ready(page);
  // Enter chooses it in the list; its plate's name shows that plate alone.
  await page.keyboard.press('Enter');
  await expect(row(page, 'Plain block').getByTestId('sheet-more')).toBeVisible();
  await expect(part('Plain block')).toHaveAttribute('aria-pressed', 'true');
  await on('Blue box').getByTestId('all-plate-open').click();
  await expect(id(page, 'all-plates')).toHaveCount(0);
  await expect(plates(page)).toHaveCount(2);
  await expect(page.locator('.plate-list button.on')).toHaveAttribute('title', /Blue box/);
  await expect(id(page, 'plate-takes')).toHaveCount(2);
  expect(errors).toEqual([]);
});

test('each way to arrange says what it takes before it is taken, one Undo goes back, and a second printer takes its share', async ({ page }) => {
  test.setTimeout(400_000);
  const errors: string[] = [], way = (name: string): Locator => id(page, `arrange-${name}`), known = () => expect(id(page, 'arrange-ways')).toHaveAttribute('data-known', 'true', { timeout: 120_000 });
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page);
  await id(page, 'sheet-input').setInputFiles([...FILES, stl('Dot.stl', [8, 8, 4])]);
  await expect(id(page, 'sheet-file')).toHaveCount(4, { timeout: 60_000 });
  // So small a file is taken for one in other units, until its height is given.
  const high = id(page, 'sheet-file').filter({ hasText: 'Dot' }).getByTestId('sheet-height');
  await high.fill('4');
  await high.press('Enter');
  await expect(way('small')).toBeVisible();
  await ready(page);
  await known();
  await expect(way('plates')).toHaveAttribute('aria-checked', 'true');
  await expect(way('plates')).toContainText('1 plate, 2 changes');
  await expect(way('colour')).toContainText('3 plates, no changes');
  await expect(way('figure')).toContainText('4 plates');
  await shot(page, 'arrange-light');
  await way('colour').click();
  await expect(plates(page)).toHaveCount(3, { timeout: 60_000 });
  await ready(page);
  await id(page, 'arrange-undo').click();
  await expect(plates(page)).toHaveCount(1, { timeout: 60_000 });
  await expect(id(page, 'arrange-undo')).toHaveCount(0);
  // The fastest is one of the others, and says which.
  await way('fast').click();
  await ready(page);
  await expect(way('fast')).toContainText(/, (fewest plates|by color|by height|by file)/);
  // Small parts have a file for the finer nozzle.
  await way('small').click();
  await expect(plates(page).filter({ hasText: '0.2 mm nozzle' })).toHaveCount(1, { timeout: 60_000 });
  await ready(page);
  await shot(page, 'arrange-small');
  const A1 = { printer: 'Bambu Lab A1', nozzles: ['0.4'], types: ['PLA'] }, plain = (list: Awaited<ReturnType<typeof savedFor>>) => list.map(({ layer: _, ...f }) => f), two = await savedFor(page, 2);
  expect(plain(two)).toEqual([{ file: 'Several files, 0.2 mm nozzle.3mf', ...A1, nozzles: ['0.2'] }, { file: 'Several files, 0.4 mm nozzle.3mf', ...A1 }]);
  expect(Number(two[0]!.layer)).toBeLessThan(Number(two[1]!.layer));
  // Only the small one is left: it still gets the finer nozzle, and the page says so.
  for (const name of ['Red box', 'Blue box', 'Plain block']) await row(page, name).getByTestId('sheet-print').uncheck();
  await expect(plates(page)).toHaveCount(1, { timeout: 60_000 });
  await ready(page);
  await expect(way('small')).toHaveCount(0);
  await expect(page.locator('.print-from')).toContainText('0.2 mm nozzle');
  expect(plain(await savedFor(page, 1))).toEqual([{ file: 'Several files, 0.2 mm nozzle.3mf', ...A1, nozzles: ['0.2'] }]);
  for (const name of ['Red box', 'Blue box', 'Plain block']) await row(page, name).getByTestId('sheet-print').check();
  // What was moved by hand is told beside the ways.
  await way('plates').click();
  await ready(page);
  await row(page, 'Red box').getByTestId('sheet-name').click();
  await id(page, 'sheet-plate').selectOption({ label: 'New plate' });
  await expect(plates(page)).toHaveCount(2, { timeout: 60_000 });
  await ready(page);
  await expect(way('hand')).toHaveAttribute('aria-checked', 'true');
  await expect(way('hand')).toContainText('2 plates');
  await id(page, 'sheet-hold').check();
  await ready(page);
  // Two printers: both have something to do, each in a file of its own.
  await id(page, 'share-on').check();
  await expect(id(page, 'share-side')).toHaveCount(2, { timeout: 90_000 });
  await ready(page);
  await shot(page, 'arrange-two');
  // A held part keeps its printer, and the list says why.
  await expect(id(page, 'sheet-printer')).toBeDisabled();
  await expect(id(page, 'sheet-printer-why')).toContainText('Hold it here');
  // With two printers the box is there only while the part is held, so it goes with the click.
  await id(page, 'sheet-hold').click();
  await expect(id(page, 'sheet-printer')).toBeEnabled();
  await expect(id(page, 'sheet-printer-why')).toHaveCount(0);
  await ready(page);
  await known();
  const printer = id(page, 'sheet-printer'), was = await printer.inputValue();
  await printer.selectOption(was === '0' ? '1' : '0');
  await ready(page);
  await expect(printer).toHaveValue(was === '0' ? '1' : '0', { timeout: 60_000 });
  expect(plain(await savedFor(page, 2))).toEqual([{ file: 'Several files, A1.3mf', ...A1 }, { file: 'Several files, X2D.3mf', ...A1, printer: 'Bambu Lab X2D' }]);
  // All of them to the second one: one file, for that printer, and each part can still be sent back.
  for (const name of ['Red box', 'Blue box', 'Plain block', 'Dot']) {
    if (!await row(page, name).getByTestId('sheet-more').count()) await row(page, name).getByTestId('sheet-name').click();
    await id(page, 'sheet-printer').selectOption('1');
    await ready(page);
    await expect(id(page, 'sheet-printer')).toHaveValue('1', { timeout: 60_000 });
  }
  await expect(page.locator('.print-from')).toContainText('X2D');
  await expect(id(page, 'share-side')).toHaveCount(1);
  expect(plain(await savedFor(page, 1))).toEqual([{ file: 'Several files, X2D.3mf', ...A1, printer: 'Bambu Lab X2D' }]);
  await id(page, 'sheet-printer').selectOption('0');
  await expect(id(page, 'share-side')).toHaveCount(2, { timeout: 90_000 });
  expect(errors).toEqual([]);
});

test('support is painted at the part, single parts print their own way, and it is known the next time', async ({ page }) => {
  test.setTimeout(300_000);
  const errors: string[] = [], painted = async () => Number(await id(page, 'support-view').getAttribute('data-painted')), marks = async () => Object.entries(await saved(page)).filter(([n]) => n.endsWith('.model')).reduce((n, [, b]) => n + (strFromU8(b).match(/paint_supports="[^"]+"/g) ?? []).length, 0);
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page);
  await id(page, 'sheet-input').setInputFiles([TABLE, FILES[1]!]);
  await expect(id(page, 'sheet-file')).toHaveCount(2, { timeout: 60_000 });
  await ready(page);
  // Support of the slicer only when somebody picks it.
  await expect(id(page, 'print-support')).toHaveValue('none');
  await id(page, 'print-support').selectOption('studio');
  await ready(page);
  await row(page, 'Red table').getByTestId('sheet-name').click();
  // On its leg, so that its top hangs over.
  await id(page, 'sheet-flat').click();
  await expect(id(page, 'sheet-flat')).not.toBeChecked();
  await ready(page);
  await id(page, 'sheet-paint').click();
  await expect(id(page, 'support-stage')).toBeVisible();
  await expect(id(page, 'support-done')).toBeEnabled({ timeout: 60_000 });
  await expect(id(page, 'print-save')).toBeDisabled();
  const stroke = async () => { const box = (await id(page, 'support-view').boundingBox())!, x = box.x + box.width / 2, y = box.y + box.height / 2; await page.mouse.move(x - 60, y - 70); await page.mouse.down(); await page.mouse.move(x, y - 80, { steps: 4 }); await page.mouse.move(x + 60, y - 70, { steps: 4 }); await page.mouse.up(); };
  await stroke();
  await expect.poll(painted, { timeout: 30_000 }).toBeGreaterThan(0);
  await settle(page);
  await shot(page, 'support-light');
  await expect(id(page, 'support-cost')).toContainText('less than without painting', { timeout: 15_000 });
  expect([...await axe(page), ...await reach(page)].map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);
  await id(page, 'support-undo').click();
  await expect.poll(painted).toBe(0);
  await expect(id(page, 'support-undo')).toBeDisabled();
  // One click for the whole underside, which is two triangles.
  await id(page, 'support-tool').getByRole('radio', { name: 'Whole area' }).click();
  await expect(id(page, 'support-size')).toBeDisabled();
  { const box = (await id(page, 'support-view').boundingBox())!; await page.mouse.click(box.x + box.width / 2 - 60, box.y + box.height / 2 - 70); }
  await expect.poll(painted, { timeout: 30_000 }).toBe(6);
  await settle(page);
  await shot(page, 'support-area');
  expect([...await axe(page), ...await reach(page)].map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);
  await id(page, 'support-undo').click();
  await expect.poll(painted).toBe(0);
  await id(page, 'support-tool').getByRole('radio', { name: 'Brush' }).click();
  await stroke();
  await expect.poll(painted, { timeout: 30_000 }).toBeGreaterThan(0);
  // Nothing in the list can take the part away meanwhile, and Escape asks before the strokes are lost.
  for (const what of [id(page, 'sheet-flat'), id(page, 'sheet-height').first(), page.getByRole('button', { name: 'Remove Red table.obj' })]) await expect(what).toBeDisabled();
  await id(page, 'support-clear').press('Escape');
  await expect(id(page, 'support-ask')).toBeVisible();
  await expect(id(page, 'support-go-on')).toBeFocused();
  await id(page, 'support-go-on').click();
  await expect.poll(painted).toBeGreaterThan(0);
  // Ctrl+Z means the strokes, wherever one is on the page.
  await page.keyboard.press('Control+z');
  await expect.poll(painted).toBe(0);
  await stroke();
  await expect.poll(painted, { timeout: 30_000 }).toBeGreaterThan(0);
  // Cancel keeps nothing.
  await id(page, 'support-cancel').click();
  await expect(id(page, 'support-stage')).toHaveCount(0);
  await expect(row(page, 'Red table')).not.toContainText('painted support');
  expect(await marks()).toBe(0);
  // Another page in the middle of it: the strokes are kept.
  await id(page, 'sheet-paint').click();
  await expect(id(page, 'support-done')).toBeEnabled({ timeout: 60_000 });
  await stroke();
  await expect.poll(painted, { timeout: 30_000 }).toBeGreaterThan(0);
  await id(page, 'print-back').click();
  await id(page, 'sheet-open').click();
  await expect(row(page, 'Red table')).toContainText('painted support');
  await row(page, 'Red table').getByTestId('sheet-name').click();
  await id(page, 'sheet-paint').click();
  await expect(id(page, 'support-done')).toBeEnabled({ timeout: 60_000 });
  await stroke();
  await expect.poll(painted, { timeout: 30_000 }).toBeGreaterThan(0);
  await id(page, 'support-done').click();
  await expect(row(page, 'Red table')).toContainText('painted support');
  // It stays when the plates are arranged again.
  await id(page, 'arrange-colour').click();
  await expect(plates(page)).toHaveCount(2, { timeout: 60_000 });
  expect(await marks()).toBeGreaterThan(0);

  await id(page, 'sheet-support').selectOption('none');
  await id(page, 'sheet-how').locator('summary').click();
  await id(page, 'sheet-walls').selectOption('5');
  await id(page, 'sheet-smooth').check();
  await expect(row(page, 'Red table')).toContainText('own settings');
  await shot(page, 'part-more');
  const cfg = strFromU8((await saved(page))['Metadata/model_settings.config']!);
  expect(cfg).toMatch(/key="wall_loops" value="5"/);
  expect(cfg).toMatch(/key="ironing_type" value="top"/);
  // The same file the next time: one click for what it had.
  await page.getByRole('button', { name: 'Remove Red table.obj' }).click();
  await expect(id(page, 'sheet-file')).toHaveCount(1);
  await id(page, 'sheet-input').setInputFiles(TABLE);
  await expect(id(page, 'sheet-file')).toHaveCount(2, { timeout: 60_000 });
  await row(page, 'Red table').getByTestId('sheet-name').click();
  await expect(id(page, 'sheet-last')).toContainText('No support, 5 walls, smooth top');
  await id(page, 'sheet-last-use').click();
  await expect(id(page, 'sheet-last')).toHaveCount(0);
  await expect(id(page, 'sheet-support')).toHaveValue('none');
  expect(errors).toEqual([]);
});

/** So high on a point, and as wide as 24 mm at its top. In this kind of file y is up. */
const tip = (name: string, high: number) => ({ name: `${name}.obj`, mimeType: 'application/octet-stream', buffer: Buffer.from([...CORNERS.map((i) => { const top = !!(i & 4), w = top ? 12 : 0.4; return `v ${i & 1 ? w : -w} ${top ? high : 0} ${i & 2 ? -w : w} 0.9 0.1 0.1`; }), ...FACES.map((f) => `f ${f.join(' ')}`)].join('\n')) }), TIP = tip('Red tip', 40);
test('of four parts on tips the worst two are named, and the others are folded away', async ({ page }) => {
  test.setTimeout(300_000);
  // On a narrow window too, this is about the page of a computer.
  await page.addInitScript(() => localStorage.setItem('charm-studio:computer-layout', 'yes'));
  await open(page);
  const names = ['Short tip', 'Tall tip', 'Low tip', 'Middle tip'];
  await id(page, 'sheet-input').setInputFiles([34, 70, 30, 52].map((high, i) => tip(names[i]!, high)));
  await expect(id(page, 'sheet-file')).toHaveCount(4, { timeout: 60_000 });
  await ready(page);
  for (const name of names) {
    await row(page, name).getByTestId('sheet-name').click();
    await id(page, 'sheet-flat').click();
    await expect(id(page, 'sheet-flat')).not.toBeChecked();
  }
  const warning = id(page, 'stand-warning'), also = id(page, 'also-slim');
  await openCheck(page, 'stands');
  await expect(also.locator('summary')).toHaveText('Also slim: 2 more', { timeout: 60_000 });
  await ready(page);
  await expect(warning).toContainText('Tall tip stands on a tip, 70 mm tall.');
  await expect(id(page, 'stand-next')).toHaveText('Next of 2');
  await id(page, 'stand-next').click();
  await expect(warning).toContainText('Middle tip');
  await also.locator('summary').click();
  await expect(also.locator('li')).toHaveCount(2);
  await expect(also.locator('li').first()).toContainText('Short tip');
  for (const colorScheme of ['light', 'dark'] as const) for (const width of [1280, 390]) {
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, colorScheme);
    await page.setViewportSize({ width, height: 800 });
    await also.scrollIntoViewIfNeeded();
    await settle(page);
    // Of what can be reached only the new rows: the page of a computer on a phone has its own faults.
    expect([...await axe(page), ...(await reach(page)).filter((f) => /stand-|also-/.test(f.what))].map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);
    await shot(page, `also-${colorScheme}-${width}`);
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  // One of the others opened: it can be turned as well.
  await also.locator('li').first().getByTestId('also-open').click();
  await expect(warning).toContainText('Short tip');
  await id(page, 'stand-turn').click();
  await expect(also.locator('summary')).toHaveText('Also slim: 1 more', { timeout: 60_000 });
});
test('a part on a tip is named before it is saved, turned by one press, and gets no support by itself', async ({ page }) => {
  test.setTimeout(300_000);
  const errors: string[] = [], got: Download[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('download', (d) => got.push(d));
  await open(page);
  await id(page, 'sheet-input').setInputFiles([TIP, FILES[1]!]);
  await expect(id(page, 'sheet-file')).toHaveCount(2, { timeout: 60_000 });
  await ready(page);
  await row(page, 'Red tip').getByTestId('sheet-name').click();
  // As it stands in its file: on its point.
  await id(page, 'sheet-flat').click();
  await expect(id(page, 'sheet-flat')).not.toBeChecked();
  await openCheck(page, 'stands');
  await expect(id(page, 'stand-warning')).toContainText('Red tip stands on a tip, 40 mm tall. It may fall over.', { timeout: 60_000 });
  await ready(page);
  await settle(page);
  expect([...await axe(page), ...await reach(page)].map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);
  // The first press only says so.
  await id(page, 'print-save').click();
  await expect(id(page, 'save-risky')).toHaveText('Red tip stands on a tip, 40 mm tall. It may fall over.');
  await expect(id(page, 'print-save')).toHaveText(/Save anyway/);
  expect(got).toHaveLength(0);
  await shot(page, 'stand-light');
  await id(page, 'stand-turn').click();
  await expect(id(page, 'stand-warning')).toHaveCount(0, { timeout: 60_000 });
  await expect(id(page, 'sheet-turned-away')).toBeVisible();
  await expect(id(page, 'save-held')).toHaveCount(0);
  const cfg = strFromU8((await saved(page))['Metadata/model_settings.config']!);
  expect([...cfg.matchAll(/key="enable_support" value="(\d)"/g)].map((m) => m[1])).toEqual(['0', '0']);
  // Back again, and saved as it is: that is for the person to say.
  await id(page, 'sheet-as-before').click();
  await expect(id(page, 'stand-warning')).toBeVisible({ timeout: 60_000 });
  await ready(page);
  await id(page, 'print-save').click();
  // It was said for just this part before.
  if (await id(page, 'save-risky').count()) await id(page, 'print-save').click();
  await expect.poll(() => got.length, { timeout: 90_000 }).toBe(2);
  expect(errors).toEqual([]);
});

test('two ways are compared side by side, and a part goes to a plate of the second printer and stays there', async ({ page }) => {
  test.setTimeout(400_000);
  const errors: string[] = [], where = async (name: string) => /X2D/.test(await row(page, name).locator('.sheet-at').innerText());
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page);
  await id(page, 'sheet-input').setInputFiles(FILES);
  await expect(id(page, 'sheet-file')).toHaveCount(3, { timeout: 60_000 });
  await ready(page);
  await id(page, 'arrange-compare').click();
  await id(page, 'compare-way-1').selectOption('colour');
  for (const k of [0, 1]) await expect(id(page, `compare-${k}`)).toHaveAttribute('data-known', 'true', { timeout: 90_000 });
  await expect(id(page, 'compare-0').locator('.plate-picture')).toHaveCount(1);
  await expect(id(page, 'compare-1').locator('.plate-picture')).toHaveCount(3);
  await expect(id(page, 'compare-take-0')).toBeDisabled();
  await settle(page);
  await shot(page, 'compare');
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
  await id(page, 'compare-take-1').click();
  await expect(id(page, 'compare')).toHaveCount(0);
  await expect(plates(page)).toHaveCount(3, { timeout: 60_000 });
  await ready(page);
  const [picture] = await Promise.all([page.waitForEvent('download'), (async () => { await id(page, 'sheet-at-printer').locator('> summary').click(); await id(page, 'sheet-picture').click(); })()]);
  expect(picture.suggestedFilename()).toBe('Several files, plates.png');
  await shot(page, 'at-printer');

  await id(page, 'arrange-plates').click();
  await expect(plates(page)).toHaveCount(1, { timeout: 60_000 });
  await id(page, 'share-on').check();
  await expect(id(page, 'share-side')).toHaveCount(2, { timeout: 90_000 });
  await ready(page);
  // One that is on the first goes to a plate of the second, and stays there while the rest is arranged again.
  const name = (await where('Red box')) ? (await where('Blue box')) ? 'Plain block' : 'Blue box' : 'Red box';
  await row(page, name).getByTestId('sheet-name').click();
  const to = (await id(page, 'sheet-plate').locator('option').allInnerTexts()).find((t) => t.includes('X2D'))!;
  await id(page, 'sheet-plate').selectOption({ label: to });
  await expect.poll(() => where(name), { timeout: 60_000 }).toBe(true);
  await ready(page);
  await id(page, 'sheet-hold').check();
  await id(page, 'sheet-arrange').click();
  await ready(page);
  await expect(row(page, name)).toContainText('held');
  expect(await where(name)).toBe(true);
  await shot(page, 'two-held');
  // Without the second printer it is free again.
  await id(page, 'share-on').uncheck();
  await expect.poll(() => where(name), { timeout: 60_000 }).toBe(false);
  await expect(row(page, name)).not.toContainText('held');
  await ready(page);
  expect(errors).toEqual([]);
});

for (const [theme, width, height] of [['light', 1440, 900], ['dark', 1024, 700]] as const) test(`everything can be read and reached, ${theme}, ${width} wide`, async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width, height });
  await open(page, theme);
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
  await id(page, 'sheet-input').setInputFiles(FILES);
  await expect(id(page, 'sheet-file')).toHaveCount(3, { timeout: 60_000 });
  await ready(page);
  await row(page, 'Red box').getByTestId('sheet-name').click();
  await id(page, 'share-on').check();
  await expect(id(page, 'share-side')).toHaveCount(2, { timeout: 90_000 });
  await expect(id(page, 'arrange-ways')).toHaveAttribute('data-known', 'true', { timeout: 120_000 });
  await settle(page);
  await shot(page, `files-${theme}-${width}`);
  expect([...await axe(page), ...await reach(page)].map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);
  // The same for painting support, and for how one part prints.
  await id(page, 'sheet-how').locator('summary').click();
  await id(page, 'sheet-paint').click();
  await expect(id(page, 'support-done')).toBeEnabled({ timeout: 60_000 });
  await expect(id(page, 'support-cost')).toContainText('This part alone', { timeout: 60_000 });
  await settle(page);
  await shot(page, `support-${theme}-${width}`);
  expect([...await axe(page), ...await reach(page)].map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);
});
