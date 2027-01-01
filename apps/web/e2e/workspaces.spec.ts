/** W-61: three workspaces, each with its own row of open designs; tools left, objects and their properties right. SHOTS=<folder> saves pictures. */
import AxeBuilder from './axe';
import { expect, test, type Page } from '@playwright/test';
import { openIn } from './openIn';
import { toEdit, toSplit } from './places';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 } });
test.setTimeout(150_000);
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });

type Node = { name: string; kind: string; op?: string; parentId: string | null; transform: { position: number[] } };
type Cs = {
  docStore: { project: { name: string; rootIds: string[]; nodes: Record<string, Node> }; canUndo: boolean };
  useApp: { getState(): { selection: string[]; results: Map<string, { bounds?: { min: number[]; max: number[] }; error?: string }> } };
  actions: { addPrimitive(kind: string): Promise<void>; newProject(): void };
  kernel: { whenIdle(): Promise<void> };
  commands: { addPrimitive(s: unknown, kind: string, o: object): string };
};
const cs = () => (window as unknown as { __charmStudio: Cs }).__charmStudio;
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };
async function start(page: Page, tab: string, theme: 'light' | 'dark' = 'light') {
  await page.addInitScript((t) => { if (!localStorage.getItem('charm-studio:workspace')) localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })); }, theme);
  await page.goto('/');
  await page.waitForFunction(() => !!(window as unknown as { __charmStudio?: Cs }).__charmStudio?.kernel);
  if (tab === 'splitter') await toSplit(page); else await page.getByTestId(`tab-${tab}`).click();
}
const names = (page: Page) => page.evaluate(`(${cs})().docStore.project.rootIds.map((id) => (${cs})().docStore.project.nodes[id].name)`) as Promise<string[]>;
const docs = (page: Page) => page.getByTestId('doc-name').allInnerTexts();
async function heart(page: Page, shape = 'heart') {
  await page.getByTestId('welcome-shape').click();
  await page.getByTestId(`studio-shape-${shape}`).click();
  await page.getByTestId('studio-create').click({ timeout: 30_000 });
  await expect.poll(async () => (await names(page)).length).toBe(2);
}
async function fits(page: Page) {
  // A start page fades in; its colours are right when that is done.
  await page.evaluate(() => Promise.race([Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))), new Promise((r) => setTimeout(r, 1500))]));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
}

for (const [theme, width, height] of [['light', 1440, 900], ['dark', 1024, 768]] as const) {
  test(`look: every workspace (${theme}, ${width} px)`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await start(page, 'cookie', theme);
    await heart(page);
    await page.waitForTimeout(1500);
    await shot(page, `cookie-none-${theme}`);
    await page.locator('.tree-row').first().locator('.tree-label').click();
    await page.waitForTimeout(500);
    await shot(page, `cookie-${theme}`);
    await fits(page);
    await page.getByTestId('add-panel-open').click();
    await shot(page, `cookie-add-${theme}`);
    await toEdit(page);
    await page.waitForTimeout(800);
    await shot(page, `editor-${theme}`);
    await fits(page);
    await toSplit(page);
    await page.waitForTimeout(800);
    await shot(page, `splitter-${theme}`);
    await fits(page);
  });
}

test('each workspace has its own designs, and each design its own undo steps', async ({ page }) => {
  await start(page, 'cookie');
  await heart(page);
  expect(await docs(page)).toEqual(['Heart']);
  await page.getByTestId('doc-new').click();
  expect(await docs(page)).toEqual(['Heart', 'New design']);
  await expect(page.getByTestId('welcome')).toBeVisible();
  await heart(page, 'star');
  expect(await docs(page)).toEqual(['Heart', 'Star']);
  // Change the star, go to the heart and back: the step is still there to undo.
  await page.locator('.tree-row').nth(1).locator('.tree-label').click();
  await page.getByTestId('delete').click();
  await expect.poll(async () => (await names(page)).length).toBe(1);
  await page.getByTestId('doc-name').first().click();
  await expect.poll(() => names(page)).toEqual(['Heart stamp', 'Heart cutter']);
  await expect(page.locator('.doc-tab.on')).toContainText('Heart');
  await page.getByTestId('doc-name').nth(1).click();
  await expect.poll(() => names(page)).toEqual(['Star stamp']);
  await page.keyboard.press('Control+z');
  await expect.poll(() => names(page)).toEqual(['Star stamp', 'Star cutter']);

  // The 3D Editor has designs of its own. A cookie design is there when it is asked for; a new one there is not in Cookie Cutter.
  await toEdit(page);
  await expect.poll(() => docs(page)).toEqual(['New design']);
  await page.getByTestId('tab-cookie').click();
  await expect.poll(() => names(page)).toEqual(['Star stamp', 'Star cutter']);
  await page.getByTestId('doc-name').nth(1).click({ button: 'right' });
  await page.getByTestId('doc-menu-editor').click();
  // The empty one that was there is nothing to go to.
  await expect.poll(() => docs(page)).toEqual(['Star']);
  await page.getByTestId('doc-new').click();
  await page.evaluate(`(${cs})().commands.addPrimitive((${cs})().docStore, 'box', {})`);
  expect(await docs(page)).toHaveLength(2);
  await page.getByTestId('tab-cookie').click();
  expect(await docs(page)).toEqual(['Heart', 'Star']);
  await expect.poll(() => names(page)).toEqual(['Star stamp', 'Star cutter']);
  await toEdit(page);
  await expect.poll(async () => (await names(page)).length).toBe(1);

  // Nothing is lost by a reload.
  await page.waitForTimeout(1500);
  await page.reload();
  await page.waitForFunction(() => !!(window as unknown as { __charmStudio?: Cs }).__charmStudio?.kernel);
  await expect.poll(async () => (await docs(page)).length).toBe(2);
  await page.getByTestId('tab-cookie').click();
  await expect.poll(() => docs(page)).toEqual(['Heart', 'Star']);
  await page.getByTestId('doc-name').first().click();
  await expect.poll(() => names(page)).toEqual(['Heart stamp', 'Heart cutter']);
});

test('a tab is renamed in place and closed; its design stays in My designs', async ({ page }) => {
  let asked = 0;
  page.on('dialog', (d) => { asked++; void d.accept(); });
  await start(page, 'cookie');
  await heart(page);
  await page.getByTestId('doc-rename').click();
  await page.getByLabel('Project name').fill('For Easter');
  await page.keyboard.press('Enter');
  await expect.poll(() => docs(page)).toEqual(['For Easter']);
  await page.getByTestId('doc-name').dblclick();
  await page.getByLabel('Project name').fill('Not this');
  await page.keyboard.press('Escape');
  await expect.poll(() => docs(page)).toEqual(['For Easter']);
  await page.getByTestId('doc-new').click();
  await page.getByTestId('doc-name').first().click({ button: 'right' });
  await expect(page.getByTestId('doc-menu-editor')).toBeVisible();
  await page.getByTestId('doc-menu-close').click();
  await expect.poll(() => docs(page)).toEqual(['New design']);
  await expect(page.getByTestId('welcome-design')).toContainText('For Easter');
  await page.getByTestId('welcome-design').first().click();
  await expect.poll(() => docs(page)).toEqual(['For Easter']);
  expect(asked).toBe(0);
});

test('one panel: the list on top, the settings of what is chosen below it, and the keyboard goes there and back', async ({ page }) => {
  await start(page, 'cookie');
  await heart(page);
  const rows = page.locator('.tree-row'), name = page.locator('.tree-row.selected .tree-label');
  await page.evaluate(() => (window as unknown as { __charmStudio: { actions: { setSelection: (ids: string[]) => void } } }).__charmStudio.actions.setSelection([]));
  // Nothing chosen: the settings of the whole set.
  await expect(page.locator('.props')).toContainText('Parts in this set');
  await expect(name).toHaveCount(0);
  const before = (await page.locator('.parts-window').boundingBox())!, viewBefore = (await page.locator('.center').boundingBox())!;
  await rows.filter({ hasText: 'Heart cutter' }).click();
  await expect(name).toHaveText('Heart cutter');
  const list = (await page.locator('.parts-window .tree').boundingBox())!, props = (await page.locator('.props').boundingBox())!, view = (await page.locator('.center').boundingBox())!;
  // Beside the view, which keeps its size, and below the list, which stays under the pointer.
  expect(props.x).toBeGreaterThanOrEqual(view.x + view.width - 1);
  expect(props.y).toBeGreaterThanOrEqual(list.y + list.height - 1);
  expect(list.height).toBeLessThan(200);
  expect(view.width).toBe(viewBefore.width);
  expect((await page.locator('.parts-window').boundingBox())!).toEqual(before);
  // The name stays in sight while the properties scroll.
  await page.locator('.props').evaluate((e) => e.scrollTo(0, 400));
  await expect(name).toBeInViewport();
  await rows.filter({ hasText: 'Heart stamp' }).click();
  await expect(name).toHaveText('Heart stamp');
  expect(await page.locator('.props').evaluate((e) => e.scrollTop)).toBe(0);
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest('.props'))).toBe(true);
  await page.keyboard.press('Escape');
  await expect.poll(() => page.evaluate(() => document.activeElement?.className ?? '')).toContain('tree-row');
  // A wider panel.
  const d = (await page.getByTestId('right-divider').boundingBox())!;
  await page.mouse.move(d.x + 4, d.y + 300);
  await page.mouse.down();
  await page.mouse.move(d.x - 60, d.y + 300, { steps: 4 });
  await page.mouse.up();
  expect((await page.locator('.parts-window').boundingBox())!.width).toBeGreaterThan(before.width + 50);
});

test('the parts list: unpinned it waits behind a button, opens from it, and goes away again', async ({ page }) => {
  await start(page, 'cookie');
  await heart(page);
  const list = page.getByTestId('parts-window'), tile = page.getByTestId('parts-tile'), pin = page.getByTestId('parts-pin');
  await expect(pin).toHaveAttribute('aria-pressed', 'true');
  await pin.click();
  // The settings of a chosen part stay until nothing is chosen.
  await page.evaluate(() => (window as unknown as { __charmStudio: { actions: { setSelection: (ids: string[]) => void } } }).__charmStudio.actions.setSelection([]));
  await expect(list).toHaveCount(0);
  await expect(tile).toContainText('2');
  await tile.click();
  // Choosing a part and changing it keep the list; a click in the view puts it away.
  await page.locator('.tree-row').filter({ hasText: 'Heart cutter' }).locator('.tree-label').click();
  await expect(page.locator('.tree-row.selected .tree-label')).toHaveText('Heart cutter');
  await page.getByTestId('part-size').click();
  await expect(list).toBeVisible();
  const v = (await page.locator('.center').boundingBox())!;
  await page.mouse.click(v.x + 30, v.y + 30);
  await expect(list).toHaveCount(0);
  await expect(page.locator('.props')).toHaveCount(0);
  // Escape puts it away too. It is remembered, and pinned again it stays.
  await tile.click();
  await expect(page.locator('.tree-row').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(tile).toBeFocused();
  await page.waitForTimeout(800);
  await page.reload();
  await tile.click();
  await pin.click();
  await page.mouse.click(v.x + 30, v.y + 30);
  await expect(list).toBeVisible();
});

test('3D Splitter: choose a design, cut a part in two, and undo it', async ({ page }) => {
  await start(page, 'splitter');
  await expect(page.getByTestId('split-start')).toBeVisible();
  await fits(page);
  await shot(page, 'splitter-start');
  await page.getByTestId('tab-cookie').click();
  await heart(page);
  await openIn(page, 'splitter');
  await page.locator('.tree-row').filter({ hasText: 'Heart stamp' }).locator('.tree-label').click();
  await expect(page.getByTestId('cut-x')).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('cut-y').click();
  await shot(page, 'splitter-ready');
  await page.getByTestId('cut-go').click();
  await expect.poll(() => names(page), { timeout: 60_000 }).toEqual(['Heart stamp part 1', 'Heart stamp part 2', 'Heart cutter']);
  await page.evaluate(`(${cs})().kernel.whenIdle()`);
  await page.waitForTimeout(1500);
  await shot(page, 'splitter-cut');
  // The halves do not lie in each other's way.
  const boxes = await page.evaluate(`(() => { const c = (${cs})(); return c.docStore.project.rootIds.slice(0, 2).map((id) => c.useApp.getState().results.get(id)); })()`) as { bounds: { min: number[]; max: number[] }; error?: string }[];
  expect(boxes.map((b) => b.error)).toEqual([undefined, undefined]);
  const [a, b] = boxes.map((x) => x.bounds) as [{ min: number[]; max: number[] }, { min: number[]; max: number[] }];
  expect([0, 1].some((k) => a.max[k]! < b.min[k]! || b.max[k]! < a.min[k]!)).toBe(true);
  // The cookie keeps the size it was cut at; the two pieces go back together in one click, here and in Cookie Cutter.
  await page.locator('.tree-row').filter({ hasText: 'part 2' }).locator('.tree-label').click();
  await page.getByTestId('part-uncut').click();
  await expect.poll(() => names(page)).toEqual(['Heart stamp', 'Heart cutter']);
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await names(page)).length).toBe(3);
  await page.getByTestId('tab-cookie').click();
  await page.locator('.tree-row').filter({ hasText: 'Heart cutter' }).locator('.tree-label').click();
  await expect(page.getByTestId('part-cut')).toBeVisible();
  await shot(page, 'cookie-cut');
  await page.getByTestId('part-uncut').click();
  await expect.poll(() => names(page)).toEqual(['Heart stamp', 'Heart cutter']);
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await names(page)).length).toBe(3);
  await page.keyboard.press('Control+z');
  await expect.poll(() => names(page)).toEqual(['Heart stamp', 'Heart cutter']);
});

test('3D Splitter: a heart is cut twice, and a cut that would spoil a part is refused and changes nothing', async ({ page }) => {
  await start(page, 'cookie');
  await heart(page);
  await openIn(page, 'splitter');
  const choose = (name: string) => page.locator('.tree-row').filter({ hasText: name }).first().locator('.tree-label').click(), go = page.getByTestId('cut-go');
  const volumes = () => page.evaluate(`(() => { const c = (${cs})(), r = c.useApp.getState().results; return c.docStore.project.rootIds.filter((id) => c.docStore.project.nodes[id].name.includes('stamp')).map((id) => r.get(id)?.error ?? r.get(id)?.volume); })()`) as Promise<number[]>;
  await choose('Heart stamp');
  await expect(go).toBeEnabled({ timeout: 30_000 });
  const [whole] = await volumes(), before = await page.evaluate(`JSON.stringify((${cs})().docStore.project)`);
  // The kernel finds that the pieces would not be the part.
  await page.evaluate(`(() => { const k = (${cs})().kernel; k.canCut = async () => false; })()`);
  await go.click();
  await expect(page.getByText('The part cannot be cut here without damage, so nothing was changed. Move the cut a little and try again.')).toBeVisible();
  await expect(go).toHaveText('Cut into two parts');
  expect(await page.evaluate(`JSON.stringify((${cs})().docStore.project)`)).toBe(before);
  // A cut that takes long can be given up.
  await page.evaluate(`(() => { (${cs})().kernel.canCut = () => new Promise(() => {}); })()`);
  await go.click();
  await expect(go).toHaveText('Cutting…');
  await page.getByTestId('cut-stop').click();
  await expect(page.getByText('Stopped. Nothing was cut.')).toBeVisible();
  await expect(page.getByTestId('cut-stop')).toHaveCount(0);
  expect(await page.evaluate(`JSON.stringify((${cs})().docStore.project)`)).toBe(before);
  await page.evaluate(`(() => { delete (${cs})().kernel.canCut; })()`);
  await expect(go).toBeEnabled({ timeout: 60_000 });
  await go.click();
  await expect.poll(async () => (await names(page)).length, { timeout: 60_000 }).toBe(3);
  await choose('part 1');
  await page.getByTestId('cut-y').click();
  await expect(go).toBeEnabled({ timeout: 30_000 });
  await go.click();
  await expect.poll(async () => (await names(page)).length, { timeout: 60_000 }).toBe(4);
  await page.evaluate(`(${cs})().kernel.whenIdle()`);
  await expect.poll(async () => (await volumes()).filter((v) => v > 1).length, { timeout: 30_000 }).toBe(3);
  expect((await volumes()).reduce((n, v) => n + v, 0)).toBeCloseTo(whole!, 2);
  await page.waitForTimeout(1000);
  await shot(page, 'splitter-cut-twice');
  await fits(page);
});

test('what was started in one design never ends up in another, and a closed design takes its page along', async ({ page }) => {
  await start(page, 'cookie');
  await heart(page);
  // A shape is asked for, and another design is opened before its place is known.
  await page.evaluate(`(async () => { const c = (${cs})(); c.commands.addPrimitive(c.docStore, 'box', {}); const adding = c.actions.addPrimitive('cylinder'); c.actions.newProject(); await adding; })()`);
  expect(await names(page)).toEqual([]);
  await expect(page.getByText(/another design was opened before this was ready/)).toBeVisible();
  await page.getByTestId('doc-name').first().click();
  await expect.poll(async () => (await names(page)).length).toBe(3);
  // The box had no place yet when its design was left. It gets one now.
  const apart = () => page.evaluate(`(() => { const c = (${cs})(); const b = c.docStore.project.rootIds.map((id) => c.useApp.getState().results.get(id)?.bounds); return b.every((x) => !!x) && b.every((x, i) => b.slice(i + 1).every((y) => [0, 1].some((k) => x.max[k] <= y.min[k] || y.max[k] <= x.min[k]))); })()`);
  await expect.poll(apart, { timeout: 30_000 }).toBe(true);
  await page.locator('.tree-row').filter({ hasText: 'Heart stamp' }).locator('.tree-label').click();
  await page.getByTestId('set-more-sizes').click();
  await expect(page.locator('.app.page-open')).toBeVisible();
  await page.getByTestId('doc-close').first().click();
  await expect.poll(() => docs(page)).toEqual(['New design']);
  await expect(page.locator('.app.page-open')).toHaveCount(0);
  await expect(page.getByTestId('welcome')).toBeVisible();
});

test('Escape in the name keeps the old one; Move works in the 3D Splitter, which is always in 3D', async ({ page }) => {
  await start(page, 'cookie');
  await heart(page);
  await page.locator('.tree-row').filter({ hasText: 'Heart stamp' }).locator('.tree-label').click();
  await page.getByTestId('row-menu').click();
  await page.getByTestId('menu-rename').click();
  await page.getByLabel('Part name').fill('Something else');
  await page.keyboard.press('Escape');
  await expect(page.locator('.tree-row.selected .tree-label')).toHaveText('Heart stamp');
  expect(await names(page)).toEqual(['Heart stamp', 'Heart cutter']);
  await page.getByTestId('view-2d').click();
  await openIn(page, 'splitter');
  await expect(page.getByTestId('workspace')).toHaveAttribute('data-view', '3d');
  await page.locator('.tree-row').filter({ hasText: 'Heart stamp' }).locator('.tree-label').click();
  await expect(page.getByTestId('cut-go')).toBeVisible();
  await page.keyboard.press('m');
  await expect(page.getByTestId('cut-go')).toHaveCount(0);
});
