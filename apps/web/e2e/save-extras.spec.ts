import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.use({ storageState: { cookies: [], origins: [] } });

for (const theme of ['light', 'dark'] as const) {
  test('pumpkin save extras in ' + theme, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.goto('/');
    await page.getByTestId('welcome-shape-pumpkin').click();
    await page.getByTestId('import-add').click();
    await page.getByTestId('flow-export').click();
    const extras = page.getByTestId('save-extras');
    await expect(extras).toContainText(/Whole set.*about [\d.]+ g/);
    await expect(extras).not.toContainText('Cost');
    await extras.getByLabel(/Price per kg/).fill('25');
    await expect(extras).toContainText('Cost');
    for (const name of ['Care card', 'True-size paper print']) {
      await extras.getByRole('button', { name, exact: true }).click();
      await expect(extras.locator('svg[aria-label="Cookie picture"] path').first()).toBeVisible();
      await expect(extras).toContainText(name === 'Care card' ? 'Hand wash' : '50 mm');
      const { violations } = await new AxeBuilder({ page }).include('[data-testid="save-extras"]').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
      expect(violations.map(v => v.id)).toEqual([]);
      await page.emulateMedia({ media: 'print' });
      const printed = page.locator('.cookie-print');
      await expect(printed).toBeVisible();
      if (name === 'Care card') {
        const box = await printed.locator('.cookie-card').boundingBox();
        expect(box!.width * 25.4 / 96).toBeCloseTo(105, 1);
        expect(box!.height * 25.4 / 96).toBeCloseTo(148, 1);
      } else {
        const svg = printed.locator('svg').first();
        const width = await svg.evaluate(el => (el as SVGSVGElement).viewBox.baseVal.width);
        expect((await svg.boundingBox())!.width * 25.4 / 96).toBeCloseTo(width, 2);
      }
      await page.emulateMedia({ media: 'screen' });
    }
    const download = page.waitForEvent('download');
    await extras.getByRole('button', { name: 'Save picture' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/\.png$/);
    const stream = await file.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(chunk);
    const png = Buffer.concat(chunks);
    expect(png.toString('ascii', 1, 4)).toBe('PNG');
    expect(png.readUInt32BE(16)).toBeGreaterThan(0);
    expect(png.readUInt32BE(20)).toBeGreaterThan(0);
  });
}
