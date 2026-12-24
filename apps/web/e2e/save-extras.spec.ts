import { test, expect } from '@playwright/test';
import AxeBuilder from './axe';

test.use({ storageState: { cookies: [], origins: [] } });

for (const theme of ['light', 'dark'] as const) {
  test('pumpkin save extras in ' + theme, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.addInitScript(() => {
      window.print = () => { document.body.dataset.printRequested = 'yes'; };
    });
    await page.goto('/');
    await page.getByTestId('welcome-shape-pumpkin').click();
    await page.getByTestId('import-add').click();
    await page.getByTestId('flow-export').click();
    const extras = page.getByTestId('save-extras');
    // Folded, with the weight beside its name; a click opens it.
    await expect(extras.locator('summary')).toContainText(/about [\d.]+ g/);
    await extras.locator('summary').click();
    await expect(extras.getByLabel(/Price per kg/)).toHaveValue('');
    const filament = extras.getByLabel('Filament for this estimate');
    await expect(filament).toBeVisible();
    // Bambu PLA Tough+ until the user picks another, as the export does.
    await expect(filament).toHaveValue('GFA10');
    await expect(extras).toContainText(/Whole set.*about [\d.]+ g/);
    // The choice is for the estimate; the page says what the file is made for.
    await expect(extras.getByTestId('estimate-only')).toContainText('changes the weight only. The file is made for Bambu PLA Tough+.');
    await expect(page.getByTestId('export-dialog')).toContainText('The file is made for this printer with the Textured PEI Plate. Filament: Bambu PLA Tough+.');
    await filament.selectOption('');
    await expect(extras).toContainText('Filament density unknown');
    await expect(extras).toContainText('Total unavailable');
    await filament.selectOption('GFA00');
    await expect(extras).toContainText(/Whole set.*about [\d.]+ g/);
    await expect(extras).not.toContainText('Cost');
    await extras.getByLabel(/Price per kg/).fill('25');
    await expect(extras.locator('.cookie-row')).toHaveCount(3);
    for (const row of await extras.locator('.cookie-row').all()) {
      await expect(row).toContainText(/g .*Cost/);
    }
    expect(await page.evaluate(() => localStorage.getItem('charm-studio:price-per-kg'))).toBe('25');
    await extras.evaluate(el => el.scrollIntoView({ block: 'center' }));
    await extras.screenshot({ path: test.info().outputPath(theme + '.png') });
    for (const name of ['Care card', 'True-size paper print']) {
      await extras.getByRole('button', { name, exact: true }).click();
      await expect(extras.locator('svg[aria-label="Cookie picture"] path').first()).toBeVisible();
      await expect(extras).toContainText(name === 'Care card' ? 'Hand wash' : '50 mm');
      const { violations } = await new AxeBuilder({ page }).include('[data-testid="save-extras"]').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
      expect(violations.map(v => v.id)).toEqual([]);
      await extras.getByRole('button', { name: /^Print / }).click();
      await expect(page.locator('body')).toHaveAttribute('data-print-requested', 'yes');
      await page.evaluate(() => { delete document.body.dataset.printRequested; });
      await page.emulateMedia({ media: 'print' });
      const printed = page.locator('.cookie-print');
      await expect(printed).toBeVisible();
      if (name === 'Care card') {
        await expect(printed).toContainText('No dishwasher');
        await expect(printed).toContainText('hot cars');
        await expect(printed).toContainText('fondant');
        const box = await printed.locator('.cookie-card').boundingBox();
        expect(box!.width * 25.4 / 96).toBeCloseTo(105, 1);
        expect(box!.height * 25.4 / 96).toBeCloseTo(148, 1);
      } else {
        const ruler = printed.getByRole('img', { name: 'Check ruler' });
        expect((await ruler.locator('rect').boundingBox())!.width * 25.4 / 96).toBeCloseTo(50, 2);
        const svg = printed.locator('svg').first();
        const width = await svg.evaluate(el => (el as SVGSVGElement).viewBox.baseVal.width);
        expect((await svg.boundingBox())!.width * 25.4 / 96).toBeCloseTo(width, 2);
      }
      await page.emulateMedia({ media: 'screen' });
    }
    const download = page.waitForEvent('download');
    await extras.getByRole('button', { name: 'Save cookie picture (PNG)' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/\.png$/);
    const stream = await file.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(chunk);
    const png = Buffer.concat(chunks);
    expect(png.toString('ascii', 1, 4)).toBe('PNG');
    expect(Math.max(png.readUInt32BE(16), png.readUInt32BE(20))).toBe(1600);
    expect(png.readUInt32BE(20)).toBeGreaterThan(0);
  });
}
