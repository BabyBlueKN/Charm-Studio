/** W-26b: a STEP file is opened, changed, saved, opened again and saved as STEP and STL. The files are our own STEP export. */
import { readFile } from 'node:fs/promises';
import { strFromU8, unzipSync } from 'fflate';
import { expect, test, type Page } from '@playwright/test';
import type { Project } from '@charm-studio/document';
import { ribbonTool } from './ribbon';
import { openCard } from './open';

type App = { __charmStudio: { docStore: { project: Project; canUndo(): boolean }; kernel: { whenIdle(): Promise<unknown> }; useApp: { getState(): { results: Map<string, { volume?: number; error?: string }> } } } };
const errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => { delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker; });
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
});
test.afterEach(() => expect(errors).toEqual([]));

/** The parts on screen, by name, with the exact volume from the kernel. */
async function parts(page: Page) {
  return page.evaluate(async () => {
    const c = (window as unknown as App).__charmStudio;
    await c.kernel.whenIdle();
    const { nodes, rootIds } = c.docStore.project, results = c.useApp.getState().results;
    return rootIds.map((id) => ({ name: nodes[id]!.name, kind: nodes[id]!.kind, volume: results.get(id)?.volume ?? 0, error: results.get(id)?.error ?? null }));
  });
}
async function set(page: Page, id: string, value: string) {
  const f = page.getByTestId(id);
  await f.click();
  await f.fill(value);
  await f.press('Enter');
}
async function add(page: Page, shape: string, size: Record<string, string>) {
  if (!(await page.getByTestId('add-panel').isVisible())) await page.getByTestId('add-panel-open').click();
  await page.getByTestId(`add-${shape}`).press('Enter');
  for (const [k, v] of Object.entries(size)) {
    await openCard(page, k.startsWith('pos') ? 'Position' : 'Dimensions');
    await set(page, k, v);
  }
}
async function saved(page: Page, id: string): Promise<Buffer> {
  if (id !== 'save') await page.getByTestId('export-menu').click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId(id).click()]);
  return readFile((await download.path())!);
}
const pick = (page: Page, name: string, buffer: Buffer) => page.getByTestId('open-input').setInputFiles({ name, mimeType: 'application/octet-stream', buffer });

/** Volume inside the triangles of a binary STL. */
function stlVolume(b: Buffer): number {
  let v = 0;
  for (let i = 0, n = b.readUInt32LE(80); i < n; i++) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = Array.from({ length: 9 }, (_, k) => b.readFloatLE(96 + i * 50 + k * 4)) as [number, number, number, number, number, number, number, number, number];
    v += (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
  }
  return v;
}

test('a STEP file is opened, changed, saved, opened again and saved as STEP and STL', async ({ page }, info) => {
  test.setTimeout(180_000);
  await add(page, 'box', { 'param-width': '30', 'param-depth': '20', 'param-height': '10', 'pos-x': '-30' });
  await add(page, 'cylinder', { 'param-width': '12', 'param-depth': '12', 'param-height': '15', 'pos-x': '30' });
  const cylinder = Math.PI * 36 * 15;
  await expect.poll(async () => (await parts(page)).map((p) => +p.volume.toFixed(4))).toEqual([6000, +cylinder.toFixed(4)]);
  const step = await saved(page, 'export-step');

  // Opened: the same parts, by name, with the same volume, and one undo takes them away again.
  await pick(page, 'two parts.step', step);
  await expect(page.getByTestId('step-unit')).toHaveText('The file is in millimeters.');
  await expect(page.getByText('2 parts · Longest side')).toBeVisible();
  await page.screenshot({ path: info.outputPath('preview.png') });
  await page.getByTestId('open-shapes').click();
  await expect.poll(async () => (await parts(page)).map((p) => [p.name, p.kind])).toEqual([['Box', 'imported'], ['Cylinder', 'imported']]);
  const opened = await parts(page);
  expect(Math.abs(opened[0]!.volume - 6000)).toBeLessThan(1e-6);
  expect(Math.abs(opened[1]!.volume - cylinder)).toBeLessThan(1e-6);
  await page.getByTestId('viewport').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+z');
  await expect.poll(() => parts(page)).toEqual([]);
  expect(await page.evaluate(() => (window as unknown as App).__charmStudio.docStore.canUndo())).toBe(false);
  await page.keyboard.press('Control+Shift+z');
  await expect.poll(async () => (await parts(page)).length).toBe(2);

  // For Bambu Studio: both parts are in the file, on the plate.
  await page.getByTestId('export-menu').click();
  await page.getByTestId('export-bambu').click();
  await expect(page.getByTestId('export-3mf')).toBeEnabled({ timeout: 60_000 });
  const [bambu] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-3mf').click()]);
  const names = strFromU8(unzipSync(await readFile((await bambu.path())!))['Metadata/model_settings.config']!);
  for (const name of ['Box', 'Cylinder']) expect(names).toContain(`value="${name}"`);
  await page.keyboard.press('Escape');

  // Changed: twice as big through its height, then rounded.
  await page.getByTestId('tree-Box').click();
  await openCard(page, 'Dimensions');
  await expect(page.getByTestId('imported-width')).toHaveValue(/^30/);
  await set(page, 'imported-height', '20');
  await expect(page.getByTestId('imported-width')).toHaveValue(/^60/);
  await expect.poll(async () => (await parts(page))[0]!.volume).toBeCloseTo(48000, 5);
  await ribbonTool(page, 'edges', 'rb-fillet');
  await expect.poll(async () => (await parts(page))[0]!.volume).toBeLessThan(47999);
  const changed = await parts(page);
  expect(changed.map((p) => p.error)).toEqual([null, null]);
  await page.screenshot({ path: info.outputPath('changed.png') });

  // Saved and opened again: the project holds the shapes, the STEP file is not needed.
  const project = await saved(page, 'save');
  await page.reload();
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
  await pick(page, 'again.wcad', project);
  await expect.poll(async () => (await parts(page)).map((p) => p.volume)).toEqual(changed.map((p) => p.volume));

  // Out again: STEP with the same volume, and STL within what triangles can follow.
  const total = changed.reduce((v, p) => v + p.volume, 0);
  const stl = await saved(page, 'export-stl');
  expect(Math.abs(stlVolume(stl) - total) / total).toBeLessThan(5e-4);
  await pick(page, 'out.stp', await saved(page, 'export-step'));
  await page.getByTestId('open-shapes').click();
  await expect.poll(async () => (await parts(page)).map((p) => p.kind)).toEqual(['imported', 'imported']);
  const back = await parts(page);
  back.forEach((p, i) => expect(Math.abs(p.volume - changed[i]!.volume) / p.volume).toBeLessThan(1e-9));
});

test('the units of the file are said, and a file that cannot be opened is explained', async ({ page }) => {
  await add(page, 'box', { 'param-width': '3', 'param-depth': '2', 'param-height': '1' });
  await expect.poll(async () => (await parts(page))[0]?.volume).toBeCloseTo(6, 6);
  const step = (await saved(page, 'export-step')).toString('utf8');
  await pick(page, 'cm.stp', Buffer.from(step.replace('SI_UNIT(.MILLI.,.METRE.)', 'SI_UNIT(.CENTI.,.METRE.)')));
  await expect(page.getByTestId('step-unit')).toHaveText('The file is in centimeters. We show its sizes in millimeters.');
  await expect(page.getByText('1 part · Longest side 30 mm')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  for (const [bytes, message] of [['', 'This file is empty.'], [step.slice(0, step.length / 2), 'This file is damaged or not complete.']] as const) {
    await pick(page, 'bad.step', Buffer.from(bytes));
    await expect(page.getByText(message)).toBeVisible();
    await expect(page.getByTestId('open-shapes')).toBeHidden();
  }
  // Nothing on screen changed.
  expect((await parts(page)).map((p) => p.kind)).toEqual(['primitive']);
});
