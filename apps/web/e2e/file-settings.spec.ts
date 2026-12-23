/** Print settings of a file from Bambu Studio, from the Open window to the saved file (W-26d). */
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { strFromU8, unzipSync } from 'fflate';
import type { Project } from '@charm-studio/document';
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
  const z = unzipSync(Buffer.concat(chunks)), text = (k: string) => strFromU8(z[k]!);
  return { cfg: JSON.parse(text('Metadata/project_settings.config')) as Record<string, string | string[]>, model: text('Metadata/model_settings.config'), ranges: text('Metadata/layer_config_ranges.xml') };
}

test('shows the settings before anything uses them, and saves with them once chosen', async ({ page }) => {
  await start(page);
  await pick(page);
  const settings = page.getByTestId('file-settings');
  await expect(settings).toContainText('Bambu Lab A1, 0.4 mm nozzle, Textured PEI Plate');
  await expect(page.getByTestId('file-settings-rows')).toContainText('25 %, gyroid (wavy)');
  await expect(page.getByTestId('file-settings-parts')).toContainText('0.08 mm layers, 6 walls');
  await expect(page.getByTestId('file-settings-left')).toContainText('Prime tower brim width');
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
  expect(cfg).toMatchObject({ printer_settings_id: 'Bambu Lab A1 0.4 nozzle', wall_loops: '4', sparse_infill_density: '25%', sparse_infill_pattern: 'gyroid', brim_width: '4' });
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
  await expect(page.getByText('We repaired 1 part.')).toBeVisible();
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
