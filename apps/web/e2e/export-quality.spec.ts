/** Print settings in saved cookie files, with a choice of quality (owner, 2026-12-19). */
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';

type W = { __charmStudio: { docStore: { project: { rootIds: string[] } }; commands: Record<string, (...a: unknown[]) => unknown>; kernel: { whenIdle: () => Promise<boolean> }; printing: { setExportQuality: (q: string) => void } } };

async function cross(page: Page) {
  await page.evaluate(async () => {
    const w = (window as unknown as W).__charmStudio;
    const r = (a: number, b: number, c: number, d: number) => ({ outer: [[a, b], [c, b], [c, d], [a, d]], holes: [] });
    w.commands.addCookieSet!(w.docStore, { name: 'Cross', artwork: { detail: [r(-1, -15, 1, 15), r(-12, -1, 12, 1)], silhouette: [r(-20, -25, 20, 25)], source: null } });
    await w.kernel.whenIdle();
  });
}

const layers = (xml: string) => [...xml.matchAll(/(?:key="layer_height" value="|opt_key="layer_height">)([0-9.]+)/g)].map((m) => Number(m[1]));

test('a cookie set is saved with Fast, Fine detail or Ultra fine detail settings, or as shapes only', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
  await cross(page);
  await page.getByTestId('export-menu').click();
  await page.getByTestId('export-bambu').click();
  const picker = page.getByTestId('export-quality');
  await expect(picker).toBeVisible();
  // Fine detail is the first choice.
  await expect(page.getByTestId('export-quality-fine')).toHaveAttribute('aria-checked', 'true');

  // No filament chosen: the page names the one the file gets, PLA Tough+ for cookie parts.
  await expect(page.getByTestId('export-summary')).toContainText('none (Bambu PLA Tough+ is used)');

  const seen: Record<string, number[]> = {};
  for (const [id, name] of [['fast', 'Fast'], ['fine', 'FineDetail'], ['ultra', 'UltraFineDetail']] as const) {
    await page.getByTestId(`export-quality-${id}`).click();
    await expect(page.getByTestId(`export-quality-${id}`)).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('export-3mf')).toBeEnabled({ timeout: 60_000 });
    const [file] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), page.getByTestId('export-3mf').click()]);
    expect(file.suggestedFilename()).toMatch(new RegExp(`-${name}-NotSliced\\.3mf$`));
    // Kept for slicing in Bambu Studio (tools/bambu/slice-quality.ts).
    const out = fileURLToPath(new URL('../../../tools/bambu/out/', import.meta.url));
    mkdirSync(out, { recursive: true });
    copyFileSync((await file.path())!, `${out}quality-${id}.3mf`);
    const z = unzipSync(readFileSync((await file.path())!));
    const model = strFromU8(z['Metadata/model_settings.config']!);
    expect((JSON.parse(strFromU8(z['Metadata/project_settings.config']!)) as { filament_ids: string[] }).filament_ids).toEqual(['GFA10']);
    // R23.5 section 4 on every part, whatever the quality.
    for (const key of ['sparse_infill_density" value="100%', 'wall_loops" value="3', 'enable_support" value="0', 'resolution" value="0.004']) expect(model).toContain(key);
    seen[id] = [...layers(model), ...layers(strFromU8(z['Metadata/layer_config_ranges.xml'] ?? new Uint8Array()))];
    expect(seen[id]!.length).toBeGreaterThan(0);
  }
  // Fast prints thicker layers than Ultra fine detail, everywhere.
  expect(Math.max(...seen.fast!)).toBeGreaterThan(Math.max(...seen.ultra!));
  expect(Math.min(...seen.fast!)).toBeGreaterThan(Math.min(...seen.ultra!));

  // Shapes only keeps the old file.
  await page.getByTestId('export-quality-shapes').click();
  await expect(page.getByTestId('export-dialog')).toContainText('Native preset required');
  const [shapes] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), page.getByTestId('export-3mf').click()]);
  expect(shapes.suggestedFilename()).toMatch(/GeometryOnly\.zip$/);

  // The choice is remembered.
  await page.reload();
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
  expect(await page.evaluate(() => localStorage.getItem('charm-studio:export-quality'))).toBe('shapes');
});
