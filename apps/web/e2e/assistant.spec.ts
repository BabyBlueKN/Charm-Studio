import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';

test('assistant previews exact geometry, applies, undoes and switches providers', async ({ page, baseURL }) => {
  test.skip(baseURL !== 'http://127.0.0.1:4173', 'Local preview only');
  await page.route('**/__charm', async (route) => {
    const body = route.request().postDataJSON();
    expect(body.summary).not.toContain('teddy');
    if (body.review) {
      expect(JSON.parse(body.summary).volumeMm3).toBeGreaterThan(0);
      await route.fulfill({ json: { reply: 'Read-only review completed', usage: { input: 40, output: 10 }, remaining: 3 } });
      return;
    }
    const value = body.provider === 'OpenAI' ? 2 : 2.5;
    await route.fulfill({ json: { args: { changes: [{ field: 'detailMm', value }] }, usage: { input: 40, output: 30 }, remaining: 4 } });
  });
  await page.goto('/?assistant');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready');
  await page.getByTestId('import-artwork').click();
  await page.getByTestId('import-file').setInputFiles(fileURLToPath(new URL('../../../fixtures/artwork/teddy-bear.svg', import.meta.url)));
  await page.getByTestId('import-add').click();
  const info = page.getByTestId('stamp-info');
  await expect(info).toContainText('× 7 mm');
  await page.getByText('Charm design assistant').click();
  for (const provider of ['OpenAI', 'Claude']) {
    await page.getByLabel('Provider', { exact: true }).selectOption(provider);
    await page.getByLabel('Model', { exact: true }).fill('test-model');
    await page.getByLabel('Request', { exact: true }).fill('Set relief height to ' + (provider === 'OpenAI' ? 2 : 2.5));
    await page.getByText('Send to ' + provider).click();
    await expect(page.getByText(/Draft rebuilt/)).toBeVisible({ timeout: 60000 });
    await expect(info).toContainText(provider === 'OpenAI' ? '× 7 mm' : '× 6 mm');
    if (provider === 'OpenAI') {
      await page.getByLabel('Reviewer model').fill('second-model');
      await page.getByText('Review with Claude').click();
      await expect(page.getByText('Read-only review completed')).toBeVisible();
      await expect(info).toContainText('× 7 mm');
    }
    await page.getByRole('button', { name: 'Apply', exact: true }).click();
    await expect(info).toContainText(provider === 'OpenAI' ? '× 6 mm' : '× 6.5 mm');
  }
  await page.getByTestId('undo').click();
  await expect(info).toContainText('× 6 mm');
  await page.getByTestId('redo').click();
  await expect(info).toContainText('× 6.5 mm');
});
