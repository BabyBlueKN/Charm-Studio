/** Bending, rounding, ready-made shapes and what the stamp presses (W-63, slice 6). */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { openSketch } from './ribbon';

const errors: string[] = [];
async function start(page: Page) {
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toHaveText(/^(Kernel ready|Ready)/, { timeout: 60_000 });
}
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => expect(errors, 'console errors').toEqual([]));

const id = (page: Page, name: string) => page.getByTestId(name);
const px = (page: Page, x: number, y: number) => id(page, 'sketch-canvas').evaluate((svg: SVGSVGElement, [x, y]) => {
  const p = svg.createSVGPoint();
  p.x = x!; p.y = -y!;
  const q = p.matrixTransform(svg.getScreenCTM()!);
  return [q.x, q.y] as [number, number];
}, [x, y]);
const click = async (page: Page, ...pts: Array<[number, number]>) => { for (const p of pts) await page.mouse.click(...(await px(page, ...p))); };
async function pull(page: Page, a: [number, number], b: [number, number]) {
  await page.mouse.move(...a);
  await page.mouse.down();
  await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
  await page.mouse.move(...b);
  await page.mouse.up();
  await expect(id(page, 'sk-status')).not.toContainText('Moving');
}
const drag = async (page: Page, from: [number, number], to: [number, number]) => pull(page, await px(page, ...from), await px(page, ...to));
const lines = (page: Page) => page.locator('[data-testid="sketch-canvas"] .sk-ent');
const curves = (page: Page) => page.locator('[data-testid="sketch-canvas"] polyline.sk-ent');
const points = (page: Page) => page.locator('[data-testid="sketch-canvas"] .sk-pt');
/** The middle of a handle, in mm. */
const handle = (page: Page, name: string) => id(page, name).evaluate((c) => [Number(c.getAttribute('cx')), -Number(c.getAttribute('cy'))]);
const box = async (page: Page) => { await id(page, 'sk-tool-rect').click(); await click(page, [0, 0], [30, 20]); await id(page, 'sk-tool-select').click(); };

test('a line is bent by its middle and pulled straight again; elsewhere it is moved; each is one step back', async ({ page }) => {
  await start(page);
  await openSketch(page, 'sketch');
  await box(page);
  await expect(id(page, 'sk-bend')).toHaveCount(0);
  await click(page, [24, 20]);
  expect(await handle(page, 'sk-bend')).toEqual([15, 20]);
  await drag(page, [15, 20], [15, 26]);
  await expect(curves(page)).toHaveCount(1);
  expect(await handle(page, 'sk-bend')).toEqual([expect.closeTo(15, 5), expect.closeTo(26, 5)]);
  // The middle of its circle is not in the way.
  await expect(points(page)).toHaveCount(5);
  await page.keyboard.press('Escape');
  await expect(points(page)).toHaveCount(4);
  // Straight again, with the handle that shows under the pointer.
  await drag(page, [15, 26], [15, 20]);
  await expect(curves(page)).toHaveCount(0);
  await id(page, 'undo').click();
  await expect(curves(page)).toHaveCount(1);
  await id(page, 'undo').click();
  await expect(curves(page)).toHaveCount(0);
  await drag(page, [6, 20], [6, 25]);
  await expect(curves(page)).toHaveCount(0);
  await expect(page.locator('.sk-ent[data-id="l3"]')).toHaveAttribute('y1', '-25');

  // A rule a curve cannot keep goes, and that is said. A curve with a typed size stays as it is.
  await id(page, 'undo').click();
  await click(page, [6, 20]);
  await page.keyboard.down('Shift');
  await click(page, [6, 0]);
  await page.keyboard.up('Shift');
  await id(page, 'sk-more').click();
  await id(page, 'sk-c-equal').click();
  await page.keyboard.press('Escape');
  await drag(page, [15, 20], [15, 26]);
  await expect(id(page, 'sk-message')).toContainText('A curve cannot keep “Same length”');
  await id(page, 'sk-size-field').fill('40');
  await id(page, 'sk-size-field').press('Enter');
  const [x, y] = await handle(page, 'sk-bend') as [number, number];
  await drag(page, [x, y], [x, y + 3]);
  await expect(id(page, 'sk-message')).toContainText('You typed 40 mm for this curve');
  await id(page, 'sk-let-go').click();
  await drag(page, [x, y], [x, y + 3]);
  await expect.poll(async () => (await handle(page, 'sk-bend'))[1]).not.toBeCloseTo(y, 1);
});

test('a corner is rounded by its field and its handle, and 0 makes it sharp', async ({ page }) => {
  await start(page);
  await openSketch(page, 'sketch');
  await box(page);
  await click(page, [30, 20]);
  const field = id(page, 'sk-size-field');
  await expect(field).toHaveAttribute('aria-label', 'How round this corner is, mm');
  await expect(field).toHaveValue('0');
  await page.keyboard.type('5');
  await page.keyboard.press('Enter');
  await expect(curves(page)).toHaveCount(1);
  await expect(points(page)).toHaveCount(4);
  await expect(id(page, 'sk-status')).toHaveText('The shape is closed.');
  await expect(field).toHaveValue('5');
  await field.fill('25');
  await field.press('Enter');
  await expect(id(page, 'sk-message')).toContainText('at most');
  await expect(field).toHaveValue('5');
  // Pulled inwards it gets rounder.
  const [x, y] = await handle(page, 'sk-round') as [number, number];
  await drag(page, [x, y], [x - 1, y - 1]);
  await expect.poll(async () => Number(await field.inputValue())).toBeGreaterThan(6);
  await id(page, 'undo').click();
  await expect(field).toHaveValue('5');
  // The size of the box is still that of the box, and the corner goes with it.
  await click(page, [10, 20]);
  await expect(field).toHaveValue('30');
  await field.fill('45');
  await field.press('Enter');
  await expect(id(page, 'sk-wide')).toHaveValue('45');
  await expect(curves(page)).toHaveCount(1);
  await id(page, 'undo').click();
  await click(page, [30, 20]);
  await expect(field).toHaveValue('5');
  await field.fill('0');
  await field.press('Enter');
  await expect(curves(page)).toHaveCount(0);
  await expect(lines(page)).toHaveCount(4);
  await id(page, 'undo').click();
  await expect(curves(page)).toHaveCount(1);
});

test('a circle that was begun and left leaves nothing behind', async ({ page }) => {
  await start(page);
  await openSketch(page, 'sketch');
  await box(page);
  await id(page, 'sk-tool-circle').click();
  await click(page, [15, 10]);
  await expect(points(page)).toHaveCount(5);
  await page.keyboard.press('Escape');
  await expect(points(page)).toHaveCount(4);
  await id(page, 'sk-tool-arc').click();
  await click(page, [12, 10], [18, 10]);
  await id(page, 'sk-tool-select').click();
  await expect(points(page)).toHaveCount(4);
  // No empty steps: one step back takes the box away.
  await id(page, 'undo').click();
  await expect(lines(page)).toHaveCount(0);
});

test.describe('a cookie, for the first time', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('a heart with two eyes and a smile, from the drawing to the set', async ({ page }) => {
    await start(page);
    await id(page, 'welcome-draw').click();
    await id(page, 'sk-tool-ready').click();
    await expect(id(page, 'sk-ready').getByRole('button')).toHaveCount(10);
    await id(page, 'sk-ready-heart').click();
    await expect(id(page, 'sk-ready')).toHaveCount(0);
    await expect(id(page, 'sk-status')).toHaveText('The shape is closed.');
    await expect(id(page, 'sk-shape')).toHaveText(['The edge']);
    await expect(curves(page)).toHaveCount(16);
    // Around the middle of the heart, whatever the view made of it.
    const [cx, cy] = await page.evaluate(() => { const v = JSON.parse(document.querySelector('[data-testid="sketch-canvas"]')!.getAttribute('data-view')!) as { cx: number; cy: number }; return [Math.round(v.cx), Math.round(v.cy)]; }) as [number, number];
    await id(page, 'sk-tool-circle').click();
    await click(page, [cx - 9, cy + 9], [cx - 6, cy + 9], [cx + 9, cy + 9], [cx + 12, cy + 9]);
    await id(page, 'sk-tool-line').click();
    await click(page, [cx - 9, cy - 1], [cx + 9, cy - 1]);
    await page.keyboard.press('Escape');
    await id(page, 'sk-tool-select').click();
    await drag(page, [cx, cy - 1], [cx, cy - 7]);
    await expect(id(page, 'sk-shape')).toHaveText(['The edge', 'Circle 1pressed', 'Circle 2pressed', 'Linepressed']);
    await expect(id(page, 'sk-status')).toHaveText('The edge is closed. The stamp presses what is inside.');
    await expect(id(page, 'sk-close')).toHaveCount(0);
    await expect(id(page, 'sk-pressed-key')).toHaveText('Pressed by the stamp');
    await expect(id(page, 'sk-pressed-line')).toHaveCount(1);
    await expect(page.locator('.sk-pt.loose')).toHaveCount(0);

    // Each step goes back by itself.
    await id(page, 'undo').click();
    await expect(curves(page)).toHaveCount(16);
    await expect(lines(page)).toHaveCount(19);
    await id(page, 'redo').click();
    await expect(curves(page)).toHaveCount(17);

    await id(page, 'sketch-save').click();
    await expect(id(page, 'studio-drawn')).toHaveAttribute('aria-checked', 'true');
    await expect(id(page, 'studio-create')).toHaveText('Make my cookie cutter');
    await expect(id(page, 'drawn-notes').locator('.plain-note')).toHaveCount(0);
    await id(page, 'studio-create').click();
    await expect(id(page, 'studio-create')).toHaveCount(0);
    const set = await page.evaluate(() => {
      const n = Object.values(window.__charmStudio!.docStore!.project.nodes) as unknown as Array<{ kind: string; artwork?: { detail: Array<{ outer: number[][] }> } }>;
      return { kinds: n.map((x) => x.kind).sort(), pressed: n.find((x) => x.kind === 'stamp')!.artwork!.detail.length };
    });
    // The rim, two eyes and the smile.
    expect(set).toEqual({ kinds: ['cutter', 'stamp'], pressed: 4 });
  });

  test('what is too fine or too near the edge is said on the page with the size', async ({ page }) => {
    await start(page);
    await id(page, 'welcome-draw').click();
    await box(page);
    await id(page, 'sk-tool-line').click();
    await click(page, [15, 10], [29, 10]);
    await page.keyboard.press('Escape');
    await id(page, 'sketch-save').click();
    await id(page, 'studio-size-medium').click();
    await expect(id(page, 'drawn-notes')).toContainText('The stamp presses nothing nearer than');
  });

  for (const theme of ['light', 'dark'] as const) {
    test(`fits 1024 by 640 and is accessible, in ${theme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      await page.setViewportSize({ width: 1024, height: 640 });
      await start(page);
      const look = async (state: string) => {
        const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
        expect.soft(violations.flatMap((v) => v.nodes.map((n) => [v.id, n.target, n.failureSummary])), state).toEqual([]);
        const cut = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-testid="sketch-dialog"] button, [data-testid="sketch-dialog"] input')].filter((b) => b.checkVisibility({ visibilityProperty: true }) && !b.closest('.draw-side, .sk-sizes'))
          .filter((b) => { const r = b.getBoundingClientRect(); return r.left < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || b.scrollWidth > b.clientWidth + 1; }).map((b) => b.dataset.testid ?? b.textContent));
        expect.soft(cut, state).toEqual([]);
      };
      await id(page, 'welcome-draw').click();
      // By keyboard: the choice has the focus, Escape closes it.
      await id(page, 'sk-tool-ready').focus();
      await page.keyboard.press('Enter');
      await expect(id(page, 'sk-ready-heart')).toBeFocused();
      await look('the ready-made shapes');
      await page.keyboard.press('Escape');
      await expect(id(page, 'sk-ready')).toHaveCount(0);
      await expect(id(page, 'sketch-dialog')).toBeVisible();
      await id(page, 'sk-tool-ready').click();
      await id(page, 'sk-ready-star').click();
      await id(page, 'sk-tool-ready').click();
      await id(page, 'sk-ready-flower').click();
      await expect(id(page, 'sk-shape')).toHaveText(['The edge', 'Shape 1pressed']);
      await look('a flower in a star');
      const p = (await points(page).first().boundingBox())!;
      await page.keyboard.press('Escape');
      await page.mouse.click(p.x + p.width / 2, p.y + p.height / 2);
      await page.keyboard.type('3');
      await page.keyboard.press('Enter');
      await expect(id(page, 'sk-round')).toBeVisible();
      await look('a round corner');
    });
  }
});
