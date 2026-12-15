/**
 * W-14: the right-click menu in the 3D view and the 2D artwork view. Each action is followed to
 * the document.
 */
import { expect, test, type Page } from '@playwright/test';
const openAdd = async (p: import('@playwright/test').Page) => { if (!(await p.getByTestId('add-panel').isVisible())) await p.getByTestId('add-panel-open').click(); };

const errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
  await page.getByTestId('new-menu').click();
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
  commands: { delete: (s: unknown, ids: string[]) => unknown; setVisible: (s: unknown, ids: string[], v: boolean) => void };
  docStore: { undo: () => void; project: { rootIds: string[]; nodes: Record<string, Node> } };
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
  const at = await findPixel(page, kind);
  expect(at, `a pixel over ${kind ?? 'nothing'}`).not.toBeNull();
  return at as [number, number];
}
function findPixel(page: Page, kind: string | null): Promise<[number, number] | null> {
  return page.evaluate((want) => {
    const cs = (window as unknown as { __charmStudio: Hook }).__charmStudio;
    const r = document.querySelector('[data-testid="viewport"]')!.getBoundingClientRect();
    for (let j = 1; j < 24; j++) for (let i = 1; i < 24; i++) {
      const x = r.left + (r.width * i) / 24, y = r.top + (r.height * j) / 24;
      // Only where the canvas itself is on top (not a floating panel).
      if (document.elementFromPoint(x, y)?.tagName !== 'CANVAS') continue;
      const hit = cs.viewport.pick({ clientX: x, clientY: y }, true);
      const k = hit ? cs.docStore.project.nodes[hit.id]?.kind ?? 'other' : null;
      if (k === want || (want === 'other' && k !== null && !['stamp', 'cutter', 'handle'].includes(k))) return [x, y];
    }
    return null;
  }, kind) as Promise<[number, number] | null>;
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

  // macOS and Linux send contextmenu on press: the menu then waits for the release, and a drag
  // in between opens nothing (events sent by hand in that order, as Windows sends it on release).
  const linuxOrder = (dx: number) => page.evaluate(([px, py, d]) => {
    const el = document.elementFromPoint(px!, py!)!;
    const o = { bubbles: true, cancelable: true, button: 2, pointerId: 1, isPrimary: true };
    el.dispatchEvent(new PointerEvent('pointerdown', { ...o, buttons: 2, clientX: px, clientY: py }));
    el.dispatchEvent(new MouseEvent('contextmenu', { ...o, clientX: px, clientY: py }));
    const opened = !!document.querySelector('[data-testid="context-menu"]');
    el.dispatchEvent(new PointerEvent('pointerup', { ...o, buttons: 0, clientX: px! + d!, clientY: py }));
    return opened;
  }, [cx, cy, dx]);
  expect(await linuxOrder(40)).toBe(false);
  await page.waitForTimeout(100);
  await expect(menu).toHaveCount(0);
  expect(await linuxOrder(0)).toBe(false);
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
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

  // A menu is for one moment: a change to the document behind it (here an undo and redo from
  // outside) closes it, so a stale Delete cannot be pressed.
  await page.mouse.click(x, y, { button: 'right' });
  await expect(menu).toBeVisible();
  await page.evaluate(() => {
    const cs = (window as unknown as { __charmStudio: Hook }).__charmStudio;
    cs.commands.setVisible(cs.docStore, [cs.useApp.getState().selection[0]!], false);
    cs.docStore.undo();
  });
  await expect(menu).toHaveCount(0);

  // An unrelated object never offers someone else's artwork, though the project has one stamp.
  await openAdd(page);
  await page.getByTestId('add-box').press('Enter');
  await expect.poll(async () => (await nodes(page)).length).toBe(before.length + 1);
  // Adding moves the camera; take a pixel over the box only once the view has settled.
  // The box is drawn once the kernel has built it.
  await expect.poll(() => findPixel(page, 'other'), { timeout: 30_000 }).not.toBeNull();
  let [bx, by] = await pixelOver(page, 'other');
  for (let k = 0; k < 20; k++) {
    await page.waitForTimeout(150);
    const [nx, ny] = await pixelOver(page, 'other');
    if (nx === bx && ny === by) break;
    [bx, by] = [nx, ny];
  }
  await page.mouse.click(bx, by, { button: 'right' });
  await expect(page.getByTestId('menu-duplicate')).toBeFocused();
  await expect(page.getByTestId('menu-edit-artwork')).toHaveCount(0);
  await page.getByTestId('menu-delete').click();
  await expect.poll(async () => (await nodes(page)).map((n) => n.kind).sort()).toEqual(['cutter', 'handle', 'stamp']);

  // The keyboard goes back to where it was when the menu is dismissed with Escape.
  await page.getByTestId('toggle-right').focus();
  const [fx, fy] = await pixelOver(page, 'cutter');
  await page.evaluate(([px, py]) => document.elementFromPoint(px!, py!)!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: px, clientY: py, button: 2 })), [fx, fy]);
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(page.getByTestId('toggle-right')).toBeFocused();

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

  // Leave out and Build again change that one piece's flag and nothing else.
  const flags = () => page.evaluate(() => {
    const cs = (window as unknown as { __charmStudio: Hook }).__charmStudio;
    const st = Object.values(cs.docStore.project.nodes).find((n) => n.kind === 'stamp')!;
    return st.artwork!.design!.entities.map((e) => `${e.id}:${e.excluded ? 'out' : 'in'}`);
  });
  const f0 = await flags();
  expect(f0).toHaveLength(n0 + 1);
  expect(f0.every((f) => f.endsWith(':in'))).toBe(true);
  // The copy is the selection now (a stamp's last built piece cannot be left out, so use two).
  [x, y] = await onPiece(true);
  const pid = await page.evaluate(([px, py]) => document.elementFromPoint(px!, py!)!.getAttribute('data-piece'), [x, y]);
  await page.mouse.click(x, y, { button: 'right' });
  await expect(page.getByTestId('menu-hide')).toHaveText('Leave out of the stamp');
  await page.getByTestId('menu-hide').click();
  await expect.poll(flags).toEqual(f0.map((f) => (f.startsWith(`${pid}:`) ? `${pid}:out` : f)));
  await page.mouse.click(x, y, { button: 'right' });
  await expect(page.getByTestId('menu-hide')).toHaveText('Build again');
  await page.getByTestId('menu-hide').click();
  await expect.poll(flags).toEqual(f0);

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

test('an empty project: the menu has nothing enabled, still takes Escape, and lets no shortcut through', async ({ page }) => {
  const menu = page.getByTestId('context-menu');
  await page.evaluate(() => {
    const cs = (window as unknown as { __charmStudio: Hook }).__charmStudio;
    cs.commands.delete(cs.docStore, [...cs.docStore.project.rootIds]);
  });
  await expect.poll(async () => (await nodes(page)).length).toBe(0);
  const [x, y] = await pixelOver(page, null);
  await page.mouse.click(x, y, { button: 'right' });
  await expect(menu).toBeVisible();
  await expect(page.getByTestId('menu-fit-all')).toBeDisabled();
  await expect(menu).toBeFocused();
  // "2" would switch the workspace to the 2D view if it reached the shortcuts.
  await page.keyboard.press('2');
  await expect(page.getByTestId('workspace')).toHaveAttribute('data-view', '3d');
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
});

test('object list: right click opens the same menu, F2 renames, arrows move the selection without moving objects', async ({ page }) => {
  const rows = page.locator('[data-testid="scene-tree"] [role="treeitem"], .tree-body [role="treeitem"]');
  await expect(rows).toHaveCount(3);
  const names = await rows.locator('.tree-label').allTextContents();

  // Right click on the second row: it becomes the selection and the object menu opens with Rename.
  await rows.nth(1).click({ button: 'right' });
  await expect.poll(() => selected(page)).toEqual([await page.evaluate((n) => Object.values((window as unknown as { __charmStudio: Hook }).__charmStudio.docStore.project.nodes).find((x) => (x as unknown as { name: string }).name === n)!.kind, names[1])]);
  await expect(page.getByTestId('menu-rename')).toBeVisible();
  await expect(page.getByTestId('menu-duplicate')).toBeVisible();
  await expect(page.getByTestId('menu-delete')).toBeVisible();

  // Rename from the menu.
  await page.getByTestId('menu-rename').click();
  const input = page.locator('.tree-rename');
  await expect(input).toBeFocused();
  await input.fill('Renamed part');
  await input.press('Enter');
  await expect(rows.nth(1).locator('.tree-label')).toHaveText('Renamed part');

  // Hide from the menu, then the same item says Show and brings it back.
  await rows.nth(1).click({ button: 'right' });
  await page.getByTestId('menu-hide').click();
  await expect(rows.nth(1)).toHaveClass(/hidden-node/);
  await rows.nth(1).click({ button: 'right' });
  await expect(page.getByTestId('menu-hide')).toContainText('Show');
  await page.getByTestId('menu-hide').click();
  await expect(rows.nth(1)).not.toHaveClass(/hidden-node/);

  // Keys: Up and Down move the selection between rows; F2 renames; Escape cancels the rename.
  await rows.nth(1).click();
  await rows.nth(1).focus();
  await page.keyboard.press('ArrowDown');
  await expect(rows.nth(2)).toBeFocused();
  await expect(rows.nth(2)).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Home');
  await expect(rows.nth(0)).toBeFocused();
  await expect(rows.nth(0)).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('End');
  await expect(rows.nth(2)).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(rows.nth(1)).toHaveAttribute('aria-selected', 'true');
  const before = await nodes(page);
  await page.keyboard.press('F2');
  await expect(input).toBeFocused();
  await input.press('Escape');
  await expect(rows.nth(1).locator('.tree-label')).toHaveText('Renamed part');
  // Arrow keys on a row never moved an object.
  expect(await nodes(page)).toEqual(before);

  // The Menu key opens the menu for the focused row.
  await rows.nth(1).focus();
  await page.keyboard.press('Shift+F10');
  await expect(page.getByTestId('menu-rename')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('menu-rename')).toHaveCount(0);
});
