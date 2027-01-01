/** For figures on the Print page (W-70c): even gloss, with what it takes before one chooses, and going around walls. What it does to a print is read from sliced files (tools/bambu/even-check.ts). */
import { mkdirSync, readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { split } from './balls';
import { axe, reach, settle, textSize } from './reach';
import { toPrint } from './places';

test.use({ actionTimeout: 30_000, storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 } });
const id = (page: Page, name: string): Locator => page.getByTestId(name);
const SHOTS = process.env.PRINT_SHOTS;
async function shot(page: Page, name: string) { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.waitForTimeout(500); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } }
const laid = (page: Page) => expect(id(page, 'print-stage-note')).toBeHidden({ timeout: 90_000 });
async function start(page: Page) {
  await page.goto('/');
  await split(page);
  await toPrint(page);
  await id(page, 'print-printer').first().selectOption('N2S');
  await expect(id(page, 'set-surface')).toBeVisible({ timeout: 90_000 });
  await laid(page);
}
async function saved(page: Page) {
  await laid(page);
  await expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 });
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 90_000 }), id(page, 'print-save').click()]), bytes = readFileSync((await d.path())!), z = unzipSync(bytes);
  return { all: JSON.parse(strFromU8(z['Metadata/project_settings.config']!)) as Record<string, string | string[]>, parts: strFromU8(z['Metadata/model_settings.config']!) };
}
const wall = (all: Record<string, string | string[]>): string => [all.outer_wall_speed!].flat()[0]!;

test('even gloss says what it takes, slows only the outside walls, for all or for one part, and goes back', async ({ page }) => {
  test.setTimeout(400_000);
  await start(page);
  const gloss = id(page, 'set-even_gloss-value'), note = id(page, 'set-even_gloss-note');
  await expect(gloss).not.toBeChecked();
  // Known before it is chosen.
  await expect(note).toHaveText(/^(≈ .* more|hardly any more time)$/, { timeout: 120_000 });
  await gloss.scrollIntoViewIfNeeded();
  await shot(page, '1-even-gloss');
  const before = await saved(page);
  expect(Number(wall(before.all))).toBeGreaterThan(60);
  await gloss.focus();
  await page.keyboard.press('Space');
  await expect(gloss).toBeChecked();
  const on = await saved(page), differ = Object.keys(on.all).filter((k) => JSON.stringify(on.all[k]) !== JSON.stringify(before.all[k]));
  expect(wall(on.all)).toBe('60');
  // The profile of a figure names that speed among its changes already.
  expect(differ.filter((k) => k !== 'different_settings_to_system')).toEqual(['outer_wall_speed']);
  await id(page, 'set-even_gloss-back').click();
  await expect(gloss).not.toBeChecked();
  await id(page, 'set-part-choice').selectOption({ index: 1 });
  await id(page, 'part-even_gloss-value').check();
  const one = await saved(page);
  expect(wall(one.all)).toBe(wall(before.all));
  expect(one.parts.split('key="outer_wall_speed" value="60"')).toHaveLength(2);
  await id(page, 'part-even_gloss-value').uncheck();
  const back = await saved(page);
  expect(back).toEqual(before);
  // Around walls only when one wants it: it takes longer.
  const around = id(page, 'set-reduce_crossing_wall-value');
  await expect(around).not.toBeChecked();
  expect(before.all.reduce_crossing_wall ?? '0').toBe('0');
  await around.check();
  expect((await saved(page)).all.reduce_crossing_wall).toBe('1');
  await id(page, 'set-reduce_crossing_wall-back').click();
  await expect(around).not.toBeChecked();
  // The fine profile has slow outside walls already.
  await id(page, 'print-quality-figure-ultra').click();
  await expect(gloss).toHaveCount(0, { timeout: 90_000 });
});

for (const theme of ['light', 'dark'] as const) test(`what is new for figures can be read and reached in small windows, with a wide font and larger letters, ${theme}`, async ({ page }) => {
  test.setTimeout(500_000);
  await page.addInitScript((t) => localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })), theme);
  await start(page);
  await id(page, 'set-part-choice').selectOption({ index: 1 });
  await expect(id(page, 'set-even_gloss-note')).toBeVisible({ timeout: 120_000 });
  await id(page, 'set-even_gloss-value').check();
  await laid(page);
  await expect(id(page, 'set-even_gloss-note')).toBeVisible({ timeout: 120_000 });
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
  for (const wide of [false, true]) {
    if (wide) await page.addStyleTag({ content: '* { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' });
    for (const scale of [1, 1.25]) {
      await textSize(page, scale);
      for (const [width, height] of [[1440, 900], [1024, 768], [768, 1024]] as const) {
        await page.setViewportSize({ width, height });
        await settle(page);
        expect((await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`), `${width} x ${height}${wide ? ', Verdana' : ''}, letters ${100 * scale} %`).toEqual([]);
      }
    }
  }
  await id(page, 'set-surface').scrollIntoViewIfNeeded();
  await shot(page, `2-large-letters-${theme}`);
});
