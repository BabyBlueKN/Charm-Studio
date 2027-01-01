/** The Handles page and the handle in the stamp's settings (owner, 2026-12-16): mixed designs and sizes on a plate, and the size of the hole. */
import AxeBuilder from './axe';
import { expect, test, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

interface Cs {
  docStore: { project: { name: string; rootIds: string[]; nodes: Record<string, { id: string; name: string; kind: string; settings?: { standard?: string; baseWidthMm?: number; recess?: { enabled: boolean; widthMm: number } } }> } };
  kernel: { whenIdle(): Promise<void> };
  actions: { setSelection(ids: string[]): void };
  useApp: { getState(): { project: unknown; resultsProject: unknown; results: Map<string, { error?: string; bounds?: { min: number[]; max: number[] } | null }> } };
}
type W = { __charmStudio: Cs };
const errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => expect(errors, 'console errors').toEqual([]));
const shot = async (page: Page, name: string) => { const dir = process.env['SHOTS']; if (dir) await page.screenshot({ path: `${dir}/${name}.png` }); };
const open = async (page: Page, theme = 'light') => {
  await page.addInitScript((t) => {
    if (!localStorage.getItem('charm-studio:workspace')) localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t }));
  }, theme);
  await page.goto('/');
  await page.waitForFunction(() => !!(window as unknown as Partial<W>).__charmStudio?.kernel);
  await page.getByTestId('tab-cookie').click();
};
const built = (page: Page) => page.evaluate(async () => {
  const cs = (window as unknown as W).__charmStudio;
  for (let k = 0; k < 600; k++) {
    await cs.kernel.whenIdle();
    const s = cs.useApp.getState();
    if (s.resultsProject === s.project) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  const p = cs.docStore.project;
  return { name: p.name, parts: p.rootIds.map((id) => {
    const r = cs.useApp.getState().results.get(id), s = p.nodes[id]!.settings;
    return { kind: p.nodes[id]!.kind, standard: s?.standard, size: s?.recess?.widthMm ?? s?.baseWidthMm, error: r?.error ?? null, min: r?.bounds?.min ?? [0, 0, 0], max: r?.bounds?.max ?? [0, 0, 0] };
  }) };
});
const axe = async (page: Page, sel: string) => {
  const r = await new AxeBuilder({ page }).include(sel).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((x) => x.target).join(' ')}`)).toEqual([]);
};
const type = async (page: Page, id: string, value: string) => {
  await page.getByTestId(id).fill(value);
  await page.getByTestId(id).press('Enter');
};

for (const theme of ['light', 'dark'] as const) {
  test(`the Handles page makes a plate of mixed designs and sizes, as a design of its own (${theme})`, async ({ page }) => {
    await open(page, theme);
    await page.getByTestId('welcome-handles').click();
    const tab = page.getByTestId('handles-page');
    await expect(page.getByTestId('you-get')).toContainText('You get 10 handles');
    await page.getByTestId('handles-add').click();
    await page.getByTestId('handles-type-1').click();
    await expect(page.getByTestId('handle-type-flat').locator('svg.handle-pic')).toBeVisible();
    await expect(page.getByTestId('handle-type-pin')).toHaveCount(0);
    await shot(page, `handles-menu-${theme}`);
    await page.getByTestId('handle-type-flat').click();
    for (let i = 0; i < 3; i++) await page.getByTestId('handles-size-1-more').click();
    await expect(page.getByTestId('handles-size-1')).toHaveValue('18');
    await expect(page.getByTestId('handles-size-note')).toContainText('Only the 15 mm size has been printed');
    await type(page, 'handles-count-1', '3');
    await expect(page.getByTestId('you-get')).toContainText('You get 10 handles and 3 flat handles 18 mm');
    expect(await tab.innerText()).not.toMatch(/deboss|emboss|backing|recess|\bV7|WedgeLock|3MF/i);
    await shot(page, `handles-${theme}`);
    await axe(page, '[data-testid="handles-page"]');

    await page.getByTestId('handles-make').click();
    await expect(tab).toHaveCount(0);
    const r = await built(page);
    expect(r.name).toBe('10 handles and 3 flat handles 18 mm');
    expect(r.parts.filter((p) => p.error)).toEqual([]);
    const of = (standard: string) => r.parts.filter((p) => p.standard === standard);
    expect(of('V7.1').map((p) => p.size)).toEqual(Array(10).fill(15));
    expect(of('V7.1F').map((p) => p.size)).toEqual(Array(3).fill(18));
    for (const p of of('V7.1F')) expect(p.max[0]! - p.min[0]!).toBeCloseTo(18, 1);
    for (const [i, a] of r.parts.entries()) for (const b of r.parts.slice(i + 1)) expect([0, 1].some((k) => a.max[k]! <= b.min[k]! || b.max[k]! <= a.min[k]!)).toBe(true);
    await shot(page, `handles-made-${theme}`);

    // The rows are remembered, and a new plate leaves this one in My designs.
    await page.getByTestId('new-menu').click();
    await page.getByTestId('create-handles').click();
    await expect(page.getByTestId('handles-size-1')).toHaveValue('18');
    await expect(page.getByTestId('you-get')).toContainText('stays in its own tab');
    await page.getByTestId('handles-remove-1').click();
    await page.getByTestId('handles-1-0').click();
    await expect(page.getByTestId('handles-make')).toHaveText('Make the handle');
  });
}

test('straight after a cookie is made, its properties do not lie over the Handles page', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 700 });
  await open(page);
  await page.getByTestId('welcome-shape').click();
  await page.getByTestId('studio-shape-circle').click();
  await page.getByTestId('studio-create').click({ timeout: 60_000 });
  await built(page);
  await expect(page.locator('.props-window')).toBeVisible();
  await page.getByTestId('tab-handles').click();
  await expect(page.getByTestId('handles-page')).toBeVisible();
  await shot(page, 'handles-after-cookie');
  // The design behind the page is inert, so a click goes through a panel that hides the button. What is drawn on top is asked without that.
  const covered = await page.evaluate(() => {
    document.querySelector<HTMLElement>('.behind-page')!.inert = false;
    return ['handles-1-0', 'handles-printer', 'handles-make'].filter((id) => {
      const b = document.querySelector(`[data-testid="${id}"]`)!;
      b.scrollIntoView({ block: 'center' });
      const r = b.getBoundingClientRect();
      return !b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    });
  });
  expect(covered).toEqual([]);
});

test('a full plate is built and saved as one file with its print settings', async ({ page }) => {
  test.setTimeout(180_000);
  await open(page);
  await page.getByTestId('welcome-handles').click();
  await page.getByTestId('handles-fill-0').click();
  const make = page.getByTestId('handles-make');
  await expect(make).toHaveText(/Make 1[4-9]\d handles/);
  const count = Number(/\d+/.exec(await make.innerText())![0]);
  await shot(page, 'handles-full');
  const t0 = Date.now();
  await make.click();
  const r = await built(page);
  console.log(`plate of ${count} handles on screen after ${Date.now() - t0} ms`);
  expect(r.parts).toHaveLength(count);
  // It stays the one full plate it was planned as.
  await expect(page.getByText('no longer fit on one plate')).toHaveCount(0);
  expect(Math.max(...r.parts.map((p) => p.max[0]!))).toBeLessThan(128);
  expect(r.parts.filter((p) => p.error)).toEqual([]);

  await page.getByTestId('export-menu').click();
  await expect(page.getByTestId('export-dialog')).toContainText('one file, with the print settings');
  await expect(page.getByTestId('export-dialog')).toContainText('PLA Tough+');
  // The file has its own settings, so it is not on hold; it is not called tested either.
  await expect(page.getByTestId('export-untested')).toContainText('Nobody has printed handles with these settings yet');
  await expect(page.getByTestId('export-gates')).toHaveCount(0);
  await shot(page, 'handles-save');
  const t1 = Date.now();
  const [file] = await Promise.all([page.waitForEvent('download', { timeout: 120_000 }), page.getByTestId('export-3mf').click()]);
  expect(file.suggestedFilename()).toMatch(/\.3mf$/);
  const bytes = readFileSync(await file.path());
  console.log(`saved ${(bytes.length / 1e6).toFixed(1)} MB after ${Date.now() - t1} ms`);
  const z = unzipSync(bytes);
  const cfg = JSON.parse(strFromU8(z['Metadata/project_settings.config']!)) as Record<string, unknown>;
  expect(cfg).toMatchObject({ printer_settings_id: 'Bambu Lab A1 0.4 nozzle', filament_settings_id: ['Bambu PLA Tough+ @BBL A1'], sparse_infill_density: '100%' });
  expect(strFromU8(z['Metadata/layer_config_ranges.xml']!).match(/<object /g)).toHaveLength(count);
  await expect(page.getByTestId('export-next-steps')).toContainText('fine at the bottom');
});

test('the stamp says which handle and which size, and the hole follows', async ({ page }) => {
  await open(page);
  await page.getByTestId('welcome-shape').click();
  await page.getByTestId('studio-shape-circle').click();
  await page.locator('.modal.simple details.more-options > summary').click();
  await expect(page.getByTestId('studio-handle-type')).toContainText('Twist-in');
  await page.getByTestId('studio-handle-size-more').click();
  await page.getByTestId('studio-handle-size-more').click();
  await shot(page, 'handle-choice-start');
  await page.getByTestId('studio-create').click({ timeout: 60_000 });
  await expect(page.getByTestId('studio')).toHaveCount(0);
  let r = await built(page);
  expect(r.parts.map((p) => [p.kind, p.size, p.error])).toContainEqual(['stamp', 17, null]);

  await page.evaluate(() => {
    const cs = (window as unknown as W).__charmStudio;
    cs.actions.setSelection([Object.values(cs.docStore.project.nodes).find((n) => n.kind === 'stamp')!.id]);
  });
  const part = async (kind: string) => (await built(page)).parts.find((p) => p.kind === kind);
  // No handle in the set: its kind and size stand with the hole, further down and open.
  const beside = page.getByTestId('set-card').getByTestId('set-handle-type');
  await expect(beside).toHaveCount(0);
  await expect(page.getByTestId('set-handle-type')).toHaveCount(1);
  await type(page, 'set-handle-size', '20');
  expect(await part('stamp')).toMatchObject({ standard: 'V7.1', size: 20, error: null });
  await type(page, 'set-handle-size', '31');
  await expect(page.locator('.stepper .field-message')).toContainText('Maximum is 30');
  await page.getByTestId('set-handle-size').press('Escape');
  await page.getByTestId('set-with-handle').click();
  expect(await part('handle')).toMatchObject({ standard: 'V7.1', size: 20, error: null });
  // With one they stand beside its switch.
  await expect(beside).toHaveCount(1);
  await expect(page.getByTestId('set-handle-type')).toHaveCount(1);
  await page.getByTestId('set-handle-type').scrollIntoViewIfNeeded();
  await shot(page, 'handle-choice-stamp');
  await axe(page, '.inspector');

  // The flat design takes the hole away; the hole switched on brings the twist-in design back, in the same size.
  await page.getByTestId('set-handle-type').click();
  await page.getByTestId('handle-type-flat').click();
  await expect(page.getByTestId('set-with-hole')).not.toBeChecked();
  expect(await part('handle')).toMatchObject({ standard: 'V7.1F', size: 20, error: null });
  await page.getByTestId('set-with-hole').check();
  await expect(page.getByTestId('set-handle-type')).toContainText('Twist-in');
  r = await built(page);
  expect(r.parts.find((p) => p.kind === 'handle')).toMatchObject({ standard: 'V7.1', size: 20, error: null });
});

test('goat handle fit test opens another tab, records a fit and saves the plate', async ({ page }) => {
  test.setTimeout(240_000);
  await open(page);
  const id = (name: string) => page.getByTestId(name);
  await id('welcome-picture').click();
  await id('import-file').setInputFiles(fileURLToPath(new URL('../../../fixtures/artwork/goat.svg', import.meta.url)));
  await expect(id('import-add')).toBeEnabled({ timeout: 60000 });
  await id('import-add').click();
  await expect(id('import-add')).toHaveCount(0);
  await built(page);
  await page.evaluate(() => {
    const cs = (window as unknown as W).__charmStudio;
    cs.actions.setSelection([Object.values(cs.docStore.project.nodes).find(n => n.kind === 'stamp')!.id]);
  });
  await id('set-with-handle').check();
  expect((await built(page)).parts).toContainEqual(expect.objectContaining({ kind: 'handle', standard: 'V7.1' }));
  await page.getByRole('button', { name: 'Make a fit test' }).click();
  await expect(id('doc-name')).toHaveCount(2);
  const plate = await built(page);
  expect(plate.name).toBe('Handle fit test');
  expect(plate.parts.map(p => p.kind)).toEqual(['handle', ...Array(5).fill('primitive')]);
  expect(plate.parts.every(p => !p.error)).toBe(true);
  await page.getByLabel('Color', { exact: true }).fill('Red');
  await page.getByLabel('Which one fitted?').selectOption('0.05');
  await page.getByRole('button', { name: 'Record fit' }).click();
  const result = page.getByText('Fit test: +0.05 mm fitted, PLA Tough+ on A1');
  await expect(result).toBeVisible();
  await expect(id('save-status')).toContainText('Saved on this computer');
  await page.reload();
  await expect(result).toBeVisible();
  expect(await built(page)).toEqual(plate);
  await id('export-menu').click();
  await id('export-quality-fine').click();
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), id('export-3mf').click()]);
  expect(download.suggestedFilename()).toMatch(/NotSliced.*\.3mf$/i);
  const files = unzipSync(readFileSync(await download.path()));
  expect(files['Metadata/project_settings.config']).toBeDefined();
  expect(strFromU8(files['Metadata/model_settings.config']!)).toContain('Ring +0.05 mm');
  await id('export-finish').click();
  await id('export-menu').click();
  await id('export-quality-shapes').click();
  const [zip] = await Promise.all([page.waitForEvent('download'), id('export-3mf').click()]);
  const shapes = unzipSync(readFileSync(await zip.path()));
  expect(shapes['A1-Handles.3mf']).toBeDefined();
  expect(shapes['A1-GeometryOnly.3mf']).toBeDefined();
});
