/** What goes where (W-65): the list of slots says the same as the saved file. */
import { mkdirSync, readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { split } from './balls';
import { axe, reach, settle } from './reach';

test.use({ actionTimeout: 30_000 });
const id = (page: Page, name: string): Locator => page.getByTestId(name), SHOTS = process.env.PRINT_SHOTS;
async function shot(at: Locator, name: string) { if (!SHOTS) return; mkdirSync(SHOTS, { recursive: true }); await at.scrollIntoViewIfNeeded(); await at.page().waitForTimeout(400); await at.page().screenshot({ path: `${SHOTS}/${name}.png` }); }
const laid = (page: Page) => expect(id(page, 'print-stage-note')).toBeHidden({ timeout: 90_000 });
/** The filaments and the plates of the saved file. */
async function saved(page: Page) {
  await expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 });
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 90_000 }), id(page, 'print-save').click()]), z = unzipSync(readFileSync((await d.path())!)), cfg = strFromU8(z['Metadata/model_settings.config']!);
  return {
    colours: (JSON.parse(strFromU8(z['Metadata/project_settings.config']!)) as { filament_colour: string[] }).filament_colour.map((c) => c.slice(0, 7).toUpperCase()),
    plates: cfg.split('<plate>').slice(1).map((p) => ({ mode: /filament_map_mode" value="([^"]+)"/.exec(p)![1], maps: /filament_maps" value="([^"]+)"/.exec(p)![1]!.split(' ').map(Number) })),
  };
}
/** Of each row: the number of the filament in the file, where it goes, its colour. */
const rows = (page: Page) => id(page, 'goes-where-list').locator('tr').evaluateAll((all) => all.map((r) => {
  const [, a, b, c] = /(\d+), (\d+), (\d+)/.exec(getComputedStyle(r.querySelector('i')!).backgroundColor)!;
  return { filament: Number(r.getAttribute('data-filament')), at: r.querySelector('th')!.textContent, hex: `#${[a, b, c].map((v) => Number(v).toString(16).padStart(2, '0')).join('')}`.toUpperCase() };
}));

test('the slots of the A1 and the roll outside of the X2D are those of the saved file', async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await split(page);
  await id(page, 'tab-print').click();
  await id(page, 'print-printer').first().selectOption('N2S');
  await expect(id(page, 'print-order-choice')).toBeVisible({ timeout: 90_000 });
  await id(page, 'print-order-layers').click();
  await laid(page);
  await expect(id(page, 'goes-where')).toContainText('A1');
  const a1 = await rows(page), one = await saved(page);
  expect(a1.map((r) => r.at)).toEqual(['Slot 1', 'Slot 2', 'Slot 3']);
  expect(a1.map((r) => r.hex)).toEqual(one.colours);
  await shot(id(page, 'goes-where'), 'where-a1');

  await id(page, 'print-printer').first().selectOption('N6');
  await laid(page);
  await expect(id(page, 'goes-where')).toContainText('Roll outside');
  const x2d = await rows(page), two = await saved(page), out = x2d.filter((r) => r.at === 'Roll outside');
  expect(out).toHaveLength(1);
  for (const r of x2d) expect(two.colours[r.filament - 1]).toBe(r.hex);
  expect(two.plates.map((p) => p.mode)).toEqual(['Manual']);
  expect(two.plates[0]!.maps.flatMap((n, i) => (n === 2 ? [i + 1] : []))).toEqual([out[0]!.filament]);
  await shot(id(page, 'goes-where'), 'where-x2d');
  await settle(page);
  expect((await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
});
