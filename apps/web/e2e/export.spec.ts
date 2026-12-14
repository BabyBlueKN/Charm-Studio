/** Phase 7: Bambu Studio export from the app (dialog, compatibility report, real download). */
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { unzipSync, strFromU8 } from 'fflate';

const errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message + ' @ ' + (e.stack ?? '').split('\n').slice(0, 4).join(' | ')));
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
});

test.afterEach(() => {
  expect(errors, 'console errors').toEqual([]);
});

test('Bambu Studio export: blocked without parts and when a part is off the plates, then a cookie set with two filaments downloads as a complete project', async ({ page }) => {
  await page.getByTestId('export-menu').click();
  await page.getByTestId('export-bambu').click();
  const dialog = page.getByTestId('export-dialog');
  await expect(dialog).toContainText('Bambu Lab A1, 0.2 mm nozzle');
  await expect(page.getByTestId('export-report')).toContainText('Nothing to export');
  await expect(page.getByTestId('export-3mf')).toBeDisabled();

  const ids = await page.evaluate(async () => {
    type W = { __charmStudio: { docStore: { project: { rootIds: string[] } }; commands: Record<string, (...a: unknown[]) => unknown>; kernel: { whenIdle: () => Promise<boolean> } } };
    const w = (window as unknown as W).__charmStudio;
    const r = (a: number, b: number, c: number, d: number) => ({ outer: [[a, b], [c, b], [c, d], [a, d]], holes: [] });
    w.commands.addCookieSet!(w.docStore, { standard: 'legacy', name: 'Cross', artwork: { detail: [r(-1, -15, 1, 15), r(-12, -1, 12, 1)], silhouette: [r(-20, -25, 20, 25)], source: null } });
    const f1 = w.commands.addFilament!(w.docStore, { vendor: 'Bambu Lab', name: 'Bambu PLA Basic', type: 'PLA', productId: 'GFA00', colourName: 'Jade White', colourCode: '10100', hex: '#FFFFFF', custom: null, extruder: 'auto' });
    const f2 = w.commands.addFilament!(w.docStore, { vendor: 'Other', name: 'Test PETG', type: 'PETG', productId: null, colourName: 'Blue', colourCode: null, hex: '#2255CC', custom: { densityGcm3: 1.27, nozzleTempC: { min: 230, max: 250 }, bedTempC: 70, maxVolumetricSpeedMm3S: 10 }, extruder: 'auto' });
    const roots = w.docStore.project.rootIds;
    w.commands.assignFilament!(w.docStore, roots, f1);
    w.commands.assignFilament!(w.docStore, [roots[1]!], f2);
    await w.kernel.whenIdle();
    return roots;
  });
  // Off the plates: refused with the placement message.
  await page.evaluate(async (id) => {
    type W = { __charmStudio: { docStore: { project: { nodes: Record<string, { transform: { position: number[] } }> } }; commands: Record<string, (...a: unknown[]) => unknown>; kernel: { whenIdle: () => Promise<boolean> } } };
    const w = (window as unknown as W).__charmStudio;
    const t = w.docStore.project.nodes[id]!.transform;
    w.commands.setTransform!(w.docStore, id, { ...t, position: [t.position[0]! + 400, t.position[1]!, t.position[2]!] });
    await w.kernel.whenIdle();
  }, ids[2]!);
  await expect(page.getByTestId('export-report')).toContainText('Cross handle');
  await expect(page.getByTestId('export-3mf')).toBeDisabled();
  await page.keyboard.press('Escape');
  await page.getByTestId('arrange').click();
  await expect(page.getByTestId('placement-ok').or(page.getByTestId('plate-bar'))).toBeVisible();

  await page.getByTestId('export-menu').click();
  await page.getByTestId('export-bambu').click();
  await expect(page.getByTestId('export-summary')).toContainText('Bambu PLA Basic @BBL A1 0.2 nozzle');
  await expect(page.getByTestId('export-summary')).toContainText('custom, on the Generic profile');
  await expect(page.getByTestId('export-3mf')).toBeEnabled({ timeout: 30_000 });
  const download = page.waitForEvent('download');
  await page.getByTestId('export-3mf').click();
  await expect(page.getByRole('img',{ name: 'Working face' })).toBeVisible();
  await expect(page.getByRole('img',{ name: 'Impression' })).toBeVisible();
  await page.getByTestId('approve-design').click();
  const d = await download;
  expect(d.suggestedFilename()).toMatch(/\.3mf$/);
  const dir = fileURLToPath(new URL('../../../tools/bambu/out/', import.meta.url));
  mkdirSync(dir, { recursive: true });
  const file = dir + 'browser-export.3mf';
  await d.saveAs(file);
  await expect(page.getByTestId('export-done')).toContainText('3 objects on 1 plate');

  const { readFileSync } = await import('node:fs');
  const z = unzipSync(readFileSync(file));
  const cfg = JSON.parse(strFromU8(z['Metadata/project_settings.config']!)) as Record<string, unknown>;
  expect(cfg.printer_settings_id).toBe('Bambu Lab A1 0.2 nozzle');
  expect(cfg.filament_settings_id).toEqual(['Bambu PLA Basic @BBL A1 0.2 nozzle', 'Generic PETG @BBL A1 0.2 nozzle']);
  expect(cfg.filament_colour).toEqual(['#FFFFFF', '#2255CC']);
  expect((cfg.nozzle_temperature as string[])[1]).toBe('240');
  expect(strFromU8(z['Metadata/layer_config_ranges.xml']!)).toContain('max_z="7"');
  expect(strFromU8(z['Metadata/model_settings.config']!)).toContain('<metadata key="extruder" value="2"/>');
});

test('P1 exports only geometry and native preset instructions', async ({ page }) => {
  await page.evaluate(async () => {
    type W = { __charmStudio: { docStore: { project: { rootIds: string[] } }; commands: Record<string, (...a: unknown[]) => unknown>; kernel: { whenIdle: () => Promise<boolean> } } };
    const w = (window as unknown as W).__charmStudio;
    const r = (a: number, b: number, c: number, d: number) => ({ outer: [[a, b], [c, b], [c, d], [a, d]], holes: [] });
    w.commands.addCookieSet!(w.docStore, { name: 'Cross', artwork: { detail: [r(-1, -15, 1, 15), r(-12, -1, 12, 1)], silhouette: [r(-20, -25, 20, 25)], source: null } });
    await w.kernel.whenIdle();
  });
  await page.getByTestId('export-menu').click();
  await page.getByTestId('export-bambu').click();
  await expect(page.getByTestId('export-dialog')).toContainText('Native preset required');
  const next = page.waitForEvent('download');
  await page.getByTestId('export-3mf').click();
  await expect(page.getByRole('img',{ name: 'Working face' })).toBeVisible();
  await expect(page.getByRole('img',{ name: 'Impression' })).toBeVisible();
  await page.getByTestId('approve-design').click();
  const file = await next;
  expect(file.suggestedFilename()).toMatch(/GeometryOnly\.zip$/);
  const { readFileSync } = await import('node:fs');
  const zip = unzipSync(readFileSync(await file.path()));
  for (const [name, count] of [['X2D', 1], ['A1', 2]] as const) {
    const core = unzipSync(zip[name + '-GeometryOnly.3mf']!);
    expect(core['Metadata/project_settings.config']).toBeUndefined();
    const model = strFromU8(core['3D/3dmodel.model']!);
    expect(model.match(/<object id=/g)).toHaveLength(count);
    expect(model).toContain('<triangle v1=');
  }
  const report = JSON.parse(strFromU8(zip['Targets.json']!));
  expect(report.gates.slicing).toBe('NOT RUN');
  expect(report.reviewedContacts[0].localMirrorVerified).toBe(true);
  expect(report.reviewedContacts[0].cutters[0].boreMm).toBeGreaterThan(report.reviewedContacts[0].stampLongestMm);
});
