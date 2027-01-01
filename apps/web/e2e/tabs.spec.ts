/** W-20a, W-61: the workspaces, the places inside them, and the tool panel of the 3D Editor. Nothing is cut off at any width or with a wide font. */
import { openIn } from './openIn';
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from './axe';
import { toEdit, toPrint, toSplit } from './places';
import { openTools, openView, ribbonTool } from './ribbon';

const tab = (page: Page, id: 'cookie' | 'editor' | 'inventory') => page.getByTestId(`tab-${id}`);
/** A tab, or a tile of the 3D Editor for its places. */
const goTo = (page: Page, id: 'cookie' | 'splitter' | 'editor' | 'print' | 'inventory') => (id === 'splitter' ? toSplit(page) : id === 'editor' ? toEdit(page) : id === 'print' ? toPrint(page) : tab(page, id).click());
const design = (page: Page) => page.evaluate(() => JSON.stringify(window.__charmStudio!.docStore!.project));
const addShape = (page: Page, kind: string) => page.getByTestId(`rb-${kind}`).press('Enter');
/** The bars cut nothing off, and neighbours in the top bar do not touch. */
const misfits = (page: Page) => page.evaluate(() => {
  const out: string[] = [];
  for (const sel of ['.toolbar', '.tool-rail', '.flowbar ol']) {
    const bar = document.querySelector<HTMLElement>(sel);
    if (bar && bar.scrollWidth > bar.clientWidth + 1) out.push(`${sel} ${bar.scrollWidth} > ${bar.clientWidth}`);
    if (bar && sel === '.toolbar' && bar.scrollHeight > bar.clientHeight + 1) out.push(`${sel} is ${bar.scrollHeight} high in ${bar.clientHeight}`);
  }
  for (const b of document.querySelectorAll<HTMLElement>('.tool-panel .rb-btn span')) if (b.scrollWidth > b.parentElement!.clientWidth + 1) out.push(`${b.innerText} is cut off`);
  const kids = [...document.querySelectorAll<HTMLElement>('.toolbar > *')].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0);
  kids.forEach((r, i) => { if (i && r.left < kids[i - 1]!.right - 0.5) out.push(`.toolbar > * ${i} overlaps`); });
  return out;
});

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('ready', { timeout: 60_000 });
});

test('going to another workspace or place changes nothing in the design; the last one reopens', async ({ page }) => {
  // The stored "full" mode of earlier versions is the 3D Editor.
  await expect(tab(page, 'editor')).toHaveAttribute('aria-selected', 'true');
  await addShape(page, 'box');
  // The first is there before the second is put beside it, or that is a step of its own.
  await page.evaluate(() => (window.__charmStudio as unknown as { kernel: { whenIdle: () => Promise<unknown> } }).kernel.whenIdle());
  await addShape(page, 'cylinder');
  await expect.poll(() => page.evaluate(() => window.__charmStudio!.docStore!.project.rootIds.length)).toBe(2);
  const before = await design(page);

  await page.getByTestId('tab-sketch').click();
  await expect(page.getByTestId('sketch-start')).toBeVisible();
  await expect(tab(page, 'editor')).toHaveAttribute('aria-selected', 'true');
  // The design is not on screen here, so keys do not reach it.
  await page.keyboard.press('Delete');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Control+d');
  expect(await design(page)).toBe(before);
  // The workspace's own tab goes back.
  await tab(page, 'editor').click();
  await expect(page.getByTestId('sketch-start')).toHaveCount(0);

  // Arrow keys move between the workspaces, and only that. The design is open in both here.
  await openIn(page, 'cookie');
  await tab(page, 'editor').click();
  await tab(page, 'editor').focus();
  await page.keyboard.press('ArrowLeft');
  await expect(tab(page, 'cookie')).toBeFocused();
  await expect(tab(page, 'cookie')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('welcome')).toHaveCount(0);
  // Round to the last one, the Inventory, and on to the one before it.
  await page.keyboard.press('ArrowLeft');
  await expect(tab(page, 'inventory')).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(tab(page, 'editor')).toBeFocused();
  await expect(page.getByTestId('welcome')).toHaveCount(0);
  expect(await design(page)).toBe(before);

  await tab(page, 'cookie').click();
  await page.getByTestId('tab-handles').click();
  await expect(page.getByTestId('handles-page')).toBeVisible();
  await page.keyboard.press('Delete');
  expect(await design(page)).toBe(before);
  await page.getByTestId('handles-back').click();
  await expect(page.getByTestId('handles-page')).toHaveCount(0);
  await page.getByTestId('undo').click();
  expect(await page.evaluate(() => window.__charmStudio!.docStore!.project.rootIds.length)).toBe(1);
  await page.getByTestId('redo').click();
  expect(await design(page)).toBe(before);

  await page.waitForFunction(() => !!(window.__charmStudio!.useApp as unknown as { getState: () => { autosavedAt: string | null } }).getState().autosavedAt);
  for (const id of ['splitter', 'cookie', 'editor'] as const) {
    await goTo(page, id);
    await page.reload();
    await expect(id === 'cookie' ? tab(page, id) : page.getByTestId(id === 'editor' ? 'tile-edit' : 'tile-split')).toHaveAttribute('aria-selected', 'true');
    await expect.poll(() => design(page)).toBe(before);
  }
});

test('Sketch: each tool opens, and what was drawn is shown in the 3D Editor', async ({ page }) => {
  await page.getByTestId('tab-sketch').click();
  for (const id of ['sketch', 'sweep']) {
    await page.getByTestId(`sketch-${id}`).click();
    await expect(page.getByTestId('sketch-dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('sketch-dialog')).toHaveCount(0);
  }
  await expect(page.getByTestId('sketch-start')).toBeVisible();
  await page.getByTestId('sketch-loft').click();
  await page.getByTestId('sketch-save').click();
  await expect(page.getByTestId('sketch-start')).toHaveCount(0);
  expect(await page.evaluate(() => window.__charmStudio!.docStore!.project.rootIds.length)).toBe(1);
});

test('3D tools: they work, say why when they cannot be used, fold, and a hidden group is one button', async ({ page }) => {
  // First the slim column, where the tools of a group come up beside it.
  await page.getByTestId('rb-names').click();
  await openTools(page, 'combine', 'rb-hole');
  await expect(page.getByTestId('rb-hole')).toBeDisabled();
  await expect(page.getByTestId('rb-hole')).toHaveAttribute('title', /Select an object first/);
  await addShape(page, 'box');
  await ribbonTool(page, 'combine', 'rb-hole');
  // The tool is chosen, so its group closes again.
  await expect(page.getByTestId('rb-hole')).toHaveCount(0);
  const roles = () => page.evaluate(() => Object.values(window.__charmStudio!.docStore!.project.nodes).map((n) => (n as { role?: string }).role));
  expect(await roles()).toEqual(['hole']);
  await ribbonTool(page, 'combine', 'rb-solid');
  await ribbonTool(page, 'copies', 'rb-copy');
  expect(await roles()).toEqual(['solid', 'solid']);
  await ribbonTool(page, 'copies', 'rb-mirror');
  await page.getByRole('menuitem', { name: 'Left and right' }).click();
  await ribbonTool(page, 'measure', 'rb-measure');
  await openTools(page, 'measure', 'rb-measure');
  await expect(page.getByTestId('rb-measure')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('rb-measure').click();

  await page.evaluate(() => localStorage.setItem('charm-studio:ribbon', JSON.stringify({ order: ['measure', 'shapes'], hidden: ['edges'], names: true })));
  await page.reload();
  await expect(page.getByTestId('tool-rail').locator('section').nth(1)).toHaveAttribute('aria-label', 'Measure');
  // With names a group folds, and stays folded.
  await page.getByTestId('rb-head-shapes').click();
  await expect(page.getByTestId('rb-box')).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('rb-head-shapes')).toHaveAttribute('aria-expanded', 'false');
  await page.getByTestId('rb-head-shapes').click();
  await expect(page.getByTestId('rb-box')).toBeVisible();
  await expect(page.getByTestId('rb-group-edges')).toHaveCount(0);
  // The others are one button at the end; a menu inside it keeps it open.
  await page.evaluate(() => localStorage.setItem('charm-studio:ribbon', JSON.stringify({ order: ['measure', 'shapes'], hidden: ['edges', 'copies'], names: true })));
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
  // What changes only the view is one button in the top bar.
  await openView(page);
  await page.getByTestId('render-mode').click();
  await page.getByTestId('render-performance').click();
  expect(await page.evaluate(() => (window.__charmStudio!.useApp as unknown as { getState: () => { renderMode: string } }).getState().renderMode)).toBe('performance');
});

test('a page covers the tools, with the open designs and the steps above it; another workspace closes it', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('charm-studio:workspace', '{"stepsOpen":true}'));
  await page.reload();
  await page.getByTestId('flow-start').click();
  await expect(page.getByTestId('studio')).toBeVisible();
  const box = async (l: ReturnType<Page['locator']>) => (await l.boundingBox())!;
  const bar = await box(page.locator('.toolbar')), docs = await box(page.getByTestId('doc-tabs')), steps = await box(page.getByTestId('flowbar')), body = await box(page.getByTestId('studio'));
  for (const [over, under] of [[bar, docs], [docs, steps], [steps, body]] as const) expect(Math.abs(under.y - over.y - over.height)).toBeLessThanOrEqual(1);
  expect(body.x).toBe(0);
  await tab(page, 'cookie').click();
  await expect(page.getByTestId('studio')).toHaveCount(0);
  await expect(page.getByTestId('welcome')).toBeVisible();
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`${colorScheme}: every tab fits at 1440, 1280 and 1024 px, also in a wide font, and passes WCAG contrast`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await addShape(page, 'box');
    // A shape is only added where one stays until it is there: on a slow computer the first tab was left before.
    await expect.poll(() => page.evaluate(() => window.__charmStudio!.docStore!.project.rootIds.length)).toBe(1);
    const bad: string[] = [];
    for (const font of ['', 'Verdana']) {
      if (font) await page.addStyleTag({ content: `.toolbar *, .tool-rail *, .flowbar * { font-family: ${font}, 'DejaVu Sans', sans-serif !important; }` });
      for (const width of [1440, 1280, 1024]) {
        await page.setViewportSize({ width, height: 768 });
        for (const id of ['cookie', 'splitter', 'editor'] as const) {
          await goTo(page, id);
          const at = `${id} ${width} ${font}`;
          bad.push(...(await misfits(page)).map((m) => `${at}: ${m}`));
          if (!font && width !== 1280) {
            const r = await new AxeBuilder({ page }).include('.toolbar').include('.doc-tabs').include('.tool-rail').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
            bad.push(...r.violations.map((v) => `${at}: ${v.id} ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`));
          }
        }
      }
    }
    expect(bad).toEqual([]);
    await ribbonTool(page, 'edges', 'rb-fillet');
    await expect.poll(() => page.evaluate(() => JSON.stringify(window.__charmStudio!.docStore!.project).includes('"fillet"'))).toBe(true);
  });
}

test('light or dark in one click in every tab, and it stays (W-78)', async ({ page }) => {
  const html = page.locator('html'), was = (await html.getAttribute('data-theme'))!;
  let now = was;
  for (const id of ['cookie', 'splitter', 'editor', 'print', 'inventory'] as const) {
    await goTo(page, id);
    now = now === 'dark' ? 'light' : 'dark';
    await page.getByTestId('theme-toggle').click();
    await expect(html).toHaveAttribute('data-theme', now);
    expect(await misfits(page)).toEqual([]);
  }
  expect(now).not.toBe(was);
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', now);
});
