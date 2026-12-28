/** Another size after the split: the same parts at the new size, one step to undo, and a height that goes up to a clicked point. SHOTS=<folder> saves pictures. */
import AxeBuilder from './axe';
import { expect, test, type Page } from '@playwright/test';
import { split } from './balls';
import { side } from './side';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1280, height: 800 } });
test.setTimeout(300_000);
const id = (page: Page, i: string) => page.getByTestId(i);
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/size-${name}.png` }); };
const high = (page: Page): Promise<number> => page.evaluate(async () => { const { useModel } = await import('/src/split/model.ts' as string), parts = useModel.getState().now.parts as { min: number[]; max: number[] }[]; return Math.max(...parts.map((p) => p.max[2]!)) - Math.min(...parts.map((p) => p.min[2]!)); });

test('a split figure gets another size, whole or up to a point, and goes back in one step', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await split(page);
  await side(page, 'ready', 'model-size');
  const height = id(page, 'model-height');
  await expect(height).toHaveValue('40');

  // It asks first, as the split is made again.
  await height.fill('30');
  await height.press('Enter');
  await expect(id(page, 'size-ask')).toContainText('Splits it again');
  await shot(page, 'ask');
  expect((await new AxeBuilder({ page }).include('[data-kind="size"]').analyze()).violations).toEqual([]);
  await id(page, 'size-no').click();
  await expect(height).toHaveValue('40');
  await height.fill('30');
  await height.press('Enter');
  await id(page, 'size-go').click();
  await expect(height).toHaveValue('30', { timeout: 100_000 });
  await expect(id(page, 'model-busy')).toHaveCount(0, { timeout: 60_000 });
  await expect(id(page, 'model-part')).toHaveCount(2);
  expect(Math.abs((await high(page)) - 30)).toBeLessThan(0.01);
  await id(page, 'undo').click();
  await expect(height).toHaveValue('40');
  expect(Math.abs((await high(page)) - 40)).toBeLessThan(0.01);
  await page.keyboard.press('Control+y');
  await expect(height).toHaveValue('30');

  // The middle of the figure is made 20 mm high, so all of it becomes larger.
  await id(page, 'height-point').click();
  await expect(id(page, 'height-click')).toBeVisible();
  const box = (await page.locator('.parts-canvas').boundingBox())!;
  await shot(page, 'before-click');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.35); // on the upper half: the middle is the gap between the parts
  await expect(id(page, 'height-click')).toHaveCount(0);
  await shot(page, 'point');
  const at = Number(await height.inputValue());
  expect(at).toBeGreaterThan(2);
  expect(at).toBeLessThan(29);
  await height.fill('20');
  await height.press('Enter');
  await id(page, 'size-go').click();
  await expect(height).toHaveValue('20', { timeout: 100_000 });
  await expect(id(page, 'model-busy')).toHaveCount(0, { timeout: 60_000 });
  expect(Math.abs((await high(page)) - (30 * 20) / at)).toBeLessThan(0.05); // the field shows two decimals
  await id(page, 'height-whole').click();
  await shot(page, 'done');
  expect(errors).toEqual([]);
});
