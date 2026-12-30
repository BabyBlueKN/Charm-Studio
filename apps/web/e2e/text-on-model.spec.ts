/** Text on a model (docs/design/TEXT_ON_MODEL.md): raised and sunken, moved, changed again, undone, saved and taken off. */
import { readFile } from 'node:fs/promises';
import AxeBuilder from './axe';
import { expect, test, type Page } from '@playwright/test';
import { toEdit } from './places';

const errors: string[] = [];
test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1280, height: 800 } });
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => { delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker; });
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toHaveText(/^(Kernel ready|Ready)/, { timeout: 60_000 });
  await toEdit(page);
});
test.afterEach(() => expect(errors, 'console errors').toEqual([]));

interface Part { id: string; kind: string; params?: Record<string, number>; paint?: { of: string; colours: { hex: string }[] }; texts?: { list: { text: { content: string }; point: number[]; raised: boolean; depthMm: number }[] } }
const id = (page: Page, name: string) => page.getByTestId(name);
const part = (page: Page) => page.evaluate(() => Object.values(window.__charmStudio!.docStore!.project.nodes)[0] as unknown) as Promise<Part>;
const words = async (page: Page) => (await part(page)).texts?.list.map((t) => t.text.content) ?? [];
/** Width, depth and height of the part as the app has built it; empty while it is still busy. */
const size = (page: Page) => page.evaluate(() => {
  const s = (window.__charmStudio!.useApp as unknown as { getState: () => { project: unknown; resultsProject: unknown; results: Map<string, { bounds?: { min: number[]; max: number[] } }> } }).getState();
  const b = s.resultsProject === s.project ? [...s.results.values()][0]?.bounds : undefined;
  return b ? b.max.map((v, d) => Math.round(100 * (v - b.min[d]!)) / 100) : [];
});
const sound = async (page: Page, state: string) => {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect.soft(violations.flatMap((v) => v.nodes.map((n) => [v.id, n.target, n.failureSummary])), state).toEqual([]);
};
/** Where a point of the world is on the screen. */
const seen = (page: Page, at: [number, number, number]) => page.evaluate((at) => {
  const vp = window.__charmStudio!.viewport as unknown as { screenPoint(p: number[]): [number, number]; renderer: { domElement: HTMLElement } }, r = vp.renderer.domElement.getBoundingClientRect(), [x, y] = vp.screenPoint(at);
  return [r.left + x, r.top + y] as [number, number];
}, at);
/** A box of 40 mm, seen from the front. */
async function box(page: Page) {
  await page.evaluate(() => (window.__charmStudio as unknown as { actions: { addPrimitive(k: string): unknown } }).actions.addPrimitive('box'));
  const { id: n } = await part(page);
  await page.evaluate((n) => { const a = window.__charmStudio as unknown as { docStore: { transact(l: string, f: (d: { nodes: Record<string, { params: Record<string, number>; transform: { position: number[] } }> }) => void): void } }; a.docStore.transact('Size', (d) => { Object.assign(d.nodes[n]!.params, { width: 40, depth: 40, height: 40 }); d.nodes[n]!.transform.position = [0, 0, 0]; }); }, n);
  await expect.poll(() => size(page)).toEqual([40, 40, 40]);
  await page.evaluate(() => (window.__charmStudio!.viewport as unknown as { fit(b: unknown, d: number[]): void }).fit({ min: [-20, -20, 0], max: [20, 20, 40] }, [0.25, -1, 0.3]));
  await page.waitForTimeout(600);
}
async function write(page: Page, text: string, at: [number, number, number]) {
  await id(page, 'rb-text-on').click();
  await expect(id(page, 'text-on-hint')).toBeVisible();
  await page.mouse.click(...await seen(page, at));
  await expect(id(page, 'text-on-words')).toBeFocused();
  await page.keyboard.type(text);
  await expect.poll(() => words(page), { timeout: 20_000 }).toContain(text);
}
async function saveAndOpen(page: Page) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.evaluate(async () => { (await import(/* @vite-ignore */ String('/src/state/actions.ts'))).saveProject?.(); }).then(() => undefined)]);
  const buffer = await readFile((await download.path())!);
  await page.evaluate(async () => { localStorage.clear(); sessionStorage.clear(); for (const d of await indexedDB.databases()) indexedDB.deleteDatabase(d.name!); });
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toHaveText(/^(Kernel ready|Ready)/, { timeout: 60_000 });
  // The app starts in Cookie cutter, and each of the two has its own designs.
  await toEdit(page);
  await id(page, 'open-input').setInputFiles({ name: 'mine.wcad', mimeType: 'application/json', buffer });
  await expect.poll(() => words(page).catch(() => [])).not.toEqual([]);
}

test('raised text is typed on a part, moved, changed to sunken, and taken off again', async ({ page }) => {
  test.setTimeout(120_000);
  await box(page);
  await write(page, 'Ngọc', [0, -20, 20]);
  await expect.poll(() => size(page)).toEqual([40, 40.8, 40]);
  await sound(page, 'light');
  // Near an edge the text still lies flat on its own side.
  expect((await part(page)).texts!.list[0]!.point[1]).toBeCloseTo(-20, 3);

  // Dragged up over the surface.
  const low = (await part(page)).texts!.list[0]!.point[2]!;
  const from = await seen(page, [0, -20.8, 20]), to = await seen(page, [2, -20, 28]);
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(from[0] + 3, from[1] - 20, { steps: 4 });
  await page.mouse.move(...to, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => (await part(page)).texts!.list[0]!.point[2]!).toBeGreaterThan(low + 5);
  await expect.poll(async () => page.evaluate(() => (window.__charmStudio!.docStore as unknown as { undoLabel(): string }).undoLabel())).toBe('Change text');

  await id(page, 'text-on-sunken').click();
  await expect.poll(async () => (await part(page)).texts!.list[0]!.raised).toBe(false);
  await expect.poll(() => size(page)).toEqual([40, 40, 40]);
  await id(page, 'text-on-own').click();
  await expect.poll(async () => (await part(page)).paint?.colours.length).toBe(2);

  // Undo goes step by step, and the panel shows what is there.
  await id(page, 'text-on-panel').getByRole('heading').click();
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await part(page)).paint).toBeUndefined();
  await page.keyboard.press('Control+z');
  await expect(id(page, 'text-on-raised')).toHaveAttribute('aria-pressed', 'true');

  // Deleted: the box is a box again.
  await page.keyboard.press('Delete');
  await expect.poll(async () => (await part(page)).kind).toBe('primitive');
  expect((await part(page)).params).toMatchObject({ width: 40, depth: 40, height: 40 });
  await expect(id(page, 'text-on-panel')).toHaveCount(0);
});

test('the word stands on the part as soon as its place is clicked, flat and round, and one Undo takes it away', async ({ page }) => {
  test.setTimeout(150_000);
  for (const round of [false, true]) {
    await box(page);
    if (round) {
      const { id: n } = await part(page);
      await page.evaluate((n) => { const a = window.__charmStudio as unknown as { actions: { addPrimitive(k: string): unknown }; docStore: { transact(l: string, f: (d: { rootIds: string[]; nodes: Record<string, { params: Record<string, number>; transform: { position: number[] } }> }) => void): void } }; a.docStore.transact('Away', (d) => { d.rootIds = []; delete d.nodes[n]; }); a.actions.addPrimitive('cylinder'); a.docStore.transact('Size', (d) => { const c = d.nodes[d.rootIds[0]!]!; Object.assign(c.params, { width: 40, depth: 40, height: 40 }); c.transform.position = [0, 0, 0]; }); }, n);
      await expect.poll(() => size(page)).toEqual([40, 40, 40]);
    }
    await page.evaluate(() => (window.__charmStudio!.docStore as unknown as { endCoalesce(): void }).endCoalesce());
    const before = await part(page);
    await id(page, 'rb-text-on').click();
    await page.mouse.click(...await seen(page, [0, -20, 20]));
    await expect(id(page, 'text-on-words')).toBeFocused();
    await expect(id(page, 'text-on-words')).toHaveValue('Text');
    // Nothing was typed yet.
    await expect.poll(() => words(page), { timeout: 20_000 }).toEqual(['Text']);
    await expect.poll(async () => (await size(page))[1]).toBeGreaterThan(40.5);
    if (process.env['SHOTS']) await page.screenshot({ path: `${process.env['SHOTS']}/words-${round ? 'round' : 'flat'}-clicked.png` });
    await page.keyboard.type('Mai');
    await expect.poll(() => words(page), { timeout: 20_000 }).toEqual(['Mai']);
    await expect(id(page, 'text-on-panel')).toHaveAttribute('aria-busy', 'false');
    if (process.env['SHOTS']) await page.screenshot({ path: `${process.env['SHOTS']}/words-${round ? 'round' : 'flat'}-typed.png` });
    await id(page, 'text-on-panel').getByRole('heading').click();
    await page.keyboard.press('Control+z');
    await expect.poll(() => part(page)).toEqual(before);
    await expect(id(page, 'text-on-panel')).toHaveCount(0);
    await page.evaluate(() => (window.__charmStudio!.docStore as unknown as { transact(l: string, f: (d: { rootIds: string[]; nodes: Record<string, unknown> }) => void): void }).transact('Empty', (d) => { d.rootIds = []; d.nodes = {}; }));
  }
});

test('a drawing goes on a part the same way: from the library, from a file, and back to words', async ({ page }) => {
  test.setTimeout(120_000);
  await box(page);
  await write(page, 'Mai', [0, -20, 20]);
  await id(page, 'text-on-kind-drawing').click();
  await id(page, 'text-on-shape-bunny').click();
  const now = async () => { const t = (await part(page)).texts?.list[0] as unknown as { drawing?: string; text: { capHeightMm: number }; regions: { outer: number[][] }[] } | undefined; return [t?.drawing, t?.text.capHeightMm]; };
  await expect.poll(now, { timeout: 20_000 }).toEqual(['Bunny', 18]);
  await expect.poll(() => size(page)).toEqual([40, 40.8, 40]);
  await sound(page, 'drawing');
  await id(page, 'text-on-cap').fill('25');
  await id(page, 'text-on-cap').press('Enter');
  await expect.poll(now).toEqual(['Bunny', 25]);
  await id(page, 'text-on-sunken').click();
  await expect.poll(() => size(page)).toEqual([40, 40, 40]);
  // What is not a drawing is said in words, and the part keeps what it had.
  await id(page, 'text-on-file').setInputFiles({ name: 'bad.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>') });
  await expect(id(page, 'text-on-error')).toBeVisible();
  expect(await now()).toEqual(['Bunny', 25]);
  await id(page, 'text-on-file').setInputFiles({ name: 'ring.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="35" fill="none" stroke="#000" stroke-width="14"/></svg>') });
  await expect.poll(now, { timeout: 20_000 }).toEqual(['ring', 25]);
  await id(page, 'text-on-kind-words').click();
  await expect.poll(now, { timeout: 20_000 }).toEqual([undefined, 8]);
  expect(await words(page)).toEqual(['Mai']);
});

test('sunken text with a colour of its own is still there after saving, and a click changes the words', async ({ page }) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ colorScheme: 'dark' });
  await box(page);
  await write(page, 'Mai', [0, -20, 20]);
  await id(page, 'text-on-sunken').click();
  await id(page, 'text-on-own').click();
  await expect.poll(async () => { const n = await part(page); return [n.texts?.list[0]?.raised, n.paint?.colours.length, n.paint?.of.includes('1')]; }).toEqual([false, 2, true]);
  await sound(page, 'dark');
  await saveAndOpen(page);
  // Built, so that a click can meet it.
  await expect.poll(() => size(page)).toEqual([40, 40, 40]);
  await page.evaluate(() => (window.__charmStudio!.viewport as unknown as { fit(b: unknown, d: number[]): void }).fit({ min: [-20, -20, 0], max: [20, 20, 40] }, [0, -1, 0.2]));
  await page.waitForTimeout(600);
  await page.mouse.click(...await seen(page, [0, -20, 20]));
  await expect(id(page, 'text-on-words')).toHaveValue('Mai', { timeout: 20_000 });
  await id(page, 'text-on-words').fill('Lan');
  await expect.poll(() => words(page), { timeout: 20_000 }).toEqual(['Lan']);

  // Without the mouse: done, and open it from the list of texts.
  await id(page, 'text-on-done').click();
  await page.getByRole('button', { name: 'Change the text Lan' }).press('Enter');
  await expect(id(page, 'text-on-words')).toHaveValue('Lan');
  // Too deep for the box: it says so, and the design keeps what it had.
  await id(page, 'text-on-cap').fill('120');
  await id(page, 'text-on-cap').press('Enter');
  await expect(id(page, 'text-on-no-room').or(id(page, 'text-on-sharp'))).toBeVisible({ timeout: 20_000 });
  expect((await part(page)).texts!.list).toHaveLength(1);
});

test('a text that would leave too little behind it is not made, and says what to do', async ({ page }) => {
  test.setTimeout(120_000);
  await box(page);
  const { id: n } = await part(page);
  await page.evaluate((n) => (window.__charmStudio as unknown as { docStore: { transact(l: string, f: (d: { nodes: Record<string, { params: Record<string, number> }> }) => void): void } }).docStore.transact('Thin', (d) => { d.nodes[n]!.params.depth = 2; }), n);
  await expect.poll(() => size(page)).toEqual([40, 2, 40]);
  await write(page, 'Mai', [0, -1, 20]);
  await id(page, 'text-on-sunken').click();
  await expect.poll(async () => (await part(page)).texts!.list[0]!.raised).toBe(false);
  await id(page, 'text-on-depth').fill('1.5');
  await id(page, 'text-on-depth').press('Enter');
  await expect(id(page, 'text-on-thin')).toContainText('Make it less deep', { timeout: 20_000 });
  expect((await part(page)).texts!.list[0]!.depthMm).toBe(0.6);
  await id(page, 'text-on-depth').fill('1');
  await id(page, 'text-on-depth').press('Enter');
  await expect.poll(async () => (await part(page)).texts!.list[0]!.depthMm).toBe(1);
  await expect(id(page, 'text-on-thin')).toHaveCount(0);
});

test('a change that cannot be put on waits quietly after its text was closed, and is opened again only by its button', async ({ page }) => {
  test.setTimeout(120_000);
  await box(page);
  await write(page, 'Mai', [0, -20, 20]);
  await id(page, 'text-on-cap').fill('60');
  await id(page, 'text-on-cap').press('Enter');
  await expect(id(page, 'text-on-no-room')).toBeVisible();
  await id(page, 'text-on-done').click();
  const note = id(page, 'text-on-unsaved');
  await expect(note).toContainText('The text “Mai” could not be put on.');
  await expect(id(page, 'text-on-panel')).toHaveCount(0);
  await sound(page, 'could not be put on');
  await note.getByRole('button', { name: 'Open it again' }).click();
  await expect(note).toHaveCount(0);
  await expect(id(page, 'text-on-cap')).toHaveValue('60');
  await id(page, 'text-on-cap').fill('10');
  await id(page, 'text-on-cap').press('Enter');
  await expect.poll(async () => ((await part(page)).texts!.list[0]!.text as unknown as { capHeightMm: number }).capHeightMm).toBe(10);
  await expect(note).toHaveCount(0);
});
