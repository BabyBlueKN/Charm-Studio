/** The border of a sticker round a picture stays out by itself, and one switch in the import window brings it back. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from './axe';

test.setTimeout(240_000);
const fixture = (n: string) => fileURLToPath(new URL(`../../../fixtures/artwork/${n}`, import.meta.url));
type W = { __charmStudio: { kernel: { whenIdle(): Promise<void> }; pages: { openImport(o: { file: File }): void } } };

async function open(page: Page, file: string) {
  await page.goto('/');
  await page.waitForFunction(() => !!(window as unknown as W).__charmStudio?.kernel);
  await page.evaluate(() => (window as unknown as W).__charmStudio.kernel.whenIdle());
  await page.evaluate(([name, text]) => {
    const bytes = Uint8Array.from(atob(text!), (c) => c.charCodeAt(0));
    (window as unknown as W).__charmStudio.pages.openImport({ file: new File([bytes], name!, { type: 'image/jpeg' }) });
  }, [file, readFileSync(fixture(file)).toString('base64')]);
  await settled(page);
}
async function settled(page: Page) {
  await expect(page.getByTestId('import-summary')).toBeVisible({ timeout: 120_000 });
  await expect(page.getByTestId('import-summary')).not.toContainText('updating', { timeout: 120_000 });
}
/** Wide letters (Verdana) and larger ones, as on the owner's other screens. */
const wide = (page: Page) => page.addStyleTag({ content: '* { font-family: Verdana, sans-serif !important; } html { font-size: 125% !important; }' });

for (const [mode, storageState] of [['simple', { cookies: [], origins: [] }], ['all tools', undefined]] as const) test.describe(mode, () => {
  test.use({ viewport: { width: 1440, height: 900 }, ...(storageState ? { storageState: { cookies: [], origins: [] } } : {}) });
  test('a sticker border is left out and can come back; the goat has none', async ({ page }) => {
    await open(page, 'jumpsuit.jpg');
    const border = page.getByTestId('import-border');
    await expect(border).toBeChecked();
    await expect(page.getByText('Sticker border left out')).toBeVisible();
    await wide(page);
    for (const width of [768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const line = page.locator('.border-switch');
      expect(await line.evaluate((e) => e.scrollWidth <= e.clientWidth + 1 && e.getBoundingClientRect().height < 44), `${width} px: one line`).toBe(true);
    }
    expect((await new AxeBuilder({ page }).include('.border-switch').analyze()).violations).toEqual([]);
    await border.focus();
    await page.keyboard.press('Space');
    await expect(border).not.toBeChecked();
    await settled(page);
    // It is still there to be switched on again.
    await expect(border).not.toBeChecked();
    await page.getByTestId('import-file').setInputFiles(fixture('goat.png'));
    await settled(page);
    await expect(border).toHaveCount(0);
  });
});
