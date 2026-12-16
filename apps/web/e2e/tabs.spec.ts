/** W-20a: the tabs and the ribbon. One design runs through all tabs; nothing is cut off at any width or with a wide font. */
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const tab = (page: Page, id: 'cookie' | 'handles' | 'sketch' | 'editor') => page.getByTestId(`tab-${id}`);
const design = (page: Page) => page.evaluate(() => JSON.stringify(window.__charmStudio!.docStore!.project));
const addShape = async (page: Page, kind: string) => {
  if (await page.getByTestId('rb-fold-shapes').count()) await page.getByTestId('rb-fold-shapes').click();
  await page.getByTestId(`rb-${kind}`).press('Enter');
};
/** The bars cut nothing off, and neighbours in the top bar do not touch. */
const misfits = (page: Page) => page.evaluate(() => {
  const out: string[] = [];
  for (const sel of ['.toolbar', '.ribbon', '.flowbar ol']) {
    const bar = document.querySelector<HTMLElement>(sel);
    if (bar && bar.scrollWidth > bar.clientWidth + 1) out.push(`${sel} ${bar.scrollWidth} > ${bar.clientWidth}`);
    if (bar && sel !== '.flowbar ol' && bar.scrollHeight > bar.clientHeight + 1) out.push(`${sel} is ${bar.scrollHeight} high in ${bar.clientHeight}`);
  }
  for (const sel of ['.toolbar > *', '.ribbon > *']) {
    const kids = [...document.querySelectorAll<HTMLElement>(sel)].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0);
    kids.forEach((r, i) => { if (i && r.left < kids[i - 1]!.right - 0.5) out.push(`${sel} ${i} overlaps`); });
  }
  return out;
});

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('ready', { timeout: 60_000 });
});

test('one design through all tabs: nothing in it changes, Undo carries on, the last tab reopens', async ({ page }) => {
  // The stored "full" mode of earlier versions is the 3D Editor.
  await expect(tab(page, 'editor')).toHaveAttribute('aria-selected', 'true');
  await addShape(page, 'box');
  await addShape(page, 'cylinder');
  await expect.poll(() => page.evaluate(() => window.__charmStudio!.docStore!.project.rootIds.length)).toBe(2);
  const before = await design(page);

  await tab(page, 'sketch').click();
  await expect(page.getByTestId('sketch-start')).toBeVisible();
  await expect(page.getByTestId('sketch-design')).toContainText('stays open');
  await expect(page.getByTestId('ribbon')).toHaveCount(0);
  // The design is not on screen here, so keys do not reach it.
  await page.keyboard.press('Delete');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Control+d');
  expect(await design(page)).toBe(before);

  // Arrow keys move between the tabs, and only that.
  await tab(page, 'sketch').focus();
  await page.keyboard.press('ArrowLeft');
  await expect(tab(page, 'handles')).toBeFocused();
  await expect(page.getByTestId('handles-page')).toBeVisible();
  // Nor do keys reach it here.
  await page.keyboard.press('Delete');
  expect(await design(page)).toBe(before);
  await page.keyboard.press('ArrowLeft');
  await expect(tab(page, 'cookie')).toBeFocused();
  await expect(tab(page, 'cookie')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('sketch-start')).toHaveCount(0);
  await expect(page.getByTestId('welcome')).toHaveCount(0);
  await page.keyboard.press('ArrowLeft');
  await expect(tab(page, 'editor')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('ribbon')).toBeVisible();
  expect(await design(page)).toBe(before);

  await tab(page, 'cookie').click();
  await page.getByTestId('undo').click();
  expect(await page.evaluate(() => window.__charmStudio!.docStore!.project.rootIds.length)).toBe(1);
  await page.getByTestId('redo').click();
  expect(await design(page)).toBe(before);

  await page.waitForFunction(() => !!(window.__charmStudio!.useApp as unknown as { getState: () => { autosavedAt: string | null } }).getState().autosavedAt);
  for (const id of ['sketch', 'handles', 'cookie'] as const) {
    await tab(page, id).click();
    // Stored "full" is only the state the test starts with; the tab chosen since then replaced it.
    await page.reload();
    await expect(tab(page, id)).toHaveAttribute('aria-selected', 'true');
    await expect.poll(() => design(page)).toBe(before);
  }
});

test('Sketch: each tool opens, and what was drawn is shown in the 3D Editor', async ({ page }) => {
  await tab(page, 'sketch').click();
  for (const id of ['sketch', 'sweep']) {
    await page.getByTestId(`sketch-${id}`).click();
    await expect(page.getByTestId('sketch-dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('sketch-dialog')).toHaveCount(0);
  }
  await expect(tab(page, 'sketch')).toHaveAttribute('aria-selected', 'true');
  await page.getByTestId('sketch-loft').click();
  await page.getByTestId('sketch-save').click();
  await expect(tab(page, 'editor')).toHaveAttribute('aria-selected', 'true');
  expect(await page.evaluate(() => window.__charmStudio!.docStore!.project.rootIds.length)).toBe(1);
});

test('ribbon: tools work, say why when they cannot be used, and a hidden group leaves only the bar', async ({ page }) => {
  // Wide enough for every group in any font; folding is tested with the widths below.
  await page.setViewportSize({ width: 1920, height: 900 });
  await expect(page.getByTestId('rb-hole')).toBeDisabled();
  await expect(page.getByTestId('rb-hole')).toHaveAttribute('title', /Select an object first/);
  await addShape(page, 'box');
  await page.getByTestId('rb-hole').click();
  const roles = () => page.evaluate(() => Object.values(window.__charmStudio!.docStore!.project.nodes).map((n) => (n as { role?: string }).role));
  expect(await roles()).toEqual(['hole']);
  await page.getByTestId('rb-solid').click();
  await page.getByTestId('rb-copy').click();
  expect(await roles()).toEqual(['solid', 'solid']);
  await page.getByTestId('rb-mirror').click();
  await page.getByRole('menuitem', { name: 'Left and right' }).click();
  await page.getByTestId('rb-measure').click();
  await expect(page.getByTestId('rb-measure')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('rb-measure').click();

  await page.evaluate(() => localStorage.setItem('charm-studio:ribbon', JSON.stringify({ order: ['measure', 'shapes'], hidden: ['view', 'edges'] })));
  await page.reload();
  await expect(page.getByTestId('ribbon').locator('section').first()).toHaveAttribute('aria-label', 'Measure');
  await expect(page.getByTestId('rb-group-edges')).toHaveCount(0);
  // The others are one button in the rail; a menu inside it keeps it open.
  await page.evaluate(() => localStorage.setItem('charm-studio:ribbon', JSON.stringify({ order: ['measure', 'shapes'], hidden: ['view', 'edges', 'copies'] })));
  await page.reload();
  const rail = page.getByTestId('tool-rail');
  await page.locator('[role="treeitem"]').first().click();
  await rail.getByTestId('rb-fold-edges').click();
  await expect(page.getByTestId('rb-shell')).toBeEnabled();
  await rail.getByTestId('rb-fold-copies').click();
  await expect(page.getByTestId('rb-shell')).toHaveCount(0);
  await page.getByTestId('rb-mirror').click();
  await expect(page.getByTestId('context-menu')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('rb-mirror')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('rb-mirror')).toHaveCount(0);
  // The view tools that are nowhere else move to one button in the top bar.
  await page.getByTestId('rb-fold-view').click();
  await page.getByTestId('render-mode').click();
  await page.getByTestId('render-performance').click();
  expect(await page.evaluate(() => (window.__charmStudio!.useApp as unknown as { getState: () => { renderMode: string } }).getState().renderMode)).toBe('performance');
});

test('a page covers the ribbon, with the steps under the tabs; another tab closes it', async ({ page }) => {
  await page.getByTestId('flow-start').click();
  await expect(page.getByTestId('studio')).toBeVisible();
  await expect(page.getByTestId('ribbon')).toBeHidden();
  const bar = (await page.locator('.toolbar').boundingBox())!, steps = (await page.getByTestId('flowbar').boundingBox())!, body = (await page.getByTestId('studio').boundingBox())!;
  expect(Math.abs(steps.y - bar.y - bar.height)).toBeLessThanOrEqual(1);
  expect(Math.abs(body.y - steps.y - steps.height)).toBeLessThanOrEqual(1);
  await tab(page, 'sketch').click();
  await expect(page.getByTestId('studio')).toHaveCount(0);
  await expect(page.getByTestId('sketch-start')).toBeVisible();
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`${colorScheme}: every tab fits at 1440, 1280 and 1024 px, also in a wide font, and passes WCAG contrast`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await addShape(page, 'box');
    const bad: string[] = [];
    for (const font of ['', 'Verdana']) {
      if (font) await page.addStyleTag({ content: `.toolbar *, .ribbon *, .flowbar * { font-family: ${font}, 'DejaVu Sans', sans-serif !important; }` });
      for (const width of [1440, 1280, 1024]) {
        await page.setViewportSize({ width, height: 768 });
        for (const id of ['cookie', 'sketch', 'editor'] as const) {
          await tab(page, id).click();
          const at = `${id} ${width} ${font}`;
          bad.push(...(await misfits(page)).map((m) => `${at}: ${m}`));
          if (id === 'editor') for (const g of ['Shapes', 'Combine', 'Mirror and copies', 'Edges and walls', 'Arrange', 'Measure', 'View']) await expect(page.getByTestId('ribbon').getByText(g, { exact: true }).first(), at).toBeInViewport({ ratio: 1 });
          if (!font && width !== 1280) {
            const r = await new AxeBuilder({ page }).include('.toolbar').include(id === 'editor' ? '.ribbon' : id === 'sketch' ? '.welcome' : '.flowbar').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
            bad.push(...r.violations.map((v) => `${at}: ${v.id} ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`));
          }
        }
      }
    }
    expect(bad).toEqual([]);
    // A folded group still has its tools.
    await page.getByTestId('rb-fold-edges').click();
    await page.getByTestId('rb-fillet').click();
    await expect.poll(() => page.evaluate(() => JSON.stringify(window.__charmStudio!.docStore!.project).includes('"fillet"'))).toBe(true);
  });
}
