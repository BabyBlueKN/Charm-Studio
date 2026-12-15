/**
 * W-13, slice 1: the cookie-cutter flow bar and the start, picture and text pages. A set is made
 * from each starting point without a dimmed modal, and every step of the bar lands where it says.
 */
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

const errors: string[] = [];
const fixture = (n: string) => fileURLToPath(new URL(`../../../fixtures/artwork/${n}`, import.meta.url));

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

interface Hook {
  docStore: { project: { nodes: Record<string, { id: string; kind: string }> } };
  kernel: { whenIdle: () => Promise<unknown> };
  useApp: { getState: () => { selection: string[] } };
}

const states = (page: Page) => Promise.all(['start', 'artwork', 'cutter', 'check', 'export'].map((s) => page.getByTestId(`flow-${s}`).getAttribute('data-state')));
const idle = (page: Page) => page.evaluate(() => (window as unknown as { __charmStudio: Hook }).__charmStudio.kernel.whenIdle());
const kinds = (page: Page) => page.evaluate(() => Object.values((window as unknown as { __charmStudio: Hook }).__charmStudio.docStore.project.nodes).map((n) => n.kind));
const selectedKinds = (page: Page) => page.evaluate(() => {
  const cs = (window as unknown as { __charmStudio: Hook }).__charmStudio;
  return cs.useApp.getState().selection.map((id) => cs.docStore.project.nodes[id]!.kind);
});

/** A page fills the workspace under the bars and dims nothing: the top bar stays in reach. */
async function expectPage(page: Page, dialog: ReturnType<Page['locator']>) {
  await expect(dialog).toBeVisible();
  const backdrop = dialog.locator('xpath=..');
  await expect(backdrop).toHaveClass(/\bpage\b/);
  const look = await backdrop.evaluate((el) => {
    const c = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const bar = document.querySelector('[data-testid="flowbar"]')!.getBoundingClientRect();
    return { blur: c.backdropFilter, top: r.top, barBottom: bar.bottom, width: r.width, window: window.innerWidth };
  });
  expect(look.blur === 'none' || look.blur === '').toBe(true);
  expect(look.top).toBeGreaterThanOrEqual(look.barBottom - 0.5);
  expect(look.width).toBe(look.window);
  await expect(dialog).toHaveAttribute('aria-modal', 'false');
}

test('shape set: the start page needs no menu step, and the flow bar follows the set', async ({ page }) => {
  expect(await states(page)).toEqual(['todo', 'todo', 'todo', 'todo', 'todo']);
  for (const s of ['artwork', 'cutter', 'check']) await expect(page.getByTestId(`flow-${s}`)).toBeDisabled();

  await page.getByTestId('flow-start').click();
  const studio = page.getByRole('dialog', { name: /Cookie Cutter Studio/ });
  await expectPage(page, studio);
  await expect(page.getByTestId('flow-start')).toHaveAttribute('aria-current', 'step');
  // The shape form is there at once.
  await page.getByTestId('studio-shape-heart').click();
  await expect(page.getByTestId('studio-create')).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId('studio-create').click();
  await expect(studio).toHaveCount(0);
  await idle(page);
  expect((await kinds(page)).sort()).toEqual(['cutter', 'handle', 'stamp']);
  await expect.poll(() => states(page), { timeout: 60_000 }).toEqual(['done', 'done', 'done', 'done', 'todo']);
  await expect(page.getByTestId('flow-export')).toContainText('Ready');

  // Artwork: the split view with the stamp selected.
  await page.getByTestId('flow-artwork').click();
  await expect(page.getByTestId('workspace')).toHaveAttribute('data-view', 'split');
  expect(await selectedKinds(page)).toEqual(['stamp']);
  await expect(page.getByTestId('flow-artwork')).toHaveAttribute('aria-current', 'step');

  // Cutter and handle: the cutter selected, 3D still on screen.
  await page.getByTestId('flow-cutter').click();
  expect(await selectedKinds(page)).toEqual(['cutter']);
  await expect(page.getByTestId('workspace')).toHaveAttribute('data-view', 'split');
  await expect(page.getByTestId('flow-cutter')).toHaveAttribute('aria-current', 'step');

  // Check: a list, closed again by Escape.
  await page.getByTestId('flow-check').click();
  await expect(page.getByTestId('flow-check-list')).toContainText('No problems found');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('flow-check-list')).toHaveCount(0);

  // Export opens the export for this project.
  await page.getByTestId('flow-export').click();
  await expect(page.getByTestId('export-dialog')).toBeVisible();
  await expect(page.getByTestId('flow-export')).toHaveAttribute('aria-current', 'step');
  await page.keyboard.press('Escape');

  // Undo takes the set away and the bar goes back with it.
  await page.getByTestId('undo').click();
  await expect.poll(() => states(page)).toEqual(['todo', 'todo', 'todo', 'todo', 'todo']);
});

test('picture and text sets are made on pages, switching between starting points in place', async ({ page }) => {
  await page.getByTestId('flow-start').click();
  await page.getByTestId('studio-picture').click();
  const importer = page.getByRole('dialog', { name: 'Import artwork' });
  await expectPage(page, importer);
  await expect(page.getByTestId('flow-start')).toHaveAttribute('aria-current', 'step');
  await page.getByTestId('import-file').setInputFiles(fixture('teddy-bear.svg'));
  await expect(page.getByTestId('import-add')).toBeEnabled({ timeout: 60_000 });
  await page.getByTestId('import-add').click();
  await expect(importer).toHaveCount(0);
  await idle(page);
  expect((await kinds(page)).sort()).toEqual(['cutter', 'handle', 'stamp']);
  await expect.poll(async () => (await states(page)).slice(0, 3), { timeout: 90_000 }).toEqual(['done', 'done', 'done']);

  // Text, from the start page again: a second set.
  await page.getByTestId('flow-start').click();
  await page.getByTestId('studio-name').click();
  const text = page.getByTestId('text-dialog');
  await expectPage(page, text);
  await page.getByTestId('text-content').fill('Mai');
  await expect(page.getByTestId('text-apply')).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId('text-apply').click();
  await expect(text).toHaveCount(0);
  await idle(page);
  expect((await kinds(page)).filter((k) => k === 'stamp')).toHaveLength(2);

  // A step of the bar leaves an open page instead of stacking on it.
  await page.getByTestId('flow-start').click();
  await expect(page.getByRole('dialog', { name: /Cookie Cutter Studio/ })).toBeVisible();
  await page.getByTestId('flow-export').click();
  await expect(page.getByRole('dialog', { name: /Cookie Cutter Studio/ })).toHaveCount(0);
  await expect(page.getByTestId('export-dialog')).toBeVisible();
});
