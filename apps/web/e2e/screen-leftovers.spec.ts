/**
 * W-16c millimetres or inches, W-10 lining artwork pieces up from the parts list, and W-21 the flat
 * view and the corner of the view cube, as a first-time user. SHOTS=<folder> also saves pictures.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from './axe';

test.use({ actionTimeout: 15_000, storageState: { cookies: [], origins: [] }, viewport: { width: 1024, height: 768 } });
test.setTimeout(120_000);

type V = { x: number; y: number; z: number };
interface Entity { id: string; locked?: boolean; outer?: unknown }
interface Node { id: string; kind: string; artwork?: { design?: { entities: Entity[] } } }
interface Hook {
  kernel: { whenIdle(): Promise<void> };
  docStore: { undoStack: unknown[]; project: { nodes: Record<string, Node> } };
  actions: { setSelection(ids: string[]): void };
  useApp: { getState(): { selection: string[] } };
  viewport: { camera: { position: V; isOrthographicCamera?: boolean }; controls: { target: V }; mmPerPixel(at: [number, number, number]): number };
}
type W = { __charmStudio: Hook };

const idle = (page: Page) => page.evaluate(() => (window as unknown as W).__charmStudio.kernel.whenIdle());
const doc = (page: Page) => page.evaluate(() => JSON.stringify((window as unknown as W).__charmStudio.docStore.project.nodes));
const undoSteps = (page: Page) => page.evaluate(() => (window as unknown as W).__charmStudio.docStore.undoStack.length);
const shot = async (page: Page, name: string) => {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
};
const select = (page: Page, kind: string) => page.evaluate((k) => {
  const cs = (window as unknown as W).__charmStudio;
  cs.actions.setSelection(Object.values(cs.docStore.project.nodes).filter((n) => n.kind === k).map((n) => n.id));
}, kind);

const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => expect(errors, 'console errors').toEqual([]));

async function open(page: Page, theme: 'light' | 'dark') {
  await page.addInitScript((t) => { if (!localStorage.getItem('charm-studio:workspace')) localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })); }, theme);
  await page.goto('/');
  await page.waitForFunction(() => !!(window as unknown as W).__charmStudio?.kernel);
  await idle(page);
}
async function openSettings(page: Page) {
  await page.evaluate(async () => {
    const at = '/src/state/settingsUi.ts';
    ((await import(at)) as { openSettings: (s?: string) => void }).openSettings('look');
  });
  await expect(page.getByTestId('settings')).toBeVisible();
}
async function goatSet(page: Page) {
  const svg = readFileSync(fileURLToPath(new URL('../../../fixtures/artwork/goat.svg', import.meta.url)), 'utf8');
  await page.evaluate((t) => {
    const cs = (window as unknown as { __charmStudio: { pages: { openImport(o: object): void } } }).__charmStudio;
    cs.pages.openImport({ file: new File([t], 'Goat.svg', { type: 'image/svg+xml' }), name: 'Goat', longestMm: 75 });
  }, svg);
  await expect(page.getByTestId('import-add')).toBeEnabled({ timeout: 90_000 });
  await page.getByTestId('import-add').click();
  await expect.poll(() => page.evaluate(() => Object.values((window as unknown as W).__charmStudio.docStore.project.nodes).some((n) => n.kind === 'stamp'))).toBe(true);
  await idle(page);
}
/** Contrast and names in the parts this file is about. */
async function reads(page: Page, ...where: string[]) {
  let axe = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']);
  for (const s of where) axe = axe.include(s);
  expect((await axe.analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
}

for (const theme of ['light', 'dark'] as const) {
  test(`inches are only another way to show and type a size (${theme})`, async ({ page }) => {
    await open(page, theme);
    await goatSet(page);
    await select(page, 'stamp');
    const size = page.getByTestId('cookie-size');
    const mm = await size.inputValue();
    const before = await doc(page), steps = await undoSteps(page);
    await shot(page, `units-mm-${theme}`);

    await openSettings(page);
    await page.getByTestId('set-units-in').click();
    await shot(page, `settings-${theme}`);
    await reads(page, '[data-testid="settings"]');
    await page.getByTestId('settings-done').click();
    await expect(size).toHaveValue(String(Number((Number(mm) / 25.4).toFixed(4))));
    await shot(page, `units-in-${theme}`);
    // Entering the box, typing the same number again and leaving it: the design is exactly as it was.
    await size.click();
    const shown = await size.inputValue();
    await size.press('Tab');
    await size.fill(shown);
    await size.press('Enter');
    await size.press('Tab');
    expect(await doc(page)).toBe(before);
    expect(await undoSteps(page)).toBe(steps);

    // 3 inches is 76.2 mm, in one undo step; remembered after a reload.
    await size.fill('3');
    await size.press('Enter');
    await idle(page);
    expect(await undoSteps(page)).toBe(steps + 1);
    await page.evaluate(async () => { const at = '/src/state/workspace.ts'; ((await import(at)) as { setPrefs(p: object): void }).setPrefs({ units: 'mm' }); });
    await expect(size).toHaveValue('76.2');
    await page.evaluate(async () => { const at = '/src/state/workspace.ts'; ((await import(at)) as { setPrefs(p: object): void }).setPrefs({ units: 'in' }); });
    await expect(size).toHaveValue('3');
    await page.reload();
    await page.waitForFunction(() => !!(window as unknown as W).__charmStudio?.kernel);
    await openSettings(page);
    await expect(page.getByTestId('set-units-in')).toHaveAttribute('aria-pressed', 'true');
  });

  test(`line pieces up from the parts list (${theme})`, async ({ page }) => {
    await open(page, theme);
    await goatSet(page);
    const bounds = (i: number[]) => page.evaluate(async (want) => {
      const at = '/src/state/designOps.ts';
      const { piecesBounds } = (await import(at)) as { piecesBounds(d: unknown, ids: string[]): { min: number[]; max: number[] } };
      const d = Object.values((window as unknown as W).__charmStudio.docStore.project.nodes).find((n) => n.kind === 'stamp')!.artwork!.design!;
      return want.map((k) => piecesBounds(d, [d.entities[k]!.id]));
    }, i);
    await select(page, 'stamp');
    // The stamp's row in the parts list opens to its pieces, once the picture is split into them.
    await page.getByTestId('set-edit-artwork').click();
    await page.getByTestId('artwork-make-pieces').click();
    await idle(page);
    const list = page.getByTestId(/^tree-pieces-toggle-/);
    if (await list.getAttribute('aria-expanded') === 'false') await list.click();
    await page.getByTestId('tree-piece-0').click();
    await expect(page.getByTestId('arrange-hint')).toBeVisible();
    await page.getByTestId('tree-piece-1').click({ modifiers: ['Shift'] });
    await expect(page.getByTestId('arrange-space-x')).toBeDisabled();
    await page.getByTestId('tree-piece-2').click({ modifiers: ['Control'] });
    await expect(page.getByTestId('arrange-pieces')).toContainText('Line up 3 pieces');
    await shot(page, `arrange-${theme}`);
    await reads(page, '[data-testid="arrange-pieces"]');
    const wide = await page.getByTestId('arrange-pieces').evaluate((el) => [...el.querySelectorAll('button')].filter((b) => b.scrollWidth > b.clientWidth || b.getBoundingClientRect().height < 31.5).map((b) => b.textContent));
    expect(wide, 'buttons cut off or too low').toEqual([]);

    const before = await doc(page), steps = await undoSteps(page), old = await bounds([0, 1, 2]);
    await page.getByTestId('arrange-x-min').click();
    const left = Math.min(...old.map((b) => b.min[0]!));
    for (const b of await bounds([0, 1, 2])) expect(b.min[0]).toBeCloseTo(left, 6);
    expect(await undoSteps(page)).toBe(steps + 1);
    await page.keyboard.press('Control+z');
    expect(await doc(page)).toBe(before);

    // A locked piece stays, and the others come to it.
    const row = (i: number) => page.getByTestId(`tree-piece-${i}`);
    await row(1).click();
    await page.getByTestId('tree-piece-menu-1').click();
    await page.getByTestId('menu-lock').click();
    await row(0).click({ modifiers: ['Shift'] });
    await row(2).click({ modifiers: ['Shift'] });
    await expect(page.getByTestId('arrange-pieces')).toContainText('Locked pieces stay');
    await shot(page, `arrange-locked-${theme}`);
    await page.getByTestId('arrange-y-max').click();
    for (const b of await bounds([0, 1, 2])) expect(b.max[1]).toBeCloseTo(old[1]!.max[1]!, 6);
    expect((await bounds([1]))[0]).toEqual(old[1]);
  });

  test(`flat view and the corner of the cube (${theme})`, async ({ page }) => {
    await open(page, theme);
    await goatSet(page);
    const view = () => page.evaluate(() => {
      const vp = (window as unknown as W).__charmStudio.viewport, p = vp.camera.position, t = vp.controls.target;
      const d = [p.x - t.x, p.y - t.y, p.z - t.z], n = Math.hypot(...d);
      return { flat: vp.camera.isOrthographicCamera === true, dir: d.map((x) => Math.round((x / n) * 1000) / 1000 + 0), mm: vp.mmPerPixel([t.x, t.y, t.z]) };
    });
    const before = await doc(page), start = await view();
    expect(start.flat).toBe(false);
    await shot(page, `depth-${theme}`);
    await page.getByTestId('cube-flat').click();
    await expect(page.getByTestId('cube-flat')).toHaveAttribute('aria-pressed', 'true');
    const flat = await view();
    expect(flat).toMatchObject({ flat: true, dir: start.dir });
    expect(flat.mm).toBeCloseTo(start.mm, 6);
    await shot(page, `flat-${theme}`);
    await reads(page, '[data-testid="view-cube"]');

    // Zooming, turning and clicking a part work in it.
    const box = (await page.getByTestId('viewport').boundingBox())!;
    const mid = [box.x + box.width / 2, box.y + box.height / 2] as const;
    await page.mouse.move(...mid);
    await page.mouse.wheel(0, -300);
    await expect.poll(async () => (await view()).mm).toBeLessThan(flat.mm * 0.95);
    await page.getByTestId('cube-top').click();
    await expect.poll(async () => (await view()).dir[2]).toBe(1);
    await page.getByTestId('cube-home').click();
    expect((await view()).mm).toBeCloseTo(start.mm, 1);
    await shot(page, `home-${theme}`);
    await page.evaluate(() => (window as unknown as W).__charmStudio.actions.setSelection([]));
    // The parts and the finished cookie share the view, so its middle may be a gap: the nearest spot to it that is well on a part.
    const on = await page.evaluate(([x, y]) => {
      const vp = (window as unknown as { __charmStudio: { viewport: { pick(at: { clientX: number; clientY: number }, exact: boolean): unknown } } }).__charmStudio.viewport;
      const hit = (cx: number, cy: number) => !!vp.pick({ clientX: cx, clientY: cy }, true);
      const spots: [number, number][] = [];
      for (let dx = -300; dx <= 300; dx += 10) for (let dy = -200; dy <= 200; dy += 10) spots.push([dx, dy]);
      spots.sort((p, q) => Math.hypot(...p) - Math.hypot(...q));
      const at = spots.map(([dx, dy]) => [x! + dx, y! + dy] as const).find(([cx, cy]) => [[0, 0], [-4, 0], [4, 0], [0, -4], [0, 4]].every(([ex, ey]) => hit(cx + ex!, cy + ey!)));
      return at ?? null;
    }, [...mid]);
    expect(on).not.toBeNull();
    await page.mouse.click(on![0], on![1]);
    await expect.poll(() => page.evaluate(() => (window as unknown as W).__charmStudio.useApp.getState().selection.length)).toBe(1);

    // Every corner keeps the cube inside the view and clear of the other things in it.
    for (const c of ['top-left', 'bottom-left', 'bottom-right'] as const) {
      await page.getByTestId('cube-home').click({ button: 'right' });
      await page.getByTestId(`cube-to-${c}`).click();
      const at = (await page.getByTestId('view-cube').boundingBox())!;
      expect(at.x + at.width / 2 < mid[0], c).toBe(c.endsWith('left'));
      expect(at.y + at.height / 2 < mid[1], c).toBe(c.startsWith('top'));
      const under = await page.getByTestId('view-cube').evaluate((el) => [...el.querySelectorAll('.cube-buttons button, .view-cube')].filter((b) => {
        const r = b.getBoundingClientRect();
        return !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      }).map((b) => b.className));
      expect(under, `${c}: covered`).toEqual([]);
      await shot(page, `cube-${c}-${theme}`);
    }
    expect(await doc(page)).toBe(before);

    // Remembered; and depth comes back the same size.
    await page.reload();
    await page.waitForFunction(() => !!(window as unknown as Partial<W>).__charmStudio?.viewport);
    await expect.poll(async () => (await view()).flat).toBe(true);
    await expect(page.getByTestId('viewport')).toHaveAttribute('data-cube', 'bottom-right');
    const again = await view();
    await page.getByTestId('cube-flat').click();
    const depth = await view();
    expect(depth.flat).toBe(false);
    expect(depth.mm).toBeCloseTo(again.mm, 6);
  });
}

test('the text and names pages use inches too, and the full view switches in the bar at the bottom', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: 'light', units: 'in' })));
  await open(page, 'light');
  await page.evaluate(async () => { const at = '/src/state/pages.ts'; ((await import(at)) as { openPage(p: string): void }).openPage('text'); });
  await page.getByTestId('text-content').fill('Mia');
  await expect(page.getByTestId('text-cookie-size')).toHaveText(/^Cookie about [\d.]+ × [\d.]+ in$/, { timeout: 60_000 });
  await shot(page, 'text-in');
  await page.getByTestId('text-several').click();
  await page.getByTestId('names-list').fill('Mia\nLeo');
  await expect(page.getByTestId('names-status')).toHaveText(/Every cookie is about [\d.]+ × [\d.]+ in/, { timeout: 60_000 });
  await shot(page, 'names-in');

  await page.evaluate(() => localStorage.setItem('charm-studio:mode', 'full'));
  await page.setViewportSize({ width: 1600, height: 900 });
  await open(page, 'light');
  await goatSet(page);
  await select(page, 'stamp');
  await expect(page.getByTestId('units')).toHaveText('Units: in');
  await shot(page, 'full-in');
  await page.getByTestId('units').click();
  await expect(page.getByTestId('units')).toHaveText('Units: mm');
});
