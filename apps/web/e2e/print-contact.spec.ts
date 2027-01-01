/** "Contact layers" on the Print page (W-65): support of Bambu Studio that touches the part in another material. Only with such a roll at home. Made-up rolls. */
import { mkdirSync, readFileSync } from 'node:fs';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { expect, test, type Page } from '@playwright/test';
import { sampleCode } from '../src/printing/layersSample';
import { slicerSample } from '../src/printing/slicerSample';
import { axe, reach, settle } from './reach';
import { side } from './side';
import { toEdit, toSplit, toPrint } from './places';

test.use({ actionTimeout: 30_000, viewport: { width: 1280, height: 800 } });
const errors: string[] = [], SHOTS = process.env.PRINT_SHOTS, id = (page: Page, name: string) => page.getByTestId(name);
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => expect(errors, 'console errors').toEqual([]));

/** Three crossed bars, 40 mm long and 10 mm thick, in one colour: something hangs whichever way it lies. */
function cross(): string {
  const at = [0, 15, 25, 40], lines: string[] = [], n = (i: number, j: number, k: number) => 1 + 16 * i + 4 * j + k, has = (c: readonly number[]) => c.every((v) => v >= 0 && v <= 2) && c.filter((v) => v === 1).length >= 2;
  for (const x of at) for (const y of at) for (const z of at) lines.push(`v ${x} ${y} ${z} 0.95 0.95 0.95`);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) for (let a = 0; a < 3; a++) for (const up of [0, 1]) {
    const c = [i, j, k], beside = c.map((v, q) => (q === a ? v + (up ? 1 : -1) : v));
    if (!has(c) || has(beside)) continue;
    const corner = (u: number, v: number) => { const p = [...c]; p[a]! += up; p[(a + 1) % 3]! += u; p[(a + 2) % 3]! += v; return n(p[0]!, p[1]!, p[2]!); }, q = [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)];
    if (!up) q.reverse();
    lines.push(`f ${q[0]} ${q[1]} ${q[2]}`, `f ${q[0]} ${q[2]} ${q[3]}`);
  }
  return lines.join('\n');
}
/** A table on one leg, 40 by 30 by 20 mm, in one colour. */
function table(): string {
  const x = [0, 15, 25, 40], z = [0, 14, 20], lines: string[] = [], at = (i: number, k: number, back: boolean) => 1 + 2 * (3 * i + k) + Number(back);
  for (const u of x) for (const w of z) for (const y of [0, 30]) lines.push(`v ${u} ${w} ${-y} 0.95 0.95 0.95`);
  const quad = (...q: number[]) => lines.push(`f ${q[0]} ${q[1]} ${q[2]}`, `f ${q[0]} ${q[2]} ${q[3]}`), cells = [[1, 0], [0, 1], [1, 1], [2, 1]] as const, has = (i: number, k: number) => cells.some(([a, b]) => a === i && b === k);
  for (const [i, k] of cells) {
    const f = [at(i, k, false), at(i + 1, k, false), at(i + 1, k + 1, false), at(i, k + 1, false)] as const, b = f.map((v) => v + 1);
    quad(...f); quad(b[3]!, b[2]!, b[1]!, b[0]!);
    if (!has(i, k - 1)) quad(b[0]!, b[1]!, f[1], f[0]);
    if (!has(i, k + 1)) quad(f[3], f[2], b[2]!, b[3]!);
    if (!has(i - 1, k)) quad(b[0]!, f[0], f[3], b[3]!);
    if (!has(i + 1, k)) quad(f[1], b[1]!, b[2]!, f[2]);
  }
  return lines.join('\n');
}
async function open(page: Page, rolls: readonly string[], shape = table()) {
  await page.goto('/');
  await id(page, 'tab-inventory').click();
  await id(page, 'stock-file').setInputFiles({ name: 'list.csv', mimeType: 'text/csv', buffer: Buffer.from(['Brand,Product,Material,Color,Rolls,Grams per roll,Grams left', ...rolls].join('\n')) });
  await id(page, 'check-add').click();
  await expect(id(page, 'stock-row')).toHaveCount(rolls.length);
  await toSplit(page);
  await id(page, 'model-input').setInputFiles({ name: 'table.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(shape) });
  await side(page, 'ready', 'model-size');
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 60_000 });
  await id(page, 'model-height').fill('20');
  await id(page, 'model-height').press('Enter');
  await expect(id(page, 'model-busy')).toHaveCount(0);
  await toPrint(page);
  await id(page, 'print-printer').first().selectOption('N2S');
  // Never by itself: it is picked here.
  await expect(id(page, 'print-support')).toHaveValue('none');
  await id(page, 'print-support').selectOption('studio');
  await laid(page);
}
const laid = (page: Page) => expect(id(page, 'print-stage-note')).toBeHidden({ timeout: 90_000 });
async function saved(page: Page) {
  await expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 });
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 90_000 }), id(page, 'print-save').click()]), z = unzipSync(readFileSync((await d.path())!));
  return { layers: strFromU8(z['Metadata/layer_heights_profile.txt'] ?? new Uint8Array()), all: JSON.parse(strFromU8(z['Metadata/project_settings.config']!)) as Record<string, string | string[]>, parts: strFromU8(z['Metadata/model_settings.config']!) };
}
const WHITE = 'Bambu Lab,PLA Basic,PLA,Jade White,1,1000,900', PETG = 'Bambu Lab,PETG HF,PETG,Black,1,1000,900', LETS_GO = 'Bambu Lab,Support For PLA,PLA,White,1,500,500';

test('a roll of PETG at home can be the contact of the support: in the lists, in the file, and gone again', async ({ page }) => {
  test.setTimeout(400_000);
  await open(page, [WHITE, PETG]);
  const pick = id(page, 'print-contact'), usual = await saved(page);
  await expect(pick).toHaveValue('');
  expect(Number(usual.all['support_top_z_distance'])).toBeGreaterThan(0);
  await pick.selectOption({ index: 1 });
  await laid(page);
  await expect(id(page, 'print-contact-note')).toContainText('Each change to it and back takes time and plastic', { timeout: 90_000 });
  await expect(id(page, 'print-contact-note')).toContainText('Each change to it and back takes time');
  await expect(id(page, 'print-contact-note')).toContainText('Not yet proven by a print');
  await expect(id(page, 'goes-where')).toContainText('PETG HF, Black');
  // The gap, the layers and their lines belong to it now.
  await id(page, 'support-more').locator('summary').click();
  await expect(id(page, 'support-more').locator('.print-set-row')).toHaveCount(2);
  if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await id(page, 'print-contact').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${SHOTS}/contact-a1.png` }); }
  await settle(page);
  expect((await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
  const a1 = await saved(page);
  expect(a1.all).toMatchObject({ filament_type: ['PLA', 'PETG'], support_interface_filament: '2', support_filament: '0', support_top_z_distance: '0', support_interface_spacing: '0', support_interface_top_layers: '3', support_interface_pattern: 'rectilinear_interlaced', independent_support_layer_height: '0' });

  await id(page, 'print-printer').first().selectOption('N6');
  await laid(page);
  await expect(id(page, 'print-contact-note')).toContainText('Each change to it and back takes time', { timeout: 90_000 });
  // The second nozzle prints nothing unless it is chosen (owner, 2026-12-28).
  await expect(id(page, 'goes-where-list')).toContainText('PETG HF, Black');
  await expect(id(page, 'goes-where-list')).not.toContainText('Roll outside');
  if (SHOTS) { await id(page, 'print-contact').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${SHOTS}/contact-x2d.png` }); }
  expect((await saved(page)).parts).toContain('key="filament_maps" value="1 1"');

  await id(page, 'print-support').selectOption('none');
  await expect(pick).toHaveCount(0);
  await laid(page);
  expect((await saved(page)).all['filament_type']).toEqual(['PLA']);
});

test('sliced figures go when the contact is switched on or off, layers that follow the shape say why not, and a roll that is gone is not used', async ({ page }) => {
  test.setTimeout(400_000);
  // A stand-in for the owner's server.
  await page.context().route('**/__charm_status', (r) => r.fulfill({ json: { slicer: true } }));
  await page.context().route(/\/__charm_slicer/, (r) => {
    const path = new URL(r.request().url()).pathname;
    if (path.endsWith('/stop')) return r.fulfill({ json: { state: 'stopped', of: 1, plates: [] } });
    if (r.request().method() === 'POST') return r.fulfill({ status: 202, json: { job: 'c'.repeat(32) } });
    return path.endsWith('/1') ? r.fulfill({ body: Buffer.from(sampleCode()), contentType: 'application/octet-stream' }) : r.fulfill({ json: { state: 'done', of: 1, plates: [{ plate: 1, bytes: 1 }] } });
  });
  await open(page, [WHITE, PETG]);
  const pick = id(page, 'print-contact'), note = id(page, 'print-quality-figure-balanced-note'), slice = async () => {
    await expect(id(page, 'layers-show')).toBeEnabled({ timeout: 90_000 });
    await id(page, 'layers-show').click();
    await expect(page.locator('[data-testid=layers-stage][data-old=false]')).toHaveCount(1, { timeout: 90_000 });
    await expect(note).not.toContainText('≈');
  };
  await expect(note).toContainText('≈', { timeout: 90_000 });
  await slice();
  await pick.selectOption({ index: 1 });
  await expect(note).toContainText('≈', { timeout: 90_000 });
  await expect(id(page, 'how-layers-1')).toHaveAttribute('aria-checked', 'true');
  await expect(id(page, 'how-even')).toHaveText('With contact layers all layers stay even.');
  await expect(note).toContainText('≈', { timeout: 90_000 });
  await slice();
  await pick.selectOption('');
  await expect(note).toContainText('≈', { timeout: 90_000 });
  // Chosen again, and then the roll is taken off the list.
  await pick.selectOption({ index: 1 });
  await id(page, 'tab-inventory').click();
  const gone = id(page, 'stock-row').filter({ hasText: 'PETG HF' });
  await gone.getByTestId('stock-open').click();
  await gone.getByTestId('stock-remove').click();
  await expect(id(page, 'stock-row')).toHaveCount(1);
  await toPrint(page);
  await expect(pick).toHaveCount(0);
  const { all } = await saved(page);
  expect(all['filament_type']).toEqual(['PLA']);
  expect(Number(all['support_top_z_distance'])).toBeGreaterThan(0);
});

test('on an H3C: support for PLA for the layers a part lies on, offered beside a part that no side helps, and in the file', async ({ page }) => {
  test.setTimeout(400_000);
  await open(page, [WHITE, PETG, LETS_GO], cross());
  const pick = id(page, 'print-contact'), names = () => pick.locator('option').allTextContents();
  expect(await names()).toEqual(['Same as the part', 'PETG HF, Black']);
  await id(page, 'print-printer').first().selectOption('N10');
  await laid(page);
  await expect.poll(names).toEqual(['Same as the part', 'Support For PLA, White']);
  // Without support it is offered where the part says what is wrong, and one press sets both.
  await id(page, 'print-support').selectOption('none');
  await laid(page);
  await id(page, 'pose-all').click();
  const hold = id(page, 'pose-contact');
  await expect(hold).toHaveText('Hold it with Support For PLA', { timeout: 90_000 });
  await hold.click();
  await expect(id(page, 'print-support')).toHaveValue('studio');
  await expect(pick.locator('option:checked')).toHaveText('Support For PLA, White');
  await laid(page);
  await expect(id(page, 'print-contact-note')).toContainText('It has a nozzle of its own, so nothing is flushed.', { timeout: 90_000 });
  await expect(id(page, 'pose-part').first()).toContainText('On contact layers');
  await expect(hold).toHaveCount(0);
  if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await id(page, 'pose').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${SHOTS}/contact-h3c-pose.png` }); await pick.scrollIntoViewIfNeeded(); await page.screenshot({ path: `${SHOTS}/contact-h3c.png` }); }
  await settle(page);
  expect((await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
  expect((await saved(page)).all).toMatchObject({ printer_settings_id: 'Bambu Lab H3C 0.4 nozzle', filament_type: ['PLA', 'PLA'], support_interface_filament: '2', support_filament: '0', support_interface_not_for_body: '1', support_top_z_distance: '0', support_interface_spacing: '0', support_interface_top_layers: '3' });
  // Alone on its plate it may have fine layers from a height up all the same.
  await id(page, 'how-above').locator('summary').click();
  await id(page, 'how-above-add').click();
  await laid(page);
  await expect(id(page, 'how-even')).toHaveText('With contact layers the layers do not follow the shape.');
  expect((await saved(page)).layers).toMatch(/;0\.08$/m);
  // It does not go along to a printer whose filaments share a nozzle.
  await id(page, 'print-printer').first().selectOption('N2S');
  await laid(page);
  await expect(pick).toHaveValue('');
  const a1 = (await saved(page)).all;
  expect(a1['filament_type']).toEqual(['PLA']);
  expect(Number(a1['support_top_z_distance'])).toBeGreaterThan(0);
});

test('without such a roll it is not offered', async ({ page }) => {
  test.setTimeout(200_000);
  await open(page, [WHITE]);
  await expect(id(page, 'support-more')).toBeVisible();
  await expect(id(page, 'print-contact')).toHaveCount(0);
  await expect(id(page, 'print-contact-missing')).toHaveCount(0);
  // A printer with a nozzle for each filament could use one that is made to come off.
  await id(page, 'print-printer').first().selectOption('N10');
  await expect(id(page, 'print-contact-missing')).toHaveText('For a clean face on support: a roll of Bambu Support for PLA. None is in your inventory.');
  await expect(id(page, 'print-contact')).toHaveCount(0);
});

/** An A1 file with PLA and PETG on its first plate, whose maker rinses the nozzle inside the parts. `apart`: not in the one on the second plate. */
function rinsed(apart: boolean): Buffer {
  const file = slicerSample({ settings: { flush_into_infill: '1', filament_type: ['PLA', 'PETG'], filament_ids: ['GFA00', 'GFG02'], filament_settings_id: ['Bambu PLA Basic @BBL A1', 'Bambu PETG HF @BBL A1'] } }), z = unzipSync(file), M = 'Metadata/model_settings.config';
  if (apart) z[M] = strToU8(strFromU8(z[M]!).replace('<metadata key="brim_type" value="no_brim"/>', '$&<metadata key="flush_into_infill" value="0"/>'));
  return Buffer.from(zipSync(z));
}
for (const apart of [false, true]) test(`an opened file that rinses a mix of materials into ${apart ? 'some of ' : ''}its parts is shown as it is, until something is changed`, async ({ page }) => {
  await page.goto('/');
  await toEdit(page);
  await id(page, 'open-input').setInputFiles({ name: 'blocks.3mf', mimeType: 'model/3mf', buffer: rinsed(apart) });
  await id(page, 'open-with-settings').check();
  await id(page, 'open-shapes').click();
  await expect(id(page, 'open-with-settings')).toHaveCount(0, { timeout: 60_000 });
  await toPrint(page);
  const rinse = id(page, 'set-flush_into_infill-value'), note = id(page, 'set-flush_into_infill-note'), kept = id(page, 'rinse-kept');
  await expect(kept).toBeVisible({ timeout: 60_000 });
  const asOpened = async () => { if (apart) { await expect(note).toHaveText('Different for each part'); expect(await rinse.evaluate((e: HTMLInputElement) => e.indeterminate)).toBe(true); } else await expect(rinse).toBeChecked(); };
  await asOpened();
  await expect(kept).toHaveText('On, as in the file. PETG and PLA share a nozzle, and a mix of them makes a part weak.');
  await kept.scrollIntoViewIfNeeded();
  if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: `${SHOTS}/rinse-file${apart ? '-some' : ''}.png` }); }
  if (apart) {
    // On for all: the one it was off for is alone on its plate. Where the materials meet nothing is changed, so the warning stays.
    await rinse.click();
    await expect(rinse).toBeChecked();
    await expect(note).toHaveCount(0);
    await expect(kept).toBeVisible();
  }
  await rinse.uncheck();
  await expect(rinse).not.toBeDisabled();
  await expect(kept).toHaveCount(0);
  await expect(note).toHaveText('Off on 1 of 2 plates: PETG and PLA share a nozzle');
  await id(page, 'set-flush_into_infill-back').click();
  await asOpened();
});
