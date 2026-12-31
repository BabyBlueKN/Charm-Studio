/** The 3D Editor is for making and editing 3D models, and looks like that at first sight (owner, 2026-12-24): slim tools, an obvious way to open a 3D file, no cookie steps, no empty 2D page. */
import { openIn } from './openIn';
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from './axe';
import { toEdit, placed } from './places';
import { openCard } from './open';
import { openTools, openView, ribbonTool } from './ribbon';

const id = (page: Page, t: string) => page.getByTestId(t);
const roots = (page: Page) => page.evaluate(() => { const { nodes, rootIds } = window.__charmStudio!.docStore!.project; return rootIds.map((i) => (nodes[i] as { kind: string }).kind); });
const errors: string[] = [];
async function start(page: Page, stored: Record<string, unknown> = {}) {
  await page.addInitScript((s) => { for (const [k, v] of Object.entries(s)) if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify(v)); }, stored);
  await page.goto('/');
  await expect(id(page, 'kernel-status')).toContainText('ready', { timeout: 60_000 });
}
/** A stamp with a cutter, chosen. */
const addSet = (page: Page, name = 'Bar') => page.evaluate((name) => {
  const w = window.__charmStudio as unknown as { docStore: unknown; commands: { addCookieSet: (...a: unknown[]) => { stampId: string } }; actions: { setSelection: (ids: string[]) => void } };
  const r = (x: number, y: number) => ({ outer: [[-x, -y], [x, -y], [x, y], [-x, y]], holes: [] });
  w.actions.setSelection([w.commands.addCookieSet(w.docStore, { name, artwork: { detail: [r(12, 1.5)], silhouette: [r(20, 20)], source: null } }).stampId]);
}, name);
/** A tetrahedron, 30 mm high. */
const STL = `solid t\n${[[0, 1, 2], [0, 3, 1], [1, 3, 2], [2, 3, 0]].map((t) => `facet normal 0 0 0\nouter loop\n${t.map((i) => `vertex ${[[0, 0, 0], [0, 20, 0], [20, 0, 0], [5, 5, 30]][i]!.join(' ')}`).join('\n')}\nendloop\nendfacet`).join('\n')}\nendsolid t\n`;
/** Hold a file over the window, or let go of it there. */
const drag = (page: Page, type: 'dragover' | 'drop', name: string, text: string, on = 'body') => page.evaluate(([type, name, text, on]) => {
  const dataTransfer = new DataTransfer();
  dataTransfer.items.add(new File([text!], name!));
  document.querySelector(on!)!.dispatchEvent(new DragEvent(type!, { dataTransfer, bubbles: true, cancelable: true }));
}, [type, name, text, on]);

test.beforeEach(({ page }) => { errors.length = 0; page.on('pageerror', (e) => errors.push(e.message)); });
test.afterEach(() => expect(errors).toEqual([]));

test('empty: the tools with their names and without scrolling, 3D even after "2D" was chosen, no cookie steps, and a file or a shape to start with', async ({ page }) => {
  // What a browser kept from before: the steps on, which was the default, and the 2D view.
  await start(page, { 'charm-studio:workspace': { view: '2d', flowOpen: true }, 'charm-studio:layouts': [{ name: 'Mine', arrangement: { view: 'split', flowOpen: true } }], 'charm-studio:ribbon': { order: ['measure'], hidden: ['edges'], folded: ['shapes'] } });
  await expect(id(page, 'workspace')).toHaveAttribute('data-view', '3d');
  for (const t of ['flowbar', 'view-switch', 'artwork-view']) await expect(id(page, t)).toHaveCount(0);
  for (const [width, height] of [[1440, 900], [1280, 720]] as const) {
    await page.setViewportSize({ width, height });
    const rail = await id(page, 'tool-rail').evaluate((e) => ({ wide: e.getBoundingClientRect().width, over: e.scrollHeight - e.clientHeight, sideways: e.scrollWidth - e.clientWidth }));
    // As wide as the panel of every other step, so that the model stays where it is.
    expect(rail.wide).toBeGreaterThanOrEqual(280);
    expect(rail.wide).toBeLessThanOrEqual(331);
    expect([rail.over, rail.sideways]).toEqual([0, 0]);
    for (const t of ['add-panel-open', 'rail-open', 'tool-move', 'tool-turn', 'tool-resize', 'rb-box', 'rb-cylinder', 'rb-sphere', 'rb-cone', 'rb-text', 'tab-sketch', 'rb-head-measure', 'rb-names']) await expect(id(page, t)).toBeInViewport({ ratio: 1 });
    await expect(id(page, 'welcome')).toBeInViewport({ ratio: 1 });
  }
  // A layout of one's own brings back its view and widths, and no steps.
  await openView(page);
  await id(page, 'layouts').click();
  await id(page, 'layout-Mine').click();
  await expect(id(page, 'flowbar')).toHaveCount(0);
  await expect(id(page, 'workspace')).toHaveAttribute('data-view', '3d');
  await page.keyboard.press('Escape');
  // The key for the 2D view says why there is none.
  await page.locator('body').press('2');
  await expect(page.getByText(/This design has no stamp/)).toBeVisible();
  await expect(id(page, 'artwork-view')).toHaveCount(0);

  await id(page, 'start-cylinder').click();
  await expect.poll(() => roots(page)).toEqual(['primitive']);
  await expect(id(page, 'welcome')).toHaveCount(0);
});

test('a 3D file opens from the tools, the start card and the list, and by dropping it anywhere', async ({ page }) => {
  await start(page);
  for (const [press, input] of [['rail-open', 'rail-open-input'], ['welcome-open', 'welcome-open-input'], ['empty-open', 'empty-open-input']] as const) {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), id(page, press).click()]);
    expect(await chooser.element().getAttribute('data-testid')).toBe(input);
    for (const kind of ['.stl', '.obj', '.glb', '.3mf', '.step']) expect(await chooser.element().getAttribute('accept')).toContain(kind);
  }
  // From Add it comes into this design, and its size is asked.
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), id(page, 'add-panel-open').click().then(() => id(page, 'add-file').click())]);
  await chooser.setFiles({ name: 'tip.stl', mimeType: 'model/stl', buffer: Buffer.from(STL) });
  await id(page, 'open-shapes').click();
  await expect.poll(() => roots(page)).toEqual(['mesh']);

  // Dropped on the tools, which take no files themselves.
  await drag(page, 'dragover', 'second.stl', STL, '[data-testid="tool-rail"]');
  await expect(id(page, 'drop-3d')).toBeVisible();
  await drag(page, 'drop', 'second.stl', STL, '[data-testid="tool-rail"]');
  await expect(id(page, 'drop-3d')).toHaveCount(0);
  // One model of triangles opens at Prepare, and what was there stays in its tab.
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 60_000 });
  await expect(id(page, 'tile-prepare')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.doc-tab')).toHaveCount(2);
  // A file it cannot use: it says so, and the app stays.
  await drag(page, 'drop', 'notes.txt', 'hello');
  await expect(page.getByText(/This file cannot be opened here/)).toBeVisible();
  await expect(id(page, 'model-height')).toBeVisible();
  await toEdit(page);
  await expect.poll(() => roots(page), { timeout: 60_000 }).toEqual(['mesh']);
});

test('the slim column by mouse and keyboard: names, groups beside it, and the wider tools with names', async ({ page }) => {
  await start(page, { 'charm-studio:ribbon': { order: ['shapes', 'combine'], hidden: ['arrange'], folded: ['edges'], slim: true } });
  const rail = id(page, 'tool-rail'), nameOf = (t: string) => id(page, t).locator('span').first();
  await expect(nameOf('tool-move')).toBeHidden();
  await id(page, 'tool-move').hover();
  await expect(nameOf('tool-move')).toBeVisible();
  await expect(rail.getByRole('button', { name: 'Move', exact: true })).toHaveAttribute('title', 'Move (M)');
  // Tab goes down the column; the one with the focus shows its name too.
  await id(page, 'add-panel-open').focus();
  const order: string[] = [];
  for (let i = 0; i < 5; i++) { order.push(await page.evaluate(() => (document.activeElement as HTMLElement).dataset['testid']!)); await page.keyboard.press('Tab'); }
  expect(order).toEqual(['add-panel-open', 'rail-open', 'tool-move', 'tool-turn', 'tool-resize']);
  await expect(nameOf('rb-box')).toBeVisible();

  await id(page, 'rb-box').press('Enter');
  await expect.poll(() => roots(page)).toHaveLength(1);
  await id(page, 'rb-fold-edges').press('Enter');
  await expect(id(page, 'rb-fold-edges')).toHaveAttribute('aria-expanded', 'true');
  await expect(id(page, 'rb-shell')).toHaveText('Hollow');
  await page.keyboard.press('Escape');
  await expect(id(page, 'rb-shell')).toHaveCount(0);
  await expect(id(page, 'rb-fold-edges')).toBeFocused();
  // A hidden group is the last one, and its tools are there.
  expect(await rail.locator('[data-testid^="rb-fold-"]').last().getAttribute('data-testid')).toBe('rb-fold-arrange');
  await ribbonTool(page, 'arrange', 'rb-workplane');
  await expect(id(page, 'rb-fold-arrange')).toHaveClass(/\bon\b/);
  await ribbonTool(page, 'arrange', 'rb-workplane');
  // Every group stays on the window, also the lowest one.
  await page.setViewportSize({ width: 1280, height: 640 });
  await openTools(page, 'arrange', 'rb-face');
  await expect(id(page, 'rb-face')).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Escape');

  await id(page, 'rb-names').click();
  await expect(id(page, 'rb-head-edges')).toHaveAttribute('aria-expanded', 'false');
  await expect(id(page, 'rb-group-arrange')).toHaveCount(0);
  expect((await rail.boundingBox())!.width).toBeGreaterThan(150);
  await page.reload();
  await expect(id(page, 'rb-names')).toHaveText('Hide names');
  await id(page, 'open-settings').click();
  await id(page, 'settings-toolbar').click();
  await id(page, 'set-names').click();
  await page.keyboard.press('Escape');
  expect((await rail.boundingBox())!.width).toBeLessThanOrEqual(56);
});

test('2D and Split come with a stamp and go with it; with two stamps the 2D view asks which', async ({ page }) => {
  await start(page);
  await id(page, 'start-box').click();
  await expect(id(page, 'view-switch')).toHaveCount(0);
  // Each part has its place before the next comes: otherwise "Make room" is an undo step of its own (see settleAndMakeRoom), and two undos leave a set.
  await placed(page);
  await addSet(page);
  await id(page, 'view-2d').click();
  await expect(id(page, 'artwork-canvas')).toBeVisible();
  await placed(page);
  await addSet(page, 'Second');
  await placed(page);
  await page.evaluate(() => (window.__charmStudio as unknown as { actions: { setSelection: (i: string[]) => void } }).actions.setSelection([]));
  await expect(id(page, 'artwork-choose')).toHaveCount(2);
  await id(page, 'artwork-choose').last().click();
  await expect(id(page, 'artwork-canvas')).toBeVisible();
  await page.evaluate(() => { const s = window.__charmStudio!.docStore as unknown as { undo(): void }; s.undo(); s.undo(); });
  await expect(id(page, 'workspace')).toHaveAttribute('data-view', '3d');
  await expect(id(page, 'view-switch')).toHaveCount(0);
  // The Cookie Cutter keeps its own page for a design without a picture, and its steps.
  await openIn(page, 'cookie');
  await expect(id(page, 'workspace')).toHaveAttribute('data-view', '2d');
  await expect(id(page, 'flowbar')).toBeVisible();
});

test('one column: the list on top and the properties below; its height is dragged, moved by key and kept, and each half can be hidden', async ({ page }) => {
  await start(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  const panel = id(page, 'parts-window'), list = panel.locator('.tree-body'), props = panel.locator('.props'), line = id(page, 'list-divider');
  const high = async () => Math.round((await list.boundingBox())!.height);
  await expect(props).toHaveCount(0);
  await expect(line).toHaveCount(0);
  const view = (await page.locator('.center').boundingBox())!;
  await page.evaluate(async () => { const { actions } = window.__charmStudio as unknown as { actions: { addPrimitive: (k: string) => Promise<void> } }; for (const k of ['box', 'cylinder', 'sphere', 'cone', 'box', 'cylinder', 'sphere', 'cone']) await actions.addPrimitive(k); });
  await expect(panel.locator('.tree-row')).toHaveCount(8);
  await expect(props).toBeVisible();
  // Below the list and beside the view, which stays as it was.
  expect((await page.locator('.center').boundingBox())!).toEqual(view);
  const a = (await list.boundingBox())!, b = (await props.boundingBox())!, own = await high();
  expect(b.y).toBeGreaterThanOrEqual(a.y + a.height);
  expect(b.x).toBeGreaterThanOrEqual(view.x + view.width - 1);
  expect(own).toBeLessThan(160);
  await expect(panel.locator('.tree-row.selected')).toBeInViewport();
  // The name once, sliders that use the row, and room for a long number, also with wide letters.
  await panel.locator('.tree-row').nth(4).locator('.tree-label').click();
  await expect(id(page, 'part-name')).toHaveValue('Box 2');
  expect((await props.locator('.part-title').innerText()).toLowerCase()).not.toContain('box');
  expect((await props.locator('.field-slider:visible').first().boundingBox())!.width).toBeGreaterThan(80);
  await openCard(page, 'Rotation');
  expect((await id(page, 'rot-x-slider').boundingBox())!.width).toBeGreaterThan(110);
  const letters = await page.addStyleTag({ content: 'body, body * { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' });
  await openCard(page, 'Position');
  for (const t of ['pos-x', 'move-by-x']) {
    await id(page, t).fill('-1234.5');
    expect(await id(page, t).evaluate((e) => e.scrollWidth - e.clientWidth), t).toBeLessThanOrEqual(0);
    await page.keyboard.press('Escape');
  }
  await letters.evaluate((e) => (e as HTMLElement).remove());
  // By mouse, by key, and never so far that the properties are gone.
  const d = (await line.boundingBox())!;
  const drag = async (to: number) => { const n = (await line.boundingBox())!; await page.mouse.move(n.x + 90, n.y + 4); await page.mouse.down(); await page.mouse.move(n.x + 90, to, { steps: 4 }); await page.mouse.up(); };
  await drag(d.y + 84);
  await expect.poll(high).toBeGreaterThan(own + 60);
  const dragged = await high();
  await line.press('ArrowUp');
  await expect.poll(high).toBe(dragged - 16);
  await page.reload();
  await expect(id(page, 'kernel-status')).toContainText('ready', { timeout: 60_000 });
  await panel.locator('.tree-row').first().locator('.tree-label').click();
  await expect.poll(high).toBe(dragged - 16);
  await drag(719);
  expect((await props.boundingBox())!.height).toBeGreaterThan(100);
  await drag(0);
  await expect.poll(high).toBe(64);
  await line.dblclick();
  await expect.poll(high).toBe(own);
  expect((await new AxeBuilder({ page }).include('.one-panel').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations.map((v) => v.id)).toEqual([]);
  // Each half by itself.
  await id(page, 'toggle-right').click();
  await expect(props).toHaveCount(0);
  await expect(list).toBeVisible();
  await id(page, 'toggle-right').click();
  await id(page, 'toggle-left').click();
  await expect(props).toBeVisible();
  await expect(list).toHaveCount(0);
  await id(page, 'parts-tile').click();
  await expect(list).toBeVisible();
  await expect(props).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(list).toHaveCount(0);
  await expect(id(page, 'parts-tile')).toBeFocused();
});

for (const colorScheme of ['light', 'dark'] as const) test(`${colorScheme}: nothing is cut off with wide letters at 125 %, and the contrast is right`, async ({ page }) => {
  test.setTimeout(180_000);
  await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
  await start(page);
  const scan = async (at: string) => (await new AxeBuilder({ page }).include('.tool-rail').include('main').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations.map((v) => `${at}: ${v.id} ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
  const bad = await scan('empty');
  const cut = (at: string) => page.evaluate((at) => [...document.querySelectorAll<HTMLElement>('.tp-add, .welcome-card, .welcome-card button, .rb-pop .rb-btn, .tool-panel .rb-btn')].filter((e) => e.checkVisibility() && e.scrollWidth > e.clientWidth + 1).map((e) => `${at}: ${e.textContent} is cut off`), at);
  await page.addStyleTag({ content: 'body, body * { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' });
  for (const width of [768, 1024, 1152, 1440]) {
    await page.setViewportSize({ width, height: Math.round(width * 0.625) });
    bad.push(...await cut(`start ${width}`));
  }
  await id(page, 'rb-box').press('Enter');
  await expect.poll(() => roots(page)).toHaveLength(1);
  bad.push(...await cut('names'), ...await scan('names'));
  await id(page, 'rb-names').click();
  for (const [group, tool] of [['combine', 'rb-hole'], ['copies', 'rb-row'], ['edges', 'rb-shell'], ['arrange', 'rb-face']] as const) {
    await openTools(page, group, tool);
    bad.push(...await cut(group), ...await scan(group));
    // What is open looks different from what is on, and both from the rest.
    const looks = await page.evaluate((g) => ['tool-move', `rb-fold-${g}`, 'rb-sphere'].map((t) => { const s = getComputedStyle(document.querySelector(`[data-testid="${t}"]`)!); return `${s.backgroundColor} ${s.color}`; }), group);
    expect(new Set(looks).size).toBe(3);
    await page.keyboard.press('Escape');
  }
  expect(bad).toEqual([]);
});

const COOKIE_TOOLS = ['cookie-library', 'my-shapes', 'library-pumpkin', 'art-shape-heart', 'art-text'];
/** Every word on the page about cookies, but not the name of the other tab. */
const cookieWords = (page: Page) => page.evaluate(() => {
  const said = new Set<string>(), about = /cookie|stamp|cutter|dough/i;
  for (const e of document.querySelectorAll('body *')) {
    if (e.closest('script, style, [data-testid="tab-cookie"]') || !e.checkVisibility()) continue;
    for (const v of [e.getAttribute('title'), e.getAttribute('aria-label'), e.getAttribute('placeholder'), ...[...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent)]) if (v && about.test(v)) said.add(v.trim());
  }
  return [...said];
});

test('no cookie tools without a cookie: start card, Add, text, sketch, layouts and a dropped picture are about 3D models only', async ({ page }) => {
  await start(page);
  expect(await cookieWords(page), 'empty').toEqual([]);
  await expect(id(page, 'start-cookie')).toHaveCount(0);
  // What is new comes from the tools at the left; Create is the menu of the Cookie Cutter.
  await expect(id(page, 'new-menu')).toHaveCount(0);
  await expect(id(page, 'open-studio')).toHaveCount(0);

  await id(page, 'add-panel-open').click();
  const panel = id(page, 'add-panel');
  await expect(panel.locator('h2.panel-title').nth(1)).toHaveText('Basic shapes');
  await expect(id(page, 'add-box')).toBeInViewport({ ratio: 1 });
  for (const t of COOKIE_TOOLS) await expect(id(page, t)).toHaveCount(0);
  expect(await cookieWords(page), 'Add').toEqual([]);
  await id(page, 'add-panel-close').click();

  await openView(page);
  await id(page, 'layouts').click();
  await expect(id(page, 'layout-Default')).toBeVisible();
  for (const t of ['panel-stepsOpen', 'layout-Artwork editing']) await expect(id(page, t)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  // Text is 3D letters at once, with its height in reach.
  await id(page, 'rb-text').click();
  await expect(id(page, 'text-dialog').getByRole('heading', { name: 'Add text' })).toBeVisible();
  for (const t of ['text-create', 'studio-name', 'text-with-cutter']) await expect(id(page, t)).toHaveCount(0);
  await id(page, 'font-baloo-2').click();
  await id(page, 'text-content').fill('Mia');
  await id(page, 'text-extrude').fill('4');
  await id(page, 'text-extrude').press('Enter');
  expect(await cookieWords(page), 'text').toEqual([]);
  await expect(id(page, 'text-apply')).toBeEnabled({ timeout: 60_000 });
  await id(page, 'text-apply').click();
  await expect.poll(() => roots(page)).toEqual(['text']);
  await placed(page);
  await expect(id(page, 'text-height')).toHaveValue('4');
  expect(await cookieWords(page), 'with letters').toEqual([]);

  // A picture let go over the 3D view stands there as a raised shape.
  const at = await id(page, 'viewport').evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width * 0.3, y: r.y + r.height * 0.6 }; });
  const dataTransfer = await page.evaluateHandle(() => { const d = new DataTransfer(); d.items.add(new File(['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><path d="M0 0H20V20H0Z"/></svg>'], 'square.svg', { type: 'image/svg+xml' })); return d; });
  for (const type of ['dragover', 'drop']) await page.dispatchEvent('[data-testid="viewport"]', type, { dataTransfer, clientX: at.x, clientY: at.y, bubbles: true });
  await expect.poll(() => roots(page)).toEqual(['text', 'profile']);
  expect(await cookieWords(page), 'with a picture').toEqual([]);

  await id(page, 'tab-sketch').click();
  await id(page, 'sketch-sketch').click();
  await expect(id(page, 'sketch-save')).toBeVisible();
  await expect(id(page, 'sketch-to-cookie')).toHaveCount(0);
});

test('a cookie design opened in the 3D Editor keeps its tools: artwork below the 3D shapes, text for a stamp, the steps', async ({ page }) => {
  await start(page);
  const setId = await addSet(page).then(() => page.evaluate(() => (window.__charmStudio!.useApp!.getState().selection as string[])[0]!));
  await placed(page);
  await id(page, 'add-panel-open').click();
  for (const t of COOKIE_TOOLS) await expect(id(page, t)).toHaveCount(1);
  const top = async (t: string) => (await id(page, t).boundingBox())!.y;
  expect(await top('add-box')).toBeLessThan(await top('cookie-library'));
  expect(await top('cookie-library')).toBeLessThan(await top('art-shape-heart'));
  // The keyboard adds artwork to the chosen stamp directly.
  const pieces = () => page.evaluate((i) => (window.__charmStudio!.docStore!.project.nodes[i] as unknown as { artwork: { design?: { entities: unknown[] } } }).artwork.design?.entities.length ?? 0, setId);
  const before = await pieces();
  await id(page, 'art-shape-heart').press('Enter');
  await expect.poll(pieces).toBeGreaterThan(before);
  await expect(id(page, 'add-panel')).toHaveCount(0);

  await openView(page);
  await id(page, 'layouts').click();
  for (const t of ['panel-stepsOpen', 'layout-Artwork editing']) await expect(id(page, t)).toBeVisible();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await id(page, 'rb-text').click();
  await expect(id(page, 'text-create').locator('option')).toHaveCount(3);
  await expect(id(page, 'studio-shape')).toBeVisible();
});

test('the Cookie Cutter still has everything: its starts, the cookie library and artwork for a stamp', async ({ page }) => {
  await start(page);
  await id(page, 'tab-cookie').click();
  await id(page, 'new-menu').click();
  for (const t of ['open-studio', 'create-draw', 'create-picture', 'create-photo', 'add-text', 'create-handles', 'new-shape']) await expect(id(page, t)).toBeVisible();
  await id(page, 'new-shape').click();
  await expect(id(page, 'library-pumpkin')).toBeVisible();
  await expect(id(page, 'add-box')).toHaveCount(0);
  await addSet(page);
  for (const t of COOKIE_TOOLS) await expect(id(page, t)).toHaveCount(1);
  await id(page, 'add-panel-close').click();
  await id(page, 'new-menu').click();
  await id(page, 'add-text').click();
  await expect(id(page, 'text-dialog')).toBeVisible();
  await expect(id(page, 'studio-shape')).toBeVisible();
});

test('nothing lies over the start card, also with six designs', async ({ page }) => {
  await start(page, {});
  for (let i = 0; i < 6; i++) {
    if (i) await id(page, 'doc-new').first().click();
    await expect(id(page, 'welcome')).toBeVisible();
    await id(page, 'start-box').click();
    await expect(id(page, 'welcome')).toHaveCount(0);
    await page.evaluate((n) => (window as unknown as { __charmStudio: { actions: { renameProject(n: string): void } } }).__charmStudio.actions.renameProject(n), `A drawer divider with four rooms, number ${i + 1}`);
  }
  await id(page, 'doc-new').first().click();
  await expect(id(page, 'split-design')).toHaveCount(6);
  for (const [width, height] of [[1440, 900], [1366, 768], [1024, 768]] as const) {
    await page.setViewportSize({ width, height });
    await expect(id(page, 'open-assistant')).toBeVisible();
    const seen = await id(page, 'welcome').evaluate((card) => {
      const r = card.getBoundingClientRect(), over = new Set<string>();
      for (let x = r.left + 6; x < r.right - 6; x += 10) for (let y = r.top + 6; y < r.bottom - 6; y += 10) { const e = document.elementFromPoint(x, y); if (e && !card.contains(e)) over.add(e.getAttribute('data-testid') ?? e.className.toString()); }
      return { over: [...over], hidden: card.scrollHeight - card.clientHeight };
    });
    expect(seen, `at ${width} x ${height}`).toEqual({ over: [], hidden: 0 });
  }
  // With something on the plate the cube is back.
  await id(page, 'start-box').click();
  await expect(id(page, 'view-cube')).toBeVisible();
});
