/**
 * Changing the raised picture without leaving Cookie Cutter (simple mode, first visit): cut a line
 * that is too long and delete its end, rub part of a loop out, group, ungroup and merge.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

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
  await page.getByTestId('artwork-eraser-2').click();
  await expect(page.getByTestId('artwork-eraser-2')).toHaveAttribute('aria-pressed', 'true');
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
  await page.getByTestId('piece-group').click();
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
  await page.getByTestId('piece-ungroup').click();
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

test('the goat picture: cut a raised line of it and take the end off', async ({ page }) => {
  const svg = readFileSync(fileURLToPath(new URL('../../../fixtures/artwork/goat.svg', import.meta.url)), 'utf8');
  await page.evaluate((s) => (window as unknown as W).__charmStudio.pages.openImport({ file: new File([s], 'Goat.svg', { type: 'image/svg+xml' }), name: 'Goat', longestMm: 75 }), svg);
  await expect(page.getByTestId('import-add')).toBeEnabled({ timeout: 90_000 });
  await page.getByTestId('import-add').click();
  await expect(page.getByTestId('set-edit-artwork')).toBeVisible({ timeout: 60_000 });
  await state(page);
  await page.getByTestId('set-edit-artwork').click();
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
    for (const t of ['select', 'cut', 'erase'] as const) {
      await page.getByTestId(`artwork-tool-${t}`).click();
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
