/**
 * W-12: the shortcuts panel, the user's own keys and saved layouts. Keys are pressed for real and
 * followed to the document or the workspace.
 */
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from './axe';
import { openView } from './ribbon';
const openAdd = async (p: Page) => { if (!(await p.getByTestId('add-panel').isVisible())) await p.getByTestId('add-panel-open').click(); };

const errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
});

test.afterEach(() => {
  expect(errors, 'console errors').toEqual([]);
});

interface Hook {
  commands: { addCookieSet: (store: unknown, opts: unknown) => { stampId: string } };
  actions: { setSelection: (ids: string[]) => void };
  docStore: { project: { nodes: Record<string, { visible: boolean; role: string; transform: { position: number[] }; artwork?: { design?: { entities: unknown[] } } }> } };
}
const nodes = (page: Page) => page.evaluate(() => Object.values((window as unknown as { __charmStudio: Hook }).__charmStudio.docStore.project.nodes).map((n) => ({ visible: n.visible, role: n.role, x: n.transform.position[0]!, pieces: n.artwork?.design?.entities.length ?? 0 })));
const violations = async (page: Page) => (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes[0]?.target.join(' ')}`);

test('shortcuts panel: ? opens it, search, change a key, use it, resolve a conflict, reset', async ({ page }) => {
  await openAdd(page);
  await page.getByTestId('add-box').press('Enter');
  await page.keyboard.press('Control+a');

  const panel = page.getByTestId('shortcuts-panel');
  const status = page.getByTestId('shortcuts-status');
  await page.keyboard.press('?');
  await expect(panel).toBeVisible();
  const search = page.getByTestId('shortcuts-search');
  await expect(search).toBeFocused();
  await expect(page.getByTestId('shortcut-undo')).toContainText('Ctrl+Z');
  await expect(page.getByTestId('shortcut-rename')).toContainText('F2');

  // Tab stays inside, in both directions.
  for (const back of [true, false]) {
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press(back ? 'Shift+Tab' : 'Tab');
      expect(await panel.evaluate((el) => el.contains(document.activeElement) && el !== document.activeElement)).toBe(true);
    }
  }

  // Search by words or by key.
  await search.fill('zzz');
  await expect(page.getByTestId('shortcuts-none')).toBeVisible();
  await search.fill('ctrl+g');
  await expect(page.getByTestId('shortcut-group')).toBeVisible();
  await expect(page.getByTestId('shortcut-move')).toHaveCount(0);
  await search.fill('rotate');
  await expect(page.getByTestId('shortcut-rotate')).toBeVisible();
  await expect(page.getByTestId('shortcut-group')).toHaveCount(0);

  // Escape while waiting for a key only stops waiting. Enter cannot be used.
  await page.getByTestId('key-rotate').click();
  await expect(page.getByTestId('key-rotate')).toHaveText('Press a key…');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('key-rotate')).toHaveText('R');
  await page.getByTestId('key-rotate').click();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('shortcut-rotate')).toContainText('cannot be used');
  await page.keyboard.press('q');
  await expect(page.getByTestId('key-rotate')).toHaveText('Q');
  await expect(page.getByTestId('key-rotate')).toBeFocused();
  expect(await violations(page)).toEqual([]);

  // Escape closes; the new key works, the old one does nothing, and the tooltip says the new one.
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  const rotate = page.getByTestId('tool-rail').getByTitle('Rotate (Q)');
  await expect(rotate).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('r');
  await expect(rotate).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('q');
  await expect(rotate).toHaveAttribute('aria-pressed', 'true');

  // A key in use is taken over only when the user says so.
  await page.getByTestId('help').click();
  await page.getByTestId('key-drop').click();
  await page.keyboard.press('h');
  await expect(page.getByTestId('key-conflict')).toContainText('Make hole');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('key-drop')).toHaveText('D');
  await expect(panel).toBeVisible();
  await page.getByTestId('key-hide').click();
  await page.keyboard.press('h');
  await page.getByTestId('key-replace').click();
  await expect(status).toContainText('Make hole no longer uses it');
  await expect(page.getByTestId('key-hole')).toHaveText('No key');
  await page.keyboard.press('Escape');

  // The keys survive a reload, and the object menu shows them.
  await page.reload();
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
  const row = page.locator('[role="treeitem"]').first();
  await row.click();
  await page.keyboard.press('h');
  await expect.poll(() => nodes(page)).toMatchObject([{ visible: false, role: 'solid' }]);
  await row.click({ button: 'right' });
  await expect(page.getByTestId('menu-hide')).toHaveText(/Show\s*H$/);
  await page.keyboard.press('Escape');

  // Reset one, then all.
  await page.getByTestId('help').click();
  await page.getByTestId('key-reset-hole').click();
  await expect(page.getByTestId('key-hole')).toHaveText('H');
  await expect(page.getByTestId('key-hide')).toHaveText('No key');
  await page.getByTestId('keys-reset-all').click();
  await page.getByTestId('keys-reset-all').click();
  await expect(page.getByTestId('key-hide')).toHaveText('Shift+H');
  await expect(page.getByTestId('key-rotate')).toHaveText('R');
  await page.keyboard.press('Escape');
  await page.keyboard.press('r');
  await expect(page.getByTestId('tool-rail').getByTitle('Rotate (R)')).toHaveAttribute('aria-pressed', 'true');
});

test('changed keys work in the 2D artwork view, on pieces, and never on the stamp', async ({ page }) => {
  await page.evaluate(() => {
    const cs = (window as unknown as { __charmStudio: Hook }).__charmStudio;
    const rect = (x0: number, y0: number, x1: number, y1: number) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    const { stampId } = cs.commands.addCookieSet(cs.docStore, { name: 'Probe', artwork: { detail: [{ outer: rect(-8, -8, -2, -2), holes: [] }, { outer: rect(3, 3, 9, 8), holes: [] }], silhouette: [{ outer: rect(-20, -20, 20, 20), holes: [] }], source: null }, cutter: false, handle: false });
    cs.actions.setSelection([stampId]);
  });
  await page.keyboard.press('3');
  await page.getByTestId('artwork-make-pieces').click();
  await expect.poll(async () => (await nodes(page))[0]!.pieces).toBe(2);
  const x = (await nodes(page))[0]!.x;

  // Duplicate moves to J; Delete takes over Ctrl+D; the left panel gets a key of its own.
  await page.getByTestId('help').click();
  await page.getByTestId('key-duplicate').click();
  await page.keyboard.press('j');
  await page.getByTestId('key-delete').click();
  await page.keyboard.press('Control+d');
  await page.getByTestId('key-toggleLeft').click();
  await page.keyboard.press('Control+b');
  await page.getByTestId('key-undo').click();
  await page.keyboard.press('u');
  await page.keyboard.press('Escape');

  await page.getByTestId('artwork-canvas').focus();
  await page.keyboard.press('Control+a');
  await expect(page.getByTestId('piece-size')).toContainText('2 pieces');
  await page.keyboard.press('j');
  await expect.poll(async () => (await nodes(page))[0]!.pieces).toBe(4);
  await page.keyboard.press('u');
  await expect.poll(async () => (await nodes(page))[0]!.pieces).toBe(2);
  // The old keys mean nothing now.
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Delete');
  expect((await nodes(page))[0]!.pieces).toBe(2);
  // Focus outside the editor with pieces selected: the same.
  await page.keyboard.press('Control+a');
  await page.getByTestId('toggle-right').focus();
  await page.keyboard.press('j');
  await expect.poll(async () => (await nodes(page))[0]!.pieces).toBe(4);
  // Delete with its new key removes the copies, not the stamp.
  await page.getByTestId('artwork-canvas').focus();
  await page.keyboard.press('Control+d');
  await expect.poll(async () => (await nodes(page))[0]!.pieces).toBe(2);
  await page.keyboard.press('Control+d');
  expect(await nodes(page)).toHaveLength(1);
  expect((await nodes(page))[0]!.x).toBe(x);
  // A workspace command works from inside the editor too.
  await page.keyboard.press('Control+b');
  await expect(page.locator('.parts-window .tree')).toHaveCount(0);
});

test('layouts: save the arrangement, switch to a built-in one and back, also after a reload', async ({ page }) => {
  const ws = page.getByTestId('workspace');
  const list = page.locator('.parts-window .tree');
  const right = page.locator('.props');
  // How wide the properties are: they lie over the edge of the view.
  const width = async () => -Math.round((await right.boundingBox())!.width);
  // The properties are there once something is chosen; the 2D view is there for a stamp.
  await page.evaluate(() => {
    const w = (window as unknown as { __charmStudio: { docStore: unknown; commands: { addCookieSet: (...a: unknown[]) => { stampId: string } }; actions: { setSelection: (ids: string[]) => void } } }).__charmStudio;
    const r = (x: number, y: number) => ({ outer: [[-x, -y], [x, -y], [x, y], [-x, y]], holes: [] });
    w.actions.setSelection([w.commands.addCookieSet(w.docStore, { name: 'Bar', artwork: { detail: [r(12, 1.5)], silhouette: [r(20, 20)], source: null } }).stampId]);
  });
  await page.waitForTimeout(300);
  const usual = await width();

  // Arrange by hand: a wider right side, no properties, split view.
  const d = (await page.getByTestId('right-divider').boundingBox())!;
  await page.mouse.move(d.x + 5, d.y + 200);
  await page.mouse.down();
  await page.mouse.move(d.x - 80, d.y + 200, { steps: 4 });
  await page.mouse.up();
  const wide = await width();
  expect(wide).toBeLessThan(usual - 50);
  await page.getByTestId('toggle-right').click();
  await page.getByTestId('view-split').click();

  await openView(page);
  await page.getByTestId('layouts').click();
  const menu = page.getByTestId('layout-menu');
  expect(await violations(page)).toEqual([]);
  await page.getByTestId('layout-name').fill('Default');
  await page.getByTestId('layout-save').click();
  await expect(menu.getByRole('alert')).toContainText('built-in');
  // Letters typed here are a name, not shortcuts.
  await page.getByTestId('layout-name').fill('');
  await page.getByTestId('layout-name').pressSequentially('My 2 desk');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('layout-My 2 desk')).toHaveAttribute('aria-pressed', 'true');
  await expect(ws).toHaveAttribute('data-view', 'split');

  await page.getByTestId('layout-Default').click();
  await expect(menu).toHaveCount(0);
  await expect(page.getByTestId('layouts')).toBeFocused();
  await expect(ws).toHaveAttribute('data-view', '3d');
  await expect(right).toBeVisible();
  expect(await width()).toBe(usual);

  await page.reload();
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
  await openView(page);
  await page.getByTestId('layouts').click();
  await expect(page.getByTestId('layout-Default')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('layout-My 2 desk').click();
  await expect(ws).toHaveAttribute('data-view', 'split');
  await expect(right).toHaveCount(0);
  // The tools of the view stay open for the next choice, over the list of parts. Escape folds them, as a click beside them does.
  await expect(page.getByTestId('layouts')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('layouts')).toHaveCount(0);
  // The reload let go of the part. Choosing it opens its properties, as wide as they were kept.
  await page.locator('.parts-window .tree-row').first().locator('.tree-label').click();
  await expect(right).toBeVisible();
  await page.waitForTimeout(300);
  expect(await width()).toBe(wide);

  await openView(page);
  await page.getByTestId('layouts').click();
  await page.getByTestId('layout-Artwork editing').click();
  await expect(ws).toHaveAttribute('data-view', 'split');
  await expect(list).toBeVisible();
  await expect(right).toBeVisible();

  await openView(page);
  await page.getByTestId('layouts').click();
  await page.getByTestId('layout-delete-My 2 desk').click();
  await expect(page.getByTestId('layout-My 2 desk')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(page.getByTestId('layouts')).toBeFocused();
});

test('the labels in the 2D and 3D views show the changed keys, and none for an action without a key', async ({ page }) => {
  const setKey = async (id: string, press: string) => {
    await page.getByTestId(`key-${id}`).click();
    await page.keyboard.press(press);
    await expect(page.getByTestId(`key-${id}`)).not.toHaveText('Press a key…');
  };
  /** Build on the top of a box until the message says this (the app may still be working on the design). */
  const buildSays = (text: string) => expect(async () => {
    await page.evaluate(async () => {
      interface Box { min: number[]; max: number[] }
      const cs = (window as unknown as { __charmStudio: { docStore: { project: { nodes: Record<string, { kind: string }> } }; kernel: { whenIdle: () => Promise<unknown> }; useApp: { getState: () => { results: Map<string, { bounds: Box }> } }; commands: { addPrimitive: (...a: unknown[]) => string }; actions: { setWorkplaneFromHit: (h: unknown) => Promise<void> } } }).__charmStudio;
      const id = Object.entries(cs.docStore.project.nodes).find(([, n]) => n.kind === 'primitive')?.[0] ?? cs.commands.addPrimitive(cs.docStore, 'box', {});
      await cs.kernel.whenIdle();
      const { min, max } = cs.useApp.getState().results.get(id)!.bounds;
      await cs.actions.setWorkplaneFromHit({ id, point: [(min[0]! + max[0]!) / 2, (min[1]! + max[1]!) / 2, max[2]!], normal: [0, 0, 1] });
    });
    await expect(page.getByText(text).first()).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 20_000 });

  // A ring as one closed line, being cut.
  await page.evaluate(() => {
    const cs = (window as unknown as { __charmStudio: Hook }).__charmStudio;
    const circle = (r: number, cw = false) => Array.from({ length: 72 }, (_, i) => { const a = ((cw ? -1 : 1) * 2 * Math.PI * i) / 72; return [r * Math.cos(a), r * Math.sin(a)]; });
    const { stampId } = cs.commands.addCookieSet(cs.docStore, { name: 'Probe', artwork: { detail: [{ outer: circle(8), holes: [circle(7, true)] }], silhouette: [{ outer: circle(25), holes: [] }], source: null }, cutter: false, handle: false });
    cs.actions.setSelection([stampId]);
  });
  await page.keyboard.press('3');
  await page.getByTestId('artwork-make-pieces').click();
  await page.getByTestId('artwork-canvas').focus();
  await page.keyboard.press('Control+a');
  await page.getByTestId('design-make-lines').click();
  await page.getByTestId('artwork-cut-start').click();
  const apply = page.getByTestId('artwork-cut-apply');
  const side = page.getByTestId('artwork-cut-side');
  await expect(apply).toHaveAttribute('title', 'Delete the highlighted part (Enter)');
  await expect(side).toHaveAttribute('title', 'Remove the other part of the loop (O)');

  await page.getByTestId('help').click();
  await setKey('cutApply', 'x');
  await setKey('cutSide', 'y');
  await setKey('workplane', 'j');
  await setKey('selectAll', 'Control+j');
  await setKey('fitAll', 'q');
  await setKey('fit', 'z');
  await page.keyboard.press('Escape');
  await expect(apply).toHaveAttribute('title', 'Delete the highlighted part (X)');
  await expect(side).toHaveAttribute('title', 'Remove the other part of the loop (Y)');
  await page.getByTestId('artwork-cut-cancel').click();

  // The menus on empty space, in both views.
  await page.getByTestId('artwork-canvas').click({ button: 'right', position: { x: 90, y: 90 } });
  await expect(page.getByTestId('menu-select-all').locator('kbd')).toHaveText('Ctrl+J');
  await expect(page.getByTestId('menu-fit').locator('kbd')).toHaveText('Z');
  await page.keyboard.press('Escape');
  const view = (await page.getByTestId('viewport').boundingBox())!;
  await page.getByTestId('viewport').click({ button: 'right', position: { x: view.width / 2, y: view.height - 60 } });
  await expect(page.getByTestId('menu-select-all').locator('kbd')).toHaveText('Ctrl+J');
  await expect(page.getByTestId('menu-fit-all').locator('kbd')).toHaveText('Q');
  await page.keyboard.press('Escape');

  await buildSays('To go back, press J and click an empty spot.');

  // Another action takes the key: the first one has none, and no label names one.
  await page.getByTestId('help').click();
  await page.getByTestId('key-fitAll').click();
  await page.keyboard.press('j');
  await page.getByTestId('key-replace').click();
  await page.keyboard.press('Escape');
  await buildSays('To go back, choose Surface and click an empty spot.');
});
