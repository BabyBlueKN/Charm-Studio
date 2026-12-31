/** W-15: the pages in the dark theme (legible previews, WCAG A/AA contrast) and one control size. */
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from './axe';
import { openSketch } from './ribbon';
import { setTheme } from './theme';
import { openStudio } from './cookiePages';

const goat = fileURLToPath(new URL('../../../fixtures/artwork/goat.png', import.meta.url));

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('charm-studio:workspace')) localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: 'dark' }));
  });
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
});

async function scan(page: Page, label: string) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  return r.violations.map((v) => `${label}: ${v.id} ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
}

/** Nothing in the page is wider than its box, and the action bar is on screen. */
async function expectFits(page: Page) {
  const wide = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.page .modal, .import-controls, .studio-side, .import-preview, .studio-preview')]
    .filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.className));
  expect(wide).toEqual([]);
  const bar = page.locator('.page .modal-actions');
  if (await bar.count()) await expect(bar).toBeInViewport({ ratio: 1 });
}

test('dark theme: pages are legible, fit 1024 px and pass WCAG contrast', async ({ page }) => {
  test.setTimeout(180_000);
  const bad: string[] = [];
  // With the cookie cutter steps on, the text page has every choice of the 3D Editor.
  await page.evaluate(() => localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: 'dark', stepsOpen: true })));
  await page.reload();
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
  await openStudio(page);
  await expect(page.getByTestId('studio-create')).toBeEnabled();
  await expectFits(page);
  bad.push(...(await scan(page, 'shape')));

  await page.getByTestId('studio-name').click();
  await expect(page.getByTestId('text-preview')).toBeVisible();
  await expectFits(page);
  bad.push(...(await scan(page, 'text')));
  // Dropdowns and number fields share one height.
  const h = async (id: string) => (await page.getByTestId(id).boundingBox())!.height;
  expect(await h('text-create')).toBe(32);
  // One roomy line that grows with the words, never squeezed to the height of a small control.
  const oneLine = await h('text-content');
  expect(oneLine).toBeGreaterThanOrEqual(48);
  await page.getByTestId('text-content').fill('Mia\nLeo\nAnna');
  expect(await h('text-content')).toBeGreaterThan(oneLine + 40);

  await page.getByTestId('studio-picture').click();
  await page.getByTestId('import-file').setInputFiles(goat);
  await expect(page.getByTestId('import-add')).toBeEnabled({ timeout: 60_000 });
  await expectFits(page);
  bad.push(...(await scan(page, 'picture')));
  // The outline was drawn in dark ink on the dark canvas before W-15 (contrast about 1.2).
  const ink = () => page.locator('.import-canvas').evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let n = 0, sum = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3]! > 250) { n++; sum += (d[i]! + d[i + 1]! + d[i + 2]!) / 3; }
    return n ? sum / n : -1;
  });
  expect(await ink()).toBeGreaterThan(150);
  // Changing the theme repaints it with the other theme's ink.
  await setTheme(page, 'light');
  await expect.poll(ink).toBeLessThan(90);
  await setTheme(page, 'dark');
  await expect.poll(ink).toBeGreaterThan(150);
  await page.keyboard.press('Escape');

  await page.getByTestId('print-unfold').click();
  await page.getByTestId('printer-chip').click();
  for (const t of ['printer', 'filaments', 'plates', 'optimise']) {
    await page.getByTestId(`printing-tab-${t}`).click();
    await expect(page.getByTestId(`printing-tab-${t}`)).toHaveAttribute('aria-selected', 'true');
    await expectFits(page);
    bad.push(...(await scan(page, t)));
  }
  await page.keyboard.press('Escape');
  await openSketch(page, 'sketch');
  bad.push(...(await scan(page, 'sketch')));
  expect(bad).toEqual([]);
});

test('the status bar holds its fields, and the shortcuts list stays below its search and hint', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto('/');
  await page.getByTestId('add-panel-open').click();
  await page.getByTestId('add-box').press('Enter');
  // Also with a wider font: the fallback differs per system, and Linux runs wider than Windows.
  for (const font of ['', 'Verdana, "DejaVu Sans", sans-serif']) {
    if (font) {
      await page.addStyleTag({ content: `.toolbar, .toolbar * { font-family: ${font} !important; }` });
      // The bar measures itself when its width changes; a font it starts with is measured at once.
      await page.setViewportSize({ width: 1025, height: 768 });
      await page.waitForTimeout(200);
      await page.setViewportSize({ width: 1024, height: 768 });
      await page.waitForTimeout(200);
    }
    expect(await page.locator('.toolbar').evaluate((e) => e.scrollWidth - e.clientWidth), font || 'default font').toBeLessThanOrEqual(0);
  }
  const bar = (await page.locator('.statusbar').boundingBox())!;
  const aids = (await page.getByTestId('building-aids').boundingBox())!;
  expect(aids.y).toBeGreaterThanOrEqual(bar.y);
  expect(aids.y + aids.height).toBeLessThanOrEqual(bar.y + bar.height + 0.5);
  // What it holds opens above the line, whole.
  await page.getByTestId('building-aids').click();
  for (const id of ['place-mode', 'place-offset']) {
    await expect(page.getByTestId(id)).toBeInViewport({ ratio: 1 });
    const b = (await page.getByTestId(id).boundingBox())!;
    expect(b.y + b.height, id).toBeLessThanOrEqual(bar.y + 0.5);
  }
  await page.getByTestId('building-aids').click();
  await page.keyboard.press('?');
  const panel = page.getByTestId('shortcuts-panel');
  const head = (await panel.locator('.modal-head').boundingBox())!;
  const status = (await panel.getByTestId('shortcuts-status').boundingBox())!;
  const first = (await panel.locator('.panel-title').first().boundingBox())!;
  expect(status.y + status.height).toBeLessThanOrEqual(head.y + head.height);
  expect(first.y).toBeGreaterThanOrEqual(head.y + head.height);
  const close = (await panel.getByRole('button', { name: 'Close' }).boundingBox())!;
  expect(head.x + head.width - close.x - close.width).toBeLessThan(24);
});
