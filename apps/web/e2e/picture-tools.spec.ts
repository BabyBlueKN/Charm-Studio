/**
 * Changing the raised picture without leaving Cookie Cutter (simple mode, first visit): cut a line
 * that is too long and delete its end, rub part of a loop out, group, ungroup and merge.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from './axe';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 } });
test.setTimeout(240_000);

type XY = [number, number];
interface Ent { id: string; groupId?: string; outer: { segments: { start: XY }[] } }
interface Stamp { id: string; kind: string; artwork: { design?: { entities: Ent[] } } }
interface Hook {
  kernel: { whenIdle(): Promise<void> };
  docStore: { undoStack: unknown[]; project: { nodes: Record<string, Stamp> } };
  commands: { addCookieSet(store: unknown, o: unknown): unknown };
  actions: { setSelection(ids: string[]): void };
  pages: { openImport(o: object): void };
  useApp: { getState(): { resultsProject: unknown; results: Map<string, { error?: string; bounds?: { min: number[]; max: number[] }; volume?: number | null }> } };
}
type W = { __charmStudio: Hook };

const errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.waitForFunction(() => !!(window as unknown as W).__charmStudio?.kernel);
  await page.evaluate(() => (window as unknown as W).__charmStudio.kernel.whenIdle());
});
test.afterEach(() => expect(errors).toEqual([]));

/** The pieces and what the 3D model says once it has caught up. */
const state = (page: Page) => page.evaluate(async () => {
  const cs = (window as unknown as W).__charmStudio;
  for (let k = 0; k < 600; k++) {
    await cs.kernel.whenIdle();
    if (cs.useApp.getState().resultsProject === cs.docStore.project) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  const n = Object.values(cs.docStore.project.nodes).find((x) => x.kind === 'stamp')!;
  const { results } = cs.useApp.getState();
  return {
    undo: cs.docStore.undoStack.length,
    errors: [...results.values()].map((r) => r.error).filter(Boolean),
    bounds: results.get(n.id)?.bounds,
    volume: results.get(n.id)?.volume ?? 0,
    pieces: (n.artwork.design?.entities ?? []).map((e) => {
      const xs = e.outer.segments.map((s) => s.start[0]), ys = e.outer.segments.map((s) => s.start[1]);
      return { id: e.id, group: e.groupId, min: [Math.min(...xs), Math.min(...ys)] as XY, max: [Math.max(...xs), Math.max(...ys)] as XY };
    }),
  };
});

async function toPx(page: Page, x: number, y: number): Promise<XY> {
  const canvas = page.getByTestId('artwork-canvas');
  const [cx, cy, s] = (await canvas.getAttribute('data-view'))!.split(' ').map(Number) as [number, number, number];
  const b = (await canvas.boundingBox())!;
  return [b.x + b.width / 2 + (x - cx) * s, b.y + b.height / 2 - (y - cy) * s];
}
const click = async (page: Page, x: number, y: number, o?: Parameters<Page['mouse']['click']>[2]) => page.mouse.click(...(await toPx(page, x, y)), o);
async function drag(page: Page, a: XY, b: XY) {
  await page.mouse.move(...(await toPx(page, ...a)));
  await page.mouse.down();
  await page.mouse.move(...(await toPx(page, ...b)), { steps: 8 });
  await page.mouse.up();
}

/** A long line, a loop and a dot on a round cookie, opened the way a person opens them. */
async function openSet(page: Page) {
  await page.evaluate(async () => {
    const cs = (window as unknown as W).__charmStudio;
    const circle = (cx: number, cy: number, r: number, cw = false) => Array.from({ length: 64 }, (_, i) => {
      const a = ((cw ? -1 : 1) * 2 * Math.PI * i) / 64;
      return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    });
    const detail = [
      { outer: [[-18, -14], [18, -14], [18, -12], [-18, -12]], holes: [] },
      { outer: circle(-6, 8, 7), holes: [circle(-6, 8, 5, true)] },
      { outer: circle(12, 8, 3), holes: [] },
    ];
    cs.commands.addCookieSet(cs.docStore, { name: 'Test', mode: 'deboss', cutter: true, handle: false, artwork: { detail, silhouette: [{ outer: circle(0, 0, 28), holes: [] }], source: null } });
    await cs.kernel.whenIdle();
    cs.actions.setSelection(Object.values(cs.docStore.project.nodes).filter((n) => n.kind === 'stamp').map((n) => n.id));
  });
  await page.getByTestId('set-edit-artwork').click();
  await expect(page.getByTestId('artwork-canvas')).toHaveAttribute('data-view', /\d/);
}

test('a line that is too long: cut it, click the end, delete it, all in Cookie Cutter', async ({ page }) => {
  await openSet(page);
  const before = await state(page);
  // The artwork is still one block: the Cut tool splits it into pieces by itself.
  await page.getByTestId('artwork-tool-cut').click();
  await expect(page.getByTestId('artwork-tip')).toContainText('Draw a line across');
  const split = await state(page);
  expect(split.pieces).toHaveLength(3);

  // A line that stops inside the piece cuts nothing and says why.
  await drag(page, [10, -17], [10, -13]);
  await expect(page.locator('.toast').last()).toContainText('Nothing was cut');
  expect((await state(page)).undo).toBe(split.undo);

  await drag(page, [10, -17], [10, -9]);
  const cut = await state(page);
  expect(cut.errors).toEqual([]);
  expect(cut.undo).toBe(split.undo + 1);
  expect(cut.pieces).toHaveLength(4);
  for (const k of [0, 1, 2]) expect(cut.bounds!.max[k]).toBeCloseTo(before.bounds!.max[k]!, 3);

  // The cut leaves no groove: the stamp is as solid as it was.
  expect(cut.volume).toBeGreaterThan(100);
  expect(cut.volume).toBeCloseTo(split.volume, 1);

  // Still in the Cut tool: a plain click picks the part that is not wanted.
  await click(page, 14, -13);
  await expect(page.getByTestId('piece-name')).toBeVisible();
  await page.getByTestId('artwork-delete').click();
  const done = await state(page);
  expect(done.errors).toEqual([]);
  expect(done.pieces).toHaveLength(3);
  const line = done.pieces.find((p) => p.min[1] < -10)!;
  expect(line.min[0]).toBeCloseTo(-18, 2);
  expect(line.max[0]).toBeCloseTo(10, 0);
  // The cookie itself keeps its size, and each step can be undone.
  for (const k of [0, 1]) expect(done.bounds!.max[k]).toBeCloseTo(before.bounds!.max[k]!, 3);
  await page.keyboard.press('Control+z');
  expect((await state(page)).pieces).toHaveLength(4);
  await page.keyboard.press('Control+z');
  expect((await state(page)).pieces).toHaveLength(3);
  // Undo once more takes the split back: no tool may look active on a picture without pieces.
  await page.keyboard.press('Control+z');
  await expect(page.getByTestId('artwork-tool-select')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('artwork-tool-cut').click();
  await expect(page.getByTestId('artwork-tool-cut')).toHaveAttribute('aria-pressed', 'true');
  // Escape goes back to choosing and moving.
  await page.getByTestId('artwork-canvas').focus();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('artwork-tool-select')).toHaveAttribute('aria-pressed', 'true');
});

test('the eraser opens a loop, and touches only the chosen piece when one is chosen', async ({ page }) => {
  await openSet(page);
  await page.getByTestId('artwork-tool-erase').click();
  const size = page.getByTestId('artwork-erase-size');
  await expect(size).toHaveValue('2.5');
  await size.fill('6');
  await expect(size).toHaveAttribute('aria-valuetext', '6 mm');
  const start = await state(page);
  // Across the left side of the loop only.
  await drag(page, [-15, 8], [-11, 8]);
  const open = await state(page);
  expect(open.errors).toEqual([]);
  expect(open.undo).toBe(start.undo + 1);
  expect(open.pieces).toHaveLength(3);
  const loop = open.pieces.find((p) => p.min[0] < -5 && p.min[1] > 0 && p.max[0] < 5)!;
  expect(loop.min[0]).toBeGreaterThan(-13);
  expect(loop.max[0]).toBeCloseTo(1, 1);

  // With the dot chosen, rubbing across the dot and the loop changes the dot alone.
  await page.getByTestId('artwork-tool-select').click();
  await click(page, 12, 8);
  await page.keyboard.press('e');
  await drag(page, [-1, 8], [10, 8]);
  const one = await state(page);
  expect(one.pieces.find((p) => p.id === loop.id)).toEqual(loop);
  expect(one.errors).toEqual([]);
  // A stroke that misses the chosen piece rubs out what it meets, and chooses nothing more.
  const left = one.pieces.find((p) => p.min[0] > 5 && p.min[1] > 0)!;
  await drag(page, [-10, -13], [-6, -13]);
  const other = await state(page);
  expect(other.pieces.length).toBeGreaterThan(one.pieces.length);
  await page.keyboard.press('Delete');
  const after = await state(page);
  expect(after.pieces).toHaveLength(other.pieces.length - 1);
  expect(after.pieces.some((p) => p.id === left.id)).toBe(false);
});

test('two cuts through a loop free the part between them', async ({ page }) => {
  await openSet(page);
  await page.getByTestId('artwork-tool-cut').click();
  const start = await state(page);
  await drag(page, [-15, 10], [-9, 10]);
  await expect(page.getByTestId('artwork-tip')).toContainText('second place');
  await expect(page.getByTestId('artwork-slice-waiting')).toHaveCount(1);
  expect((await state(page)).undo).toBe(start.undo);
  // Escape forgets the first cut and keeps the tool.
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('artwork-slice-waiting')).toHaveCount(0);
  await drag(page, [-15, 10], [-9, 10]);
  await drag(page, [-15, 5], [-9, 5]);
  await expect(page.getByTestId('artwork-slice-waiting')).toHaveCount(0);
  const cut = await state(page);
  expect(cut.errors).toEqual([]);
  expect(cut.pieces).toHaveLength(4);
  await click(page, -12, 8);
  await page.keyboard.press('Delete');
  const done = await state(page);
  expect(done.errors).toEqual([]);
  expect(done.pieces).toHaveLength(3);
  expect(done.undo).toBe(start.undo + 2);
});

test('group, move together, ungroup and merge', async ({ page }) => {
  await openSet(page);
  await page.getByTestId('artwork-make-pieces').click();
  await click(page, 12, 8);
  await click(page, 0, -13);
  await page.keyboard.down('Shift');
  await click(page, 12, 8);
  await page.keyboard.up('Shift');
  await expect(page.getByTestId('piece-name')).toHaveText('2 pieces');
  await page.getByTestId('tool-group').click();
  const g = await state(page);
  expect(g.pieces.filter((p) => p.group)).toHaveLength(2);
  // Another piece, then one of the group: both are chosen and move together.
  await click(page, -12, 8);
  await expect(page.getByTestId('piece-name')).not.toHaveText('2 pieces');
  await click(page, 12, 8);
  await expect(page.getByTestId('piece-name')).toHaveText('2 pieces');
  await drag(page, [12, 8], [12, 12]);
  const moved = await state(page);
  const dy = moved.pieces.map((p, i) => p.min[1] - g.pieces[i]!.min[1]);
  expect(dy.filter((v) => v > 2)).toHaveLength(2);
  expect(Math.max(...dy)).toBeCloseTo(dy.filter((v) => v > 2)[0]!, 6);
  await page.getByTestId('tool-ungroup').click();
  expect((await state(page)).pieces.some((p) => p.group)).toBe(false);

  // Merge from the right-click menu: these two do not touch, so they stay one group.
  const dot = moved.pieces.find((p) => p.min[0] > 5)!;
  await click(page, 12, (dot.min[1] + dot.max[1]) / 2, { button: 'right' });
  await page.getByTestId('menu-merge').click();
  await expect(page.locator('.toast').last()).toContainText('do not all touch');
  const merged = await state(page);
  expect(merged.errors).toEqual([]);
  expect(merged.pieces.filter((p) => p.group)).toHaveLength(2);
});

async function openGoat(page: Page) {
  const svg = readFileSync(fileURLToPath(new URL('../../../fixtures/artwork/goat.svg', import.meta.url)), 'utf8');
  await page.evaluate((s) => (window as unknown as W).__charmStudio.pages.openImport({ file: new File([s], 'Goat.svg', { type: 'image/svg+xml' }), name: 'Goat', longestMm: 75 }), svg);
  await expect(page.getByTestId('import-add')).toBeEnabled({ timeout: 90_000 });
  await page.getByTestId('import-add').click();
  await expect(page.getByTestId('set-edit-artwork')).toBeVisible({ timeout: 60_000 });
  await state(page);
  await page.getByTestId('set-edit-artwork').click();
}

test('the size of the eraser is a slider at the top, shows on the picture, and is kept', async ({ page }) => {
  await openGoat(page);
  await page.getByTestId('artwork-tool-erase').click();
  const size = page.getByTestId('artwork-erase-size'), strip = page.getByTestId('artwork-tip'), ring = page.getByTestId('artwork-tool-ring');
  const view = (await page.locator('.art-view').boundingBox())!, box = (await strip.boundingBox())!, bar = (await page.locator('.art-bar').boundingBox())!, tools = (await page.getByTestId('artwork-tools').boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(bar.y + bar.height);
  expect(box.y + box.height).toBeLessThan(view.y + view.height / 4);
  expect(box.x).toBeGreaterThanOrEqual(tools.x + tools.width);
  // While the slider is held the circle stands in the middle of the picture, as large as it will rub.
  const s = (await size.boundingBox())!;
  await page.mouse.move(s.x + s.width * 0.2, s.y + s.height / 2);
  await page.mouse.down();
  await page.mouse.move(s.x + s.width * 0.7, s.y + s.height / 2, { steps: 5 });
  const mm = Number(await size.inputValue());
  expect(mm).toBeGreaterThan(7);
  expect(Number(await ring.getAttribute('r'))).toBeCloseTo(mm / 2, 6);
  const c = (await ring.boundingBox())!;
  expect(Math.abs(c.x + c.width / 2 - view.x - view.width / 2)).toBeLessThan(3);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/eraser-slider.png` });
  await page.mouse.up();
  // The picture has the keyboard again.
  await expect(page.getByTestId('artwork-canvas')).toBeFocused();
  // By keyboard it moves the slider and nothing else.
  const before = await state(page);
  await size.focus();
  await page.keyboard.press('ArrowRight');
  expect(Number(await size.inputValue())).toBeCloseTo(mm + 0.1, 6);
  expect((await state(page)).undo).toBe(before.undo);
  // Another tool and back: still the same size.
  await page.getByTestId('artwork-tool-push').click();
  await expect(page.getByTestId('artwork-push-size')).toHaveValue('10');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/push-slider.png` });
  await page.getByTestId('artwork-tool-erase').click();
  expect(Number(await size.inputValue())).toBeCloseTo(mm + 0.1, 6);
});

test('the goat picture: cut a raised line of it and take the end off', async ({ page }) => {
  await openGoat(page);
  await page.getByTestId('artwork-tool-cut').click();
  const a = await state(page);
  expect(a.pieces.length).toBeGreaterThan(1);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/goat-cut-tool.png` });
  // Across the whole picture, top to bottom: every piece on the way is cut.
  const lo = Math.min(...a.pieces.map((p) => p.min[1])), hi = Math.max(...a.pieces.map((p) => p.max[1]));
  const x = (Math.min(...a.pieces.map((p) => p.min[0])) + Math.max(...a.pieces.map((p) => p.max[0]))) / 2;
  await drag(page, [x, lo - 1], [x, hi + 1]);
  const b = await state(page);
  expect(b.errors).toEqual([]);
  expect(b.pieces.length).toBeGreaterThan(a.pieces.length);
  await page.getByTestId('artwork-tool-erase').click();
  await drag(page, [x - 8, (lo + hi) / 2], [x + 8, (lo + hi) / 2]);
  expect((await state(page)).errors).toEqual([]);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/goat-erased.png` });
});

test('the tools fit a narrow view and can be read', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openSet(page);
  for (const theme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: theme });
    for (const t of ['select', 'cut', 'erase', 'push', 'points'] as const) {
      await page.getByTestId(`artwork-tool-${t}`).click();
      if (t === 'points') {
        await page.keyboard.press(']');
        await page.keyboard.press('Tab');
        await expect(page.locator('[data-node]').first()).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(page.locator('[data-node]').first()).toHaveAttribute('aria-pressed', 'true');
      }
      // Colours fade from one theme to the other; they are judged once they have arrived.
      await page.evaluate(() => Promise.race([Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))), new Promise((r) => setTimeout(r, 1500))]));
      const out = await page.evaluate(() => {
        const v = document.querySelector('.art-view')!.getBoundingClientRect();
        return [...document.querySelectorAll('.art-tools, .art-tools *, .art-tip, .art-tip *')].filter((e) => { const r = e.getBoundingClientRect(); return r.left < v.left - 0.5 || r.right > v.right + 0.5 || r.bottom > v.bottom + 0.5; }).length;
      });
      expect(out).toBe(0);
      expect((await new AxeBuilder({ page }).include('.art-tools').include('.art-view').withTags(['wcag2a', 'wcag2aa']).analyze()).violations.map((x) => `${x.id}: ${x.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/tools-${theme}-${t}.png` });
    }
  }
});

test('the thickness of a line, and the sizes on the save page in inches', async ({ page }) => {
  await openSet(page);
  await page.getByTestId('artwork-make-pieces').click();
  const start = await state(page);
  await click(page, 0, -13);
  const line = (s: Awaited<ReturnType<typeof state>>) => s.pieces.find((p) => p.min[1] < -10)!;
  const wide = (s: Awaited<ReturnType<typeof state>>) => line(s).max[1] - line(s).min[1];
  // The number is the real thickness of the line, and it is what the line gets.
  const width = page.getByTestId('piece-line-width');
  await expect(width).toBeEnabled({ timeout: 30_000 });
  await expect(width).toHaveValue('2.0');
  const put = async (v: string) => {
    await width.focus();
    // The field marks its number a moment after it gets the focus.
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await width.fill(v);
    await width.press('Enter');
  };
  await put('2.2');
  await expect.poll(async () => wide(await state(page))).toBeCloseTo(2.2, 1);
  const thick = await state(page);
  expect(thick.errors).toEqual([]);
  expect(thick.undo).toBe(start.undo + 1);
  // The pressed picture takes more out of the stamp or adds to it, the cookie stays the same.
  expect(Math.abs(thick.volume - start.volume)).toBeGreaterThan(1);
  for (const k of [0, 1, 2]) expect(thick.bounds!.max[k]).toBeCloseTo(start.bounds!.max[k]!, 3);
  // The other pieces did not change, and the line is still chosen for the next press.
  expect(thick.pieces.filter((p) => p.id !== line(thick).id)).toEqual(start.pieces.filter((p) => p.id !== line(start).id));
  // Back to where it was: the very same line.
  await put('2');
  await expect.poll(async () => (await state(page)).pieces).toEqual(start.pieces);
  // Asking for less than the thinnest line that prints is answered in the field.
  await put('0.2');
  await expect(page.getByTestId('piece-panel').getByRole('alert')).toHaveText('Minimum is 0.5');
  await put('0.5');
  await expect.poll(async () => wide(await state(page))).toBeLessThan(0.75);
  const thin = await state(page);
  expect(thin.errors).toEqual([]);
  expect(wide(thin)).toBeGreaterThan(0.49);
  expect(wide(thin)).toBeLessThan(0.75);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/line-thickness.png` });
  const axe = await new AxeBuilder({ page }).include('[data-testid="piece-panel"]').withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);

  // Inches reach the save page too; a nozzle stays in millimetres, as it is sold.
  await page.evaluate(async () => { const at = '/src/state/workspace.ts'; ((await import(at)) as { setPrefs(p: object): void }).setPrefs({ units: 'in' }); });
  await page.getByTestId('flow-export').click();
  await expect(page.getByTestId('export-parts')).toContainText(/\d × [\d.]+ in, [\d.]+ in tall/);
  await expect(page.getByTestId('export-parts')).not.toContainText(' mm');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/save-inches.png` });
});

test('every line of the goat thicker, then thinner: the stamp still builds', async ({ page }) => {
  const svg = readFileSync(fileURLToPath(new URL('../../../fixtures/artwork/goat.svg', import.meta.url)), 'utf8');
  await page.evaluate((s) => (window as unknown as W).__charmStudio.pages.openImport({ file: new File([s], 'Goat.svg', { type: 'image/svg+xml' }), name: 'Goat', longestMm: 75 }), svg);
  await expect(page.getByTestId('import-add')).toBeEnabled({ timeout: 90_000 });
  await page.getByTestId('import-add').click();
  await expect(page.getByTestId('set-edit-artwork')).toBeVisible({ timeout: 60_000 });
  await state(page);
  await page.getByTestId('set-edit-artwork').click();
  await page.getByTestId('artwork-make-pieces').click();
  const a = await state(page);
  await page.getByTestId('artwork-canvas').focus();
  await page.keyboard.press('Control+a');
  await expect(page.getByTestId('piece-name')).toHaveText(`${a.pieces.length} pieces`);
  let undo = a.undo;
  const width = page.getByTestId('piece-line-width-slider');
  await expect(width).toBeEnabled({ timeout: 60_000 });
  const lines = () => page.evaluate(() => JSON.stringify((Object.values((window as unknown as W).__charmStudio.docStore.project.nodes) as any[]).find((n) => n.kind === 'stamp').artwork.design.entities.map((e: any) => [e.outer, ...e.holes].map((c: any) => c.segments.map((q: any) => q.start)))));
  const was = await lines(), from = await width.inputValue();
  for (const way of ['thicker', 'thicker', 'thinner', 'thinner', 'thinner', 'thicker']) {
    const t0 = Date.now();
    await width.press(way === 'thicker' ? 'ArrowRight' : 'ArrowLeft');
    await expect.poll(() => page.evaluate(() => (window as unknown as W).__charmStudio.docStore.undoStack.length), { timeout: 30_000 }).toBe(++undo);
    console.log(`${way}: ${Date.now() - t0} ms`);
    const s = await state(page);
    expect(s.errors).toEqual([]);
    for (const k of [0, 1, 2]) expect(s.bounds!.max[k]).toBeCloseTo(a.bounds!.max[k]!, 2);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/goat-${way}-${undo}.png` });
  }
  // Back at the thickness it started with: the lines as they were, to the last point.
  await expect(width).toHaveValue(from);
  expect(await lines()).toBe(was);
});

test('rulers: numbers at the right places, the chosen piece marked, inches, and off', async ({ page }) => {
  await openSet(page);
  await page.getByTestId('artwork-make-pieces').click();
  const rulers = page.getByTestId('artwork-rulers');
  await expect(rulers).toBeVisible();
  const view = async () => {
    const [cx, cy, s] = (await page.getByTestId('artwork-canvas').getAttribute('data-view'))!.split(' ').map(Number) as [number, number, number];
    const box = (await page.getByTestId('artwork-canvas').boundingBox())!;
    return { cx, cy, s, box, x: (mm: number) => box.x + box.width / 2 + (mm - cx) * s, y: (mm: number) => box.y + box.height / 2 - (mm - cy) * s };
  };
  const middle = async (ruler: string, word: string, nth = 0) => {
    const b = (await page.getByTestId(ruler).getByText(word, { exact: true }).nth(nth).boundingBox())!;
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  let v = await view();
  expect(Math.abs((await middle('ruler-across', '0')).x - v.x(0))).toBeLessThan(1);
  expect(Math.abs((await middle('ruler-across', '20')).x - v.x(-20))).toBeLessThan(1);
  expect(Math.abs((await middle('ruler-across', '20', 1)).x - v.x(20))).toBeLessThan(1);
  expect(Math.abs((await middle('ruler-up', '20')).y - v.y(-20))).toBeLessThan(2);
  // The picture is drawn clear of the rulers.
  const shape = (await page.locator('.art-outline').first().boundingBox())!;
  expect(shape.y + shape.height).toBeLessThan(v.box.y + v.box.height - 20);

  await click(page, 0, -13);
  const frame = (await page.getByTestId('artwork-frame').locator('rect').first().boundingBox())!;
  const band = (await page.getByTestId('ruler-band-across').boundingBox())!;
  expect(Math.abs(band.x - frame.x)).toBeLessThan(1.5);
  expect(Math.abs(band.width - frame.width)).toBeLessThan(2.5);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/rulers.png` });

  const prefs = (p: object) => page.evaluate(async (p) => { const at = '/src/state/workspace.ts'; ((await import(at)) as { setPrefs(p: object): void }).setPrefs(p); }, p);
  await prefs({ units: 'in' });
  v = await view();
  expect(Math.abs((await middle('ruler-across', '1', 1)).x - v.x(25.4))).toBeLessThan(1);
  await prefs({ theme: 'dark', view: 'split' });
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/rulers-inch-dark-split.png` });
  await prefs({ theme: 'light', view: '2d', units: 'mm' });

  await page.getByTestId('snap-menu').click();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/rulers-menu.png` });
  await page.getByTestId('show-rulers').uncheck();
  await expect(rulers).toHaveCount(0);
  // A choice of this browser: it is still off after a reload.
  expect(await page.evaluate(() => (JSON.parse(localStorage.getItem('charm-studio:workspace')!) as { rulers: boolean }).rulers)).toBe(false);
});

test('the Push tool bends what is under it, or only the chosen piece, and the stamp follows', async ({ page }) => {
  await openSet(page);
  await page.getByTestId('artwork-make-pieces').click();
  const start = await state(page);
  const line = (s: Awaited<ReturnType<typeof state>>) => s.pieces.find((p) => p.min[0] < -17)!;
  const px = (x: number, y: number) => toPx(page, x, y);
  const bend = async (a: XY, b: XY, during?: () => Promise<void>) => {
    await page.mouse.move(...(await px(...a)));
    await page.mouse.down();
    await page.mouse.move(...(await px((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)));
    await page.mouse.move(...(await px(...b)));
    await during?.();
    await page.mouse.up();
  };
  const canvas = page.getByTestId('artwork-canvas');
  await canvas.focus();
  await page.keyboard.press('p');
  await expect(page.getByTestId('artwork-tool-push')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('artwork-tip')).toContainText('Drag an edge or a line');

  // The picture bends while the button is down; the design changes once, on release.
  const shape = async () => page.locator('[data-testid^="artwork-piece-"]').evaluateAll((es) => es.map((e) => e.getAttribute('d')).sort());
  const before = await shape();
  let live: (string | null)[] = [];
  await bend([0, -13], [0, -19], async () => {
    live = await shape();
    expect(live).not.toEqual(before);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/push-during.png` });
  });
  const bent = await state(page);
  expect(await shape()).toEqual(live);
  expect(bent.undo).toBe(start.undo + 1);
  expect(bent.errors).toEqual([]);
  expect(line(bent).min[1]).toBeLessThan(-18.5);
  expect(line(bent).min[0]).toBeCloseTo(-18, 3);
  expect(Math.abs(bent.volume - start.volume)).toBeGreaterThan(0.5);
  for (const k of [0, 1, 2]) expect(bent.bounds!.max[k]).toBeCloseTo(start.bounds!.max[k]!, 3);

  // With a piece chosen, a push beside it leaves the others alone; a click chooses.
  await page.getByTestId('artwork-push-size').fill('24');
  await page.mouse.click(...(await px(12, 8)));
  await expect(page.getByTestId('artwork-tip')).toContainText('Only the chosen piece');
  const ring = (s: Awaited<ReturnType<typeof state>>) => s.pieces.find((p) => p.min[0] < -12 && p.max[1] > 10)!;
  await page.getByTestId('artwork-push-size').fill('10');
  await bend([9, 8], [5, 8]);
  const one = await state(page);
  expect(one.undo).toBe(bent.undo + 1);
  expect(ring(one)).toEqual(ring(bent));
  expect(one.pieces).not.toEqual(bent.pieces);
  await expect(page.getByTestId('artwork-tip')).toContainText('Only the chosen piece');

  // A drag that misses the chosen piece changes nothing and says so.
  await bend([-6, 1], [-6, -2]);
  await expect(page.locator('.toast').filter({ hasText: 'missed the chosen piece' })).toBeVisible();
  expect((await state(page)).undo).toBe(one.undo);

  // Escape gives the drag up, and undo takes the pushes back.
  await page.mouse.move(...(await px(0, -17)));
  await page.mouse.down();
  await page.mouse.move(...(await px(0, -8)));
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect((await state(page)).undo).toBe(one.undo);
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  expect((await state(page)).pieces).toEqual(start.pieces);
});

test('pushing the goat stays quick', async ({ page }) => {
  await openGoat(page);
  const at = (await page.getByTestId('artwork-canvas').boundingBox())!;
  await page.getByTestId('artwork-tool-push').click();
  await page.getByTestId('artwork-push-size').fill('24');
  const x = at.x + at.width / 2, y = at.y + at.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  const ms = await page.evaluate(async ([x, y]) => {
    const el = document.querySelector('[data-testid="artwork-canvas"]')!, times: number[] = [];
    for (let k = 1; k <= 20; k++) {
      const t = performance.now();
      el.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 1, pointerType: 'mouse', buttons: 1, clientX: x! + 3 * k, clientY: y! + k }));
      await new Promise(requestAnimationFrame);
      await new Promise((r) => setTimeout(r, 0));
      times.push(performance.now() - t);
    }
    return times.sort((a, b) => a - b)[10]!;
  }, [x, y]);
  console.log(`push: ${ms.toFixed(0)} ms a move`);
  // Generous: test machines draw without a graphics card.
  expect(ms).toBeLessThan(600);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/push-goat.png` });
  await page.mouse.up();
  const s = await state(page);
  expect(s.errors).toEqual([]);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/push-goat-after.png` });
});

test('goat points: move, add and delete with one undo each and a rebuilt stamp', async ({ page }) => {
  await openGoat(page);
  await page.getByTestId('artwork-tool-points').click();
  const before = await state(page);
  const edge = await page.evaluate(() => {
    const cs = (window as unknown as W).__charmStudio;
    const pieces = Object.values(cs.docStore.project.nodes).find(n => n.kind === 'stamp')!.artwork.design!.entities;
    return pieces.flatMap(e => e.outer.segments.map(({ start: a }, i, all) => {
      const b = all[(i + 1) % all.length]!.start;
      return { id: e.id, a, b, length: Math.hypot(a[0] - b[0], a[1] - b[1]) };
    })).sort((a, b) => b.length - a.length)[0]!;
  });
  const middle: XY = [(edge.a[0] + edge.b[0]) / 2, (edge.a[1] + edge.b[1]) / 2];
  // The points of a faired picture lie about half a millimetre apart (W-64): look closer, so that a click between two of them hits neither.
  await page.mouse.move(...(await toPx(page, ...middle)));
  for (let i = 0; i < 6; i++) await page.mouse.wheel(0, -240);
  await page.waitForTimeout(300);
  await click(page, ...middle);
  const nodes = page.locator('[data-node]');
  await expect(nodes.first()).toBeVisible();
  for (const theme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: theme });
    if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/goat-points-' + theme + '.png', animations: 'disabled' });
  }
  const original = await page.locator('[data-piece="' + edge.id + '"]').getAttribute('d');
  const segmentCount = () => page.evaluate(id => {
    const cs = (window as unknown as W).__charmStudio;
    const stamp = Object.values(cs.docStore.project.nodes).find(n => n.kind === 'stamp')!;
    return stamp.artwork.design!.entities.find(e => e.id === id)!.outer.segments.length;
  }, edge.id);
  const count = await segmentCount();
  const check = async (difference: number) => {
    const edited = await state(page);
    expect(edited.errors).toEqual([]);
    expect(edited.undo).toBe(before.undo + 1);
    expect(await segmentCount()).toBe(count + difference);
    if (difference !== 1) expect(edited.volume).not.toBeCloseTo(before.volume, 5);
    await page.keyboard.press('Control+z');
    const restored = await state(page);
    expect(restored.undo).toBe(before.undo);
    expect(restored.volume).toBeCloseTo(before.volume, 5);
    await expect(page.locator('[data-piece="' + edge.id + '"]')).toHaveAttribute('d', original!);
  };
  const [x, y] = await toPx(page, ...edge.a);
  // A point without a handle gets one when it is clicked, also a few pixels beside it.
  await page.mouse.click(x + 2, y + 1);
  await expect(page.locator('[data-node][aria-pressed=true]')).toHaveCount(1);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 24, y + 10, { steps: 4 });
  await page.mouse.up();
  await check(0);
  await click(page, ...middle);
  await expect(page.locator('[data-node][aria-pressed=true]')).toHaveCount(1);
  await check(1);
  await page.mouse.click(x, y);
  await page.keyboard.press('Delete');
  await check(-1);
});

test('points refuse a crossing and nudge a pair together', async ({ page }) => {
  await openSet(page);
  await page.getByTestId('artwork-tool-points').click();
  await click(page, 0, -13);
  const before = await state(page);
  await drag(page, [-18, -14], [0, -10]);
  await expect(page.getByText(/outline would cross/).first()).toBeVisible();
  expect((await state(page)).undo).toBe(before.undo);
  await click(page, -18, -14);
  await page.keyboard.down('Shift');
  await click(page, 18, -14);
  await page.keyboard.up('Shift');
  await expect(page.locator('[data-node][aria-pressed=true]')).toHaveCount(2);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Shift+ArrowDown');
  const after = await state(page);
  expect(after.undo).toBe(before.undo + 2);
  expect(Math.min(...after.pieces.map(p => p.min[1]))).toBeCloseTo(-15.1, 4);
});

test('in a small window the picture and the 3D view share the room, and the size stays clear of the bar', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openSet(page);
  // As wide as letters are on other machines.
  await page.addStyleTag({ content: '* { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' });
  await page.getByTestId('artwork-tool-erase').click();
  const box = async (l: ReturnType<Page['locator']>) => (await l.boundingBox())!;
  const flat = await box(page.locator('.ws-2d')), solid = await box(page.locator('.ws-3d'));
  expect(flat.width / (flat.width + solid.width)).toBeGreaterThan(0.45);
  for (const width of [1024, 768]) {
    await page.setViewportSize({ width, height: 768 });
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/small-window-${width}.png` });
    const view = await box(page.locator('.art-view')), bar = await box(page.locator('.art-bar')), strip = await box(page.getByTestId('artwork-tip')), tools = await box(page.getByTestId('artwork-tools'));
    expect(strip.y).toBeGreaterThanOrEqual(bar.y + bar.height);
    expect(strip.x >= tools.x + tools.width || strip.y + strip.height <= tools.y).toBe(true);
    expect(strip.x).toBeGreaterThanOrEqual(view.x);
    expect(strip.x + strip.width).toBeLessThanOrEqual(view.x + view.width);
    expect((await box(page.getByTestId('artwork-erase-size'))).width).toBeGreaterThan(40);
  }
});
