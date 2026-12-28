/** W-71: the counter. What a print needs of each filament against what is left, the warnings, and saved prints that wait until "Printed". Made-up rolls. SHOTS=<folder> saves pictures. */
import AxeBuilder, { settle } from './axe';
import { expect, test, type Page } from '@playwright/test';
import { scan, unusable } from './phoneUse';
import { reach, textSize } from './reach';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1280, height: 800 } });
test.setTimeout(240_000);
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => expect(errors, 'console errors').toEqual([]));

const id = (page: Page, name: string) => page.getByTestId(name);
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) { await settle(page); await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); } };
/** A new cookie set is printed in PLA Tough+ White; Gray has plenty. */
const list = (white: string) => `Brand,Product,Material,Colour,Rolls,Grams per roll,Grams left\nBambu Lab,PLA Tough+,PLA,White,${white}\nBambu Lab,PLA Tough+,PLA,Gray,2,1000,1310\nBambu Lab,PLA Basic,PLA,Red,1,1000,40`;
async function fill(page: Page, white: string, phone = false) {
  await page.goto('/');
  if (phone) { await id(page, 'phone-menu').tap(); await page.getByRole('menuitem', { name: /Inventory/ }).tap(); } else await id(page, 'tab-inventory').click();
  await id(page, 'stock-file').setInputFiles({ name: 'list.csv', mimeType: 'text/csv', buffer: Buffer.from(list(white)) });
  await id(page, 'check-add').click();
  await expect(id(page, 'stock-row')).toHaveCount(3);
}
interface W { __charmStudio: { docStore: object; commands: { addCookieSet(s: object, spec: object): void }; kernel: { whenIdle(): Promise<void> } } }
const cookie = (page: Page) => page.evaluate(async () => {
  const { docStore, commands, kernel } = (window as unknown as W).__charmStudio, r = (a: number, b: number, c: number, d: number) => ({ outer: [[a, b], [c, b], [c, d], [a, d]], holes: [] });
  commands.addCookieSet(docStore, { name: 'Cross', artwork: { detail: [r(-1, -15, 1, 15), r(-12, -1, 12, 1)], silhouette: [r(-20, -25, 20, 25)], source: null } });
  await kernel.whenIdle();
});
const ready = (page: Page) => expect(id(page, 'kernel-status')).toHaveClass(/kernel-ready/, { timeout: 60_000 });
const left = (page: Page, colour: string) => id(page, 'stock-row').filter({ hasText: colour }).getByTestId('stock-left').first();
const save = async (page: Page, button: string) => { const file = page.waitForEvent('download'); await id(page, button).click(); await file; };
const axe = async (page: Page, where: string, what: string) => {
  const r = await new AxeBuilder({ page }).include(where).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`), what).toEqual([]);
};

test('not enough is said beside the filament and once over the button; saved waits, and Printed takes it off', async ({ page }) => {
  await fill(page, '1,1000,15');
  await ready(page);
  await cookie(page);
  await id(page, 'tab-print').click();
  const line = id(page, 'need-line');
  await expect(line).toHaveAttribute('data-lasts', 'short', { timeout: 60_000 });
  await expect(line).toContainText(/Needs ≈ \d+ g, 15 g left\. +Not enough: ≈ \d+ g short\./);
  await expect(id(page, 'need-warning')).toHaveCount(1);
  await expect(id(page, 'need-warning')).toContainText('Not enough PLA Tough+, White');
  await shot(page, 'counter-short');
  // It never stops saving.
  await expect(id(page, 'print-save')).toBeEnabled();
  // One gram more than the estimate is not enough by a hair.
  const need = Number(/Needs ≈ (\d+) g/.exec(await line.innerText())![1]);
  await id(page, 'tab-inventory').click();
  await left(page, 'White').fill(String(need + 1));
  await left(page, 'White').press('Enter');
  await id(page, 'tab-print').click();
  await expect(line).toHaveAttribute('data-lasts', 'tight', { timeout: 60_000 });
  await expect(line).toHaveText(`Tight: ≈ ${need} g of ${need + 1} g left, check it in Bambu Studio.`);
  await expect(id(page, 'need-warning')).toContainText('PLA Tough+, White. Tight:');
  await shot(page, 'counter-tight');
  await id(page, 'tab-inventory').click();
  await left(page, 'White').fill('15');
  await left(page, 'White').press('Enter');
  await id(page, 'tab-print').click();
  await expect(line).toHaveAttribute('data-lasts', 'short', { timeout: 60_000 });
  // The nearest of the same material with enough.
  await id(page, 'need-use').click();
  await expect(line).toHaveAttribute('data-lasts', 'enough', { timeout: 60_000 });
  await expect(line).toContainText('1310 g left');
  await expect(id(page, 'need-warning')).toHaveCount(0);
  await save(page, 'print-save');
  await expect(id(page, 'wait-one')).toHaveCount(1);
  // The same design saved again counts once, and not against itself.
  await save(page, 'print-save');
  await expect(id(page, 'wait-one')).toHaveCount(1);
  await expect(line).not.toContainText('planned');
  await shot(page, 'counter-saved');

  await id(page, 'tab-inventory').click();
  await expect(id(page, 'waiting')).toContainText('Cross');
  await expect(id(page, 'stock-low')).toContainText('Running low: PLA Tough+ White, PLA Basic Red');
  await expect(id(page, 'stock-planned')).toHaveText(/^\d+ g planned$/);
  const grams = Number(/\d+/.exec(await id(page, 'stock-planned').innerText())![0]);
  expect(grams).toBeGreaterThan(15);
  expect(grams).toBeLessThan(35);
  await expect(left(page, 'Gray')).toHaveValue('1310');
  await shot(page, 'counter-waiting');
  await id(page, 'wait-printed').click();
  await expect(id(page, 'waiting')).toHaveCount(0);
  await expect(left(page, 'Gray')).toHaveValue(String(1310 - grams));
  await id(page, 'stock-undo').click();
  await expect(left(page, 'Gray')).toHaveValue('1310');
  await expect(id(page, 'wait-one')).toHaveCount(1);
  // Not finished: a share of it.
  await id(page, 'wait-failed').click();
  await id(page, 'wait-share').fill('50');
  await shot(page, 'counter-failed');
  await id(page, 'wait-part').click();
  await expect.poll(async () => Math.abs(Number(await left(page, 'Gray').inputValue()) - (1310 - grams / 2))).toBeLessThanOrEqual(1);
  // Kept over a reload, and nothing waits any more.
  await page.reload();
  await expect(id(page, 'stock-row')).toHaveCount(3);
  await expect(id(page, 'waiting')).toHaveCount(0);
});

test('from when on a filament is low is a choice, and one that is removed takes nothing off', async ({ page }) => {
  await fill(page, '1,1000,150');
  await expect(id(page, 'stock-is-low')).toHaveCount(1);
  await id(page, 'stock-low-grams').fill('200');
  await id(page, 'stock-low-grams').press('Enter');
  await expect(id(page, 'stock-is-low')).toHaveCount(2);
  await id(page, 'stock-low-grams').fill('lots');
  await id(page, 'stock-low-grams').press('Enter');
  await expect(page.getByText('Write the grams, from 0 to 5000.')).toBeVisible();
  await page.reload();
  await expect(id(page, 'stock-is-low')).toHaveCount(2);
  await expect(id(page, 'stock-low-grams')).toHaveValue('200');
  await ready(page);
  await cookie(page);
  await id(page, 'tab-print').click();
  await expect(id(page, 'need-line')).toBeVisible({ timeout: 60_000 });
  await save(page, 'print-save');
  await id(page, 'tab-inventory').click();
  await id(page, 'wait-drop').click();
  await expect(id(page, 'waiting')).toHaveCount(0);
  await expect(left(page, 'White')).toHaveValue('150');
  await id(page, 'stock-undo').click();
  await expect(id(page, 'wait-one')).toHaveCount(1);
});

for (const theme of ['light', 'dark'] as const) test.describe(theme, () => {
  test.use({ colorScheme: theme });
  test('the save step of Cookie Cutter and the Print page fit, large and wide letters too', async ({ page }) => {
    // Two rolls of which the opened one does not last.
    await fill(page, '2,1000,1010');
    await ready(page);
    await id(page, 'tab-cookie').click();
    await cookie(page);
    await id(page, 'export-menu').click();
    await expect(id(page, 'need-list')).toContainText('Take a full roll. 10 g on the open one.', { timeout: 60_000 });
    await expect(id(page, 'need-warning')).toContainText('PLA Tough+, White: take a full roll.');
    await expect(id(page, 'need-warning')).toBeInViewport({ ratio: 1 });
    await shot(page, `counter-cookie-${theme}`);
    await axe(page, 'body', 'save step');
    await save(page, 'export-3mf');
    await expect(id(page, 'wait-one')).toHaveCount(1);
    await shot(page, `counter-cookie-saved-${theme}`);
    await axe(page, 'body', 'saved');
    await id(page, 'tab-print').click();
    await expect(id(page, 'need-line')).toHaveAttribute('data-lasts', 'second', { timeout: 60_000 });
    await axe(page, '.print-page, .print-tab, body', 'Print');
    const whole = async (what: string) => { await settle(page); expect((await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`), what).toEqual([]); };
    await whole('Print 1280');
    await page.setViewportSize({ width: 1024, height: 768 });
    await whole('Print 1024');
    await id(page, 'tab-inventory').click();
    await axe(page, '.inventory', 'Inventory');
    for (const width of [1440, 1024, 768]) { await page.setViewportSize({ width, height: 800 }); await whole(`Inventory ${width}`); }
    await page.addStyleTag({ content: '* { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' });
    await textSize(page, 1.25);
    await whole('Inventory 768, Verdana, letters 125 %');
    await shot(page, `counter-large-${theme}`);
    await page.setViewportSize({ width: 1024, height: 768 });
    await id(page, 'tab-print').click();
    await whole('Print 1024, Verdana, letters 125 %');
  });

  test.describe('on the phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    test('the last step warns, and Printed is in the Inventory', async ({ page }) => {
      await fill(page, '1,1000,3', true);
      const fits = async (name: string) => { await shot(page, `counter-phone-${name}-${theme}`); await scan(page); expect(await unusable(page), name).toEqual([]); };
      await page.reload();
      await id(page, 'phone-shapes').getByRole('button', { name: 'Bunny', exact: true }).tap();
      await expect(id(page, 'phone-next')).toHaveAttribute('aria-disabled', 'false', { timeout: 90_000 });
      await id(page, 'phone-next').tap();
      await expect(id(page, 'need-warning')).toContainText('Not enough PLA Tough+, White', { timeout: 60_000 });
      await fits('save');
      await id(page, 'phone-filament').tap();
      // All parts have it, so it is said once, and another one is for all.
      await expect(id(page, 'need-line')).toHaveCount(1);
      await expect(id(page, 'need-line')).toContainText('3 g left');
      await fits('filament');
      await id(page, 'need-use').tap();
      await expect(id(page, 'need-line')).toHaveAttribute('data-lasts', 'enough', { timeout: 60_000 });
      await expect(id(page, 'phone-spool').filter({ hasText: 'PLA Tough+, Gray' })).toHaveCount(3);
    });
  });
});
