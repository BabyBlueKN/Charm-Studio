/** Print settings of a file from Bambu Studio, from the Open window to the saved file (W-26d). */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from './axe';
import { strFromU8, unzipSync } from 'fflate';
import type { Project } from '@charm-studio/document';
import { side } from './side';
import { slicerSample } from '../src/printing/slicerSample';

const errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => expect(errors, 'console errors').toEqual([]));

const start = async (page: Page) => {
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
};
const pick = (page: Page, name = 'boat.3mf') => page.getByTestId('open-input').setInputFiles({ name, mimeType: 'model/3mf', buffer: Buffer.from(slicerSample()) });
const project = (page: Page) => page.evaluate(() => (window as unknown as { __charmStudio: { docStore: { project: Project } } }).__charmStudio.docStore.project);
async function save(page: Page) {
  await page.getByTestId('export-menu').click();
  await page.getByTestId('export-bambu').click();
  await expect(page.getByTestId('export-3mf')).toBeEnabled();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-3mf').click()]);
  const chunks: Buffer[] = [];
  for await (const c of await file.createReadStream()) chunks.push(c as Buffer);
  const z = unzipSync(Buffer.concat(chunks)), text = (k: string) => (z[k] ? strFromU8(z[k]) : '');
  return { cfg: JSON.parse(text('Metadata/project_settings.config')) as Record<string, string | string[]>, model: text('Metadata/model_settings.config'), ranges: text('Metadata/layer_config_ranges.xml'), files: z };
}

test('shows the settings before anything uses them, and saves with them once chosen', async ({ page }) => {
  await start(page);
  await pick(page);
  const settings = page.getByTestId('file-settings');
  await expect(settings).toContainText('Bambu Lab A1, 0.4 mm nozzle, Textured PEI Plate');
  await expect(page.getByTestId('file-settings-rows')).toContainText('25 %, gyroid (wavy)');
  await expect(page.getByTestId('file-settings-parts')).toContainText('0.08 mm layers, 6 walls');
  await expect(page.getByTestId('file-settings')).not.toContainText('Charm Studio cannot use these');
  // The code is text, and off.
  const code = page.getByTestId('file-code');
  await expect(code).toContainText('Start-up code (before the print): left out');
  await code.getByText('Show the code').click();
  await expect(code.locator('pre')).toContainText('M104 S999 ; not ours <b>bold</b>');
  await expect(code.getByRole('checkbox')).toBeDisabled();
  // Only the shapes is chosen until the user says otherwise.
  await expect(page.getByTestId('open-only-shapes')).toBeChecked();
  await page.getByTestId('open-with-settings').check();
  await expect(code.getByRole('checkbox')).not.toBeChecked();
  await page.getByTestId('open-shapes').click();
  await expect(page.getByTestId('file-settings')).toBeHidden();

  await expect.poll(async () => (await project(page)).rootIds.length).toBe(3);
  const p = await project(page);
  expect(p.printing.printer).toMatchObject({ modelName: 'Bambu Lab A1', nozzles: [{ diameterMm: 0.4 }] });
  expect(p.printing.plates.map((x) => x.name)).toEqual(['First', 'Second & last']);
  expect(p.printing.fromFile).toMatchObject({ name: 'boat.3mf', use: true });
  expect(JSON.stringify(p)).not.toContain('S999');

  const fold = page.getByTestId('print-unfold');
  if (await fold.isVisible()) await fold.click();
  await expect(page.getByTestId('strategy-chip')).toContainText('As in boat.3mf');
  await page.getByTestId('strategy-chip').click();
  await expect(page.getByTestId('strategy-file').getByRole('radio')).toBeChecked();
  await expect(page.getByTestId('plan')).toContainText('walls 5');
  await page.keyboard.press('Escape');

  const { cfg, model, ranges } = await save(page);
  await expect(page.getByTestId('export-summary')).toContainText('As in boat.3mf');
  expect(cfg).toMatchObject({ printer_settings_id: 'Bambu Lab A1 0.4 nozzle', wall_loops: '4', sparse_infill_density: '25%', sparse_infill_pattern: 'gyroid', brim_width: '4', prime_tower_brim_width: '7' });
  expect((cfg.nozzle_temperature as string[])[0]).toBe('225');
  expect(JSON.stringify(cfg)).not.toContain('S999');
  expect(model.match(/<object id=/g)).toHaveLength(2);
  expect(model).toMatch(/value="Top"[\s\S]*key="sparse_infill_density" value="50%"/);
  expect(ranges).toContain('0.08');
  await page.keyboard.press('Escape');

  // Another strategy stops using them.
  await page.getByTestId('strategy-chip').click();
  await page.getByTestId('strategy-balanced').click();
  await page.keyboard.press('Escape');
  expect((await save(page)).cfg.sparse_infill_pattern).not.toBe('gyroid');
});

test('one line leads to the settings of the file, in Edit and in Print, also once they are not used', async ({ page }, info) => {
  await start(page);
  await pick(page);
  await page.getByTestId('open-with-settings').check();
  await page.getByTestId('open-shapes').click();
  await expect.poll(async () => (await project(page)).rootIds.length).toBe(3);
  const shot = async (name: string) => info.attach(name, { body: await page.screenshot({ path: process.env.CHARM_SHOTS && `${process.env.CHARM_SHOTS}/${name}.png` }), contentType: 'image/png' });
  const box = page.getByTestId('printing-dialog'), used = page.getByTestId('strategy-file').getByRole('radio'), line = page.getByTestId('print-file');
  const step = (name: string) => page.getByTestId(`tile-${name}`).click();
  if (await page.getByTestId('tab-editor').getAttribute('aria-selected') !== 'true') await page.getByTestId('tab-editor').click();
  await step('edit');
  await expect(page.getByTestId('file-chip')).toHaveText('Settings from boat.3mf');
  await shot('line-edit');
  await page.getByTestId('file-chip').click();
  await expect(used).toBeChecked();
  await page.keyboard.press('Escape');

  await step('print');
  await expect(line).toHaveText('Settings from boat.3mfUsed');
  await shot('line-print');
  await page.getByTestId('print-file-open').click();
  await expect(used).toBeChecked();
  await expect(page.getByTestId('plan')).toContainText('walls 5');
  await shot('line-window');
  await page.getByTestId('strategy-balanced').click();
  await page.keyboard.press('Escape');
  await expect(box).toBeHidden();
  await expect(line).toHaveText('Settings from boat.3mfNot used');

  // Not used, the parts can be printed as the model they are in the other steps: the way is there too, and leads back.
  await step('split');
  await expect(page.getByTestId('model-split')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('parts-view')).toBeVisible({ timeout: 60_000 });
  await step('print');
  await expect(line).toHaveText('Settings from boat.3mfNot used');
  await shot('line-print-model');
  await page.getByTestId('print-file-open').click();
  await expect(used).not.toBeChecked();
  await used.click();
  // Print goes on with the design, and the window shows what each part gets.
  await expect(used).toBeChecked({ timeout: 60_000 });
  await page.keyboard.press('Escape');
  await expect(line).toHaveText('Settings from boat.3mfUsed');
  await step('edit');
  await expect(page.getByTestId('file-chip')).toBeVisible();
});

for (const own of [false, true]) test(`looking at the settings of the file leaves Print of a cut model as it was, with its loose pegs${own ? '; they do not fit its parts any more' : '; choosing them says that the pegs stay behind'}`, async ({ page }, info) => {
  test.setTimeout(300_000);
  const id = (name: string) => page.getByTestId(name), step = (name: string) => id(`tile-${name}`).click(), line = id('print-file'), used = id('strategy-file').getByRole('radio');
  const shot = async (name: string) => info.attach(name, { body: await page.screenshot({ path: process.env.CHARM_SHOTS && `${process.env.CHARM_SHOTS}/${name}.png` }), contentType: 'image/png' });
  await start(page);
  await pick(page);
  await id('open-with-settings').check();
  await id('open-shapes').click();
  await expect.poll(async () => (await project(page)).rootIds.length).toBe(3);
  // One part is enough: the other two go.
  for (const name of ['Top', 'Lid']) {
    await page.locator('.tree-row').filter({ hasText: name }).locator('.tree-label').click();
    await page.keyboard.press('Delete');
  }
  await expect(page.locator('.tree-row')).toHaveCount(1);
  // A part that did not come with the file has nothing of its own in it, so what is cut from it goes back into the design.
  if (!own) await page.evaluate(() => { const { docStore } = (window as unknown as { __charmStudio: { docStore: { transact(l: string, f: (d: Project) => void): void } } }).__charmStudio; docStore.transact('Another part', (d) => { for (const n of Object.values(d.nodes)) if (n.kind === 'mesh') { delete n.filePrint; delete n.support; } }); });
  await step('split');
  await expect(id('parts-view')).toBeVisible({ timeout: 60_000 });
  await expect(id('shared-busy')).toHaveCount(0);
  await expect(id('model-busy')).toHaveCount(0);
  await side(page, 'cut', 'model-cut');
  await id('model-cut-side').click();
  await id('model-cut-go').click();
  await expect(id('model-part')).toHaveCount(2, { timeout: 120_000 });
  await side(page, 'join', 'model-pegs');
  await id('join-all-peg').click();
  await expect(id('pegs-found')).toContainText(/loose/, { timeout: 60_000 });

  await step('print');
  await id('print-printer').first().selectOption('N2S');
  await id('print-pegs').check({ timeout: 90_000 });
  await id('print-quality').getByRole('radio', { name: /Speed/ }).click();
  const file = async () => {
    await expect(id('print-stage-note')).toBeHidden({ timeout: 90_000 });
    await expect(id('print-save')).toBeEnabled({ timeout: 90_000 });
    const [d] = await Promise.all([page.waitForEvent('download', { timeout: 90_000 }), id('print-save').click()]), z = unzipSync(readFileSync((await d.path())!));
    return { names: strFromU8(z['Metadata/model_settings.config']!).split('<part ').slice(1).map((o) => /key="name" value="([^"]+)"/.exec(o)![1]!).sort(), layer: (JSON.parse(strFromU8(z['Metadata/project_settings.config']!)) as { layer_height: string }).layer_height };
  };
  const before = await file();
  expect(before.names.some((n) => n.startsWith('Pegs ('))).toBe(true);

  await expect(line).toHaveText('Settings from boat.3mfNot used');
  await id('print-file-open').click();
  await expect(id('strategy-page').getByRole('radio')).toBeChecked();
  await expect(id('plan-file-settings')).toContainText('gyroid');
  if (own) {
    await expect(used).toBeDisabled();
    await expect(id('file-cannot')).toContainText('it was changed after opening');
  } else await expect(id('pegs-left')).toContainText('With the settings of the file, the loose pegs are left out.');
  await shot(`look-model-${own}`);
  expect((await new AxeBuilder({ page }).include('[data-testid=printing-dialog]').analyze()).violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(id('printing-dialog')).toBeHidden();
  await expect(id('print-pegs')).toBeChecked();
  await expect(id('print-quality').getByRole('radio', { name: /Speed/ })).toBeChecked();
  await expect(id('print-printer').first()).toHaveValue('N2S');
  await expect(id('pegs-left')).toHaveCount(0);
  expect(await file()).toEqual(before);
  if (own) return;

  // Chosen, it is the page of the design, and it says what is not in the file.
  await id('print-file-open').click();
  await used.click();
  await expect(used).toBeChecked({ timeout: 60_000 });
  await expect(id('pegs-left')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(line).toHaveText('Settings from boat.3mfUsed');
  await expect(id('pegs-left')).toContainText('The loose pegs are not in this file. For them, go to Join and then to Print.');
  await shot('pegs-left');
  // The way it names leads back to the pegs.
  await step('join');
  await expect(id('model-split')).toBeVisible({ timeout: 60_000 });
  await expect(id('shared-busy')).toHaveCount(0);
  await step('print');
  await expect(id('print-pegs')).toBeChecked({ timeout: 90_000 });
});

test('opens only the shapes by default, and keeps code only when it was turned on', async ({ page }) => {
  await start(page);
  await pick(page);
  await page.getByTestId('open-shapes').click();
  await expect.poll(async () => (await project(page)).rootIds.length).toBe(3);
  const plain = await project(page);
  expect(plain.printing.fromFile).toBeUndefined();
  expect(plain.printing.printer!.nozzles[0]!.diameterMm).toBe(0.2);
  expect(Object.values(plain.nodes).some((n) => n.filePrint)).toBe(false);

  await pick(page, 'two.3mf');
  await page.getByTestId('open-with-settings').check();
  await page.getByTestId('file-code').getByRole('checkbox').check();
  await expect(page.getByTestId('file-code')).toContainText('Start-up code (before the print): used');
  await page.getByTestId('open-shapes').click();
  await expect.poll(async () => (await project(page)).printing.fromFile?.name).toBe('two.3mf');
  expect((await save(page)).cfg.machine_start_gcode).toContain('M104 S999');
  await expect(page.getByTestId('export-report')).toContainText('will carry code from two.3mf');
  await page.keyboard.press('Escape');
  const fold = page.getByTestId('print-unfold');
  if (await fold.isVisible()) await fold.click();
  await page.getByTestId('strategy-chip').click();
  await page.getByTestId('drop-file-code').click();
  await page.keyboard.press('Escape');
  expect(JSON.stringify((await save(page)).cfg)).not.toContain('S999');
});

test('a repaired shape keeps the filaments it was painted with', async ({ page }) => {
  await start(page);
  await page.getByTestId('open-input').setInputFiles({ name: 'painted.3mf', mimeType: 'model/3mf', buffer: Buffer.from(slicerSample({ triangle: ' paint_color="4"', fault: true })) });
  await expect(page.getByText('We repaired 1 part: Top.')).toBeVisible();
  await page.getByTestId('open-with-settings').check();
  await page.getByTestId('open-shapes').click();
  await expect.poll(async () => (await project(page)).rootIds.length).toBe(3);
  const p = await project(page), top = Object.values(p.nodes).find((n) => n.name === 'Top')!;
  if (top.kind !== 'mesh') throw new Error('Not a mesh');
  // One of its 12 triangles is painted with filament 1, the others print in its own, filament 2.
  expect(top.paint!.colours.map((c) => p.printing.filaments.findIndex((f) => f.id === c.filamentId) + 1)).toEqual([2, 1]);
  expect([top.paint!.of.length, top.paint!.of.split('1').length - 1]).toEqual([12, 1]);
  await save(page);
});

/** One of the projects the slicing comparison uses, as it is made and as it is saved without a browser. Node makes them: this test runner cannot load the printer catalogue. */
function files(name: string) {
  const folder = mkdtempSync(join(tmpdir(), 'charm-round-trip-')), root = resolve(fileURLToPath(import.meta.url), '../../../..');
  try {
    execFileSync(process.execPath, ['--import', 'tsx', 'tools/bambu/round-trip-files.ts', name, folder], { cwd: root });
    return { made: readFileSync(join(folder, 'made.3mf')), saved: readFileSync(join(folder, 'saved.3mf')) };
  } finally { rmSync(folder, { recursive: true, force: true }); }
}
async function openCase(page: Page, name: string) {
  const { made, saved } = files(name);
  await page.getByTestId('open-input').setInputFiles({ name: 'sample.3mf', mimeType: 'model/3mf', buffer: made });
  await page.getByTestId('open-with-settings').check();
  await page.getByTestId('open-shapes').click();
  await expect.poll(async () => (await project(page)).printing.fromFile?.name).toBe('sample.3mf');
  return saved;
}

for (const name of ['together', 'helpers', 'tilted']) test(`${name}: the browser saves what the slicing comparison sliced`, async ({ page }) => {
  await start(page);
  const want = unzipSync(await openCase(page, name)), got = await save(page);
  const same = Object.keys(want).filter((k) => /^3D\/|Metadata\/(model_settings|layer_|custom_gcode|brim_ear)/.test(k));
  expect(same.length).toBeGreaterThan(4);
  // The names Bambu Studio gives a project's parts are made from numbers, so both are the same text; only the dates differ.
  const text = (z: Record<string, Uint8Array>, k: string) => strFromU8(z[k] ?? new Uint8Array()).replace(/\d{4}-\d\d-\d\d/g, '');
  for (const k of same) expect(text(got.files, k) === text(want, k), k).toBe(true);
});

test('a helper shape is hidden, says what it is for, and prints only when it is shown', async ({ page }) => {
  await start(page);
  await openCase(page, 'helpers');
  const p = await project(page), id = Object.values(p.nodes).find((n) => n.name === 'No support here')!.id;
  expect(p.nodes[id]!.visible).toBe(false);
  await page.evaluate((x) => (window as unknown as { __charmStudio: { useApp: { setState(s: unknown): void } } }).__charmStudio.useApp.setState({ selection: [x] }), id);
  await expect(page.getByTestId('helper-note')).toContainText('It is not printed: it keeps supports away');
  await page.evaluate((x) => { const { docStore } = (window as unknown as { __charmStudio: { docStore: { transact(l: string, f: (d: Project) => void): void } } }).__charmStudio; docStore.transact('Show', (d) => { d.nodes[x]!.visible = true; }); }, id);
  await expect(page.getByTestId('helper-note')).toContainText('It is shown, so it prints as a part');
  await page.getByTestId('export-menu').click();
  await page.getByTestId('export-bambu').click();
  await expect(page.getByTestId('export-report')).toContainText('It is shown, so it is printed as a part');
});

test('says before saving what goes when a part is turned, and what the file held that is not saved', async ({ page }) => {
  await start(page);
  await openCase(page, 'layers-follow');
  await page.getByTestId('export-menu').click();
  await page.getByTestId('export-bambu').click();
  await expect(page.getByTestId('export-3mf')).toBeEnabled();
  await expect(page.getByTestId('export-report')).not.toContainText('Not saved from');
  await page.keyboard.press('Escape');
  await page.evaluate(() => { const { docStore } = (window as unknown as { __charmStudio: { docStore: { transact(l: string, f: (d: Project) => void): void } } }).__charmStudio; docStore.transact('Turn', (d) => { Object.values(d.nodes)[0]!.transform.rotation[1] = 180; }); });
  await page.getByTestId('export-menu').click();
  await page.getByTestId('export-bambu').click();
  await expect(page.getByTestId('export-report')).toContainText('Not saved from sample.3mf: the layer heights that follow the shape of “Dome”');
});

for (const theme of ['light', 'dark']) for (const width of [1440, 1024]) test(`the window is readable in ${theme} at ${width}`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: 800 });
  await page.addInitScript((t) => localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })), theme);
  await start(page);
  await pick(page);
  await page.getByTestId('open-with-settings').check();
  await expect(page.getByTestId('open-shapes')).toBeInViewport();
  const dialog = page.locator('dialog.shape-open');
  expect(await dialog.evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(0);
  const shot = async (name: string) => info.attach(name, { body: await page.screenshot({ path: process.env.CHARM_SHOTS && `${process.env.CHARM_SHOTS}/${name}-${theme}-${width}.png` }), contentType: 'image/png' });
  await dialog.evaluate((d) => { d.scrollTop = 0; });
  await shot('open-top');
  await page.getByText('Show the code').click();
  await dialog.evaluate((d) => { d.scrollTop = d.scrollHeight; });
  await shot('open-end');
  expect((await new AxeBuilder({ page }).include('dialog.shape-open').analyze()).violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
  await page.getByTestId('file-code').getByRole('checkbox').check();
  await page.getByTestId('open-shapes').click();
  await expect.poll(async () => (await project(page)).rootIds.length).toBe(3);
  const fold = page.getByTestId('print-unfold');
  if (await fold.isVisible()) await fold.click();
  await page.getByTestId('strategy-chip').click();
  await expect(page.getByTestId('plan')).toBeVisible();
  await shot('optimise');
});
