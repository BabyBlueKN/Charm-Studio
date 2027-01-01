/** The Bambu Lab H3C, which has a tool for each slot: it can be chosen, its own nine slots are named, and the file is for it (brief of 2026-12-29, docs/H3C_FACTS.md). */
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { split } from './balls';
import { axe, reach, settle } from './reach';
import { toPrint } from './places';

test.use({ actionTimeout: 30_000 });
const at = (page: Page, name: string) => page.getByTestId(name);

test('a figure for the H3C: its slots without the one for thick TPU, and a file with its profile', async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await split(page);
  await toPrint(page);
  await at(page, 'print-printer').first().selectOption('N10');
  await expect(at(page, 'print-order-choice')).toBeVisible({ timeout: 90_000 });
  await at(page, 'print-order-layers').click();
  await expect(at(page, 'print-stage-note')).toBeHidden({ timeout: 90_000 });
  const where = at(page, 'goes-where');
  await expect(where).toContainText('H3C');
  await expect(where.locator('th')).toHaveText(['Slot 1', 'Slot 2', 'Slot 3']);
  // What a person says is loaded: every place of the printer. Slot 8 takes thick TPU only, so no filament of this print is offered there.
  await at(page, 'say-loaded').locator('summary').click();
  await expect(at(page, 'say-loaded').locator('label > span')).toHaveText([1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `Slot ${n}`));
  const offered = at(page, 'say-loaded').locator('label');
  await expect(offered.nth(7).locator('option')).toHaveText(['Not known', 'Empty']);
  expect(await offered.nth(6).locator('option').count()).toBeGreaterThan(2);
  await settle(page);
  expect((await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);

  await expect(at(page, 'print-save')).toBeEnabled({ timeout: 90_000 });
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 90_000 }), at(page, 'print-save').click()]), z = unzipSync(readFileSync((await d.path())!));
  const set = JSON.parse(strFromU8(z['Metadata/project_settings.config']!)) as Record<string, unknown>;
  expect(set.printer_settings_id).toBe('Bambu Lab H3C 0.4 nozzle');
  expect(set.printable_area).toEqual(['0x0', '330x0', '330x320', '0x320']);
});
