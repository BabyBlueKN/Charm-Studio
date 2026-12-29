/** What the purge piece is, chosen on the Print page: a block, a small pot or a card stand (W-65, slice 9). That each takes every change is checked by slicing (tools/bambu/purge-check.ts). */
import { mkdirSync, readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { split } from './balls';
import { axe, reach, settle, textSize } from './reach';
import { toPrint } from './places';

test.use({ actionTimeout: 30_000 });
const id = (page: Page, name: string): Locator => page.getByTestId(name);
const SHOTS = process.env.PRINT_SHOTS;
async function shot(page: Page, name: string, label: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(500);
  const png = (await page.screenshot()).toString('base64'), p = await page.context().newPage(), size = page.viewportSize()!;
  await p.setViewportSize({ width: size.width, height: size.height + 44 });
  await p.setContent(`<body style="margin:0;background:#fff"><p style="margin:0;height:44px;font:600 20px/44px sans-serif;padding-left:12px;color:#111">${label}</p><img src="data:image/png;base64,${png}" style="display:block"></body>`);
  await p.screenshot({ path: `${SHOTS}/${name}.png` });
  await p.close();
}
const laid = (page: Page) => expect(id(page, 'print-stage-note')).toBeHidden({ timeout: 90_000 });
async function meshes(page: Page): Promise<string> {
  await expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 });
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 90_000 }), id(page, 'print-save').click()]), z = unzipSync(readFileSync((await d.path())!));
  return Object.keys(z).filter((n) => n.startsWith('3D/')).sort().map((n) => strFromU8(z[n]!)).join('');
}
async function start(page: Page) {
  await page.goto('/');
  await split(page);
  await toPrint(page);
  await id(page, 'print-printer').first().selectOption('N2S');
  await expect(id(page, 'print-order-choice')).toBeVisible({ timeout: 90_000 });
  await id(page, 'print-order-normal').click();
  // As the parts stood, they are high enough for each of the shapes.
  await id(page, 'print-flat').uncheck();
  await laid(page);
}

test('the purge piece can be a pot or a card stand, and the block stays the first choice', async ({ page }) => {
  test.setTimeout(400_000);
  await start(page);
  const shape = (s: string) => id(page, `print-shape-${s}`);
  await expect(shape('block')).toHaveAttribute('aria-checked', 'true');
  // What each takes more than the block is there before one chooses.
  for (const s of ['pot', 'stand']) await expect(id(page, `print-shape-${s}-note`)).toHaveText(/^(≈ .+ more|hardly any more)$/, { timeout: 120_000 });
  await shape('block').scrollIntoViewIfNeeded();
  await shot(page, 'shape-block', 'Print tab: what the purge piece is, plain block (1600 x 900, light)');
  const block = await meshes(page);
  await id(page, 'print-shapes-help').click();
  await expect(id(page, 'help-text')).toContainText('Throw it away afterwards');
  await expect(id(page, 'help-text')).toContainText('Not tested in print yet');
  await page.keyboard.press('Escape');

  // With the arrow keys, as every choice of one.
  await shape('block').focus();
  await page.keyboard.press('ArrowRight');
  await expect(shape('pot')).toHaveAttribute('aria-checked', 'true');
  await laid(page);
  await expect(id(page, 'purge-card')).toContainText('Small pot, the purge piece');
  await shape('pot').scrollIntoViewIfNeeded();
  await shot(page, 'shape-pot', 'Print tab: the purge piece is a small pot (1600 x 900, light)');
  const pot = await meshes(page);
  expect(pot === block).toBe(false);

  await shape('stand').click();
  await laid(page);
  await expect(id(page, 'purge-card')).toContainText('Card stand, the purge piece');
  await shot(page, 'shape-stand', 'Print tab: the purge piece is a card stand (1600 x 900, light)');
  const stand = await meshes(page);
  expect(stand === pot).toBe(false);

  // Kept in this browser; none needs no shape; and back to the same file as before.
  await id(page, 'print-purge-bare').click();
  await expect(id(page, 'print-shape')).toHaveCount(0);
  await id(page, 'print-purge-normal').click();
  await expect(shape('stand')).toHaveAttribute('aria-checked', 'true');
  await shape('block').click();
  await laid(page);
  expect((await meshes(page)) === block).toBe(true);

  // On their flat sides the parts are too low for a card stand: it stays a block, and the page says so.
  await id(page, 'print-flat').check();
  await laid(page);
  await shape('stand').click();
  await laid(page);
  await expect(id(page, 'print-shape-stays')).toBeVisible();
  await expect(id(page, 'purge-card')).not.toContainText('Card stand, the purge piece');
});

for (const theme of ['light', 'dark'] as const) test(`the shapes are whole with larger letters and a wide font, ${theme}`, async ({ page }) => {
  test.setTimeout(400_000);
  await page.addInitScript((t) => { localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })); localStorage.setItem('charm-studio:purge-shape', 'pot'); }, theme);
  await start(page);
  await expect(id(page, 'print-shape-pot')).toHaveAttribute('aria-checked', 'true');
  await expect(id(page, 'print-shape-stand-note')).toHaveText(/more$/, { timeout: 120_000 });
  const faults = async () => { await settle(page); return [...(await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`), ...(await axe(page)).map((f) => `${f.what}: ${f.why}`)]; };
  expect(await faults(), '1600').toEqual([]);
  await page.addStyleTag({ content: '* { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' });
  await textSize(page, 1.25);
  for (const [width, height] of [[1440, 900], [1024, 768], [768, 1024]] as const) {
    await page.setViewportSize({ width, height });
    expect(await faults(), `${width}, Verdana, 125 %`).toEqual([]);
    // Every word of a card on one line.
    expect(await id(page, 'print-shape').locator('.print-card > :not(svg)').evaluateAll((all) => all.filter((e) => e.getBoundingClientRect().height > 1.9 * Number.parseFloat(getComputedStyle(e).fontSize)).map((e) => e.textContent))).toEqual([]);
    await id(page, 'print-shape').evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await shot(page, `shape-${width}-${theme}`, `Print tab: shapes, Verdana, letters at 125 % (${width} x ${height}, ${theme})`);
  }
});
