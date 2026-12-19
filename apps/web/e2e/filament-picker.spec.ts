/** W-22: choose another vendor's filament, see whose settings it uses, and find them in the saved Bambu Studio project. */
import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';

const errors: string[] = [];
const vendorFiles: string[] = [];
const ready = (page: Page) => expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });

test.beforeEach(async ({ page }) => {
  errors.length = vendorFiles.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => { if (/vendorData|vendors\.json/.test(r.url())) vendorFiles.push(r.url()); });
  await page.goto('/');
  await ready(page);
});
test.afterEach(() => expect(errors, 'console errors').toEqual([]));

async function openPicker(page: Page) {
  const unfold = page.getByTestId('print-unfold');
  if (await unfold.isVisible()) await unfold.click();
  await page.getByTestId('filament-chip').click();
  await expect(page.getByTestId('filament-status')).toContainText(/^\d+ filaments/, { timeout: 20_000 });
}

test('a G-Flex colour is found, added with Polymaker\'s settings, kept after a reload and written to the project file', async ({ page }) => {
  expect(vendorFiles, 'other brands are not loaded at the start').toEqual([]);
  await openPicker(page);
  expect(vendorFiles.length).toBeGreaterThan(0);

  await page.getByTestId('filament-search').fill('g-flex');
  await expect(page.getByTestId('filament-row')).toHaveCount(1);
  await expect(page.getByTestId('filament-source')).toContainText("Uses the Bambu PLA Silk profile that Polymaker recommends, with Polymaker's own values.");
  await expect(page.getByTestId('filament-detail')).toContainText('not intended for contact with food');
  const colour = page.getByTestId('filament-colours').getByRole('button').first();
  const name = (await colour.innerText()).trim();
  await colour.click();
  await expect(page.getByTestId('filament-added')).toContainText(`Added Polymaker G-Flex PETG ${name}`);
  await expect(page.getByTestId('filament-slot')).toHaveCount(1);
  await page.getByTestId('filament-search').fill('');
  await expect(page.getByTestId('filament-recent')).toContainText('G-Flex');
  await page.keyboard.press('Escape');

  // With the 0.4 mm nozzle Polymaker has a preset of its own.
  await page.evaluate(async () => {
    type W = { __charmStudio: { docStore: { project: { printing: { printer: { nozzles: object[] } } } }; commands: Record<string, (...a: unknown[]) => unknown>; kernel: { whenIdle: () => Promise<boolean> } } };
    const w = (window as unknown as W).__charmStudio;
    const p = w.docStore.project.printing.printer;
    w.commands.setPrinter!(w.docStore, { ...p, nozzles: p.nozzles.map((n) => ({ ...n, diameterMm: 0.4 })) });
    w.commands.addPrimitive!(w.docStore, 'box', { offset: [0, 0, 0], params: { width: 30, depth: 30, height: 10 } });
    await w.kernel.whenIdle();
  });
  await expect(page.getByTestId('save-state').or(page.getByTestId('kernel-status')).first()).toBeVisible();
  await page.waitForFunction(() => !document.body.innerText.includes('Saving'));
  await page.waitForTimeout(1500); // the automatic save waits for a quiet moment
  await page.reload();
  await ready(page);

  await page.getByTestId('export-menu').click();
  await page.getByTestId('export-bambu').click();
  await expect(page.getByTestId('export-summary')).toContainText('Polymaker G-Flex PETG @BBL A1', { timeout: 20_000 });
  await expect(page.getByTestId('export-3mf')).toBeEnabled({ timeout: 30_000 });
  const download = page.waitForEvent('download');
  await page.getByTestId('export-3mf').click();
  const z = unzipSync(readFileSync(await (await download).path()));
  const cfg = JSON.parse(strFromU8(z['Metadata/project_settings.config']!)) as Record<string, unknown>;
  expect(cfg).toMatchObject({ filament_settings_id: ['Polymaker G-Flex PETG @BBL A1'], filament_type: ['PETG'], filament_vendor: ['Polymaker'], nozzle_temperature: ['230'], textured_plate_temp: ['70'], filament_max_volumetric_speed: ['12'] });
});

test('brand, material, keyboard and filaments without settings', async ({ page }) => {
  await openPicker(page);
  await page.getByTestId('filament-brand').selectOption('eSUN');
  await page.getByTestId('filament-material').selectOption('ABS-CF');
  await expect(page.getByTestId('filament-row')).toHaveCount(0);
  await page.getByTestId('filament-show-all').check();
  await expect(page.getByTestId('filament-detail')).toContainText('No safe settings found for eSUN ABS+CF');

  await page.getByTestId('filament-material').selectOption('PLA');
  const rows = page.getByTestId('filament-row');
  await rows.first().locator('input').focus();
  await page.keyboard.press('ArrowDown');
  await expect(rows.nth(1).locator('input')).toBeChecked();
  await expect(page.getByTestId('filament-detail').locator('h3')).toHaveText(await rows.nth(1).locator('.filament-row-name').innerText());
});

for (const theme of ['light', 'dark'] as const)
  test(`the picker fits 1024 px and is accessible, ${theme}`, async ({ page }, info) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
    await openPicker(page);
    await page.getByTestId('filament-search').fill('polylite');
    const wide = await page.getByTestId('printing-dialog').evaluate((e) => e.scrollWidth - e.clientWidth);
    expect(wide).toBeLessThanOrEqual(0);
    const axe = await new AxeBuilder({ page }).include('[data-testid="filament-picker"]').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).slice(0, 2).join(' ')}`)).toEqual([]);
    await page.screenshot({ path: info.outputPath(`picker-${theme}.png`) });
  });

test('filter by finish before adding a colour', async ({ page }) => {
  await openPicker(page);
  const picker = page.getByTestId('filament-picker');
  await picker.getByRole('combobox', { name: 'Finish', exact: true }).selectOption('Matte');
  await picker.getByTestId('filament-search').fill('Bambu PLA');
  await expect(picker.getByTestId('filament-row')).toContainText('Bambu PLA Matte');
  await expect(picker.locator('.filament-colours .swatch').first()).toHaveAttribute('data-finish', 'Matte');
});
