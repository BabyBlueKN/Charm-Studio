/** W-14: the properties show what fits the thing that is chosen: words, a piece or a line of the picture, a side of a part, or several parts. */
import { openIn } from './openIn';
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from './axe';
import { openCard } from './open';
import { toEdit } from './places';

/* eslint-disable @typescript-eslint/no-explicit-any -- the page's own test handle */
const cs = <T = any>(page: Page, f: (cs: any, a: any) => unknown, a?: unknown) => page.evaluate(`(${f.toString()})(window.__charmStudio, ${JSON.stringify(a ?? null)})`) as Promise<T>;
const idle = (page: Page) => cs(page, (c) => c.kernel.whenIdle());
const nodes = (page: Page) => cs<any[]>(page, (c) => Object.values(c.docStore.project.nodes));
const undoSteps = (page: Page) => cs<number>(page, (c) => c.docStore.undoStack.length);
const type = async (page: Page, id: string, v: string) => { await page.getByTestId(id).click(); await page.waitForTimeout(100); await page.getByTestId(id).fill(v); await page.getByTestId(id).press('Enter'); };

/** Contrast, names and roles of the panel, and nothing cut off sideways. */
async function panelIsSound(page: Page, where: string) {
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).include('.props-window').analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`), where).toEqual([]);
  const wide = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.props-window .inspector')].flatMap((el) => {
    const edge = el.getBoundingClientRect().right + 0.5;
    return [...el.querySelectorAll('*')].filter((c) => c.checkVisibility() && c.getBoundingClientRect().right > edge).map((c) => c.outerHTML.slice(0, 80));
  }));
  expect(wide, where).toEqual([]);
}

async function start(page: Page, theme = 'light', size = { width: 1440, height: 900 }, stepsOpen = false) {
  await page.setViewportSize(size);
  await page.addInitScript((w) => { if (!localStorage.getItem('charm-studio:workspace')) localStorage.setItem('charm-studio:workspace', JSON.stringify(w)); }, { theme, stepsOpen });
  await page.goto('/');
  await page.waitForFunction(() => !!(window as any).__charmStudio?.kernel);
  await idle(page);
}

async function clickAt(page: Page, p: number[]) {
  const b = (await page.getByTestId('viewport').boundingBox())!;
  const [x, y] = await cs<number[]>(page, (c, q) => c.viewport.screenPoint(q), p);
  await page.mouse.click(b.x + x!, b.y + y!);
}

async function addText(page: Page, as?: 'text') {
  await page.getByTestId('new-menu').click();
  await page.getByTestId('add-text').click();
  await page.getByTestId('font-baloo-2').click();
  await page.getByTestId('text-content').fill('Mia');
  // 3D letters are all the 3D Editor makes of text, unless the design has a stamp or the cookie cutter steps are on.
  await expect(page.getByTestId('text-create')).toHaveCount(as ? 0 : 1);
  await expect(page.getByTestId('text-apply')).toBeEnabled({ timeout: 60_000 });
  await page.getByTestId('text-apply').click();
  await expect(page.getByTestId('words-content')).toHaveValue('Mia');
  await idle(page);
}

for (const as of ['stamp', 'text'] as const) {
  test(`words of a ${as === 'stamp' ? 'stamp' : '3D text'}: changed in the panel, one undo step each, in both ways of working`, async ({ page }) => {
    test.setTimeout(180_000);
    await start(page, 'light', undefined, as === 'stamp');
    await addText(page, as === 'text' ? 'text' : undefined);
    const spec = async () => { const n = (await nodes(page)).find((x) => x.kind === as); return as === 'text' ? n.text : n.artwork.text; };
    const outline = async () => { const n = (await nodes(page)).find((x) => x.kind === as); return JSON.stringify(as === 'text' ? n.regions : n.artwork.detail); };
    const steps = await undoSteps(page), drawn = await outline();
    await page.getByTestId('words-content').click();
    await page.getByTestId('words-content').press('End');
    await page.keyboard.type(' Lou', { delay: 30 });
    await expect.poll(async () => (await spec()).content, { timeout: 30_000 }).toBe('Mia Lou');
    // The pause between two bits of typing is not a second undo step.
    await page.keyboard.type('ise');
    await expect.poll(async () => (await spec()).content, { timeout: 30_000 }).toBe('Mia Louise');
    expect(await undoSteps(page)).toBe(steps + 1);
    expect(await outline()).not.toBe(drawn);
    await type(page, 'words-size', '12');
    await expect.poll(async () => (await spec()).capHeightMm).toBe(12);
    await type(page, 'words-spacing', '1.5');
    await expect.poll(async () => (await spec()).letterSpacingMm).toBe(1.5);
    const font = page.getByTestId('words-font');
    const other = (await font.locator('option').evaluateAll((o) => o.map((x) => (x as HTMLOptionElement).value))).find((v) => v.startsWith('dancing') || v.startsWith('pacifico') || v === 'but-lua')!;
    await font.selectOption(other);
    await expect.poll(async () => (await spec()).fontId).toBe(other);
    await cs(page, (c) => c.actions.undo());
    await expect(font).toHaveValue('baloo-2');
    // No letters: it says so, and the design keeps its words.
    await page.getByTestId('words-content').fill('');
    await expect(page.getByTestId('words-error')).toBeVisible({ timeout: 30_000 });
    expect((await spec()).content).toBe('Mia Louise');
    await page.getByTestId('words-content').press('Escape');
    await expect(page.getByTestId('words-content')).toHaveValue('Mia Louise');
    await expect(page.getByTestId('words-error')).toHaveCount(0);
    await panelIsSound(page, 'words, 3D Editor');
    await openIn(page, 'cookie');
    await expect(page.getByTestId('words-content')).toHaveValue('Mia Louise');
    await expect(page.getByTestId('words-content')).toHaveCount(1);
    await panelIsSound(page, 'words, Cookie Cutter');
  });
}

test('words typed just before another part is chosen still count', async ({ page }) => {
  await start(page);
  await addText(page, 'text');
  await page.getByTestId('words-content').fill('Tom');
  await cs(page, (c) => c.actions.setSelection([]));
  await expect.poll(async () => (await nodes(page)).find((n) => n.kind === 'text').text.content, { timeout: 30_000 }).toBe('Tom');
});

/** A ring thin enough to be a drawn line, and a dot. */
async function pictureSet(page: Page) {
  await cs(page, async (c) => {
    const circle = (cx: number, cy: number, r: number, n = 72, cw = false) => Array.from({ length: n }, (_, i) => { const a = ((cw ? -1 : 1) * 2 * Math.PI * i) / n; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });
    const { stampId } = c.commands.addCookieSet(c.docStore, { name: 'Probe', mode: 'deboss', cutter: true, handle: false, artwork: { detail: [{ outer: circle(-12, 10, 6), holes: [circle(-12, 10, 5, 72, true)] }, { outer: circle(10, -4, 5, 48), holes: [] }], silhouette: [{ outer: circle(0, 0, 30, 96), holes: [] }], source: null } });
    c.actions.setSelection([stampId]);
    await c.kernel.whenIdle();
    c.actions.fitAll();
  });
  await page.getByTestId('view-split').click();
  await page.getByTestId('artwork-make-pieces').click();
}

test('a line and a shape of the picture: place, size, line width, mirror, and nothing of the stamp in the way', async ({ page }) => {
  test.setTimeout(180_000);
  await start(page);
  await pictureSet(page);
  const design = async () => (await nodes(page)).find((n) => n.kind === 'stamp').artwork.design;
  await page.locator('[data-testid^="artwork-piece-"]').nth(1).click();
  await expect(page.getByTestId('piece-panel')).toBeVisible();
  // The settings of the whole stamp are one step back, and no setting is there twice.
  await expect(page.getByTestId('set-card')).toHaveCount(0);
  await expect(page.locator('.props-window').getByTestId('piece-height')).toHaveCount(1);
  await expect(page.getByTestId('artwork-height')).toHaveCount(0);
  await type(page, 'piece-x', '8');
  await expect(page.getByTestId('piece-x')).toHaveValue('8');
  // A filled dot is no line: it has no thickness until it is made hollow.
  await expect(page.locator('.props-window').getByTestId('piece-inside-hollow')).toBeEnabled({ timeout: 30_000 });
  await expect(page.getByTestId('piece-line-width')).toHaveCount(0);
  await panelIsSound(page, 'shape, 3D Editor');
  await page.getByTestId('piece-back').click();
  await expect(page.getByTestId('set-card')).toBeVisible();
  // The ring becomes a line with a width of its own.
  const v = (await page.getByTestId('artwork-canvas').getAttribute('data-view'))!.split(' ').map(Number);
  const b = (await page.getByTestId('artwork-canvas').boundingBox())!;
  await page.mouse.click(b.x + b.width / 2 + (-12 + 5.5 - v[0]!) * v[2]!, b.y + b.height / 2 - (10 - v[1]!) * v[2]!);
  await page.getByTestId('design-make-lines').click();
  await expect(page.getByTestId('piece-line-width')).toBeEnabled({ timeout: 30_000 });
  await type(page, 'piece-line-width', '1.4');
  await expect.poll(async () => (await design()).entities.find((e: any) => e.kind === 'stroke').widthMm).toBeCloseTo(1.4, 6);
  await panelIsSound(page, 'line, 3D Editor');
  await openIn(page, 'cookie');
  await page.getByTestId('view-split').click().catch(() => undefined);
  await cs(page, (c) => c.actions.setSelection([(Object.values(c.docStore.project.nodes) as any[]).find((n) => n.kind === 'stamp').id]));
  const dot = page.locator('[data-testid^="artwork-piece-"]').nth(1);
  await dot.click();
  await expect(page.getByTestId('piece-panel')).toBeVisible();
  await openCard(page, 'piece-place', 'piece-turn');
  await type(page, 'piece-y', '3');
  await expect(page.getByTestId('piece-y')).toHaveValue('3');
  const steps = await undoSteps(page), at = JSON.stringify((await design()).entities);
  await page.getByTestId('piece-mirror-h').click();
  expect(await undoSteps(page)).toBe(steps + 1);
  expect(JSON.stringify((await design()).entities)).not.toBe(at);
  await expect(page.getByTestId('piece-y')).toHaveValue('3');
  await panelIsSound(page, 'shape, Cookie Cutter');
});

test('a side of a part: a second click chooses it, and its buttons work from there', async ({ page }) => {
  test.setTimeout(180_000);
  await start(page);
  await cs(page, async (c) => { await c.actions.addPrimitive('box'); await c.kernel.whenIdle(); c.actions.fitAll(); c.actions.setSelection([]); });
  const box = () => cs<any>(page, (c) => Object.values(c.docStore.project.nodes)[0]);
  const b = await cs<any>(page, (c) => [...c.useApp.getState().results.values()][0].bounds);
  const top = [b.max[0] - 3, b.min[1] + 3, b.max[2]], front = [b.min[0] + 3, b.min[1], b.min[2] + 4];
  const panel = page.getByTestId('face-panel'), name = page.getByTestId('face-name');
  const twice = async (p: number[]) => { await clickAt(page, p); await page.waitForTimeout(500); if (!(await panel.isVisible())) await clickAt(page, p); await expect(panel).toBeVisible(); };

  await clickAt(page, top);
  await expect(page.getByTestId('part-name')).toBeVisible();
  await expect(panel).toHaveCount(0);
  await page.waitForTimeout(500);
  const steps = await undoSteps(page);
  await clickAt(page, top);
  await expect(name).toHaveText('Top');
  await expect(page.getByTestId('face-size')).toHaveText(/20 × 20/);
  await panelIsSound(page, 'a side');
  // Escape goes back to the part, and again to nothing. Choosing a side changes nothing in the design.
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(page.getByTestId('part-name')).toBeVisible();
  expect(await undoSteps(page)).toBe(steps);

  // A side wall: rounding works from the ends only, and the button says so and does nothing.
  await twice(front);
  await expect(name).toHaveText('Front');
  await expect(page.getByTestId('face-round')).toHaveAttribute('aria-disabled', 'true');
  await page.getByTestId('face-round').click({ force: true });
  expect(await undoSteps(page)).toBe(steps);
  await page.getByTestId('face-plate').click();
  await expect.poll(async () => (await box()).transform.rotation.some((r: number) => Math.abs(r) > 1)).toBe(true);
  await expect(panel).toHaveCount(0);
  await idle(page);
  expect((await cs<any>(page, (c) => [...c.useApp.getState().results.values()][0].bounds)).min[2]).toBeCloseTo(0, 6);
  await cs(page, (c) => c.actions.undo());
  await idle(page);

  await twice(top);
  await page.getByTestId('face-round').click();
  await expect.poll(async () => (await box()).features?.[0]).toMatchObject({ kind: 'fillet', edges: 'top' });
  await cs(page, (c) => c.actions.undo());
  await idle(page);
  await twice(top);
  await page.getByTestId('face-hollow').click();
  await expect.poll(async () => (await box()).features?.[0]).toMatchObject({ kind: 'shell', open: 'top' });
  await cs(page, (c) => c.actions.undo());
  await idle(page);
  await twice(top);
  await page.getByTestId('face-measure').click();
  expect(await cs(page, (c) => [c.useApp.getState().tool, !!c.useApp.getState().measure.a, c.useApp.getState().measure.b])).toEqual(['measure', true, null]);
  await page.keyboard.press('Escape');
  await twice(top);
  await page.getByTestId('face-sketch').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect((await cs<any>(page, (c) => c.docStore.project.settings.workplane)).origin[2]).toBeCloseTo(b.max[2], 6);
});

test('a curved side says what it is; the Cookie Cutter keeps the part; several parts show only what they share', async ({ page }) => {
  await start(page, 'dark', { width: 1024, height: 768 });
  await cs(page, async (c) => { await c.actions.addPrimitive('cylinder'); await c.kernel.whenIdle(); c.actions.fitAll(); });
  const b = await cs<any>(page, (c) => [...c.useApp.getState().results.values()][0].bounds);
  const wall = [(b.min[0] + b.max[0]) / 2, b.min[1], b.min[2] + (b.max[2] - b.min[2]) * 0.2];
  await clickAt(page, wall);
  await expect(page.getByTestId('face-name')).toHaveText('Curved side');
  await expect(page.getByTestId('face-sketch')).toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByTestId('face-measure')).not.toHaveAttribute('aria-disabled', 'true');
  await panelIsSound(page, 'a curved side, dark, 1024');
  await page.getByTestId('tab-cookie').click();
  await expect(page.getByTestId('face-panel')).toHaveCount(0);
  await toEdit(page);
  await cs(page, async (c) => { await c.actions.addPrimitive('box'); c.actions.selectAll(); });
  const props = page.locator('.props-window');
  await expect(props.getByRole('button', { name: 'Hole', exact: true })).toBeVisible();
  await pictureSet(page);
  await cs(page, (c) => c.actions.selectAll());
  await expect(props.getByRole('button', { name: 'Join', exact: true })).toBeVisible();
  await expect(props.getByRole('button', { name: 'Hole', exact: true })).toHaveCount(0);
});
