import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { openCard } from './open';

test.use({ storageState: { cookies: [], origins: [] } });
test.setTimeout(240_000);

type Studio = Window & { __charmStudio: {
  pages: { openImport(opts: object): void };
  kernel: { whenIdle(): Promise<void> };
  docStore: { undo(): void; project: { nodes: Record<string, { name: string; id: string }> } };
  useApp: { getState(): { results: Map<string, { info?: { heightMm?: number } }> } };
} };

for (const theme of ['light', 'dark']) {
  test('reuse a picture look and undo in ' + theme, async ({ page }) => {
    await page.addInitScript(t => localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })), theme);
    await page.goto('/');
    await page.waitForFunction(() => !!(window as unknown as Studio).__charmStudio?.kernel);
    const idle = () => page.evaluate(() => (window as unknown as Studio).__charmStudio.kernel.whenIdle());
    const panel = page.getByTestId('picture-looks');
    const height = () => page.evaluate(() => {
      const app = (window as unknown as Studio).__charmStudio;
      const stamp = Object.values(app.docStore.project.nodes).find(n => n.name === 'Second stamp')!;
      return app.useApp.getState().results.get(stamp.id)?.info?.heightMm;
    });
    const audit = async () => {
      const result = await new AxeBuilder({ page }).include('[data-testid="picture-looks"]').analyze();
      expect(result.violations.map(v => v.id)).toEqual([]);
    };
    async function add(name: string) {
      await idle();
      await page.evaluate(async label => {
        const svg = await (await fetch('/library/bunny.svg')).blob();
        (window as unknown as Studio).__charmStudio.pages.openImport({
          file: new File([svg], label + '.svg', { type: 'image/svg+xml' }), name: label, longestMm: 65,
        });
      }, name);
      await page.getByTestId('import-add').click({ timeout: 90000 });
      await page.getByTestId('tree-' + name + ' stamp').locator('.tree-label').click();
      await idle();
    }
    await add('First');
    const depth = page.getByTestId('picture-depth');
    await depth.fill('2');
    await depth.press('Enter');
    await idle();
    await openCard(page, 'simple-more');
    await panel.getByText('Save look').click();
    await panel.getByLabel('Preset name').fill('My look');
    await audit();
    await panel.getByRole('button', { name: 'Save', exact: true }).click();
    await audit();
    await panel.getByText('Rename').click();
    await panel.getByLabel('Preset name').fill('Small stars');
    await panel.getByText('Rename').click();
    await add('Second');
    const before = await depth.inputValue();
    const originalHeight = await height();
    expect(originalHeight).toBeGreaterThan(0);
    expect(Number(before)).not.toBe(2);
    await panel.getByRole('combobox').selectOption({ label: 'Small stars' });
    await idle();
    await expect(depth).toHaveValue(/^2(\.0+)?$/);
    expect(await height()).toBeCloseTo(originalHeight! + 2 - Number(before), 2);
    await page.evaluate(() => (window as unknown as Studio).__charmStudio.docStore.undo());
    await idle();
    await expect(depth).toHaveValue(before);
    expect(await height()).toBeCloseTo(originalHeight!, 2);
    await panel.getByRole('button', { name: 'Delete' }).click();
    await panel.getByRole('button', { name: 'Delete' }).click();
    await expect(panel.locator('option')).toHaveCount(4);
  });
}
