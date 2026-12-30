import { expect, test } from '@playwright/test';
import { side } from './side';
import { openToy } from './toy';

test('the plan checks itself and only shows marks when the result is opened', async ({ page }) => {
  test.setTimeout(240_000);
  await openToy(page);
  await side(page, 'cut', 'model-auto');
  await page.getByTestId('tool-split').click();
  await expect(page.getByTestId('plan-list')).toBeVisible({ timeout: 90_000 });
  const choices = page.getByTestId('plan-item').getByRole('checkbox');
  for (let i = 0; i < await choices.count(); i++) await choices.nth(i).uncheck();
  await page.getByRole('checkbox', { name: 'Cut off Right arm' }).check();
  await page.getByTestId('plan-cut').click();
  const summary = page.getByTestId('parts-summary');
  await expect(summary).toBeVisible({ timeout: 120_000 });
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
  await expect(page.getByTestId('model-part').first()).toBeEnabled();
  const marked = () => page.evaluate(async () => {
    const { useModel } = await import(/* @vite-ignore */ location.origin + '/src/split/model.ts');
    return useModel.getState().marking;
  });
  expect(await marked()).toBeNull();
  await summary.click();
  await expect(page.getByTestId('before-print-go')).toHaveText('Check again');
  await expect(page.getByTestId('before-print-verdict')).toBeVisible();
  if (await page.getByTestId('before-print-list').count()) expect(await marked()).toBe('parts');
  else await expect(page.getByTestId('before-print-none')).toBeVisible();
});
