import { expect, test, type Locator } from '@playwright/test';
import AxeBuilder from './axe';

test.use({ storageState: { cookies: [], origins: [] } });

for (const theme of ['light', 'dark'] as const) {
  test(`first cookie by keyboard in ${theme}`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    await page.goto('/');
    const id = (name: string) => page.getByTestId(name);
    const key = (name: string) => page.keyboard.press(name);
    // Never focus the destination directly. A missing Tab stop must fail the walk.
    async function activate(target: Locator, press = 'Enter') {
      await expect(target).toBeVisible();
      await expect(target).toBeEnabled();
      for (let i = 0; i < 160; i++) {
        if (await target.evaluate(el => el === document.activeElement)) return key(press);
        await key('Tab');
      }
      throw new Error(`Cannot tab to ${target}`);
    }
    const enter = (name: string) => activate(id(name));
    // In a menu the arrows go from line to line.
    async function pick(name: string) {
      for (let i = 0; i < 40; i++) {
        if (await id(name).evaluate(el => el === document.activeElement)) return key('Enter');
        await key('ArrowDown');
      }
      throw new Error(`Cannot reach ${name}`);
    }
    async function scan(state: string) {
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      const failures = violations.flatMap(v => v.nodes.map(n => [v.id, n.target, n.failureSummary]));
      console.log(theme, state, JSON.stringify(failures));
      expect.soft(failures, state).toEqual([]);
    }
    await expect(id('welcome')).toBeVisible();
    await scan('welcome');
    await activate(id('tab-cookie'), 'End');
    await expect(id('tab-inventory')).toHaveAttribute('aria-selected', 'true');
    await scan('Inventory');
    await activate(id('tab-inventory'), 'ArrowLeft');
    await expect(id('welcome')).toBeVisible();
    await scan('3D Editor');
    await activate(id('tile-edit'), 'End');
    await expect(id('print-nothing')).toBeVisible();
    await expect(id('tile-print')).toBeFocused();
    await scan('Print');
    await activate(id('tile-print'), 'ArrowUp');
    await activate(id('tile-join'), 'Home');
    await activate(id('tile-prepare'), 'ArrowDown');
    await expect(id('welcome')).toBeVisible();
    await activate(id('tile-edit'), 'ArrowDown');
    await expect(id('split-start')).toBeVisible();
    await expect(id('tile-split')).toBeFocused();
    await scan('Split');
    await activate(id('tab-editor'), 'Home');
    await enter('welcome-shape');
    await expect(id('studio')).toBeVisible();
    await scan('choose');
    await key('Escape');
    await expect(id('welcome-shape')).toBeFocused();
    await key('Tab');
    await expect(id('welcome-draw')).toBeFocused();
    await key('Tab');
    await expect(id('welcome-picture')).toBeFocused();
    await key('Shift+Tab');
    await key('Shift+Tab');
    await expect(id('welcome-shape')).toBeFocused();
    await expect(id('welcome-shape')).toHaveCSS('outline-style', 'solid');
    await enter('welcome-picture');
    await expect(id('import-choose')).toBeVisible();
    await scan('import');
    await key('Escape');
    await activate(page.locator('[data-testid^="welcome-shape-"]').first());
    await expect(id('import-add')).toBeEnabled({ timeout: 90_000 });
    await scan('library preview');
    await enter('import-add');
    await expect(id('flow-export')).toContainText('Next step');
    await expect(page.locator('.props-window')).toHaveCSS('animation-name', 'none');
    await expect(id('kernel-status')).toHaveAttribute('role', 'status');
    await expect(id('save-status')).toHaveAttribute('role', 'status');
    await scan('selected, pinned');
    await enter('flow-artwork');
    await expect(id('workspace')).toHaveAttribute('data-view', 'split');
    await scan('Picture');
    const divider = id('split-divider');
    const initial = await divider.getAttribute('aria-valuenow');
    await activate(divider, 'ArrowRight');
    await expect(divider).not.toHaveAttribute('aria-valuenow', initial!);
    await key('ArrowLeft');
    await expect(divider).toHaveAttribute('aria-valuenow', initial!);
    await activate(id('view-3d'), 'ArrowRight');
    await expect(id('view-2d')).toHaveAttribute('aria-checked', 'true');
    await scan('2D');
    await enter('flow-cutter');
    await expect(id('flow-cutter')).toHaveAttribute('aria-current', 'step');
    await scan('Cutter');
    await enter('flow-check');
    await expect(id('flow-check-list')).toBeVisible();
    await expect(id('flowbar').getByRole('status')).toContainText('No problems found');
    await scan('Check');
    await key('Escape');
    await expect(id('flow-check')).toBeFocused();
    await enter('flow-export');
    await expect(id('export-dialog')).toBeVisible();
    await scan('Save for printing');
    await key('Escape');
    await key('Escape');
    await expect(page.locator('.tree-row[aria-selected="true"]')).toHaveCount(0);
    // The settings of the whole set stay in the panel.
    await expect(id('cookie-size')).toBeVisible();
    await scan('nothing chosen');
    await enter('parts-pin');
    await expect(id('parts-tile')).toBeFocused();
    await scan('folded');
    await enter('parts-tile');
    await expect(page.locator('.tree-row').first()).toBeFocused();
    await scan('peek');
    await key('Space');
    await key('ArrowDown');
    const selected = page.locator('.tree-row[aria-selected="true"]');
    await expect(selected).toBeFocused();
    await enter('row-hide');
    await expect(id('row-hide')).toHaveAttribute('aria-label', /^Show /);
    await enter('row-hide');
    await expect(id('row-hide')).toHaveAttribute('aria-label', /^Hide /);
    const menu = selected.locator('[data-testid^="row-menu"]');
    await activate(menu);
    await expect(id('menu-lock')).toHaveText(/^Lock/);
    await scan('part menu');
    await pick('menu-lock');
    await expect(menu).toBeFocused();
    await key('Enter');
    await expect(id('menu-lock')).toHaveText(/^Unlock/);
    await pick('menu-lock');
    await expect(menu).toBeFocused();
    await key('Enter');
    await pick('menu-rename');
    await expect(selected.getByRole('textbox', { name: 'Part name' })).toBeFocused();
    await scan('rename');
    await key('Escape');
    await expect(selected).toBeFocused();
    await key('Escape');
    await expect(id('parts-tile')).toBeFocused();
    await enter('add-panel-open');
    await expect(id('add-panel-close')).toBeFocused();
    await scan('Add');
    await key('Escape');
    await expect(id('add-panel-open')).toBeFocused();
    await enter('open-settings');
    await expect(id('settings')).toBeVisible();
    await scan('settings');
    await key('Escape');
    await expect(id('open-settings')).toBeFocused();
    await enter('help');
    await expect(id('shortcuts-panel')).toBeVisible();
    await scan('help');
    await key('Escape');
    await expect(id('help')).toBeFocused();
    await enter('tab-handles');
    await expect(id('handles-page')).toBeVisible();
    await scan('Handles');
    await enter('handles-back');
    await activate(id('doc-name').first(), 'Shift+F10');
    await pick('doc-menu-editor');
    await enter('rb-fold-view');
    await enter('render-mode');
    await key('End');
    await key('Enter');
    await expect(id('photoreal-panel')).toBeVisible();
    await expect(id('photoreal-progress').getByRole('status')).toBeVisible();
    await scan('realistic picture');
  });
}
