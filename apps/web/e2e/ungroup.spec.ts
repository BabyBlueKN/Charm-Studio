import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

/** Ungroup and Group for the lines of a stamp's picture: button, menus, keys, touch size, the finished stamp and a saved file (W-68). */
type Vec = [number, number, number];
interface Ent { id: string; groupId?: string; source: { label?: string } }
interface Hook {
  docStore: { undoStack: unknown[]; project: { nodes: Record<string, { id: string; kind: string; transform: { position: Vec }; settings: { backingMm: number; mirror: boolean }; artwork: { design?: { entities: Ent[] } } }> } };
  commands: { addCookieSet(store: unknown, options: unknown): { stampId: string } };
  actions: { fitAll(): void; setSelection(ids: string[]): void };
  kernel: { whenIdle(): Promise<void> };
  useApp: { getState(): { resultsProject: unknown; results: Map<string, { volume?: number | null; error?: string }> } };
  viewport: { screenPoint(p: number[]): [number, number]; tintDrawn(which: 'chosen'): { id: string } | null; lookFrom(d: Vec, animate?: boolean): void };
}
type W = { __charmStudio: Hook };

test.use({ storageState: { cookies: [], origins: [] } });
const errors: string[] = [];
test.beforeEach(({ page }) => { errors.length = 0; page.on('pageerror', (e) => errors.push(e.message)); });
test.afterEach(() => expect(errors).toEqual([]));

/** Two lines that cross at (-10, 0), and a ring round a dot at (10, 0). */
async function setup(page: Page, mode: 'deboss' | 'emboss' = 'deboss'): Promise<string> {
  await page.goto('/');
  // Not by its words: "Getting ready…" has them too, and what comes after is "Ready".
  await expect(page.getByTestId('kernel-status')).toHaveClass(/kernel-ready/, { timeout: 60_000 });
  const id = await page.evaluate(async (mode) => {
    const cs = (window as unknown as W).__charmStudio;
    const circle = (r: number) => Array.from({ length: 48 }, (_, i) => [10 + r * Math.cos((i * Math.PI) / 24), r * Math.sin((i * Math.PI) / 24)]);
    const a = 0.8, l = 7, x = -10;
    const cross = [[x - l, -a], [x - a, -a], [x - a, -l], [x + a, -l], [x + a, -a], [x + l, -a], [x + l, a], [x + a, a], [x + a, l], [x - a, l], [x - a, a], [x - l, a]];
    const { stampId } = cs.commands.addCookieSet(cs.docStore, {
      name: 'Lines', mode, cutter: false, handle: false,
      artwork: { detail: [{ outer: cross, holes: [] }, { outer: circle(5), holes: [circle(3.6).reverse()] }, { outer: circle(1.5), holes: [] }], silhouette: [{ outer: [[-22, -14], [22, -14], [22, 14], [-22, 14]], holes: [] }], source: null },
    });
    await cs.kernel.whenIdle();
    cs.actions.setSelection([stampId]);
    cs.actions.fitAll();
    cs.viewport.lookFrom([0, -0.4, 1], false);
    return stampId;
  }, mode);
  return id;
}
const read = (page: Page, id: string) => page.evaluate((id) => {
  const cs = (window as unknown as W).__charmStudio;
  return { undo: cs.docStore.undoStack.length, ents: cs.docStore.project.nodes[id]?.artwork.design?.entities ?? [] };
}, id);
const count = async (page: Page, id: string) => (await read(page, id)).ents.length;
const volume = (page: Page, id: string) => page.evaluate(async (id) => {
  const cs = (window as unknown as W).__charmStudio;
  for (let k = 0; k < 300; k++) {
    await cs.kernel.whenIdle();
    const s = cs.useApp.getState(), r = s.results.get(id);
    if (s.resultsProject === cs.docStore.project && r) { if (r.error || !r.volume) throw new Error(r.error ?? 'no volume'); return r.volume; }
    await new Promise((f) => setTimeout(f, 100));
  }
  throw new Error('the model did not follow');
}, id);
/** Page point of a place on the picture in 3D. */
async function at(page: Page, id: string, x: number, y: number, up = 3): Promise<[number, number]> {
  const b = (await page.getByTestId('viewport').boundingBox())!;
  const q = await page.evaluate(({ id, x, y, up }) => {
    const cs = (window as unknown as W).__charmStudio, n = cs.docStore.project.nodes[id]!, p = n.transform.position;
    return cs.viewport.screenPoint([p[0] + (n.settings.mirror ? -x : x), p[1] + y, p[2] + n.settings.backingMm + up]);
  }, { id, x, y, up });
  return [b.x + q[0], b.y + q[1]];
}
const chosen = (page: Page) => page.evaluate(async () => (await import(/* @vite-ignore */ String('/src/state/workspace.ts'))).useWorkspace.getState().pieceSel.ids as string[]);

for (const mode of ['deboss', 'emboss'] as const) test(`the picture is taken apart and put together again by the buttons, and the ${mode === 'deboss' ? 'raised' : 'engraved'} stamp stays the same`, async ({ page }) => {
  const id = await setup(page, mode), before = await volume(page, id), start = await read(page, id);
  await page.getByTestId('tool-ungroup').click();
  await expect.poll(() => count(page, id)).toBe(4);
  const apart = await read(page, id);
  expect(apart.undo).toBe(start.undo + 1);
  // What touched nothing is as it was; the crossing gave two lines, not four.
  expect(await chosen(page)).toHaveLength(4);
  expect(Math.abs((await volume(page, id)) / before - 1)).toBeLessThan(1e-4);
  // One row in the list, which opens.
  await expect(page.getByTestId('tree-lines')).toHaveCount(1);
  await expect(page.getByTestId('tree-lines')).toContainText('4 pieces');
  await expect(page.locator('[data-testid^="tree-piece-"]')).toHaveCount(0);

  await page.getByTestId('tool-group').click();
  await expect.poll(async () => (await read(page, id)).undo).toBe(start.undo + 2);
  expect(await count(page, id)).toBe(3);
  expect(Math.abs((await volume(page, id)) / before - 1)).toBeLessThan(1e-9);
  await page.keyboard.press('Control+z');
  await expect.poll(() => count(page, id)).toBe(4);
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await read(page, id)).undo).toBe(start.undo);
});

test('one line is chosen by a click in 3D, moved alone, and has nothing more to ungroup; the keys do the same as the buttons', async ({ page }) => {
  const id = await setup(page);
  await page.getByTestId('viewport').hover();
  await page.keyboard.press('Control+Shift+G');
  await expect.poll(() => count(page, id)).toBe(4);
  await volume(page, id);
  const all = (await read(page, id)).ents;
  await page.keyboard.press('Escape');
  await page.mouse.click(...(await at(page, id, -15, 0)));
  await expect.poll(async () => (await chosen(page)).length).toBe(1);
  await expect.poll(() => page.evaluate(() => (window as unknown as W).__charmStudio.viewport.tintDrawn('chosen')?.id ?? null)).toBe(id);
  await expect(page.getByTestId('tool-ungroup')).toBeDisabled();
  await expect(page.getByTestId('tool-group')).toBeDisabled();
  const [one] = await chosen(page);
  await page.keyboard.press('ArrowUp');
  await expect.poll(async () => JSON.stringify((await read(page, id)).ents.find((e) => e.id === one))).not.toBe(JSON.stringify(all.find((e) => e.id === one)));
  const now = (await read(page, id)).ents;
  for (const e of all) if (e.id !== one) expect(now.find((x) => x.id === e.id)).toEqual(e);

  // The line across it as well, and Ctrl+G: chosen together from then on.
  await page.keyboard.down('Shift');
  await page.mouse.click(...(await at(page, id, -10, -5)));
  await page.keyboard.up('Shift');
  await expect.poll(async () => (await chosen(page)).length).toBe(2);
  await page.keyboard.press('Control+g');
  await expect.poll(async () => (await read(page, id)).ents.filter((e) => e.groupId).length).toBe(2);
  await page.keyboard.press('Escape');
  await page.mouse.click(...(await at(page, id, -10, -5)));
  await expect.poll(async () => (await chosen(page)).length).toBe(2);
});

test('the right-click menus of the 3D view and the picture', async ({ page }) => {
  const id = await setup(page);
  await expect(page.getByTestId('tool-ungroup')).toBeVisible();
  await page.mouse.click(...(await at(page, id, -15, 0)), { button: 'right' });
  await page.getByTestId('menu-piece-ungroup').click();
  await expect.poll(() => count(page, id)).toBe(4);
  await volume(page, id);
  await page.mouse.click(...(await at(page, id, -15, 0)), { button: 'right' });
  await page.getByTestId('menu-piece-group').click();
  await expect.poll(() => count(page, id)).toBe(3);

  await page.getByTestId('view-2d').click();
  const spot = async (x: number, y: number) => { const b = (await page.getByTestId('artwork-canvas').boundingBox())!; const p = await page.evaluate(([x, y]) => { const svg = document.querySelector('[data-testid="artwork-canvas"]') as SVGSVGElement, g = document.querySelector('[data-testid^="artwork-piece-"]') as SVGGraphicsElement, q = svg.createSVGPoint(); q.x = x!; q.y = y!; const r = q.matrixTransform(g.getScreenCTM()!); return [r.x, r.y] as [number, number]; }, [x, y]); expect(p[0]).toBeGreaterThan(b.x); return p; };
  await page.mouse.click(...(await spot(-15, 0)), { button: 'right' });
  await page.getByTestId('menu-ungroup').click();
  await expect.poll(() => count(page, id)).toBe(4);
});

test('the pieces stay after saving and opening', async ({ page }) => {
  await page.addInitScript(() => { delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker; });
  const id = await setup(page);
  await page.getByTestId('tool-ungroup').click();
  await expect.poll(() => count(page, id)).toBe(4);
  const v = await volume(page, id), was = (await read(page, id)).ents;
  const [download] = await Promise.all([page.waitForEvent('download'), page.evaluate(async () => { (await import(/* @vite-ignore */ String('/src/state/actions.ts'))).saveProject?.(); }).then(() => undefined)]);
  const buffer = await readFile((await download.path())!);
  await page.getByTestId('open-input').setInputFiles({ name: 'lines.wcad', mimeType: 'application/json', buffer });
  await expect.poll(async () => (await read(page, id)).undo).toBe(0);
  expect((await read(page, id)).ents).toEqual(was);
  expect(Math.abs((await volume(page, id)) / v - 1)).toBeLessThan(1e-9);
  const list = page.locator('[data-testid^="tree-pieces-toggle-"]');
  if (!(await list.count())) await page.locator('[role="treeitem"]').first().click();
  if ((await list.getAttribute('aria-expanded')) !== 'true') await list.click();
  await expect(page.getByTestId('tree-lines')).toContainText('4 pieces');
});

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true, viewport: { width: 1180, height: 820 } });
  test('Ungroup and Group by finger', async ({ page }) => {
    const id = await setup(page);
    await page.getByTestId('tool-ungroup').tap();
    await expect.poll(() => count(page, id)).toBe(4);
    const box = (await page.getByTestId('tool-group').boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(32);
    await page.getByTestId('tool-group').tap();
    await expect.poll(() => count(page, id)).toBe(3);
  });
});
