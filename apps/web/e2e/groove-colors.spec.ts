/** Give each area its own color: a plain figure is painted by its grooves in one click, one with colors only after a yes. SHOTS=<folder> saves pictures. */
import { expect, test, type Page } from '@playwright/test';
import { groovedFigure } from '../../../packages/mesh/test/groovedFigure';
import { look, openObj, openToy, spot } from './toy';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1280, height: 860 } });
test.setTimeout(240_000);
const id = (page: Page, name: string) => page.getByTestId(name);
const shot = async (page: Page, name: string): Promise<void> => { if (process.env.SHOTS) { await page.waitForTimeout(700); await page.screenshot({ path: `${process.env.SHOTS}/grooves-${name}.png` }); } };
const rows = (page: Page) => id(page, 'paint-row');
function plain(): string {
  const { mesh: { positions: p, indices: x } } = groovedFigure(), out: string[] = [];
  // The file has its height along y.
  for (let i = 0; i < p.length; i += 3) out.push(`v ${p[i]!.toFixed(4)} ${p[i + 2]!.toFixed(4)} ${(-p[i + 1]!).toFixed(4)}`);
  for (let t = 0; t < x.length; t += 3) out.push(`f ${x[t]! + 1} ${x[t + 1]! + 1} ${x[t + 2]! + 1}`);
  return out.join('\n');
}

test('a plain figure gets a filament for each area, more or fewer of them, and a click changes a whole area', async ({ page }) => {
  await openObj(page, plain());
  await id(page, 'tile-paint').click();
  await expect(id(page, 'paint-why')).toBeVisible({ timeout: 60_000 });
  await look(page, 'front');
  await shot(page, '1-gray');
  await id(page, 'groove-go').click();
  await expect(rows(page).nth(6)).toBeVisible({ timeout: 120_000 });
  await expect(id(page, 'paint-is')).toBeVisible();
  await expect(id(page, 'paint-making')).toHaveCount(0, { timeout: 60_000 });
  await shot(page, '2-areas');
  const count = id(page, 'groove-count');
  await expect(count).toBeVisible();
  await count.fill('4');
  await count.press('Enter');
  await expect(rows(page)).toHaveCount(4, { timeout: 60_000 });
  // One step back each time.
  await page.keyboard.press('Escape');
  await id(page, 'undo').first().click();
  await expect(rows(page).nth(6)).toBeVisible({ timeout: 60_000 });
  await id(page, 'hand-chip').nth(1).click();
  const at = await spot(page, 0.5, 0.62);
  await page.mouse.click(at.x, at.y);
  await expect(id(page, 'paint-making')).toHaveCount(0, { timeout: 60_000 });
  // It was painted over since: the sliders would take that away again.
  await expect(count).toHaveCount(0);
  await shot(page, '3-bucket');
  // Without anything painted it is a plain figure again.
  await id(page, 'paint-again').click();
  await expect(id(page, 'paint-why')).toBeVisible();
  await expect(rows(page)).toHaveCount(0);
});

test('colors that are there are covered only after a yes', async ({ page }) => {
  await openToy(page, 3);
  await id(page, 'tile-paint').click();
  await expect(rows(page)).toHaveCount(3, { timeout: 90_000 });
  await id(page, 'groove-go').click();
  await expect(id(page, 'groove-ask')).toBeVisible();
  await shot(page, '4-ask');
  await id(page, 'groove-no').click();
  await expect(id(page, 'groove-ask')).toHaveCount(0);
  await expect(rows(page)).toHaveCount(3);
  await expect(id(page, 'paint-is')).toHaveCount(0);
  await id(page, 'groove-go').click();
  await id(page, 'groove-yes').click();
  await expect(id(page, 'paint-is')).toBeVisible({ timeout: 120_000 });
  await expect(id(page, 'groove-count')).toBeVisible();
});
