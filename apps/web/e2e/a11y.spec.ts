/** Phase 10: automated accessibility checks (axe-core, WCAG 2.1 A and AA rules). */
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from './axe';
import { openView } from './ribbon';
import { openStudio } from './cookiePages';
import { placed, toEdit } from './places';
const openAdd = async (p: import('@playwright/test').Page) => { if (!(await p.getByTestId('add-panel').isVisible())) await p.getByTestId('add-panel-open').click(); };

async function scan(page: Page, label: string) {
  // A start page fades in; its colours are right when that is done.
  await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))));
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const summary = r.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.length} × ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
  console.log(`A11Y ${label}: ${summary.length ? '\n  ' + summary.join('\n  ') : 'no violations'}`);
  return r.violations;
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
});

test('main screen, inspector, menus and dialogs have no WCAG A/AA violations', async ({ page }) => {
  test.setTimeout(180_000);
  const all = [];
  all.push(...(await scan(page, 'empty')));
  await openAdd(page);
  await page.getByTestId('add-box').press('Enter');
  all.push(...(await scan(page, 'box selected')));
  await page.getByTestId('tab-sketch').click();
  all.push(...(await scan(page, 'sketch start')));
  await page.getByTestId('sketch-sketch').click();
  all.push(...(await scan(page, 'sketch dialog')));
  await page.keyboard.press('Escape');
  await toEdit(page);
  await openView(page);
  await page.getByTestId('render-mode').click();
  await page.getByTestId('render-photoreal').click();
  all.push(...(await scan(page, 'photoreal')));
  await openStudio(page);
  await page.getByTestId('studio-picture').click();
  all.push(...(await scan(page, 'import dialog')));
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('import-summary')).toHaveCount(0);
  await page.getByTestId('new-menu').click();
  await page.getByTestId('add-text').click();
  all.push(...(await scan(page, '3D text dialog')));
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    const w = window.__charmStudio as unknown as { docStore: unknown; commands: { addCookieSet: (...a: unknown[]) => unknown } };
    const r = (x: number, y: number) => ({ outer: [[-x, -y], [x, -y], [x, y], [-x, y]], holes: [] });
    w.commands.addCookieSet(w.docStore, { name: 'Bar', artwork: { detail: [r(12, 1.5)], silhouette: [r(20, 20)], source: null } });
  });
  // The set is moved clear of the box once it is made, and that closes an open menu.
  await placed(page);
  await page.getByTestId('new-menu').click();
  await page.getByTestId('add-text').click();
  await expect(page.getByTestId('text-create')).toBeVisible();
  all.push(...(await scan(page, 'text dialog')));
  await page.keyboard.press('Escape');
  await page.getByTestId('export-menu').click();
  await page.getByTestId('export-bambu').click();
  all.push(...(await scan(page, 'Bambu export dialog')));
  await page.keyboard.press('Escape');
  await page.getByTestId('help').click();
  all.push(...(await scan(page, 'help')));
  await page.keyboard.press('Escape');
  expect(all.map((v) => v.id)).toEqual([]);
});
