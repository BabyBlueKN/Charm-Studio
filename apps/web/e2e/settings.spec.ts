/** W-20b: the Settings window — changes at once, search, reset, and all settings to a file and back. */
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from './axe';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1024, height: 768 } });

type W = { __charmStudio: { docStore: { project: { settings: { snapMm: number } } }; useApp: { getState: () => { kernelStatus: string; project: unknown } } } };

const errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await ready(page);
});
test.afterEach(() => expect(errors, 'console errors').toEqual([]));

async function ready(page: Page) {
  await page.goto('/');
  await page.waitForFunction(() => (window as unknown as Partial<W>).__charmStudio?.useApp.getState().kernelStatus === 'ready');
}

/** As the gear button does it: the module the running app uses, from the dev server. */
async function openSettings(page: Page, section?: string) {
  await page.evaluate(async (s) => {
    const at = '/src/state/settingsUi.ts';
    ((await import(at)) as { openSettings: (s?: string) => void }).openSettings(s);
  }, section);
  await expect(page.getByTestId('settings')).toBeVisible();
}

test('change a setting, search, reset, and take every setting to a file and back', async ({ page }) => {
  const root = page.locator('html');
  await openSettings(page);
  await expect(page.getByTestId('settings-search')).toBeFocused();

  // A change works at once, and is still there after a reload.
  await page.getByTestId('set-theme-dark').click();
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('switch', { name: 'Grid lines' }).click();
  await expect(page.getByTestId('set-level')).toHaveValue('own');

  // The toolbar order works with the keyboard, and the focus stays with the moved group.
  await page.getByTestId('settings-toolbar').click();
  const rows = page.locator('[data-testid^="option-group-"]');
  await expect(rows).toHaveCount(7);
  await page.getByTestId('set-group-combine-up').focus();
  await page.keyboard.press('Enter');
  await expect(rows.first()).toContainText('Combine');
  await expect(page.getByTestId('set-group-combine-down')).toBeFocused();
  await page.getByRole('switch', { name: 'Measure' }).click();

  await page.getByTestId('settings-done').click();
  await expect(page.getByTestId('settings')).toHaveCount(0);
  await ready(page);
  await expect(root).toHaveAttribute('data-theme', 'dark');

  // Searching looks in every section; an unknown word says so; Escape clears it, then closes.
  await openSettings(page);
  await page.getByTestId('settings-search').fill('nozzle');
  await expect(page.getByTestId('option-printer')).toBeVisible();
  await expect(page.getByTestId('option-theme')).toHaveCount(0);
  await page.getByTestId('settings-search').fill('zebra');
  await expect(page.getByTestId('settings-none')).toContainText('zebra');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('option-theme')).toBeVisible();

  // To a file: settings only.
  await page.getByTestId('settings-saving').click();
  const next = page.waitForEvent('download');
  await page.getByTestId('set-export').click();
  const saved = await next;
  expect(saved.suggestedFilename()).toMatch(/^charm-studio-settings-.*\.json$/);
  const path = await saved.path();
  expect(readFileSync(path, 'utf8')).not.toMatch(/rootIds|nodes|printer/);

  // Reset works on one section only.
  await page.getByTestId('settings-look').click();
  await page.getByTestId('settings-reset').click();
  await expect(page.getByTestId('set-theme-system')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('switch', { name: 'Grid lines' })).toBeChecked();
  await page.getByTestId('settings-toolbar').click();
  await expect(rows.first()).toContainText('Combine');
  await page.getByTestId('settings-reset').click();
  await expect(rows.first()).toContainText('Shapes');
  await expect(page.getByRole('switch', { name: 'Measure' })).toBeChecked();

  // And back. The open design is not touched.
  const before = await page.evaluate(() => JSON.stringify((window as unknown as W).__charmStudio.useApp.getState().project));
  await page.getByTestId('settings-saving').click();
  await page.getByTestId('set-import-file').setInputFiles({ name: 'other.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') });
  await expect(page.getByTestId('settings-status')).toContainText('not a Charm Studio settings file');
  await page.getByTestId('set-import-file').setInputFiles(path);
  await expect(page.getByTestId('settings-status')).toContainText('Your settings are loaded');
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await page.getByTestId('settings-toolbar').click();
  await expect(rows.first()).toContainText('Combine');
  await expect(page.getByRole('switch', { name: 'Measure' })).not.toBeChecked();
  await page.getByTestId('settings-look').click();
  await expect(page.getByRole('switch', { name: 'Grid lines' })).not.toBeChecked();
  expect(await page.evaluate(() => JSON.stringify((window as unknown as W).__charmStudio.useApp.getState().project))).toBe(before);

  await page.keyboard.press('Escape');
  await expect(page.getByTestId('settings')).toHaveCount(0);
});

test('the links open the existing windows, and the grid is changed in the design', async ({ page }) => {
  await openSettings(page, 'snapping');
  await page.getByTestId('set-step').fill('0.5');
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => (window as unknown as W).__charmStudio.docStore.project.settings.snapMm)).toBe(0.5);
  await page.getByTestId('settings-mouse').click();
  await page.getByTestId('set-keys').click();
  await expect(page.getByTestId('settings')).toHaveCount(0);
  await expect(page.getByTestId('shortcuts-panel')).toBeVisible();
  await page.keyboard.press('Escape');
  await openSettings(page, 'printer');
  await expect(page.getByTestId('set-plate')).toContainText('256 × 256 × 256 mm');
  await page.getByTestId('set-printer').click();
  await expect(page.getByTestId('settings')).toHaveCount(0);
  await expect(page.getByTestId('printing-dialog')).toBeVisible();
});

for (const theme of ['light', 'dark'] as const) {
  test(`${theme} theme: every section fits 1024 × 768 and passes WCAG contrast`, async ({ page }) => {
    await page.evaluate((t) => localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })), theme);
    await ready(page);
    await openSettings(page);
    const bad: string[] = [];
    for (const s of ['look', 'mouse', 'toolbar', 'snapping', 'printer', 'saving', 'learned']) {
      await page.getByTestId(`settings-${s}`).click();
      await expect(page.getByTestId(`settings-${s}`)).toHaveAttribute('aria-current', 'true');
      await page.evaluate(() => Promise.race([Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))), new Promise((r) => setTimeout(r, 1500))]));
      bad.push(...(await page.getByTestId('settings').evaluate((d) => [...d.querySelectorAll<HTMLElement>('.set-main, .set-side, .set-row, .set-control, button')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => `wide: ${e.className} ${e.textContent}`))));
      const r = await new AxeBuilder({ page }).include('[data-testid="settings"]').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      bad.push(...r.violations.map((v) => `${s}: ${v.id} ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`));
      await expect(page.getByTestId('settings-done')).toBeInViewport({ ratio: 1 });
    }
    expect(bad).toEqual([]);
  });
}
