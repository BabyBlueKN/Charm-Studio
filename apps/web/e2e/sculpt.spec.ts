/** Brush the shape in the 3D Splitter: the model changes under the pointer, stroke by stroke. On a made-up ball. SHOTS=<folder> saves pictures. */
import AxeBuilder from './axe';
import { expect, test, type Page } from '@playwright/test';
import { bare } from './bare';
import { pictureBall } from './pictureBall';
import { side } from './side';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1024, height: 640 } });
test.setTimeout(150_000);
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });
const shot = async (page: Page, name: string): Promise<void> => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/sculpt-${name}.png` }); };

/** Blue above, cream below: the line between them is across the middle of the front. */
const halves = (_: number, up: number): readonly [number, number, number] => (up > 0 ? [70, 120, 200] : [240, 220, 180]);
async function open(page: Page, theme: 'light' | 'dark'): Promise<void> {
  await page.addInitScript((t) => { if (!localStorage.getItem('charm-studio:workspace')) localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })); }, theme);
  await page.goto('/');
  await page.getByTestId('tab-splitter').click();
  await page.getByTestId('model-input').setInputFiles({ name: 'ball.glb', mimeType: 'application/octet-stream', buffer: pictureBall(halves) });
  await side(page, 'ready', 'model-ready');
  await expect(page.getByTestId('sculpt-start')).toBeEnabled({ timeout: 60_000 });
  for (const x of (await page.getByLabel('Close this message').all()).reverse()) await x.click();
  await page.getByTestId('view-front').click();
  await page.waitForTimeout(600);
}
async function start(page: Page): Promise<void> {
  await page.getByTestId('sculpt-start').click();
  await expect(page.getByTestId('sculpt-says')).toContainText('Brush over bumps', { timeout: 30_000 });
}
const look = (page: Page): Promise<Buffer> => page.getByTestId('parts-view').screenshot({ ...bare, style: `${bare.style} .parts-brush { visibility: hidden !important; }` });
/** How many dots of the picture are not as in the other: with some room for what the graphics card rounds. */
const unlike = (page: Page, a: Buffer, b: Buffer): Promise<number> => page.evaluate(async ([p, q]) => {
  const [u, v] = await Promise.all([p, q].map(async (s) => { const i = new Image(); i.src = `data:image/png;base64,${s}`; await i.decode(); const c = new OffscreenCanvas(i.width, i.height).getContext('2d')!; c.drawImage(i, 0, 0); return c.getImageData(0, 0, i.width, i.height).data; })) as [Uint8ClampedArray, Uint8ClampedArray];
  let n = 0;
  for (let k = 0; k < u.length; k += 4) if (Math.abs(u[k]! - v[k]!) + Math.abs(u[k + 1]! - v[k + 1]!) + Math.abs(u[k + 2]! - v[k + 2]!) > 24) n++;
  return n;
}, [a.toString('base64'), b.toString('base64')] as const);
const middle = async (page: Page): Promise<{ x: number; y: number }> => { const b = (await page.getByTestId('parts-view').boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
/** Nothing is cut off. The round ? beside a line may be taller than the line. */
async function fits(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
  expect(await page.locator('.side-step:not([hidden])').evaluateAll((all) => all.flatMap((s) => [...s.querySelectorAll<HTMLElement>('button, p, label')]).filter((e) => e.offsetParent && (e.scrollWidth > e.clientWidth + 1 || (e.scrollHeight > e.clientHeight + 1 && !(e.matches('p') && e.querySelector('button'))))).map((e) => e.textContent!))).toEqual([]);
}

for (const theme of ['light', 'dark'] as const) test(`the shape changes while brushing, is undone stroke by stroke, and is kept as one step (${theme})`, async ({ page }) => {
  await open(page, theme);
  const undo = page.getByTestId('undo'), redo = page.getByTestId('redo'), at = await middle(page), plain = await look(page);
  await start(page);
  await expect(undo).toBeDisabled();
  await fits(page);
  // Opened, it looks as before, though its triangles are smaller.
  expect(await unlike(page, plain, await look(page))).toBeLessThan(2500);
  const whole = await look(page);
  await page.getByTestId('sculpt-puff').click();
  await page.getByTestId('sculpt-strength').fill('100');
  await page.getByTestId('sculpt-strength').press('Enter');
  await page.mouse.move(at.x - 60, at.y - 70);
  await page.mouse.down();
  for (let i = 0; i < 6; i++) await page.mouse.move(at.x + (i % 2 ? -60 : 60), at.y - 70, { steps: 12 });
  // Still held: it is seen already.
  await expect.poll(async () => unlike(page, whole, await look(page)), { timeout: 15_000 }).toBeGreaterThan(400);
  await page.mouse.up();
  await expect(undo).toBeEnabled({ timeout: 15_000 });
  await page.mouse.move(5, 5);
  await shot(page, `puffed-${theme}`);
  const one = await look(page);
  await page.getByTestId('sculpt-smooth').click();
  await page.mouse.move(at.x - 60, at.y - 70);
  await page.mouse.down();
  await page.mouse.move(at.x + 60, at.y - 70, { steps: 12 });
  await page.mouse.up();
  await expect.poll(async () => unlike(page, one, await look(page)), { timeout: 15_000 }).toBeGreaterThan(20);
  await page.mouse.move(5, 5);
  await page.getByTestId('sculpt-before').click();
  await expect.poll(async () => unlike(page, plain, await look(page))).toBeLessThan(100);
  await page.getByTestId('sculpt-after').click();
  await undo.click();
  await expect.poll(async () => unlike(page, one, await look(page))).toBeLessThan(30);
  await undo.click();
  await expect.poll(async () => unlike(page, whole, await look(page))).toBeLessThan(30);
  await expect(undo).toBeDisabled();
  await redo.click();
  await expect.poll(async () => unlike(page, one, await look(page))).toBeLessThan(30);
  await page.getByTestId('sculpt-done').click();
  await expect(page.locator('.toasts')).toContainText('The new shape is kept', { timeout: 60_000 });
  await expect(page.getByTestId('sculpt-start')).toBeFocused();
  for (const x of (await page.getByLabel('Close this message').all()).reverse()) await x.click();
  const kept = await look(page);
  expect(await unlike(page, whole, kept)).toBeGreaterThan(400);
  // Opened again it is made again from its strokes, the same.
  await page.waitForTimeout(1500);
  await page.reload();
  await page.getByTestId('tab-splitter').click();
  await page.getByTestId('kept-model').click();
  await expect(undo).toBeEnabled({ timeout: 60_000 });
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
  await expect(page.getByTestId('model-problem')).toHaveCount(0);
  await page.getByTestId('view-front').click();
  await page.waitForTimeout(600);
  await expect.poll(async () => unlike(page, kept, await look(page))).toBeLessThan(30);
  await undo.click();
  await expect.poll(async () => unlike(page, plain, await look(page))).toBeLessThan(30);
});

test('it stops at the line of two colours, turns beside the model, and works by keyboard on a narrow window', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 640 });
  await open(page, 'light');
  await start(page);
  await fits(page);
  const undo = page.getByTestId('undo'), whole = await look(page), looks = (): Promise<number[]> => page.evaluate(() => (window as unknown as { __charmStudio: { splitter: { lookingFrom(): { way: number[] } } } }).__charmStudio.splitter.lookingFrom().way);
  // By the arrow keys through the brushes, and one dab in the middle of the view.
  await page.getByTestId('sculpt-smooth').focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('sculpt-puff')).toBeFocused();
  await expect(page.getByTestId('sculpt-puff')).toHaveAttribute('aria-checked', 'true');
  await page.locator('.parts-canvas').focus();
  await page.keyboard.press('Enter');
  await expect(undo).toBeEnabled({ timeout: 15_000 });
  await undo.click();
  await expect.poll(async () => unlike(page, whole, await look(page))).toBeLessThan(30);
  // Beside the model a drag turns the view.
  const box = (await page.getByTestId('parts-view').boundingBox())!, was = await looks();
  await page.mouse.move(box.x + box.width / 2, box.y + 12);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 80, box.y + 12, { steps: 6 });
  await page.mouse.up();
  expect(await looks()).not.toEqual(was);
  // Escape leaves it; with nothing done there is no step.
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('sculpt-start')).toBeVisible();
  await expect(undo).toBeDisabled();
});

test('what is protected stays, and a patch is rebuilt, looked at before and after, and taken back or kept', async ({ page }) => {
  await open(page, 'light');
  const undo = page.getByTestId('undo'), at = await middle(page), drag = async (points: [number, number][]): Promise<void> => {
    await page.mouse.move(at.x + points[0]![0], at.y + points[0]![1]);
    await page.mouse.down();
    for (const [x, y] of points.slice(1)) await page.mouse.move(at.x + x, at.y + y, { steps: 4 });
    await page.mouse.up();
    await page.mouse.move(5, 5);
  };
  await start(page);
  const plain = await look(page);
  await page.getByTestId('sculpt-protect').click();
  await drag([[-50, 60], [50, 60]]);
  await expect(page.getByTestId('sculpt-clear')).toBeEnabled({ timeout: 15_000 });
  // It is shown in stripes, and all of it fits beside the model.
  await expect.poll(async () => unlike(page, plain, await look(page))).toBeGreaterThan(300);
  await fits(page);
  await shot(page, 'protected');
  await page.getByTestId('sculpt-clear').click();
  await expect(page.getByTestId('sculpt-clear')).toHaveCount(0);
  await expect.poll(async () => unlike(page, plain, await look(page))).toBeLessThan(30);
  // Nothing of the shape changed: Done makes no step.
  await page.getByTestId('sculpt-done').click();
  await expect(page.getByTestId('sculpt-start')).toBeFocused({ timeout: 15_000 });
  await expect(undo).toBeDisabled();
  await page.getByTestId('rebuild-start').click();
  await expect(page.getByTestId('rebuild-go')).toBeDisabled();
  await drag(Array.from({ length: 17 }, (_, i) => [40 * Math.cos((i * Math.PI) / 8), -70 + 40 * Math.sin((i * Math.PI) / 8)]));
  await expect(page.getByTestId('rebuild-chosen')).toContainText('wide chosen', { timeout: 30_000 });
  await fits(page);
  await shot(page, 'rebuild');
  const before = await look(page);
  await page.getByTestId('rebuild-go').click();
  await expect(page.getByTestId('rebuild-keep')).toBeFocused({ timeout: 60_000 });
  await fits(page);
  expect(await unlike(page, before, await look(page))).toBeGreaterThan(300);
  await page.getByTestId('rebuild-before').click();
  await expect(page.getByTestId('rebuild-says')).toContainText('how it was before');
  await page.getByTestId('rebuild-drop').click();
  await expect(page.getByTestId('rebuild-start')).toBeFocused();
  await expect(undo).toBeDisabled();
  // It was turned down: Redo does not bring it back as if it had been kept.
  await expect(page.getByTestId('redo')).toBeDisabled();
  // Rebuilt and not answered, the page closed: the model is as it was. Nothing of it was saved.
  await page.getByTestId('rebuild-start').click();
  await drag(Array.from({ length: 17 }, (_, i) => [40 * Math.cos((i * Math.PI) / 8), -70 + 40 * Math.sin((i * Math.PI) / 8)]));
  await expect(page.getByTestId('rebuild-go')).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId('rebuild-go').click();
  await expect(page.getByTestId('rebuild-keep')).toBeFocused({ timeout: 60_000 });
  await page.waitForTimeout(1500);
  const again = async (): Promise<void> => {
    await page.reload();
    await page.getByTestId('tab-splitter').click();
    await page.getByTestId('kept-model').click();
    await expect(page.getByTestId('rebuild-start')).toBeEnabled({ timeout: 60_000 });
    await page.getByTestId('view-front').click();
    await page.waitForTimeout(600);
  };
  await again();
  await expect(undo).toBeDisabled();
  await page.getByTestId('rebuild-start').click();
  await drag(Array.from({ length: 17 }, (_, i) => [40 * Math.cos((i * Math.PI) / 8), -70 + 40 * Math.sin((i * Math.PI) / 8)]));
  await expect(page.getByTestId('rebuild-go')).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId('rebuild-go').click();
  await page.getByTestId('rebuild-keep').click({ timeout: 60_000 });
  await page.waitForTimeout(1500);
  await again();
  await expect(undo).toBeEnabled();
});

test('a stroke that would push the surface through itself is taken back, and it says so', async ({ page }) => {
  await open(page, 'light');
  const at = await middle(page);
  await start(page);
  await page.getByTestId('sculpt-press').click();
  await page.getByTestId('sculpt-strength').fill('100');
  await page.getByTestId('sculpt-strength').press('Enter');
  await page.getByTestId('sculpt-size').fill('30');
  await page.getByTestId('sculpt-size').press('Enter');
  // Pressed in at one place, to and fro, until the front would come out behind.
  const says = page.getByTestId('sculpt-says');
  for (let i = 0; i < 40 && !(await says.textContent())!.includes('through itself'); i++) {
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    for (let k = 0; k < 6; k++) await page.mouse.move(at.x + (k % 2 ? -45 : 45), at.y, { steps: 4 });
    await page.mouse.up();
    await page.waitForTimeout(250);
  }
  await expect(says).toContainText('That would have pushed the surface through itself, so it was taken back.');
  await page.mouse.move(5, 5);
  await fits(page);
  await shot(page, 'refused');
  // What was brushed before it is kept, and the model is sound.
  await page.getByTestId('sculpt-done').click();
  await expect(page.locator('.toasts')).toContainText('The new shape is kept', { timeout: 60_000 });
});

test('what is protected holds for the other tools too, until it is let go', async ({ page }) => {
  await open(page, 'light');
  const at = await middle(page), undo = page.getByTestId('undo'), first = await look(page);
  await start(page);
  const plain = await look(page);
  await page.getByTestId('sculpt-protect').click();
  await page.mouse.move(at.x - 50, at.y + 60);
  await page.mouse.down();
  await page.mouse.move(at.x + 50, at.y + 60, { steps: 12 });
  await page.mouse.up();
  await expect(page.getByTestId('sculpt-clear')).toBeEnabled({ timeout: 15_000 });
  await page.getByTestId('sculpt-done').click();
  await expect(page.getByTestId('kept-line')).toBeVisible({ timeout: 15_000 });
  await page.mouse.move(5, 5);
  // Still in stripes when the brushes are closed.
  await expect.poll(async () => unlike(page, plain, await look(page)), { timeout: 15_000 }).toBeGreaterThan(300);
  await shot(page, 'protected-after');
  // It is saved with the design: opened again it is there, in the same place.
  const striped = await look(page);
  await page.waitForTimeout(1500);
  await page.reload();
  await page.getByTestId('tab-splitter').click();
  await page.getByTestId('kept-model').click();
  await expect(page.getByTestId('kept-line')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
  await page.getByTestId('view-front').click();
  await page.mouse.move(5, 5);
  await expect.poll(async () => unlike(page, striped, await look(page)), { timeout: 15_000 }).toBeLessThan(30);
  await page.getByTestId('rebuild-start').click();
  await expect(page.getByTestId('kept-line')).toBeVisible();
  await fits(page);
  await page.getByTestId('rebuild-stop').click();
  // A click there with another colour changes nothing, and says why.
  await page.getByTestId('touch-start').click();
  await expect(page.getByTestId('kept-line')).toBeVisible();
  await page.getByTestId('touch-way-brush').click();
  await expect(page.getByTestId('touch-colour').first()).toBeVisible({ timeout: 30_000 });
  for (const n of [0, 1]) {
    await page.getByTestId('touch-colour').nth(n).click();
    await page.mouse.click(at.x, at.y + 60);
    await expect(page.getByTestId('touch-says')).toContainText(/This place is protected|has/, { timeout: 30_000 });
  }
  await expect(undo).toBeDisabled();
  await page.getByTestId('kept-clear').click();
  await expect(page.getByTestId('kept-line')).toHaveCount(0);
  await page.mouse.move(5, 5);
  // As it was before the brushes were opened, with its own triangles.
  await expect.poll(async () => unlike(page, first, await look(page)), { timeout: 15_000 }).toBeLessThan(30);
});
