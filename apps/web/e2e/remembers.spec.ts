/** What a design remembers after saving, closing and opening (schema 29): the drawing of a drawn cookie (W-63), and what Ungroup took apart (W-68). FONT=Verdana shows it in a wider font. */
import { readFile } from 'node:fs/promises';
import AxeBuilder from './axe';
import { expect, test, type Page } from '@playwright/test';

interface Stamp { id: string; kind: string; name: string; color: string; settings: Record<string, unknown>; artwork: { detail: unknown[]; silhouette: unknown[]; drawing?: { sketch: { points: unknown[]; entities: unknown[]; constraints: { kind: string; value?: number }[] } }; design?: { entities: { id: string; groupId?: string }[]; ungrouped?: unknown[] } } }

const errors: string[] = [];
test.use({ storageState: { cookies: [], origins: [] } });
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => { delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker; });
  if (process.env.FONT) await page.addInitScript((font) => document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.fontFamily = font; }), process.env.FONT);
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toHaveText(/^(Kernel ready|Ready)/, { timeout: 60_000 });
});
test.afterEach(() => expect(errors, 'console errors').toEqual([]));

const id = (page: Page, name: string) => page.getByTestId(name);
const click = async (page: Page, ...pts: Array<[number, number]>) => {
  for (const at of pts) await page.mouse.click(...(await id(page, 'sketch-canvas').evaluate((svg: SVGSVGElement, [x, y]) => {
    const p = svg.createSVGPoint();
    p.x = x!; p.y = -y!;
    const q = p.matrixTransform(svg.getScreenCTM()!);
    return [q.x, q.y] as [number, number];
  }, at)));
};
const lines = (page: Page) => page.locator('[data-testid="sketch-canvas"] .sk-ent');
const parts = (page: Page) => page.evaluate(() => Object.values(window.__charmStudio!.docStore!.project.nodes) as unknown[]) as Promise<Stamp[]>;
const stamp = async (page: Page) => (await parts(page)).find((n) => n.kind === 'stamp')!;
const steps = (page: Page) => page.evaluate(() => (window.__charmStudio!.docStore as unknown as { undoStack: unknown[] }).undoStack.length);
/** The longest side of the built stamp, mm. */
const size = (page: Page) => page.evaluate(() => {
  const w = window.__charmStudio!, s = (w.useApp as unknown as { getState: () => { project: unknown; resultsProject: unknown; results: Map<string, { bounds?: { min: number[]; max: number[] } }> } }).getState();
  const p = w.docStore!.project as unknown as { nodes: Record<string, { kind: string }> };
  const b = s.resultsProject === p ? s.results.get(Object.keys(p.nodes).find((k) => p.nodes[k]!.kind === 'stamp')!)?.bounds : undefined;
  return b ? Math.max(b.max[0]! - b.min[0]!, b.max[1]! - b.min[1]!) : 0;
});
async function choose(page: Page) {
  const s = (await stamp(page)).id;
  await page.evaluate((s) => (window.__charmStudio as unknown as { actions: { setSelection(ids: string[]): void } }).actions.setSelection([s]), s);
}
/** Save the file, start the app again, and open it: only the file is left. */
async function again(page: Page): Promise<string> {
  const [download] = await Promise.all([page.waitForEvent('download'), page.evaluate(async () => { (await import(/* @vite-ignore */ String('/src/state/actions.ts'))).saveProject?.(); }).then(() => undefined)]);
  const buffer = await readFile((await download.path())!);
  await page.evaluate(async () => { localStorage.clear(); sessionStorage.clear(); for (const d of await indexedDB.databases()) indexedDB.deleteDatabase(d.name!); });
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toHaveText(/^(Kernel ready|Ready)/, { timeout: 60_000 });
  await id(page, 'open-input').setInputFiles({ name: 'mine.wcad', mimeType: 'application/json', buffer });
  await expect.poll(async () => (await parts(page)).length).toBeGreaterThan(0);
  expect(await steps(page)).toBe(0);
  await choose(page);
  return buffer.toString('utf8');
}
const sound = async (page: Page, state: string) => {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect.soft(violations.flatMap((v) => v.nodes.map((n) => [v.id, n.target, n.failureSummary])), state).toEqual([]);
  // Nothing sticks out of the window, and no word out of its button.
  expect.soft(await page.evaluate(() => ({ wide: document.documentElement.scrollWidth - innerWidth, cut: [...document.querySelectorAll<HTMLElement>('[role="dialog"] button, .inspector button')].filter((b) => b.checkVisibility({ visibilityProperty: true }) && b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent) })), state).toEqual({ wide: 0, cut: [] });
};

/** A house 30 wide, its floor typed as 40, a level floor, and a window; made 65 mm large. */
async function house(page: Page) {
  await id(page, 'welcome-draw').click();
  await id(page, 'sk-tool-line').click();
  await click(page, [0, 0], [30, 0], [30, 20], [15, 30], [0, 20]);
  await id(page, 'sk-close').click();
  await click(page, [12, 0]);
  await expect(id(page, 'sk-size-field')).toBeFocused();
  await page.keyboard.type('40');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await id(page, 'sk-tool-rect').click();
  await click(page, [12, 9], [20, 16]);
  await expect(lines(page)).toHaveCount(9);
  await id(page, 'sketch-save').click();
  await expect(id(page, 'studio-drawn')).toHaveAttribute('aria-checked', 'true');
  await id(page, 'studio-size-medium').click();
  await expect(id(page, 'studio-create')).toHaveText('Make my cookie cutter');
  await id(page, 'studio-create').click();
  await expect(id(page, 'studio-create')).toHaveCount(0);
  await expect.poll(() => size(page), { timeout: 60_000 }).toBeCloseTo(65, 1);
}

test('a drawn cookie, saved and opened: its drawing with sizes and rules, changed, and put in as one step', async ({ page }) => {
  await house(page);
  const drawn = (await stamp(page)).artwork.drawing!.sketch;
  expect(drawn.constraints.some((c) => c.value === 40)).toBe(true);
  expect(drawn.constraints.some((c) => c.kind === 'horizontal')).toBe(true);
  const file = JSON.parse(await again(page)) as { schemaVersion: number };
  expect(file.schemaVersion).toBe(29);
  // A name, a colour and a thicker stamp of its own.
  const s = (await stamp(page)).id;
  await page.evaluate((s) => {
    const w = window.__charmStudio as unknown as { commands: Record<string, (...a: unknown[]) => void>; docStore: unknown };
    w.commands.rename!(w.docStore, s, 'My house');
    w.commands.setColor!(w.docStore, [s], '#336699');
    w.commands.setStampSettings!(w.docStore, s, { backingMm: 6.5 });
  }, s);
  const before = await parts(page), n = await steps(page);

  await id(page, 'cookie-drawing').click();
  await expect(id(page, 'drawing-ask')).toHaveCount(0);
  await expect(id(page, 'sketch-dialog')).toContainText('Your cookie keeps its size');
  await expect(lines(page)).toHaveCount(9);
  await expect(id(page, 'sk-size-l1')).toHaveAttribute('data-typed', 'true');
  await expect(id(page, 'sk-size-l1')).toHaveText('40 mm');
  // Nothing changed is no step.
  await id(page, 'sketch-save').click();
  await expect(id(page, 'sketch-dialog')).toHaveCount(0);
  expect(await steps(page)).toBe(n);
  expect(await parts(page)).toEqual(before);

  // Half done, left, and gone on with.
  await id(page, 'cookie-drawing').click();
  await click(page, [16, 0]);
  await expect(id(page, 'sk-size-field')).toHaveValue('40');
  await page.keyboard.type('24');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await id(page, 'sketch-close').click();
  expect(await parts(page)).toEqual(before);
  await id(page, 'cookie-drawing').click();
  await expect(id(page, 'sk-size-l1')).toHaveText('24 mm');
  await id(page, 'sketch-save').click();
  await expect(id(page, 'sketch-dialog')).toHaveCount(0);
  await expect.poll(() => steps(page)).toBe(n + 1);

  const now = await parts(page), was = before.find((x) => x.id === s)!, is = now.find((x) => x.id === s)!;
  expect(now.map((x) => [x.id, x.kind, x.name, x.color, x.settings])).toEqual(before.map((x) => [x.id, x.kind, x.name, x.color, x.settings]));
  expect(is.artwork.detail).not.toEqual(was.artwork.detail);
  // The rim, and the window in it.
  expect(is.artwork.detail).toHaveLength(2);
  expect(is.artwork.drawing!.sketch.constraints.some((c) => c.value === 24)).toBe(true);
  await expect.poll(() => size(page), { timeout: 60_000 }).toBeCloseTo(65, 1);

  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await stamp(page)).artwork).toEqual(was.artwork);
  await page.keyboard.press('Control+y');
  await expect.poll(async () => (await stamp(page)).artwork).toEqual(is.artwork);
});

test('a cookie changed since it was drawn: it is said first, and the choice is made with the keyboard', async ({ page }) => {
  await house(page);
  await choose(page);
  const drawn = (await stamp(page)).artwork;
  await page.evaluate((s) => { const w = window.__charmStudio as unknown as { commands: Record<string, (...a: unknown[]) => void>; docStore: unknown }; w.commands.resize!(w.docStore, s, [1.4, 1, 1]); }, (await stamp(page)).id);
  const wide = (await stamp(page)).artwork, n = await steps(page);

  await id(page, 'cookie-drawing').focus();
  await page.keyboard.press('Enter');
  await expect(id(page, 'drawing-ask')).toBeFocused();
  await expect(id(page, 'drawing-ask')).toContainText('The drawing brings back the shape and the lines as you drew them.');
  await page.keyboard.press('Escape');
  await expect(id(page, 'drawing-ask')).toHaveCount(0);
  await expect(id(page, 'cookie-drawing')).toBeFocused();
  expect((await stamp(page)).artwork).toEqual(wide);

  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(id(page, 'drawing-leave')).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(lines(page)).toHaveCount(9);
  // Opening it changes nothing; using it, untouched as it is, brings the shape back.
  expect(await steps(page)).toBe(n);
  await id(page, 'sketch-save').click();
  await expect(id(page, 'sketch-dialog')).toHaveCount(0);
  expect(await steps(page)).toBe(n + 1);
  const box = (a: Stamp['artwork']) => { const q = (a.silhouette as { outer: number[][] }[])[0]!.outer, [w, h] = [0, 1].map((k) => Math.max(...q.map((p) => p[k]!)) - Math.min(...q.map((p) => p[k]!))) as [number, number]; return w / h; };
  expect(box((await stamp(page)).artwork)).toBeCloseTo(box(drawn), 2);
  await id(page, 'cookie-drawing').click();
  await expect(id(page, 'drawing-ask')).toHaveCount(0);
  await expect(lines(page)).toHaveCount(9);
});

test('the drawing is kept over a reload, in a copy of the cookie, and is in the right-click menu', async ({ page }) => {
  await house(page);
  const drawing = (await stamp(page)).artwork.drawing;
  await choose(page);
  await page.keyboard.press('Control+d');
  await expect.poll(async () => (await parts(page)).filter((n) => n.kind === 'stamp').length).toBe(2);
  for (const n of (await parts(page)).filter((x) => x.kind === 'stamp')) expect(n.artwork.drawing).toEqual(drawing);
  await expect(id(page, 'save-state')).toBeVisible().catch(() => undefined);
  await page.waitForTimeout(2500);
  await page.reload();
  await expect(page.getByTestId('kernel-status')).toHaveText(/^(Kernel ready|Ready)/, { timeout: 60_000 });
  await expect.poll(async () => (await parts(page)).filter((n) => n.kind === 'stamp').length).toBe(2);
  for (const n of (await parts(page)).filter((x) => x.kind === 'stamp')) expect(n.artwork.drawing).toEqual(drawing);
  await page.locator('[role="treeitem"]').first().click({ button: 'right' });
  await id(page, 'menu-cookie-drawing').click();
  await expect(lines(page)).toHaveCount(9);
});

/** Two lines that cross, and a ring. */
async function crossing(page: Page): Promise<string> {
  await page.evaluate(() => {
    const cs = window.__charmStudio as unknown as { commands: { addCookieSet(s: unknown, o: unknown): { stampId: string } }; docStore: unknown; actions: { setSelection(ids: string[]): void; fitAll(): void } };
    const circle = (r: number) => Array.from({ length: 48 }, (_, i) => [10 + r * Math.cos((i * Math.PI) / 24), r * Math.sin((i * Math.PI) / 24)]);
    const a = 0.8, l = 7, x = -10, cross = [[x - l, -a], [x - a, -a], [x - a, -l], [x + a, -l], [x + a, -a], [x + l, -a], [x + l, a], [x + a, a], [x + a, l], [x - a, l], [x - a, a], [x - l, a]];
    const { stampId } = cs.commands.addCookieSet(cs.docStore, { name: 'Lines', cutter: false, handle: false, artwork: { detail: [{ outer: cross, holes: [] }, { outer: circle(5), holes: [circle(3.6).reverse()] }], silhouette: [{ outer: [[-22, -14], [22, -14], [22, 14], [-22, 14]], holes: [] }], source: null } });
    cs.actions.setSelection([stampId]);
    cs.actions.fitAll();
  });
  return (await stamp(page)).id;
}
const pieces = async (page: Page) => (await stamp(page)).artwork.design?.entities ?? [];
/** The points of the pieces, without the names of pieces and points. */
const outlines = async (page: Page) => JSON.parse(JSON.stringify(await pieces(page), (k, v: unknown) => (k === 'id' ? undefined : v))) as unknown;

test('ungrouped, saved and opened: Group gives the first outlines back to the point', async ({ page }) => {
  await crossing(page);
  // What Group gives while the file is still open.
  await id(page, 'picture-ungroup').click();
  await expect.poll(async () => (await pieces(page)).length).toBe(3);
  await page.locator('[data-testid^="tree-pieces-toggle-"]').click();
  await id(page, 'tree-lines').click();
  await page.keyboard.press('Control+g');
  await expect.poll(async () => (await pieces(page)).length).toBe(2);
  const { detail } = (await stamp(page)).artwork, whole = await outlines(page);
  await choose(page);
  await id(page, 'picture-ungroup').click();
  await expect.poll(async () => (await pieces(page)).length).toBe(3);
  await again(page);
  expect(await pieces(page)).toHaveLength(3);
  await page.locator('[data-testid^="tree-pieces-toggle-"]').click();
  await id(page, 'tree-lines').click();
  await expect(id(page, 'piece-group')).toBeVisible();
  await expect(id(page, 'piece-group-help')).toHaveCount(0);
  await page.keyboard.press('Control+g');
  await expect.poll(async () => (await pieces(page)).length).toBe(2);
  expect((await stamp(page)).artwork.detail).toEqual(detail);
  expect(await outlines(page)).toEqual(whole);
  expect((await stamp(page)).artwork.design).not.toHaveProperty('ungrouped');
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await pieces(page)).length).toBe(3);
  expect((await stamp(page)).artwork.design!.ungrouped).toHaveLength(2);
});

test('a piece was moved: Group keeps them together, and one sentence behind the ? says so', async ({ page }) => {
  const s = await crossing(page);
  await id(page, 'picture-ungroup').click();
  await expect.poll(async () => (await pieces(page)).length).toBe(3);
  const all = (await pieces(page)).map((e) => e.id);
  await page.evaluate(async ({ s, one }) => { (await import(/* @vite-ignore */ String('/src/state/artwork.ts'))).movePieces(s, [one], 0, 2); }, { s, one: all[0]! });
  await again(page);
  await page.locator('[data-testid^="tree-pieces-toggle-"]').click();
  await id(page, 'tree-lines').click();
  await id(page, 'piece-group-help').click();
  await expect(id(page, 'help-text')).toContainText('the first outline only comes back from all its pieces');
  await page.keyboard.press('Escape');
  await expect(id(page, 'help-text')).toHaveCount(0);
  await id(page, 'piece-group').click();
  await expect.poll(async () => new Set((await pieces(page)).map((e) => e.groupId)).size).toBe(1);
  expect((await pieces(page))[0]!.groupId).toBeTruthy();
  expect(await pieces(page)).toHaveLength(3);
});

for (const theme of ['light', 'dark'] as const) test(`the question, the page and the ? fit 1024 by 768 and are accessible, in ${theme}`, async ({ page }) => {
  await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1024, height: 768 });
  await house(page);
  await choose(page);
  await sound(page, 'the button');
  await id(page, 'cookie-drawing').click();
  await sound(page, 'the drawing page');
  await id(page, 'sketch-close').click();
  await page.evaluate((s) => { const w = window.__charmStudio as unknown as { commands: Record<string, (...a: unknown[]) => void>; docStore: unknown }; w.commands.resize!(w.docStore, s, [1.2, 1, 1]); }, (await stamp(page)).id);
  await id(page, 'cookie-drawing').click();
  await id(page, 'drawing-ask-help').click();
  await sound(page, 'the question');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(id(page, 'drawing-ask')).toHaveCount(0);
});
