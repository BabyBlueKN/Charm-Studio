/** Experimental relief editor (?relief): offline conversion, selection, edits and the kernel's geometric check. */
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const errors: string[] = [];
type Relief = { entities: { id: string; excluded?: boolean; locked?: boolean; treatmentId: string; source?: { colour?: string; label?: string } }[]; treatments: { id: string; mode: string }[] };
type W = { __charmStudio: { docStore: { project: { relief?: Relief }; undo: () => boolean } } };
const relief = (page: Page) => page.evaluate(() => (window as unknown as W).__charmStudio.docStore.project.relief ?? null);

test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?relief');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
});
test.afterEach(() => expect(errors, 'console errors').toEqual([]));

type Scene = 'separate' | 'overlap' | 'frame';

/** Paint a flat-colour picture in the page and hand it to the file input, as a user upload would. */
async function upload(page: Page, scene: Scene) {
  await page.evaluate(async (scene) => {
    const c = new OffscreenCanvas(320, 200), g = c.getContext('2d')!;
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 320, 200);
    g.fillStyle = '#c83232'; g.fillRect(20, 30, 160, 140);
    if (scene === 'frame') { g.fillStyle = '#ffffff'; g.fillRect(40, 50, 120, 100); } // a counter with square corners
    g.fillStyle = '#2846c8';
    for (const [x, y] of scene === 'overlap' ? [[100, 100], [240, 100]] : [[200, 70], [200, 130]]) { g.beginPath(); g.arc(x, y, 14, 0, 2 * Math.PI); g.fill(); }
    const blob = await c.convertToBlob({ type: 'image/png' });
    const input = document.querySelector<HTMLInputElement>('[data-testid="relief-file"]')!;
    const dt = new DataTransfer();
    dt.items.add(new File([blob], `${scene}.png`, { type: 'image/png' }));
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, scene);
  await expect(page.getByLabel(/^Role of #/)).toHaveCount(2); // anti-aliased disc edges fold into the two real colours
}

test('converts a picture offline, selects by colour, excludes and checks geometry', async ({ page }) => {
  const panel = page.getByTestId('relief-panel');
  await expect(panel).toContainText('experimental');
  await upload(page, 'separate');
  const roles = page.getByLabel(/^Role of #/);
  // Largest colour first: red frame, then the blue buttons.
  await roles.nth(1).selectOption('transfer');
  await page.getByLabel(/^Name of #/).nth(1).fill('button');
  await page.getByTestId('relief-convert').click();
  await expect.poll(async () => (await relief(page))?.entities.length).toBe(3);
  const draft = (await relief(page))!;
  expect(draft.treatments.map((t) => t.mode)).toEqual(['raised', 'hollow']);
  expect(draft.entities.filter((e) => e.source?.label === 'button')).toHaveLength(2);

  // The kernel builds the mixed relief solid and reports nominal contact per feature.
  await expect(panel).toContainText(/Relief solid valid · volume \d+ mm³/, { timeout: 60_000 });
  await expect(panel.locator('.relief-contacts tbody tr')).toHaveCount(3);
  await expect(panel.locator('.relief-contacts')).toContainText('0.50 mm');
  await expect(panel).toContainText('Overlap 0.50 mm');

  // Select one button in the tree, extend to every feature of its colour, exclude both.
  await panel.getByRole('tree').getByRole('button', { name: /button/ }).first().click();
  await panel.getByRole('button', { name: 'Same colour' }).click();
  await expect(panel).toContainText('2 selected');
  await panel.getByRole('button', { name: 'Exclude', exact: true }).click();
  await expect.poll(async () => (await relief(page))!.entities.filter((e) => e.excluded).length).toBe(2);
  await expect(panel.locator('.relief-contacts tbody tr')).toHaveCount(1, { timeout: 60_000 });

  // Locked artwork cannot be re-treated; history undoes the lock.
  await panel.getByRole('button', { name: 'Lock', exact: true }).click();
  await expect.poll(async () => (await relief(page))!.entities.filter((e) => e.locked).length).toBe(2);
  await expect(panel.getByRole('button', { name: 'Apply', exact: true })).toBeDisabled();
  await page.evaluate(() => (window as unknown as W).__charmStudio.docStore.undo());
  await expect.poll(async () => (await relief(page))!.entities.some((e) => e.locked)).toBe(false);
  await expect(panel.getByRole('button', { name: 'Apply', exact: true })).toBeEnabled();

  // The panel with a draft, selection and contact table meets WCAG 2.1 A/AA (axe rules).
  const a11y = await new AxeBuilder({ page }).include('[data-testid="relief-panel"]').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(a11y.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
});

test('allows a traced frame with short counter corners at full draft', async ({ page }) => {
  await upload(page, 'frame');
  await page.getByTestId('relief-convert').click();
  const panel = page.getByTestId('relief-panel');
  await expect(panel).toContainText('Relief solid valid');
  await expect(panel.locator('.relief-contacts tbody tr')).toHaveCount(3);
});

test('holds overlapping root material for review', async ({ page }) => {
  await upload(page, 'overlap');
  await page.getByTestId('relief-convert').click();
  const panel = page.getByTestId('relief-panel');
  await expect(panel.getByRole('alert')).toContainText(/clearance|Draft conflicts/);
  await expect(panel.locator('.relief-contacts')).toHaveCount(0);
});

test('shows the preview solid in 3D and selects a feature from it', async ({ page }) => {
  await upload(page, 'separate');
  await page.getByTestId('relief-convert').click();
  const panel = page.getByTestId('relief-panel');
  await expect(panel).toContainText('Relief solid valid', { timeout: 60_000 });
  await panel.getByLabel(/Show the preview solid in the 3D viewport/).check();
  type V = { relief: unknown; reliefFeaturePoint: (f: number) => { clientX: number; clientY: number } | null };
  await expect.poll(() => page.evaluate(() => !!(window as unknown as { __charmStudio: { viewport: V } }).__charmStudio.viewport.relief)).toBe(true);
  // Click each feature of the preview in 3D: the matching row of the contacts table (same order as
  // the preview's features) and the 2D view follow.
  const rows = panel.locator('.relief-contacts tbody tr');
  const n = await rows.count();
  expect(n).toBe(3);
  for (let f = 0; f < n; f++) {
    const p = await page.evaluate((f) => (window as unknown as { __charmStudio: { viewport: V } }).__charmStudio.viewport.reliefFeaturePoint(f), f);
    expect(p, `feature ${f} on screen`).not.toBeNull();
    await page.mouse.click(p!.clientX, p!.clientY);
    await expect(panel).toContainText('1 selected');
    await expect(rows.nth(f)).toHaveClass(/selected/);
    await expect(panel.locator(`svg [data-entity][stroke="#d6336c"]`)).toHaveCount(1);
  }
  // A click outside the relief goes to the scene and leaves the relief selection alone; Esc clears it.
  const box = (await page.locator('canvas.viewport-canvas').boundingBox())!;
  await page.mouse.click(box.x + 8, box.y + box.height - 8);
  await expect(panel).toContainText('1 selected');
  await panel.getByRole('tree').getByRole('button').first().focus();
  await page.keyboard.press('Escape');
  await expect(panel).toContainText('0 selected');
  await panel.getByLabel(/Show the preview solid in the 3D viewport/).uncheck();
  await expect.poll(() => page.evaluate(() => !!(window as unknown as { __charmStudio: { viewport: V } }).__charmStudio.viewport.relief)).toBe(false);
});

test('height and fondant maps, and a fondant guide with kernel capacities', async ({ page }) => {
  await upload(page, 'separate');
  // Blue discs become transfer cavities at conversion; the red block stays the primary relief.
  const roles = page.getByLabel(/^Role of #/);
  for (let i = 0; i < 2; i++) {
    const hex = (await roles.nth(i).getAttribute('aria-label'))!.slice('Role of #'.length);
    await roles.nth(i).selectOption(parseInt(hex.slice(4, 6), 16) > parseInt(hex.slice(0, 2), 16) ? 'transfer' : 'primary');
  }
  await page.getByTestId('relief-convert').click();
  const panel = page.getByTestId('relief-panel');
  await expect(panel).toContainText('Relief solid valid', { timeout: 60_000 });
  const legend = panel.getByRole('list', { name: 'Legend' });

  await panel.getByRole('radio', { name: 'Height' }).check();
  await expect(panel.getByRole('img', { name: /relief heights/ })).toBeVisible();
  await expect(legend).toContainText('2 mm');
  await expect(legend).toContainText('4 mm');

  await panel.getByRole('radio', { name: 'Fondant' }).check();
  await expect(panel.getByRole('img', { name: /Fondant Transfer Map/ })).toBeVisible();
  await expect(legend).toContainText(/#[0-9a-f]{6} · 2 cavities/);
  await expect(legend).toContainText('Impression line, no fondant');
  const a11y = await new AxeBuilder({ page }).include('[data-testid="relief-panel"]').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(a11y.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);

  const [download] = await Promise.all([page.waitForEvent('download'), panel.getByRole('button', { name: 'Save fondant guide' }).click()]);
  expect(download.suggestedFilename()).toMatch(/fondant-guide\.html$/);
  const { readFile } = await import('node:fs/promises');
  const html = await readFile((await download.path())!, 'utf8');
  expect(html).toContain('fondant filling guide');
  expect(html).toMatch(/<td>2<\/td><td>[\d.]+ mm²<\/td><td>[\d.]+ mm³<\/td>/); // both discs, kernel capacity
  expect(html).not.toContain('not computed');
  expect(html).toContain('nominal travel');
  expect(html).toContain('None of these steps or settings has been physically tested');
});
