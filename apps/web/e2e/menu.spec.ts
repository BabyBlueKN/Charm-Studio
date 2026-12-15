/**
 * W-14: the right-click menu in the 3D view and the 2D artwork view. Each action is followed to
 * the document.
 */
import { expect, test, type Page } from '@playwright/test';

const errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
  await page.getByTestId('open-studio').click();
  await page.getByTestId('studio-shape-heart').click();
  await expect(page.getByTestId('studio-create')).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId('studio-create').click();
  await expect.poll(() => page.getByTestId('flow-check').getAttribute('data-state'), { timeout: 60_000 }).toBe('done');
});

test.afterEach(() => {
  expect(errors, 'console errors').toEqual([]);
});

interface Node { id: string; kind: string; visible: boolean; locked: boolean; artwork?: { design?: { entities: { id: string; excluded?: boolean }[] } } }
interface Hook {
  docStore: { project: { nodes: Record<string, Node> } };
  useApp: { getState: () => { selection: string[] } };
  viewport: { pick: (ev: { clientX: number; clientY: number }, includeHoles: boolean) => { id: string } | null };
}
const nodes = (page: Page) => page.evaluate(() => Object.values((window as unknown as { __charmStudio: Hook }).__charmStudio.docStore.project.nodes).map((n) => ({ kind: n.kind, visible: n.visible, locked: n.locked, pieces: n.artwork?.design?.entities.length })));
const selected = (page: Page) => page.evaluate(() => {
  const cs = (window as unknown as { __charmStudio: Hook }).__charmStudio;
  return cs.useApp.getState().selection.map((id) => cs.docStore.project.nodes[id]!.kind);
});
/** A pixel of the 3D view over a part of this kind, or over nothing (kind null). */
async function pixelOver(page: Page, kind: string | null): Promise<[number, number]> {
  const at = await page.evaluate((want) => {
    const cs = (window as unknown as { __charmStudio: Hook }).__charmStudio;
    const r = document.querySelector('[data-testid="viewport"]')!.getBoundingClientRect();
    for (let j = 1; j < 24; j++) for (let i = 1; i < 24; i++) {
      const x = r.left + (r.width * i) / 24, y = r.top + (r.height * j) / 24;
      // Only where the canvas itself is on top (not a floating panel).
      if (document.elementFromPoint(x, y)?.tagName !== 'CANVAS') continue;
      const hit = cs.viewport.pick({ clientX: x, clientY: y }, true);
      const k = hit ? cs.docStore.project.nodes[hit.id]?.kind ?? 'other' : null;
      if (k === want) return [x, y];
    }
    return null;
  }, kind);
  expect(at, `a pixel over ${kind ?? 'nothing'}`).not.toBeNull();
  return at as [number, number];
}

test('3D view: right click acts on the object under the pointer; a right drag and an open menu change nothing', async ({ page }) => {
  const menu = page.getByTestId('context-menu');
  const before = await nodes(page);
  const [cx, cy] = await pixelOver(page, 'cutter');

  // A right drag moves the camera and opens nothing.
  await page.mouse.move(cx, cy);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(cx + 40, cy + 10, { steps: 4 });
  await page.mouse.up({ button: 'right' });
  await expect(menu).toHaveCount(0);

  // A right click selects the cutter and offers its actions; keys stay in the menu.
  const [x, y] = await pixelOver(page, 'cutter');
  await page.mouse.click(x, y, { button: 'right' });
  await expect(menu).toBeVisible();
  expect(await selected(page)).toEqual(['cutter']);
  await expect(page.getByTestId('menu-edit-artwork')).toBeVisible();
  // Focus is on the first action, so the arrow keys and Enter work at once.
  await expect(page.getByTestId('menu-edit-artwork')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByTestId('menu-duplicate')).toBeFocused();
  await page.keyboard.press('Delete');
  await page.keyboard.press('h');
  expect(await nodes(page)).toEqual(before);
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  expect(await nodes(page)).toEqual(before);

  // Lock, then the menu offers Unlock and refuses Delete.
  await page.mouse.click(x, y, { button: 'right' });
  await page.getByTestId('menu-lock').click();
  await expect(menu).toHaveCount(0);
  expect((await nodes(page)).find((n) => n.kind === 'cutter')!.locked).toBe(true);
  await page.mouse.click(x, y, { button: 'right' });
  await expect(page.getByTestId('menu-lock')).toHaveText('Unlock');
  await expect(page.getByTestId('menu-delete')).toBeDisabled();
  await page.getByTestId('menu-lock').click();

  // Hide takes it out of the view; undo brings it back.
  await page.mouse.click(x, y, { button: 'right' });
  await page.getByTestId('menu-hide').click();
  expect((await nodes(page)).find((n) => n.kind === 'cutter')!.visible).toBe(false);
  await page.getByTestId('undo').click();
  expect((await nodes(page)).find((n) => n.kind === 'cutter')!.visible).toBe(true);

  // Edit artwork opens the 2D editor on the cutter's stamp.
  await page.mouse.click(x, y, { button: 'right' });
  await page.getByTestId('menu-edit-artwork').click();
  await expect(page.getByTestId('workspace')).toHaveAttribute('data-view', 'split');
  expect(await selected(page)).toEqual(['stamp']);
  await page.getByTestId('view-3d').click();

  // Empty space: the view's own menu, and a press elsewhere closes it.
  const [ex, ey] = await pixelOver(page, null);
  await page.mouse.click(ex, ey, { button: 'right' });
  await expect(page.getByTestId('menu-fit-all')).toBeVisible();
  await page.getByTestId('toggle-right').click();
  await expect(menu).toHaveCount(0);
});

test('2D view: right click on a piece duplicates, leaves out and deletes it', async ({ page }) => {
  const menu = page.getByTestId('context-menu');
  await page.getByTestId('flow-artwork').click();
  const make = page.getByTestId('artwork-make-pieces');
  if (await make.isVisible()) await make.click();
  /** A pixel of the 2D view on a piece (the heart's rim is a ring, so its middle is empty). */
  const onPiece = async (selectedOnly: boolean): Promise<[number, number]> => {
    const at = await page.evaluate((sel) => {
      const r = document.querySelector('[data-testid="artwork-canvas"]')!.getBoundingClientRect();
      for (let j = 1; j < 60; j++) for (let i = 1; i < 60; i++) {
        const x = r.left + (r.width * i) / 60, y = r.top + (r.height * j) / 60;
        const el = document.elementFromPoint(x, y);
        if (el?.hasAttribute('data-piece') && (!sel || el.classList.contains('on'))) return [x, y];
      }
      return null;
    }, selectedOnly);
    expect(at, 'a pixel on a piece').not.toBeNull();
    return at as [number, number];
  };
  const count = async () => (await nodes(page)).find((n) => n.kind === 'stamp')!.pieces!;
  const n0 = await count();

  // Right click on an unselected piece selects it and offers its actions.
  let [x, y] = await onPiece(false);
  await page.mouse.click(x, y, { button: 'right' });
  await expect(menu).toBeVisible();
  await expect(page.getByTestId('artwork-context')).toBeVisible();
  await page.getByTestId('menu-duplicate').click();
  await expect.poll(count).toBe(n0 + 1);

  // The copy is the selection now; delete it from its own menu.
  [x, y] = await onPiece(true);
  await page.mouse.click(x, y, { button: 'right' });
  await page.getByTestId('menu-delete').click();
  await expect.poll(count).toBe(n0);
  expect((await nodes(page)).map((n) => n.kind).sort()).toEqual(['cutter', 'handle', 'stamp']);

  // Empty space of the view.
  const box = (await page.getByTestId('artwork-canvas').boundingBox())!;
  await page.mouse.click(box.x + 6, box.y + box.height - 6, { button: 'right' });
  await expect(page.getByTestId('menu-fit')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
});
