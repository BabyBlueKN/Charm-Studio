/** The top bar, the tiles and the row of open designs are the same in every tile (W-82), and a part has the same size wherever one reads it. */
import { expect, test, type Page } from '@playwright/test';
import { exportAs, tile } from './places';
import { side } from './side';
import { openToy } from './toy';

const id = (page: Page, name: string) => page.getByTestId(name);
const TILES = ['prepare', 'edit', 'split', 'paint', 'join', 'print'] as const;
// In a small window the parts stand over the tools at the left, and in Edit at the right: the view, and the cube in its corner, end elsewhere there.
const FIXED = ['tab-cookie', 'tab-editor', 'new-project', 'open', 'save', 'project-menu', 'undo', 'redo', 'export-menu', 'help', 'theme-toggle', 'open-settings', 'doc-new', 'view-cube', ...TILES.map((t) => `tile-${t}`)];
/** Where everything that has one place stands, in whole pixels. */
const places = (page: Page, wide: boolean) => page.evaluate((names) => Object.fromEntries(names.map((n) => { const r = document.querySelector(`[data-testid="${n}"]`)?.getBoundingClientRect(); return [n, r ? [r.x, r.y, r.width, r.height].map(Math.round).join(' ') : 'not there']; })), FIXED.filter((n) => wide || n !== 'view-cube'));

for (const [width, height] of [[1366, 768], [1920, 1080], [1024, 768]] as const) {
  test(`nothing in the bar comes, goes or moves with the tile, and sizes agree, ${width} x ${height}`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width, height });
    await openToy(page);
    await side(page, 'cut', 'model-cut');
    await id(page, 'model-cut-flat').click();
    await id(page, 'model-cut-go').click();
    await expect.poll(() => id(page, 'model-part').count(), { timeout: 60_000 }).toBeGreaterThan(1);
    await expect(id(page, 'model-busy')).toHaveCount(0, { timeout: 60_000 });
    const first = await places(page, width > 1180), listed = (await id(page, 'model-part').first().textContent())!;
    expect(first['export-menu']).not.toBe('not there');
    for (const t of TILES) {
      await tile(page, t);
      if (t === 'edit') await expect(page.locator('.tree-row').first()).toBeVisible({ timeout: 60_000 });
      await page.waitForTimeout(500);
      // The plates of Print have a view of their own over the one with the cube; the other half, the parts, has the cube where it always is.
      expect({ ...(await places(page, width > 1180)), ...(t === 'print' && { 'view-cube': first['view-cube'] }) }, t).toEqual(first);
      if (t === 'print') {
        await expect(id(page, 'print-tab')).toBeVisible();
        await id(page, 'print-half-parts').click();
        await expect(id(page, 'model-part').first()).toBeVisible();
        await page.waitForTimeout(500);
        expect(await places(page, width > 1180), 'the parts in Print').toEqual(first);
      }
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/bar-${width}-${t}.png` });
      if (t !== 'edit') continue;
      // The size of the first part, as the list of parts says it.
      await page.locator('.tree-row').first().click();
      const edit = (await id(page, 'selection-size').textContent())!.match(/[\d.]+/g)!.map(Number), said = listed.replace(/^\D+\d/, '').match(/([\d.]+) × ([\d.]+) × ([\d.]+)/)!.slice(1).map(Number);
      edit.slice(0, 3).forEach((v, k) => expect(Math.abs(v - said[k]!), `${edit} and ${said}`).toBeLessThan(0.1));
    }
    // The parts are saved from the same place in every tile that shows the model.
    const file = page.waitForEvent('download');
    await exportAs(page);
    expect((await file).suggestedFilename()).toMatch(/\.zip$/);
  });
}
