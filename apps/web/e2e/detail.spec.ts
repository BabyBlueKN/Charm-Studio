/** Detail level: preset levels, per-overlay switches, exact dimension labels, hold V, persistence. */
import { expect, test, type Page } from '@playwright/test';
import { openView } from './ribbon';
const openAdd = async (p: import('@playwright/test').Page) => { if (!(await p.getByTestId('add-panel').isVisible())) await p.getByTestId('add-panel-open').click(); };

const errors: string[] = [];

type W = {
  __charmStudio: {
    docStore: { project: { rootIds: string[] } };
    kernel: { whenIdle: () => Promise<void> };
    useApp: { setState: (s: Record<string, unknown>) => void };
    viewport: { detailFlags: Record<string, boolean>; gizmo: { object?: unknown } };
  };
};

test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.evaluate(() => localStorage.removeItem('charm-studio:detail-level'));
  await page.reload();
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
});

test.afterEach(() => {
  expect(errors, 'console errors').toEqual([]);
});

const idle = (page: Page) => page.evaluate(() => (window as unknown as W).__charmStudio.kernel.whenIdle());
const flags = (page: Page) => page.evaluate(() => (window as unknown as W).__charmStudio.viewport.detailFlags);
const gizmoAttached = (page: Page) => page.evaluate(() => !!(window as unknown as W).__charmStudio.viewport.gizmo.object);

test('levels and switches control the overlays, and dimensions show the exact selection size', async ({ page }) => {
  await openAdd(page);
  await page.getByTestId('add-box').press('Enter');
  await idle(page);
  await expect(page.getByTestId('selection-size')).toHaveText('Selection: 20 × 20 × 20 mm');

  await openView(page);
  await page.getByTestId('detail-level').click();
  await expect(page.getByTestId('detail-panel')).toBeVisible();
  await expect(page.getByTestId('detail-level-name')).toHaveText('Standard');
  // Standard keeps today's view: no dimensions or arrows yet, handles on.
  await expect(page.getByTestId('dimension-x')).toBeHidden();
  await expect(page.getByTestId('axis-label-x')).toBeHidden();
  expect(await gizmoAttached(page)).toBe(true);

  // One switch: a custom mix, with the box's exact sizes.
  await page.getByTestId('detail-dimensions').check();
  await expect(page.getByTestId('detail-level-name')).toHaveText('Custom');
  for (const a of ['x', 'y', 'z']) await expect(page.getByTestId(`dimension-${a}`)).toHaveText('20 mm');
  await expect(page.getByTestId('dimension-x')).toBeVisible();

  // Everything adds the axis arrows.
  await page.getByTestId('detail-slider').fill('3');
  await expect(page.getByTestId('detail-level-name')).toHaveText('Everything');
  await expect(page.getByTestId('axis-label-z')).toBeVisible();
  expect(Object.values(await flags(page)).every(Boolean)).toBe(true);

  // Model only: no overlays, and hidden handles cannot be dragged (the gizmo is detached).
  await page.getByTestId('detail-slider').fill('0');
  await expect(page.getByTestId('detail-level-name')).toHaveText('Model only');
  await expect(page.getByTestId('dimension-x')).toBeHidden();
  await expect(page.getByTestId('axis-label-x')).toBeHidden();
  expect(Object.values(await flags(page)).some(Boolean)).toBe(false);
  expect(await gizmoAttached(page)).toBe(false);

  // The choice is a view preference: it survives a reload and never dirties the project.
  await expect(page.locator('.dirty-dot')).toHaveCount(1); // the added box
  await page.reload();
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
  await openView(page);
  await page.getByTestId('detail-level').click();
  await expect(page.getByTestId('detail-level-name')).toHaveText('Model only');
});

test('dimensions follow parameter edits and selection, and hide in the photorealistic image', async ({ page }) => {
  await openAdd(page);
  await page.getByTestId('add-box').press('Enter');
  await idle(page);
  await openView(page);
  await page.getByTestId('detail-level').click();
  await page.getByTestId('detail-dimensions').check();
  const width = page.getByTestId('param-width');
  await width.fill('32.5');
  await width.press('Enter');
  await idle(page);
  await expect(page.getByTestId('dimension-x')).toHaveText('32.5 mm');
  await expect(page.getByTestId('dimension-y')).toHaveText('20 mm');
  // Nothing selected: no dimensions.
  await page.getByTestId('viewport').locator('canvas').press('Escape');
  await expect(page.getByTestId('dimension-x')).toHaveCount(0);
  await page.evaluate(() => (window as unknown as W).__charmStudio.useApp.setState({ selection: (window as unknown as W).__charmStudio.docStore.project.rootIds }));
  await expect(page.getByTestId('dimension-x')).toHaveText('32.5 mm');
  await openView(page);
  await page.getByTestId('render-mode').click();
  await page.getByTestId('render-photoreal').click();
  await page.getByTestId('photoreal-make').click();
  await expect(page.getByTestId('dimension-x')).toBeHidden();
  await openView(page);
  await page.getByTestId('render-mode').click();
  await page.getByTestId('render-quality').click();
  await expect(page.getByTestId('dimension-x')).toBeVisible();
});

test('holding V shows everything for a moment', async ({ page }) => {
  await openAdd(page);
  await page.getByTestId('add-box').press('Enter');
  await idle(page);
  await expect(page.getByTestId('axis-label-x')).toBeHidden();
  await page.getByTestId('viewport').locator('canvas').focus();
  await page.keyboard.down('v');
  await expect(page.getByTestId('axis-label-x')).toBeVisible();
  await expect(page.getByTestId('dimension-z')).toBeVisible();
  await page.keyboard.up('v');
  await expect(page.getByTestId('axis-label-x')).toBeHidden();
  await expect(page.getByTestId('dimension-z')).toBeHidden();
  // Typing a V in a text field does not peek.
  await page.getByTestId('param-width').focus();
  await page.keyboard.down('v');
  await expect(page.getByTestId('axis-label-x')).toBeHidden();
  await page.keyboard.up('v');
});
