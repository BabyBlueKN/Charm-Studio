/** Drawing by hand, what a click will do before it happens, and curves by their ends (W-63). */
import AxeBuilder from './axe';
import { expect, test, type Page } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1366, height: 768 } });
const errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toHaveText(/^(Kernel ready|Ready)/, { timeout: 60_000 });
  await id(page, 'welcome-draw').click();
  await expect(id(page, 'sketch-canvas')).toBeVisible();
});
test.afterEach(() => expect(errors, 'console errors').toEqual([]));

type P = [number, number];
const id = (page: Page, name: string) => page.getByTestId(name);
const px = (page: Page, pts: P[]) => id(page, 'sketch-canvas').evaluate((svg: SVGSVGElement, pts) => pts.map(([x, y]) => {
  const p = svg.createSVGPoint();
  p.x = x!; p.y = -y!;
  const q = p.matrixTransform(svg.getScreenCTM()!);
  return [q.x, q.y] as [number, number];
}), pts);
const to = async (page: Page, x: number, y: number) => page.mouse.move(...(await px(page, [[x, y]]))[0]!);
const click = async (page: Page, ...pts: P[]) => { for (const p of await px(page, pts)) await page.mouse.click(...p); };
/** Draw by hand; `before` looks at the drawing just before letting go. */
async function hand(page: Page, pts: P[], before?: () => Promise<void>) {
  const all = await px(page, pts);
  await page.mouse.move(...all[0]!);
  await page.mouse.down();
  for (const p of all.slice(1)) await page.mouse.move(...p);
  await before?.();
  await page.mouse.up();
}
/** A round face as a hand draws it: it trembles, and does not quite meet. */
const face = (r = 13, from = 95, by = 345): P[] => Array.from({ length: 90 }, (_, i) => { const a = ((from + (by * i) / 89) * Math.PI) / 180, k = r + 0.25 * Math.sin(i * 2.7) + 0.2 * Math.sin(i * 1.3); return [20 + k * Math.cos(a), 10 + k * Math.sin(a)]; });
const ents = (page: Page) => page.locator('[data-testid="sketch-canvas"] .sk-ent');

test('a face drawn by hand closes by itself and becomes a cookie', async ({ page }) => {
  await id(page, 'sk-tool-pencil').click();
  await expect(id(page, 'sk-start')).toContainText('Hold and draw');
  await hand(page, face(), async () => {
    await expect(id(page, 'sk-pen')).toBeAttached();
    await expect(id(page, 'sk-word')).toHaveText('Closes the shape');
    await expect(id(page, 'sk-pen-joins')).toBeAttached();
  });
  await expect(id(page, 'sk-status')).toHaveText('The shape is closed.');
  await expect(id(page, 'sk-pen')).toHaveCount(0);
  expect(await ents(page).count()).toBeLessThan(30);
  // The pencil stays in the hand: a smile inside is pressed by the stamp.
  await hand(page, Array.from({ length: 30 }, (_, i): P => { const a = ((210 + 4 * i) * Math.PI) / 180; return [20 + 6 * Math.cos(a), 10 + 6 * Math.sin(a)]; }));
  await expect(id(page, 'sk-status')).toHaveText('The edge is closed. The stamp presses what is inside.');
  await expect(id(page, 'sk-pressed-line')).toHaveCount(1);
  // One line is one step back.
  await id(page, 'undo').click();
  await expect(id(page, 'sk-status')).toHaveText('The shape is closed.');
  await id(page, 'undo').click();
  await expect(ents(page)).toHaveCount(0);
  await id(page, 'redo').click();
  // A click alone draws nothing and says how.
  await click(page, [20, 10]);
  await expect(id(page, 'sk-message')).toContainText('Hold and draw');
  // Escape while drawing drops the line.
  await hand(page, [[15, 10], [18, 11], [22, 10]], () => page.keyboard.press('Escape'));
  await expect(id(page, 'sk-shape')).toHaveCount(1);
  expect((await new AxeBuilder({ page }).include('[data-testid="sketch-dialog"]').analyze()).violations).toEqual([]);
  await id(page, 'sketch-save').click();
  await expect(id(page, 'sketch-dialog')).toHaveCount(0);
});

test('a line drawn by hand goes on from a line that was clicked, and closes it', async ({ page }) => {
  await click(page, [8, 4], [32, 4]);
  await page.keyboard.press('Escape');
  await id(page, 'sk-tool-pencil').click();
  await to(page, 31.6, 4.4);
  await expect(id(page, 'sk-word')).toHaveText('Joins this line');
  await hand(page, Array.from({ length: 50 }, (_, i): P => { const a = ((180 * i) / 49) * (Math.PI / 180); return [20 + 12 * Math.cos(a), 4.3 + 13 * Math.sin(a)]; }), () => expect(id(page, 'sk-word')).toHaveText('Joins this line'));
  await expect(id(page, 'sk-status')).toHaveText('The shape is closed.');
  await expect(id(page, 'sk-shape')).toHaveCount(1);
});

test('what a click will do is seen before it', async ({ page }) => {
  const word = id(page, 'sk-word');
  await click(page, [8, 4]);
  await to(page, 24, 4);
  await expect(word).toHaveText('Level');
  await click(page, [28, 4]);
  await to(page, 28, 12);
  await expect(word).toHaveText('Upright');
  await click(page, [28, 18]);
  await expect(page.locator('.sk-pt.first')).toHaveCount(1);
  await to(page, 8, 11);
  await expect(word).toHaveText('Lines up');
  await to(page, 8.2, 4.2);
  await expect(word).toHaveText('Closes the shape');
  await expect(page.locator('.sk-pt.first.closes')).toHaveCount(1);
  await click(page, [8.2, 4.2]);
  await expect(id(page, 'sk-status')).toHaveText('The shape is closed.');
  await id(page, 'sk-tool-line').click();
  await to(page, 18.1, 4.1);
  await expect(word).toHaveText('Middle of the line');
  await to(page, 28.1, 17.9);
  await expect(word).toHaveText('On this corner');
  await id(page, 'sk-tool-rect').click();
  await click(page, [31, 6]);
  await to(page, 35, 9);
  await expect(word).toContainText('4 × 3 mm');
  await id(page, 'sk-tool-circle').click();
  await click(page, [33, 13]);
  await to(page, 35, 13);
  await expect(word).toContainText('4 mm across');
});

test('a curve: its start, its end, then its middle', async ({ page }) => {
  await id(page, 'sk-tool-arc').click();
  await click(page, [10, 5], [30, 5]);
  await to(page, 20, 15);
  await expect(page.locator('.sk-preview')).toBeAttached();
  await click(page, [20, 15]);
  await expect(ents(page)).toHaveCount(1);
  await expect(page.locator('[data-testid="sketch-canvas"] polyline.sk-ent')).toHaveCount(1);
  await id(page, 'sk-tool-select').click();
  await click(page, [20, 15]);
  // Half a circle, 20 mm across.
  await expect(id(page, 'sk-size-field')).toHaveValue('20');
  await page.keyboard.press('Escape');
  await expect(page.locator('.sk-pt')).toHaveCount(2);
});

test('a picture is laid under the drawing, moved, resized and drawn over', async ({ page }) => {
  const image = id(page, 'sk-trace-image'), side = async (k: string) => Number(await image.getAttribute(k));
  await id(page, 'sk-trace-file').setInputFiles({ name: 'leaf.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><ellipse cx="100" cy="50" rx="90" ry="40" fill="none" stroke="#000" stroke-width="6"/></svg>') });
  await expect(image).toBeAttached();
  await expect(id(page, 'sk-trace')).toHaveAttribute('aria-pressed', 'true');
  await expect(id(page, 'sk-trace-kept')).toHaveText('Kept only until you finish this drawing.');
  await expect(id(page, 'sk-trace-no-room')).toHaveCount(0);
  expect([await side('width'), await side('height')]).toEqual([65, 32.5]);
  const mid = async (): Promise<P> => [await side('x') + await side('width') / 2, -(await side('y')) - await side('height') / 2];
  const pull = (a: P, b: P) => hand(page, [a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], b]);
  const [x, y] = await mid();
  await pull([x, y], [x + 5, y + 2]);
  expect((await mid())[0]).toBeCloseTo(x + 5, 1);
  // A corner makes it larger; the corner across stays.
  const left = await side('x');
  await pull([x + 37.5, y + 18.25], [x + 45, y + 22]);
  expect(await side('width')).toBeGreaterThan(70);
  expect(await side('x')).toBeCloseTo(left, 5);
  await id(page, 'undo').click();
  expect(await side('width')).toBeCloseTo(65, 5);
  await id(page, 'sk-trace-strength').focus();
  await page.keyboard.press('ArrowRight');
  await expect(image).toHaveAttribute('opacity', '0.55');
  // Draw over it: the picture is no part of the cookie.
  await id(page, 'sk-tool-pencil').click();
  await expect(id(page, 'sk-trace-frame')).toHaveCount(0);
  const [cx, cy] = await mid();
  await hand(page, Array.from({ length: 80 }, (_, i): P => { const a = (2 * Math.PI * i) / 80; return [cx + 29 * Math.cos(a), cy + 13 * Math.sin(a)]; }));
  await expect(id(page, 'sk-status')).toHaveText('The shape is closed.');
  await expect(id(page, 'sk-shape')).toHaveCount(1);
  expect((await new AxeBuilder({ page }).include('[data-testid="sketch-dialog"]').analyze()).violations).toEqual([]);
  // It is there again after a reload, with the drawing.
  await page.reload();
  await expect(image).toBeAttached();
  await expect(id(page, 'sk-shape')).toHaveCount(1);
  await id(page, 'sk-trace-hide').click();
  await expect(image).toHaveCount(0);
  await id(page, 'sk-trace-remove').click();
  await expect(id(page, 'sk-trace-panel')).toHaveCount(0);
  await id(page, 'undo').click();
  await expect(id(page, 'sk-trace-panel')).toBeVisible();
  // A file that is no picture says so.
  await id(page, 'sk-trace-file').setInputFiles({ name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('no picture') });
  await expect(id(page, 'sk-message')).toContainText('cannot be read as a picture');
});
