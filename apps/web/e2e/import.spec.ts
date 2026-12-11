/** Phase 2: importing artwork as an exact extruded outline. */
import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const fixture = (n: string) => fileURLToPath(new URL(`../../../fixtures/artwork/${n}`, import.meta.url));
const errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
});

test.afterEach(() => {
  expect(errors, 'console errors').toEqual([]);
});

type W = { __webcad: { docStore: { project: { rootIds: string[]; nodes: Record<string, { kind: string; height: number; regions: unknown[]; source: { fileName: string } }> } }; kernel: { whenIdle: () => Promise<void> }; useApp: { getState: () => { results: Map<string, { bounds?: { min: number[]; max: number[] }; volume?: number; error?: string }> } } } };

async function measured(page: Page) {
  return page.evaluate(async () => {
    const w = window as unknown as W;
    await w.__webcad.kernel.whenIdle();
    const id = w.__webcad.docStore.project.rootIds.at(-1)!;
    const n = w.__webcad.docStore.project.nodes[id]!;
    const r = w.__webcad.useApp.getState().results.get(id)!;
    return { kind: n.kind, height: n.height, regions: n.regions.length, file: n.source.fileName, bounds: r.bounds!, volume: r.volume!, error: r.error };
  });
}

async function open(page: Page, file: string) {
  await page.getByTestId('import-artwork').click();
  await page.getByTestId('import-file').setInputFiles(fixture(file));
  await expect(page.getByTestId('import-summary')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('import-summary')).not.toContainText('updating', { timeout: 60_000 });
}

test('SVG artwork imports at 65 mm, shows problems and alternatives, and becomes an exact solid', async ({ page }) => {
  await open(page, 'teddy-bear.svg');
  // The default minimum width is 0.5 mm since 1.1.4: the teddy's 0.53 mm strokes pass, nothing grows.
  await page.getByText('More options').click(); // "Use" and the printability fields are under More options since 1.1.1
  await expect(page.getByTestId('import-min-width')).toHaveValue('0.5');
  await expect(page.getByTestId('import-summary')).toContainText('× 65 mm');
  // A 1 mm minimum (adjustable) makes the strokes thin, and thickening runs.
  const minW = page.getByTestId('import-min-width');
  await minW.click();
  await minW.fill('1');
  await minW.press('Enter');
  await expect(page.getByTestId('import-summary')).not.toContainText('updating', { timeout: 60_000 });
  await expect(page.getByTestId('import-issues')).toBeVisible();
  // The summary shows what will be added: thickening grew the outer edge past 65 mm, and says so.
  // (65.1 with the 0.05 mm growth step, 65.2 with 0.1 since 1.1.1, 65.07 with centre-line widening since 1.1.3.)
  await expect(page.getByTestId('import-summary')).toContainText(/× 65\.\d*[1-9]\d* mm/);
  await expect(page.getByTestId('import-issues')).toContainText('drawn at 45.41 × 65 mm');
  // The silhouette is not thickened: exactly 65 mm, and no line-width warnings.
  await page.getByTestId('import-use').selectOption('silhouette');
  await expect(page.getByTestId('import-summary')).toContainText('× 65 mm');
  await expect(page.getByTestId('import-issues')).not.toContainText('thinner');
  await page.getByTestId('import-use').selectOption('detail');
  await page.screenshot({ path: 'test-results/import-svg.png' });
  await page.getByTestId('import-create').selectOption('outline');
  await page.getByTestId('import-add').click();
  const m = await measured(page);
  expect(m.kind).toBe('profile');
  expect(m.error).toBeUndefined();
  expect(m.file).toBe('teddy-bear.svg');
  const w = m.bounds.max[0] - m.bounds.min[0], d = m.bounds.max[1] - m.bounds.min[1];
  // Thickening may add up to the minimum width at the extremes; the artwork itself is 65 mm.
  expect(Math.max(w, d)).toBeGreaterThan(64.99);
  expect(Math.max(w, d)).toBeLessThan(66.1);
  expect(m.bounds.max[2] - m.bounds.min[2]).toBeCloseTo(3, 6);
  expect(m.volume).toBeGreaterThan(0);
});

test('PNG artwork with non-default size and extrusion', async ({ page }) => {
  await page.getByTestId('import-artwork').click();
  await page.getByTestId('import-file').setInputFiles(fixture('teddy-bear.png'));
  await expect(page.getByTestId('import-summary')).toBeVisible({ timeout: 60_000 });
  await page.getByTestId('import-create').selectOption('outline');
  for (const [id, v] of [['import-longest', '48.5'], ['import-extrude', '2.25']] as const) {
    const f = page.getByTestId(id);
    await f.click();
    await f.fill(v);
    await f.press('Enter');
  }
  await expect(page.getByTestId('import-summary')).toContainText(' 48.', { timeout: 60_000 });
  await expect(page.getByTestId('import-summary')).not.toContainText('updating', { timeout: 60_000 });
  await page.screenshot({ path: 'test-results/import-png.png' });
  await page.getByTestId('import-add').click();
  const m = await measured(page);
  expect(m.kind).toBe('profile');
  expect(m.error).toBeUndefined();
  expect(m.bounds.max[2] - m.bounds.min[2]).toBeCloseTo(2.25, 6);
  const w = m.bounds.max[0] - m.bounds.min[0], d = m.bounds.max[1] - m.bounds.min[1];
  // The footprint is sized to exactly 48.5 mm; the ink outline is traced at the ink threshold and
  // can lie up to half a pixel (0.028 mm here) inside it. Measured 48.483 mm with the 0.5 mm default
  // minimum (no thickening; thickening used to grow it past 48.5).
  expect(Math.max(w, d)).toBeGreaterThan(48.5 - 0.028);
  expect(Math.max(w, d)).toBeLessThan(49.6);
  // The outline is editable afterwards: height field and undo.
  const h = page.getByTestId('profile-height');
  await h.click();
  await h.fill('4');
  await h.press('Enter');
  expect((await measured(page)).bounds.max[2]).toBeCloseTo(4, 6);
  await page.getByTestId('undo').click();
  expect((await measured(page)).height).toBe(2.25);
});

test('a file that is not an image is refused with a readable message', async ({ page }) => {
  await page.getByTestId('import-artwork').click();
  await page.getByTestId('import-file').setInputFiles({ name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('not a png') });
  await expect(page.getByRole('alert')).toContainText('could not be read as an image');
  await expect(page.getByTestId('import-add')).toBeDisabled();
});
