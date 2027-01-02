/**
 * The splitting tools that take the whole window (CX-56): Click a part, Draw around it and Straight cut, by real clicks on a made-up figure.
 * SHOTS=<folder> saves a picture of every step. FONT=<name> runs it all in that font.
 */
import AxeBuilder from './axe';
import { expect, test, type Page } from '@playwright/test';
import { look, openToy, spot } from './toy';
import { reloadForLibrary, toSplit } from './places';
import { side } from './side';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 } });
test.setTimeout(240_000);
const errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  if (process.env.FONT) await page.addInitScript((f) => { const s = document.createElement('style'); s.textContent = `* { font-family: ${f} !important; }`; document.addEventListener('DOMContentLoaded', () => document.head.append(s)); }, process.env.FONT);
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });
const id = (page: Page, name: string) => page.getByTestId(name);
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) { await page.waitForTimeout(900); await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); } };
interface Hook { held(): unknown; dots(): { points: number[][]; closed: boolean; back: boolean } | null; dotsShown(): { dots: ([number, number] | null)[]; line: ([number, number] | null)[] } | null; seeing(): { model: number; focus: { shapes: string[] } | null } }
const hook = <T>(page: Page, what: keyof Hook) => page.evaluate((w) => (window as unknown as { __charmStudio: { splitter: Record<string, () => unknown> } }).__charmStudio.splitter[w]!(), what) as Promise<T>;
const cursor = (page: Page) => page.evaluate(() => document.querySelector<HTMLElement>('.parts-canvas')!.style.cursor);
/** The first dot over which the pointer has this look: 'grab' for one in front, 'pointer' for one on the far side. */
async function dotWith(page: Page, look: string): Promise<{ index: number; at: [number, number] }> {
  const box = (await page.getByTestId('parts-view').boundingBox())!, { dots } = (await hook<ReturnType<Hook['dotsShown']>>(page, 'dotsShown'))!;
  for (const [index, at] of dots.entries()) {
    if (!at) continue;
    await page.mouse.move(box.x + at[0], box.y + at[1]);
    await page.waitForTimeout(120);
    if ((await cursor(page)) === look) return { index, at };
  }
  throw new Error(`No dot with the look ${look}`);
}
const shapes = async (page: Page): Promise<string[]> => ((await hook<ReturnType<Hook['seeing']>>(page, 'seeing')).focus?.shapes ?? []).map((s) => s.split(' ')[0]!).sort();
const ARM = [0.7, 0.45] as const;
async function click(page: Page, [x, y]: readonly [number, number], shift = false) {
  const at = await spot(page, x, y);
  if (shift) await page.keyboard.down('Shift');
  await page.mouse.click(at.x, at.y);
  if (shift) await page.keyboard.up('Shift');
}
/** The parts there are: their list is out of sight while a tool is open. */
const parts = async (page: Page) => (await hook<{ parts: number } | null>(page, 'held'))?.parts;
async function checked(page: Page) {
  await expect(id(page, 'tool-join')).toBeVisible();
  await expect(id(page, 'tool-working')).toHaveCount(0);
  await expect(id(page, 'tool-go')).toBeEnabled();
}
/** Nothing scrolls sideways, nothing is cut off, and axe finds nothing. */
async function sound(page: Page, scrolls = false) {
  // Not the turned sides of the cube, of which some are always narrow: the six views do the same at full size (WCAG 2.5.8, equivalent).
  const { violations } = await new AxeBuilder({ page }).exclude('.view-cube').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  const wrong = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.tool-top button, .tool-panel button, .tool-panel select, .tool-panel input, .six-views button, .tool-rail-3d button')].filter((e) => e.checkVisibility()).flatMap((e) => {
    const b = e.getBoundingClientRect(), small = Math.min(b.width, b.height) < 24, cut = (e.tagName === 'BUTTON' || (e as HTMLInputElement).type === 'text') && e.scrollWidth > e.clientWidth + 1;
    return small || cut || b.right > innerWidth + 1 ? [`${e.dataset['testid'] ?? e.textContent}: ${Math.round(b.width)} x ${Math.round(b.height)}${cut ? ' cut off' : ''}`] : [];
  }));
  expect(wrong).toEqual([]);
  if (!scrolls) expect(await page.evaluate(() => { const b = document.querySelector('.tool-body')!; return b.scrollHeight - b.clientHeight; }), 'the panel scrolls').toBeLessThanOrEqual(1);
}

test('an arm by clicks: lit up, chosen, checked with its connector, corrected, cut, named and taken back', async ({ page }) => {
  await openToy(page);
  await id(page, 'tool-click').hover();
  await shot(page, 'A-open');
  await id(page, 'tool-click').click();
  // The whole window, and nothing behind it can be reached.
  expect((await page.locator('.model-split').boundingBox())!).toMatchObject({ x: 0, y: 0, width: 1440, height: 900 });
  await expect(page.locator('.toolbar')).toHaveAttribute('inert', '');
  await look(page, 'front');
  const arm = await spot(page, ...ARM);
  await page.mouse.move(arm.x - 3, arm.y);
  await page.mouse.move(arm.x, arm.y);
  // It lights up by itself once the model is looked over, without another move.
  await expect.poll(() => page.evaluate(() => !!(window as unknown as { __charmStudio: { cutTool: { getState(): { hover: unknown } } } }).__charmStudio.cutTool.getState().hover), { timeout: 30_000 }).toBe(true);
  await shot(page, 'B-under-the-pointer');
  await click(page, ARM);
  await expect(id(page, 'tool-chosen')).toHaveText('Left arm is chosen.');
  await shot(page, 'C-chosen');
  // Another click adds, one with Shift leaves out, and each can be taken away again.
  await click(page, [0.3, 0.45]);
  await expect(id(page, 'tool-chosen')).toContainText('2 places');
  await page.keyboard.press('Control+z');
  await expect(id(page, 'tool-chosen')).toHaveText('Left arm is chosen.');
  await page.keyboard.press('Control+y');
  await expect(id(page, 'tool-chosen')).toContainText('2 places');
  await id(page, 'tool-point-1').click();
  await expect(id(page, 'tool-chosen')).toHaveText('Left arm is chosen.');
  // The body itself cannot come off: it says so, and the arm stays chosen.
  await click(page, [0.5, 0.56]);
  await expect(id(page, 'tool-problem')).toContainText('the body itself');
  await expect(id(page, 'tool-points').locator('li')).toHaveCount(1);
  await expect(id(page, 'tool-go')).toBeEnabled();
  await expect(id(page, 'tool-chosen')).toHaveText('Left arm is chosen.');

  await page.keyboard.press('Enter');
  await checked(page);
  expect(await shapes(page)).toEqual(['face', 'plug']);
  await expect(id(page, 'tool-join-taper')).toHaveAttribute('aria-checked', 'true');
  await shot(page, 'D-check');
  // Nothing is cut yet.
  expect(await parts(page)).toBe(1);
  // A dot is dragged: the line and the cut go along, and Undo puts it back.
  const before = (await hook<ReturnType<Hook['dots']>>(page, 'dots'))!, box = (await id(page, 'parts-view').boundingBox())!;
  await dotWith(page, 'grab');
  // One on the far side is not dragged from here, where it would jump to the skin before it: a click on it turns the model.
  const far = await dotWith(page, 'pointer');
  await page.mouse.click(box.x + far.at[0], box.y + far.at[1]);
  // The model turns for a moment, longer on a slow computer: the dot is where it stays for half a second.
  let turned: [number, number] = [NaN, NaN];
  await expect.poll(async () => {
    const was = turned, now = (await hook<ReturnType<Hook['dotsShown']>>(page, 'dotsShown'))!.dots[far.index];
    turned = now ?? [NaN, NaN];
    return Math.hypot(turned[0] - was[0], turned[1] - was[1]) < 0.5;
  }, { intervals: [500] }).toBe(true);
  await page.mouse.move(box.x + turned[0], box.y + turned[1]);
  await expect.poll(() => cursor(page)).toBe('grab');
  expect((await hook<ReturnType<Hook['dots']>>(page, 'dots'))!.points).toEqual(before.points);
  await page.mouse.down();
  await page.mouse.move(box.x + turned[0] + 14, box.y + turned[1] - 2, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => (await hook<ReturnType<Hook['dots']>>(page, 'dots'))!.back).toBe(true);
  await checked(page);
  await shot(page, 'E-dot-moved');
  // Another connector, then back through both kinds of steps in their order.
  await id(page, 'tool-join-none').click();
  await expect.poll(() => shapes(page)).toEqual(['face']);
  await id(page, 'tool-undo').click();
  await expect(id(page, 'tool-join-taper')).toHaveAttribute('aria-checked', 'true');
  await id(page, 'tool-undo').click();
  await expect.poll(async () => (await hook<ReturnType<Hook['dots']>>(page, 'dots'))!.points).toEqual(before.points);
  await checked(page);
  // A slider.
  await id(page, 'tool-plug-deepMm-slider').focus();
  await page.keyboard.press('ArrowRight');
  await expect(id(page, 'tool-plug-deepMm')).toHaveValue('2.5');
  await id(page, 'tool-plug-deepMm-reset').click();
  await expect(id(page, 'tool-plug-deepMm')).toHaveValue('2');
  await id(page, 'tool-side-body').click();
  await checked(page);
  await expect.poll(() => shapes(page)).toEqual(['face', 'plug']);
  // The cut that is shown is tried by itself: nothing is in its way, and Cut takes what was made.
  await expect(id(page, 'tool-go')).toHaveAttribute('data-tried', 'yes', { timeout: 30_000 });
  await expect(id(page, 'tool-problem')).toHaveCount(0);

  // The view keeps the keyboard, so Enter goes on.
  await id(page, 'tool-go').click();
  await expect(id(page, 'tool-name')).toHaveValue('Left arm');
  await expect(id(page, 'tool-name')).toBeFocused();
  expect(await parts(page)).toBe(2);
  await shot(page, 'F-done');
  // Undo is back in the check, as it was; Redo makes the cut again.
  await id(page, 'tool-undo').click();
  await checked(page);
  expect(await parts(page)).toBe(1);
  await expect(id(page, 'tool-side-body')).toHaveAttribute('aria-checked', 'true');
  await id(page, 'tool-redo').click();
  await expect(id(page, 'tool-name')).toHaveValue('Left arm');
  expect(await parts(page)).toBe(2);

  // On with the next one: an eye.
  await id(page, 'tool-go').click();
  await expect(id(page, 'tool-chosen')).toContainText('Nothing');
  await id(page, 'tool-named').selectOption({ label: 'Left eye' });
  await expect(id(page, 'tool-chosen')).toHaveText('Left eye is chosen.');
  await id(page, 'tool-go').click();
  await checked(page);
  // Too small for a peg, but a taper from its edge has room, a little less deep where it must be.
  await expect(id(page, 'tool-join-taper')).toHaveAttribute('aria-checked', 'true');
  await expect(id(page, 'tool-go')).toHaveAttribute('data-tried', 'yes', { timeout: 60_000 });
  await shot(page, 'G-eye');
  await id(page, 'tool-go').click();
  await expect(id(page, 'tool-name')).toHaveValue('Left eye');
  await id(page, 'tool-finish').click();
  await expect(id(page, 'tool-panel')).toHaveCount(0);
  await expect(page.locator('.toolbar')).not.toHaveAttribute('inert', '');
  await expect(id(page, 'tool-click')).toBeFocused();
  await expect(id(page, 'model-part')).toHaveCount(3);
  await shot(page, 'H-finished');
  // It is kept: opened again, the same parts with their names.
  const names = await id(page, 'model-part').allInnerTexts();
  await page.waitForTimeout(1500);
  await reloadForLibrary(page);
  await toSplit(page);
  await page.locator('.kept-model button').first().click();
  await expect(id(page, 'model-part')).toHaveCount(3, { timeout: 60_000 });
  await expect(id(page, 'model-busy')).toHaveCount(0);
  expect(await id(page, 'model-part').allInnerTexts()).toEqual(names);
});

test('around an arm by dots: the first dot closes it, Escape goes back step by step', async ({ page }) => {
  await openToy(page);
  await id(page, 'tool-draw').click();
  await look(page, 'front');
  await expect(id(page, 'tool-go')).toBeDisabled();
  await click(page, [0.64, 0.46]);
  await click(page, [0.64, 0.508]);
  await expect(id(page, 'tool-dots')).toContainText('2 dots');
  await look(page, 'back');
  await click(page, [0.356, 0.485]);
  await click(page, [0.356, 0.442]);
  await look(page, 'front');
  await expect(id(page, 'tool-dots')).toHaveText('4 dots');
  await expect(id(page, 'tool-says')).toContainText('first dot');
  await shot(page, 'I-dots');
  const box = (await id(page, 'parts-view').boundingBox())!, first = (await hook<ReturnType<Hook['dotsShown']>>(page, 'dotsShown'))!.dots[0]!;
  await page.mouse.move(box.x + first[0] + 1, box.y + first[1]);
  await page.waitForTimeout(200);
  await shot(page, 'J-first-dot');
  await page.mouse.click(box.x + first[0] + 1, box.y + first[1]);
  await checked(page);
  await shot(page, 'K-check-drawn');
  await sound(page);
  // Back to the dots, then out: it asks, as four dots would be lost.
  await page.keyboard.press('Escape');
  await expect(id(page, 'tool-dots')).toHaveText('4 dots');
  await page.keyboard.press('Escape');
  await expect(id(page, 'tool-asks')).toBeVisible();
  // In the middle of the window, over everything (owner, 2026-12-28), and staying is what Enter does.
  const asks = (await id(page, 'tool-asks').boundingBox())!, size = page.viewportSize()!;
  expect(Math.abs(asks.x + asks.width / 2 - size.width / 2)).toBeLessThan(20);
  expect(Math.abs(asks.y + asks.height / 2 - size.height / 2)).toBeLessThan(60);
  await expect(id(page, 'tool-stay')).toBeFocused();
  await shot(page, 'L-asks');
  await page.keyboard.press('Escape');
  await expect(id(page, 'tool-asks')).toHaveCount(0);
  await page.keyboard.press('Enter');
  await checked(page);
  // A peg on an uneven line gets a flat face behind it.
  await id(page, 'tool-join-peg').click();
  await expect(id(page, 'tool-sizes-widthMm')).toBeVisible();
  await expect.poll(() => shapes(page)).toEqual(['face', 'hole', 'plug']);
  await shot(page, 'M-peg');
  await id(page, 'tool-go').click();
  await expect(id(page, 'tool-name')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(id(page, 'tool-panel')).toHaveCount(0);
  await expect(id(page, 'model-part')).toHaveCount(2);
  await expect(id(page, 'peg-joints')).toHaveAttribute('aria-busy', 'false');
  await expect(id(page, 'peg-joint')).toHaveCount(1);
});

test('one stroke across an arm: the whole line round it, the face goes along while a dot is pulled, Undo gives the stroke again', async ({ page }) => {
  await openToy(page);
  await id(page, 'tool-draw').click();
  await look(page, 'front');
  const stroke = async (a: readonly [number, number], b: readonly [number, number]) => { const from = await spot(page, ...a), to = await spot(page, ...b); await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(to.x, to.y, { steps: 12 }); await page.mouse.up(); };
  await id(page, 'tool-how-stroke').click();
  await expect(id(page, 'tool-dots')).toHaveText('Press beside it, draw across and let go.');
  await shot(page, 'S-stroke');
  await sound(page);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 1024, height: 768 });
  await sound(page, true);
  await shot(page, 'S-stroke-dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await look(page, 'front');
  // Too short, beside the model, and not all the way: each says what to do, and nothing is there yet.
  await stroke([0.7, 0.45], [0.7, 0.455]);
  await expect(id(page, 'tool-problem')).toContainText('Draw all the way across');
  await stroke([0.95, 0.1], [0.95, 0.2]);
  await expect(id(page, 'tool-problem')).toContainText('missed the model');
  await stroke([0.7, 0.36], [0.7, 0.45]);
  await expect(id(page, 'tool-problem')).toContainText('begin beside the part');
  await stroke([0.7, 0.36], [0.71, 0.54]);
  await checked(page);
  await expect(id(page, 'tool-problem')).toHaveCount(0);
  const made = (await hook<ReturnType<Hook['dots']>>(page, 'dots'))!, x = made.points.map((p) => p[0]!), y = made.points.map((p) => p[1]!);
  expect(made).toMatchObject({ closed: true, back: true });
  // On the arm, and all round it: 16 mm deep.
  expect(Math.max(...y) - Math.min(...y)).toBeGreaterThan(14);
  expect(Math.max(...x) - Math.min(...x)).toBeLessThan(5);
  await shot(page, 'S-line');
  // While a dot is held the face is that of the line as it is then.
  // The view goes to the cut for a moment.
  let stood = '';
  await expect.poll(async () => { const was = stood; stood = JSON.stringify((await hook<ReturnType<Hook['dotsShown']>>(page, 'dotsShown'))!.dots); return stood === was; }, { intervals: [500] }).toBe(true);
  const box = (await id(page, 'parts-view').boundingBox())!, { at } = await dotWith(page, 'grab');
  await page.mouse.move(box.x + at[0], box.y + at[1]);
  await page.mouse.down();
  await page.evaluate(() => {
    const w = window as unknown as { seen: string[]; __charmStudio: { splitter: { seeing(): { focus: { shapes: string[] } | null } } } }, look = (): void => { w.seen.push((w.__charmStudio.splitter.seeing().focus?.shapes ?? []).map((s) => s.split(' ')[0]).join()); requestAnimationFrame(look); };
    w.seen = [];
    look();
  });
  await page.mouse.move(box.x + at[0] + 16, box.y + at[1], { steps: 8 });
  // As soon as it rests the whole cut is shown again, so what was seen meanwhile is asked.
  await expect.poll(() => page.evaluate(() => (window as unknown as { seen: string[] }).seen)).toContain('face');
  await shot(page, 'S-pulled');
  await page.mouse.up();
  await checked(page);
  await expect.poll(() => shapes(page)).toEqual(['face', 'plug']);
  await id(page, 'tool-undo').click();
  await expect.poll(async () => (await hook<ReturnType<Hook['dots']>>(page, 'dots'))!.points).toEqual(made.points);
  await checked(page);
  await id(page, 'tool-undo').click();
  await expect(id(page, 'tool-how-stroke')).toHaveAttribute('aria-checked', 'true');
  await stroke([0.71, 0.36], [0.71, 0.54]);
  await checked(page);
  await id(page, 'tool-go').click();
  await expect(id(page, 'tool-name')).toBeVisible();
  expect(await parts(page)).toBe(2);
});

test('Snap to edges: rough dots become a tidy line when it closes, undo gives them back, and off leaves them alone', async ({ page }) => {
  await openToy(page);
  await id(page, 'tool-draw').click();
  await look(page, 'front');
  const snap = id(page, 'tool-snap'), points = async () => (await hook<ReturnType<Hook['dots']>>(page, 'dots'))!.points;
  await expect(snap).toBeChecked();
  await click(page, [0.645, 0.455]);
  // The switch has the focus after a click on it: Backspace still takes the last dot away.
  await snap.click();
  await expect(snap).not.toBeChecked();
  await page.keyboard.press('Backspace');
  await expect(id(page, 'tool-dots')).toHaveText(/^0 dots/);
  const around = async () => {
    await look(page, 'front');
    await click(page, [0.645, 0.455]);
    await click(page, [0.635, 0.51]);
    await look(page, 'back');
    await click(page, [0.35, 0.485]);
    await click(page, [0.36, 0.44]);
    await expect(id(page, 'tool-dots')).toHaveText('4 dots');
  };
  await around();
  const drawn = await points();
  await page.keyboard.press('Enter');
  await checked(page);
  expect(await points(), 'off: as drawn').toEqual(drawn);
  await page.keyboard.press('Escape');
  await expect(id(page, 'tool-dots')).toHaveText('4 dots');
  await snap.click();
  await expect(snap).toBeChecked();
  await sound(page);
  await page.keyboard.press('Enter');
  await checked(page);
  const tidy = await points();
  expect(tidy.length, 'on: dots of its own').toBeGreaterThan(4);
  await shot(page, 'S-tidy');
  await id(page, 'tool-undo').click();
  await expect(id(page, 'tool-dots')).toHaveText('4 dots');
  expect(await points()).toEqual(drawn);
});

test('by name after a cut: on the part it is on and on the other one, after Undo, and opened again', async ({ page }) => {
  await openToy(page, 3);
  await id(page, 'tool-straight').click();
  await expect(id(page, 'tool-go')).toBeEnabled();
  await id(page, 'tool-go').click();
  await checked(page);
  await id(page, 'tool-join-none').click();
  await checked(page);
  await id(page, 'tool-go').click();
  await expect(id(page, 'tool-name')).toBeVisible();
  await id(page, 'tool-finish').click();
  const count = await id(page, 'model-part').count(), list = id(page, 'tool-named');
  /** Chooses it by its name, on whichever part it is. */
  const choose = async (name: string) => {
    for (let i = 0; i < count; i++) {
      await expect(list.locator('option', { hasText: 'Looking it over' })).toHaveCount(0);
      if (await list.locator('option', { hasText: name }).count()) break;
      // The six small pictures show the part that is worked on, at once.
      const small = id(page, 'view-front').locator('img'), before = await small.getAttribute('src');
      await list.selectOption({ label: (await list.locator('optgroup').nth(1).locator('option').allInnerTexts())[i]! });
      await expect(small).not.toHaveAttribute('src', before!, { timeout: 2_000 });
      await expect(id(page, 'tool-chosen')).toContainText('Nothing');
    }
    await list.selectOption({ label: name });
    await expect(id(page, 'tool-chosen')).toHaveText(`${name} is chosen.`);
    await expect(id(page, 'tool-problem')).toHaveCount(0);
  };
  const both = async () => {
    await id(page, 'tool-click').click();
    await expect(list.locator('optgroup')).toHaveCount(2);
    await shot(page, 'names-open');
    await sound(page);
    await choose('Left leg');
    await shot(page, 'names-leg');
    await page.keyboard.press('Escape');
    await id(page, 'tool-click').click();
    await choose('Left eye');
    await page.keyboard.press('Escape');
    await expect(id(page, 'tool-panel')).toHaveCount(0);
  };
  await both();
  await page.keyboard.press('Control+z');
  await expect.poll(() => parts(page)).toBe(1);
  await id(page, 'tool-click').click();
  await expect(list.locator('optgroup')).toHaveCount(0);
  await list.selectOption({ label: 'Left leg' });
  await expect(id(page, 'tool-chosen')).toHaveText('Left leg is chosen.');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+y');
  await expect(id(page, 'model-part')).toHaveCount(count);
  // Not before it is stored: a page closed earlier opens again as it was before Redo.
  await expect(id(page, 'model-keeping')).toHaveCount(0);
  await expect(id(page, 'model-kept')).toBeVisible();
  await reloadForLibrary(page);
  await toSplit(page);
  await page.locator('.kept-model button').first().click();
  await expect(id(page, 'model-part')).toHaveCount(count, { timeout: 60_000 });
  await expect(id(page, 'model-busy')).toHaveCount(0);
  // Opened again it is at Prepare; the splitting tools are in Split.
  await id(page, 'tile-split').click();
  await both();
});

test('straight through: placed, held by round pins, cut in one step to undo', async ({ page }) => {
  await openToy(page);
  await id(page, 'tool-straight').click();
  await expect(id(page, 'tool-way-flat')).toHaveAttribute('aria-pressed', 'true');
  await expect(id(page, 'tool-go')).toBeEnabled();
  // It also goes through the tip of the tail: that one stays on.
  await id(page, 'tool-places').getByRole('checkbox').nth(1).uncheck();
  await shot(page, 'N-straight');
  await sound(page);
  await page.keyboard.press('Enter');
  await checked(page);
  // A taper from the seam to a flat face comes first; a connector on the face is a click away.
  await expect(id(page, 'tool-join-taper')).toHaveAttribute('aria-checked', 'true');
  await expect.poll(() => shapes(page)).toEqual(['face', 'plug']);
  await expect(id(page, 'tool-go')).toHaveAttribute('data-tried', 'yes', { timeout: 60_000 });
  await shot(page, 'N2-straight-taper');
  await id(page, 'tool-join-dowel').click();
  await id(page, 'tool-join-pin').click();
  await expect.poll(() => shapes(page)).toEqual(['face', 'hole', 'plug']);
  await expect(id(page, 'tool-sizes-count')).toBeVisible();
  await id(page, 'tool-place').locator('summary').click();
  await expect(id(page, 'tool-sizes-right-slider')).toBeVisible();
  await shot(page, 'O-pins');
  await id(page, 'tool-place').locator('summary').click();
  await sound(page);
  await id(page, 'tool-go').click();
  await expect(id(page, 'tool-name')).toBeVisible();
  await sound(page);
  await id(page, 'tool-finish').click();
  await expect(id(page, 'model-part')).toHaveCount(2);
  // One press, and the cut is made again with a taper from its seam and a flat face, without the pins; one Undo takes it back.
  await side(page, 'join', 'model-pegs');
  const joint = id(page, 'peg-joint');
  await expect(joint).toContainText('round pin', { timeout: 30_000 });
  await shot(page, 'O2-pins-joint');
  await id(page, 'join-all-taper').click();
  await expect(joint).toContainText('Slides in, with a flat back', { timeout: 60_000 });
  await expect(id(page, 'join-all-taper')).toHaveAttribute('aria-checked', 'true');
  expect(await parts(page)).toBe(2);
  await shot(page, 'O3-all-tapered');
  expect((await new AxeBuilder({ page }).exclude('.view-cube').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations.map((v) => v.id)).toEqual([]);
  await page.keyboard.press('Control+z');
  await expect(joint).toContainText('round pin', { timeout: 30_000 });
  await page.keyboard.press('Control+z');
  await expect.poll(() => parts(page)).toBe(1);
});

test('only the part that is cut is shown; the others come back, and one hidden by hand stays hidden (W-76)', async ({ page }) => {
  const shown = (n: number) => expect(id(page, 'parts-view')).toHaveAttribute('data-shown', String(n));
  await openToy(page);
  await id(page, 'tool-click').click();
  await look(page, 'front');
  await click(page, ARM);
  await expect(id(page, 'tool-chosen')).toHaveText('Left arm is chosen.', { timeout: 60_000 });
  // One part only: there is nothing to show or hide.
  await expect(id(page, 'hide-others')).toHaveCount(0);
  await id(page, 'tool-go').click();
  await checked(page);
  await id(page, 'tool-go').click();
  await expect(id(page, 'tool-name')).toBeVisible();
  await shown(2);
  // On with the next one: the arm that is off is out of the way.
  await id(page, 'tool-go').click();
  await shown(1);
  await shot(page, 'S-only-the-body');
  await sound(page);
  await id(page, 'tool-panel').getByTestId('hide-others').uncheck();
  await shown(2);
  await id(page, 'tool-panel').getByTestId('hide-others').check();
  await click(page, [0.3, 0.45]);
  await expect(id(page, 'tool-chosen')).toHaveText('Right arm is chosen.', { timeout: 60_000 });
  await id(page, 'tool-go').click();
  await checked(page);
  await id(page, 'tool-go').click();
  await expect(id(page, 'tool-name')).toBeVisible();
  // Both pieces of this cut, without the first arm.
  await shown(2);
  await id(page, 'tool-finish').click();
  await expect(id(page, 'model-part')).toHaveCount(3);
  await shown(3);
  await page.getByRole('button', { name: /^Hide / }).first().click();
  await shown(2);
  await id(page, 'tool-straight').click();
  await shown(1);
  await page.keyboard.press('Escape');
  await expect(id(page, 'tool-panel')).toHaveCount(0);
  await shown(2);
});

test('two places come off in one cut along their edges, and undo and redo take that as one step', async ({ page }) => {
  test.setTimeout(420_000);
  await openToy(page);
  await id(page, 'tool-click').click();
  await look(page, 'front');
  // The arms do not touch, so each is a piece of its own.
  await click(page, ARM);
  await expect(id(page, 'tool-chosen')).toHaveText('Left arm is chosen.', { timeout: 60_000 });
  await click(page, [0.3, 0.45]);
  await expect(id(page, 'tool-chosen')).toContainText('2 places chosen.');
  await id(page, 'tool-go').click();
  await expect(id(page, 'tool-edge')).toBeVisible();
  await expect(id(page, 'tool-join')).toHaveCount(0);
  await shot(page, 'E-two-places');
  await sound(page);
  await id(page, 'tool-edge-hold').uncheck();
  const since = Date.now();
  await id(page, 'tool-go').click();
  // A slow test machine alone needs 173 s for the same program that takes 103 s on a fast one.
  await expect(id(page, 'tool-name')).toBeVisible({ timeout: 300_000 });
  // Written down, so that a cut that gets slower is seen before it reaches the limit.
  console.log(`Two arms cut in one go: ${Math.round((Date.now() - since) / 1000)} s`);
  expect(await parts(page)).toBe(3);
  await id(page, 'tool-undo').click();
  await expect(id(page, 'tool-edge')).toBeVisible();
  expect(await parts(page)).toBe(1);
  await id(page, 'tool-redo').click();
  await expect(id(page, 'tool-name')).toBeVisible({ timeout: 180_000 });
  expect(await parts(page)).toBe(3);
  await expect(id(page, 'tool-panel')).toContainText('2 pieces are off.');
  await id(page, 'tool-finish').click();
  await expect(id(page, 'model-part')).toHaveCount(3);
  // Each has the name of the place that was clicked.
  for (const name of ['Left arm', 'Right arm']) await expect(id(page, 'model-part').filter({ hasText: name })).toHaveCount(1);
});

test('what cannot be is said, with what helps: the body itself, and a line that cannot be cut', async ({ page }) => {
  await openToy(page);
  await id(page, 'tool-click').click();
  await look(page, 'front');
  await click(page, [0.5, 0.56]);
  await expect(id(page, 'tool-problem')).toContainText('the body itself');
  await expect(id(page, 'tool-go')).toBeDisabled();
  await shot(page, 'P-the-body');
  await sound(page);
  await id(page, 'tool-fix-draw').click();
  await expect(id(page, 'tool-dots')).toHaveText('0 dots');
  // A click beside the model does nothing, and Escape leaves at once.
  await click(page, [0.9, 0.2]);
  await page.keyboard.press('Escape');
  await expect(id(page, 'tool-panel')).toHaveCount(0);
});

for (const [theme, width, height, letters] of [['light', 1024, 768, 1], ['dark', 1024, 768, 1], ['dark', 1440, 900, 1], ['light', 1440, 900, 2]] as const) {
  test(`every step holds up in ${theme}, ${width} x ${height}, letters x ${letters}, by keyboard`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(([t, l]) => {
      if (!localStorage.getItem('charm-studio:workspace')) localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t }));
      if (l !== 1) document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = ':root { --fs-xs: 24px !important; --fs-sm: 26px !important; --fs-md: 28px !important; }'; document.head.append(s); });
    }, [theme, letters] as const);
    await openToy(page, 2.4);
    const big = letters !== 1, name = `${theme}-${width}${big ? '-large' : ''}`;
    await sound(page, true);
    await id(page, 'tool-click').focus();
    await page.keyboard.press('Enter');
    await expect(id(page, 'tool-named')).toBeVisible();
    // Without pointing at it: by its name.
    await id(page, 'tool-named').selectOption({ label: 'Tail' });
    await expect(id(page, 'tool-chosen')).toHaveText('Tail is chosen.');
    await shot(page, `Q-${name}-choose`);
    await sound(page, big);
    await id(page, 'tool-go').focus();
    await page.keyboard.press('Enter');
    await checked(page);
    await shot(page, `R-${name}-check`);
    await sound(page, big);
    await id(page, 'tool-go').focus();
    await page.keyboard.press('Enter');
    await expect(id(page, 'tool-name')).toHaveValue('Tail');
    await shot(page, `S-${name}-done`);
    await sound(page, big);
    // Enter in the name goes on with the next one.
    await page.keyboard.press('Enter');
    await expect(id(page, 'tool-chosen')).toContainText('Nothing');
  });
}

test('a part put right before it is cut: smaller and larger, the brush, what stays behind, each step undone, with nothing cut off', async ({ page }) => {
  await openToy(page);
  await id(page, 'tool-click').click();
  await look(page, 'front');
  await click(page, ARM);
  await expect(id(page, 'tool-chosen')).toHaveText('Left arm is chosen.', { timeout: 60_000 });
  const size = id(page, 'tool-size'), first = await size.innerText(), area = id(page, 'tool-area'), at = await area.inputValue();
  expect(first).toMatch(/about [\d.]+ × [\d.]+ × [\d.]+ mm/);
  await sound(page);
  // Dragged by its keys: another size, one step back to the first.
  await area.focus();
  await page.keyboard.press(at === '0' ? 'ArrowRight' : 'ArrowLeft');
  await expect(size).not.toHaveText(first);
  await shot(page, 'T-size');
  await id(page, 'tool-undo').click();
  await expect(size).toHaveText(first);
  await expect(area).toHaveValue(at);

  // The brush: from the shoulder over the body.
  await id(page, 'tool-does-brush').click();
  await sound(page);
  const from = await spot(page, 0.62, 0.47), to = await spot(page, 0.52, 0.52), kept = () => page.evaluate(() => (window as unknown as { __charmStudio: { cutTool: { getState(): { strokes: unknown[]; painting: number } } } }).__charmStudio.cutTool.getState()).then((s) => [s.strokes.length, s.painting]);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up();
  await expect.poll(kept).toEqual([1, 0]);
  await expect(size).not.toHaveText(first);
  const painted = await size.innerText();
  await shot(page, 'T-painted');
  // Alt paints off as long as it is held.
  await page.keyboard.down('Alt');
  await expect(id(page, 'tool-paint-less')).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.up('Alt');
  await expect(id(page, 'tool-paint-more')).toHaveAttribute('aria-checked', 'true');

  // What should stay behind, and a right click takes that back. A drag with the right button only moves the view.
  await id(page, 'tool-does-out').click();
  await click(page, [0.4, 0.6]);
  await expect(id(page, 'tool-points').locator('li')).toHaveCount(2);
  const beside = await spot(page, 0.4, 0.6);
  await page.mouse.move(beside.x, beside.y);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(beside.x + 40, beside.y, { steps: 4 });
  await page.mouse.up({ button: 'right' });
  await expect(id(page, 'tool-points').locator('li')).toHaveCount(2);
  await page.mouse.click(beside.x, beside.y, { button: 'right' });
  await expect(id(page, 'tool-points').locator('li')).toHaveCount(1);
  await expect(size).toHaveText(painted);
  // Undo: the right click, the click, the stroke.
  for (let i = 0; i < 3; i++) await id(page, 'tool-undo').click();
  await expect(size).toHaveText(first);

  // Every word is there with wide letters, in both themes and at all widths.
  const letters = await page.addStyleTag({ content: 'body, body * { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' });
  await id(page, 'tool-does-brush').click();
  for (const colorScheme of ['light', 'dark'] as const) for (const width of [768, 1024, 1440]) {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width, height: 900 });
    await sound(page, true);
    await shot(page, `T-wide-${width}-${colorScheme}`);
  }
  await letters.evaluate((e) => (e as HTMLElement).remove());
  await page.setViewportSize({ width: 1440, height: 900 });

  // One main button goes on to the cut.
  await expect(id(page, 'tool-go')).toBeEnabled();
  await id(page, 'tool-go').click();
  await checked(page);
  await id(page, 'tool-go').click();
  await expect(id(page, 'tool-name')).toBeVisible({ timeout: 60_000 });
  expect(await parts(page)).toBe(2);
});

test('stop a hand cut by button and Escape, then cut again', async ({ page }) => {
  // Hold what the cuts answer until both were stopped, so even a fast cut stays in flight. Not by counting workers: Stop may come before one has started.
  await page.addInitScript(() => {
    (window as unknown as { holdCuts: boolean }).holdCuts = true;
    window.Worker = class extends Worker {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        if (options?.name === 'hand-cut') this.addEventListener('message', (e) => {
          if ((window as unknown as { holdCuts: boolean }).holdCuts && e.data?.value?.parts) e.stopImmediatePropagation();
        });
      }
    };
  });
  await openToy(page);
  await id(page, 'tool-straight').click();
  await id(page, 'tool-places').getByRole('checkbox').nth(1).uncheck();
  await id(page, 'tool-go').click();
  await checked(page);
  // A taper is made while it is looked at; a peg is cut only now, so there is something to stop.
  await id(page, 'tool-join-peg').click();
  await checked(page);
  for (const escape of [false, true]) {
    await id(page, 'tool-go').click();
    await expect(id(page, 'hand-cut-working')).toContainText('Cutting through the part');
    if (escape) {
      // In the first second the key is for the tool that has just closed: the cut goes on.
      await page.keyboard.press('Escape');
      await expect(id(page, 'hand-cut-working')).toContainText('2 s so far');
      await page.keyboard.press('Escape');
    } else await id(page, 'hand-cut-stop').click();
    await expect(id(page, 'tool-go')).toBeEnabled({ timeout: 2000 });
    await expect(id(page, 'hand-cut-stop')).toHaveCount(0);
    await expect(id(page, 'tool-join-peg')).toHaveAttribute('aria-checked', 'true');
    expect(await parts(page)).toBe(1);
  }
  await id(page, 'tool-join-dowel').click();
  await id(page, 'tool-join-pin').click();
  await checked(page);
  await page.evaluate(() => { (window as unknown as { holdCuts: boolean }).holdCuts = false; });
  const start = Date.now();
  await id(page, 'tool-go').click();
  await expect(id(page, 'tool-name')).toBeVisible();
  console.info('Browser cut after Stop in seconds', (Date.now() - start) / 1000);
  expect(await parts(page)).toBe(2);
});
