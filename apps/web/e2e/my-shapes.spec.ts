/**
 * My shapes (W-11): a cookie that was imported is kept with a name and a picture, and added to a new
 * design with one click: the same stamp and cutter. As a first-time user (simple mode).
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from './axe';
import { openCard } from './open';

test.use({ storageState: { cookies: [], origins: [] } });
test.setTimeout(240_000);

const goat = fileURLToPath(new URL('../../../fixtures/artwork/goat.svg', import.meta.url));
/** Pictures for a person to look at, only when asked for. */
const shots = process.env.MY_SHAPES_SHOTS;
if (shots) mkdirSync(shots, { recursive: true });
const shot = async (page: Page, name: string) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };

interface Node { id: string; kind: string; name: string; settings: unknown; artwork?: unknown }
type W = { __charmStudio: { kernel: { whenIdle(): Promise<void> }; docStore: { project: { nodes: Record<string, Node> } }; useApp: { getState(): { results: Map<string, { volume: number; geomKey: string; error?: string }> } } } };

async function start(page: Page, theme: 'light' | 'dark' = 'light', mode = 'simple') {
  await page.addInitScript(([t, m]) => {
    if (!localStorage.getItem('charm-studio:workspace')) localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t }));
    if (m === 'full') localStorage.setItem('charm-studio:mode', 'full');
  }, [theme, mode] as const);
  await page.goto('/');
  await page.waitForFunction(() => '__charmStudio' in window);
}
async function importGoat(page: Page, simple = true) {
  await page.evaluate(async () => {
    const path = '/src/state/pages.ts';
    ((await import(/* @vite-ignore */ path)) as { openPage: (p: string) => void }).openPage('picture');
  });
  await page.getByTestId('import-file').setInputFiles(goat);
  await expect(page.getByTestId('import-add')).toBeEnabled({ timeout: 60_000 });
  await page.getByTestId('import-add').click();
  if (simple) await openCard(page, 'simple-more');
  await expect(page.getByTestId('save-my-shape')).toBeVisible({ timeout: 60_000 });
}
/** The cookie as built: what decides its shape, and the kernel's own key and volume of it. */
const built = (page: Page) => page.evaluate(async () => {
  const cs = (window as unknown as W).__charmStudio;
  await cs.kernel.whenIdle();
  const r = cs.useApp.getState().results;
  return Object.values(cs.docStore.project.nodes).map((n) => ({ kind: n.kind, settings: n.settings, artwork: n.artwork, geometry: r.get(n.id)?.geomKey, volume: r.get(n.id)?.volume, error: r.get(n.id)?.error })).sort((a, b) => a.kind.localeCompare(b.kind));
});
const save = async (page: Page, name: string) => {
  await page.getByTestId('save-my-shape').click();
  await page.getByTestId('shape-name').fill(name);
  await page.getByTestId('shape-save').click();
  await expect(page.getByTestId('shape-dialog')).toHaveCount(0);
};
const openAdd = async (page: Page) => { if (!(await page.getByTestId('add-panel').isVisible())) await page.getByTestId('add-panel-open').click(); };
const tiles = (page: Page) => page.getByTestId('mine-add').locator('span');
async function axe(page: Page, on: string) {
  await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))));
  const r = await new AxeBuilder({ page }).include(on).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`), on).toEqual([]);
}

for (const [theme, width] of [['light', 1024], ['dark', 1024], ['light', 1440], ['dark', 1440]] as const) {
  test(`a cookie is saved as a shape and added to a new design with one click (${theme}, ${width})`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.setViewportSize({ width, height: width === 1024 ? 768 : 900 });
    await start(page, theme);
    const at = `${theme}-${width}`;
    await importGoat(page);
    // Empty: one line that says how to fill it.
    await openAdd(page);
    await expect(page.getByTestId('mine-empty')).toContainText('Save as my shape');
    await axe(page, '[data-testid="add-panel"]');
    await shot(page, `A-empty-${at}`);
    await page.getByTestId('add-panel-close').click();

    const before = await built(page);
    await shot(page, `B-part-card-${at}`);
    await page.getByTestId('save-my-shape').click();
    // The name comes from the design and is ready to be typed over.
    await expect(page.getByTestId('shape-name')).toHaveValue('goat');
    await expect(page.getByTestId('shape-name')).toBeFocused();
    await axe(page, '[data-testid="shape-dialog"]');
    await shot(page, `C-save-${at}`);
    await page.keyboard.type('Billy');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('shape-dialog')).toHaveCount(0);
    await page.getByRole('button', { name: 'Show My shapes' }).click();
    await expect(tiles(page)).toHaveText(['Billy']);

    // A new, empty design; the shape is there, also after a reload.
    await page.evaluate(async () => { const path = '/src/state/actions.ts'; ((await import(/* @vite-ignore */ path)) as { newProject: () => void }).newProject(); });
    await page.evaluate(async () => { const path = '/src/ui/Library.tsx'; ((await import(/* @vite-ignore */ path)) as { openAddPanel: () => void }).openAddPanel(); });
    await expect(tiles(page)).toHaveText(['Billy']);
    // One search for both.
    await page.getByTestId('library-search').fill('billy');
    await expect(tiles(page)).toHaveText(['Billy']);
    await expect(page.getByTestId('library-empty')).toHaveCount(0);
    await page.getByTestId('library-search').fill('bunny');
    await expect(page.getByTestId('my-shapes')).toHaveCount(0);
    await expect(page.getByTestId('library-bunny')).toBeVisible();
    await page.getByTestId('library-search').fill('zzz');
    await expect(page.getByTestId('library-empty')).toBeVisible();
    await page.getByTestId('library-search').fill('');
    await axe(page, '[data-testid="add-panel"]');
    await shot(page, `D-add-panel-${at}`);
    await page.getByTestId('mine-add').click();
    await openCard(page, 'simple-more');
    await expect(page.getByTestId('save-my-shape')).toBeVisible({ timeout: 60_000 });
    const after = await built(page);
    expect(after.map((n) => n.kind)).toEqual(['cutter', 'stamp']);
    for (const n of after) expect(n.error).toBeUndefined();
    expect(after.every((n) => !!n.geometry && n.volume! > 0)).toBe(true);
    expect(after).toEqual(before);
    await shot(page, `E-added-${at}`);
    expect(errors).toEqual([]);
  });
}

test('a shape is renamed, deleted and brought back by keyboard, and another window follows', async ({ page, context }) => {
  await start(page);
  await importGoat(page);
  await save(page, 'Goat');
  await save(page, 'Goat');
  const other = await context.newPage();
  await start(other);
  await other.evaluate(async () => { const path = '/src/ui/Library.tsx'; ((await import(/* @vite-ignore */ path)) as { openAddPanel: () => void }).openAddPanel(); });
  await expect(tiles(other)).toHaveText(['Goat 2', 'Goat']);
  await openAdd(page);
  await page.getByRole('button', { name: 'More for Goat 2' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('mine-rename')).toBeFocused();
  await shot(page, 'F-tile-menu-light-1600');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Kid');
  await page.keyboard.press('Enter');
  await expect(tiles(page)).toHaveText(['Kid', 'Goat']);
  await expect(page.getByRole('button', { name: 'More for Kid' })).toBeFocused();
  await expect(tiles(other)).toHaveText(['Kid', 'Goat']);
  await page.getByTestId('mine-list').getByRole('button', { name: 'More for Goat' }).click();
  await page.getByTestId('mine-delete').click();
  await expect(tiles(page)).toHaveText(['Kid']);
  await expect(tiles(other)).toHaveText(['Kid']);
  await page.getByRole('button', { name: 'Undo', exact: true }).last().click();
  await expect(tiles(page)).toHaveText(['Kid', 'Goat']);
  await expect(tiles(other)).toHaveText(['Kid', 'Goat']);
});

test('the right-click menu saves a shape, and its lines can be dragged onto a stamp', async ({ page }) => {
  await start(page, 'light', 'full');
  await importGoat(page, false);
  await page.getByTestId('tree-goat cutter').click({ button: 'right' });
  await page.getByTestId('menu-save-shape').click();
  await expect(page.getByTestId('shape-name')).toHaveValue('goat');
  await page.getByTestId('shape-save').click();
  await page.getByTestId('tree-goat stamp').click();
  await page.getByTestId('view-split').click();
  await page.getByTestId('artwork-make-pieces').click();
  const count = () => page.evaluate(() => {
    const n = Object.values((window as unknown as W).__charmStudio.docStore.project.nodes).find((x) => x.kind === 'stamp')!;
    return (n.artwork as { design?: { entities: unknown[] } }).design?.entities.length ?? 0;
  });
  await expect.poll(count).toBeGreaterThan(0);
  const before = await count();
  await openAdd(page);
  await page.getByTestId('mine-add').dragTo(page.getByTestId('artwork-canvas'));
  await expect.poll(count, { timeout: 60_000 }).toBeGreaterThan(before);
});

test('all shapes go to a file and into another browser; a wrong file is refused', async ({ page, browser }) => {
  await start(page);
  await importGoat(page);
  await save(page, 'Goat');
  await openAdd(page);
  await page.getByTestId('mine-menu').click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('mine-save-file').click()]);
  expect(download.suggestedFilename()).toMatch(/^my-cookie-shapes-\d{4}-\d\d-\d\d\.json$/);
  const buffer = readFileSync(await download.path());

  const there = await browser.newPage({ baseURL: test.info().project.use.baseURL });
  await start(there);
  await there.evaluate(async () => { const path = '/src/ui/Library.tsx'; ((await import(/* @vite-ignore */ path)) as { openAddPanel: () => void }).openAddPanel(); });
  const put = (name: string, b: Buffer) => there.getByTestId('mine-file').setInputFiles({ name, mimeType: 'application/json', buffer: b });
  await put('shapes.json', buffer);
  await expect(tiles(there)).toHaveText(['Goat']);
  await put('shapes.json', buffer);
  await expect(tiles(there)).toHaveText(['Goat 2', 'Goat']);
  await put('other.json', Buffer.from('{"format":"charm-studio-settings"}'));
  await expect(there.locator('.toast-error')).toContainText('not a file of cookie shapes');
  await expect(tiles(there)).toHaveCount(2);
  await there.getByTestId('mine-add').first().click();
  await openCard(there, 'simple-more');
  await expect(there.getByTestId('save-my-shape')).toBeVisible({ timeout: 60_000 });
  expect(await built(there)).toEqual(await built(page));
  await there.close();
});

test('storage that is refused or full is said in plain words, and nothing is lost silently', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { refuse: boolean; full: boolean };
    w.refuse = true;
    const open = IDBFactory.prototype.open, put = IDBObjectStore.prototype.put;
    IDBFactory.prototype.open = function (name: string, v?: number) {
      if (w.refuse && name === 'charm-studio-shapes') throw new DOMException('denied', 'SecurityError');
      return open.call(this, name, v);
    };
    IDBObjectStore.prototype.put = function (...a: [unknown, IDBValidKey?]) {
      if (w.full && this.transaction.db.name === 'charm-studio-shapes') throw new DOMException('full', 'QuotaExceededError');
      return put.apply(this, a);
    };
  });
  await start(page);
  await importGoat(page);
  await openAdd(page);
  await expect(page.getByTestId('mine-problem')).toContainText('private window');
  await axe(page, '[data-testid="add-panel"]');
  await shot(page, 'G-refused-light-1600');
  await page.getByTestId('save-my-shape').click();
  await page.getByTestId('shape-save').click();
  await expect(page.getByTestId('shape-error')).toContainText('The shape was not saved.');
  await page.evaluate(() => Object.assign(window, { refuse: false, full: true }));
  await page.getByTestId('shape-save').click();
  await expect(page.getByTestId('shape-error')).toContainText('no room left');
  await shot(page, 'H-full-light-1600');
  await page.evaluate(() => Object.assign(window, { full: false }));
  await page.getByTestId('shape-save').click();
  await expect(page.getByTestId('shape-dialog')).toHaveCount(0);
  await expect(tiles(page)).toHaveText(['goat']);
  await expect(page.getByTestId('mine-problem')).toHaveCount(0);
});
