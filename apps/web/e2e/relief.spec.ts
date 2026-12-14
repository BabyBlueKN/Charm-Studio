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

  // Clean outlines is a proposal: nothing changes until Apply; the review screen meets WCAG 2.1 A/AA too.
  const unchanged = await relief(page);
  await panel.getByRole('tree').locator('[data-entity]').first().click();
  await panel.getByRole('button', { name: 'Clean outlines…' }).click();
  const review = panel.getByTestId('clean-proposal').or(page.getByText('Nothing to clean in the selected features.'));
  await expect(review.first()).toBeVisible({ timeout: 60_000 });
  if (await panel.getByTestId('clean-proposal').count()) {
    await expect(panel.getByTestId('clean-verdict')).toBeVisible({ timeout: 60_000 });
    const cleanA11y = await new AxeBuilder({ page }).include('[data-testid="clean-proposal"]').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(cleanA11y.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
    await panel.getByRole('button', { name: 'Discard' }).click();
  }
  expect(await relief(page)).toEqual(unchanged);
  // The panel with a draft, selection, contact table and the open text composer meets WCAG 2.1 A/AA (axe rules).
  await panel.getByTestId('compose').locator('summary').click();
  await panel.getByLabel('Text to add').fill('Chúc mừng');
  await expect(panel.getByTestId('compose-warnings')).toBeVisible({ timeout: 60_000 });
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

test('corrects perspective from four dragged corners before segmentation', async ({ page }) => {
  // A red card with a blue square in its middle third, photographed at an angle: a true projective
  // warp of the unit square onto the card's quadrilateral (Heckbert's square-to-quad mapping).
  const card: [number, number][] = [[70, 40], [330, 70], [300, 260], [40, 230]];
  await page.evaluate(async (q) => {
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q as [number, number][];
    const dx1 = x1! - x2!, dx2 = x3! - x2!, dx3 = x0! - x1! + x2! - x3!, dy1 = y1! - y2!, dy2 = y3! - y2!, dy3 = y0! - y1! + y2! - y3!;
    const den = dx1 * dy2 - dx2 * dy1, g = (dx3 * dy2 - dx2 * dy3) / den, h = (dx1 * dy3 - dx3 * dy1) / den;
    const a = x1! - x0! + g * x1!, b = x3! - x0! + h * x3!, d = y1! - y0! + g * y1!, e = y3! - y0! + h * y3!;
    const map = (u: number, v: number): [number, number] => { const w = g * u + h * v + 1; return [(a * u + b * v + x0!) / w, (d * u + e * v + y0!) / w]; };
    const c = new OffscreenCanvas(380, 300), ctx = c.getContext('2d')!;
    const poly = (pts: [number, number][], fill: string) => { ctx.fillStyle = fill; ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.fill(); };
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, 380, 300);
    poly([map(0, 0), map(1, 0), map(1, 1), map(0, 1)], '#c83232');
    poly([map(1 / 3, 1 / 3), map(2 / 3, 1 / 3), map(2 / 3, 2 / 3), map(1 / 3, 2 / 3)], '#2846c8');
    const blob = await c.convertToBlob({ type: 'image/png' });
    const input = document.querySelector<HTMLInputElement>('[data-testid="relief-file"]')!;
    const dt = new DataTransfer();
    dt.items.add(new File([blob], 'angled.png', { type: 'image/png' }));
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, card);
  const panel = page.getByTestId('relief-panel');
  await expect(page.getByLabel(/^Role of #/).first()).toBeVisible({ timeout: 60_000 });
  await panel.getByRole('button', { name: 'Correct perspective…' }).click();
  const svg = panel.getByRole('group', { name: 'Perspective corners' });
  await expect(svg).toBeVisible();
  await svg.scrollIntoViewIfNeeded();
  for (let i = 0; i < 4; i++) {
    const box = (await svg.boundingBox())!;
    const h = (await panel.locator(`circle[data-corner="${i}"]`).boundingBox())!;
    await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + (card[i]![0] * box.width) / 380, box.y + (card[i]![1] * box.height) / 300, { steps: 4 });
    await page.mouse.up();
    const handle = panel.locator(`circle[data-corner="${i}"]`);
    for (const [axis, target] of [['cx',card[i]![0]], ['cy',card[i]![1]]] as const) {
      await expect.poll(async () => Math.abs(Number(await handle.getAttribute(axis)) - target)).toBeLessThan(2);
    }
  }
  // Keyboard fine-tuning works too: nudge the top-left handle and back.
  const tl = panel.locator('circle[data-corner="0"]');
  const label = await tl.getAttribute('aria-label');
  await tl.focus();
  await page.keyboard.press('ArrowRight');
  await expect(tl).not.toHaveAttribute('aria-label', label!);
  await page.keyboard.press('ArrowLeft');
  await expect(tl).toHaveAttribute('aria-label', label!);
  await panel.getByRole('button', { name: 'Apply correction' }).click();
  await expect(panel.getByTestId('perspective-applied')).toBeVisible();
  await expect(panel.getByRole('status')).toHaveCount(0, { timeout: 60_000 });
  // In the corrected picture the blue square is centred and square: the middle third both ways.
  const blue = await page.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>('canvas[aria-label="Colour regions"]')!;
    const { data, width, height } = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
    let x0 = width, x1 = 0, y0 = height, y1 = 0;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (data[i + 3]! > 0 && data[i + 2]! > 150 && data[i]! < 100) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    }
    return { l: x0 / width, r: (x1 + 1) / width, t: y0 / height, b: (y1 + 1) / height };
  });
  for (const [v, want] of [[blue.l, 1 / 3], [blue.r, 2 / 3], [blue.t, 1 / 3], [blue.b, 2 / 3]] as const) expect(Math.abs(v - want)).toBeLessThan(0.03);
  // Rotating removes the correction (its corners belong to the old orientation).
  await panel.getByRole('button', { name: 'Rotate 90°' }).click();
  await expect(panel.getByTestId('perspective-applied')).toHaveCount(0);
  const a11y = await new AxeBuilder({ page }).include('[data-testid="relief-panel"]').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(a11y.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
});

test('inspect & repair proposes fixes and applies only confirmed ones as one undoable edit', async ({ page }) => {
  const panel = page.getByTestId('relief-panel');
  await upload(page, 'frame');
  // The red frame (with its counter) as a fill cavity: a hollow rim needs one solid outline.
  await page.getByLabel(/^Role of #/).nth(0).selectOption('transfer');
  await page.getByTestId('relief-convert').click();
  await expect.poll(async () => (await relief(page))?.entities.length).toBe(3);
  const before = (await relief(page))!;
  const box = panel.getByTestId('inspect-repair');
  await box.locator('summary').click();
  await box.getByRole('button', { name: 'Inspect design' }).click();
  const fill = box.locator('li[data-kind="hollowHoles"]');
  await expect(fill).toHaveCount(1);
  await expect(fill).toContainText(/hollow cavity with 1 inner outline .* erases the inner artwork/);
  // Destructive: unchecked; once checked, Apply waits for the explicit confirmation.
  const apply = box.getByRole('button', { name: /^Apply \d+ repairs?$/ });
  await expect(apply).toBeDisabled();
  await fill.getByRole('checkbox').first().check();
  await expect(apply).toBeDisabled();
  await fill.getByLabel('I accept erasing the inner artwork').check();
  await expect(apply).toBeEnabled();
  const a11y = await new AxeBuilder({ page }).include('[data-testid="inspect-repair"]').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(a11y.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
  // Select highlights the finding's feature without changing anything.
  await fill.getByRole('button', { name: 'Select' }).click();
  await expect(panel).toContainText('1 selected');
  await apply.click();
  await expect(page.getByText(/Applied 1 repair: 0 features excluded, 1 cavity filled/)).toBeVisible();
  const after = (await relief(page))!;
  expect(after.entities.filter((e) => before.treatments.find((t) => t.id === e.treatmentId)?.mode === 'hollow').length).toBe(1);
  // The list belongs to the inspected revision: the edit discarded it.
  await expect(fill).toHaveCount(0);
  await page.evaluate(() => (window as unknown as W).__charmStudio.docStore.undo());
  await expect.poll(() => relief(page)).toEqual(before);
  // With the geometry check of this draft available, a re-inspection finds nothing new to fill.
  await expect(panel).toContainText(/Relief solid valid|A hollow rim requires one solid outline/, { timeout: 60_000 });
  await box.getByRole('button', { name: 'Inspect design' }).click();
  await expect(box.locator('li[data-kind="hollowHoles"]')).toHaveCount(1);
});
