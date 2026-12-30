/**
 * W-12: everything on the most used screens can be reached and read in a small window. The faults are looked for by `reach.ts`.
 * SMALL_WINDOWS=all looks at every screen, size, theme and text size (about half an hour); FAULTS=<folder> keeps the list there, and
 * SHOTS=<folder> a picture of every screen that has a fault.
 * FONT=Verdana shows it in another font: GitHub's machines have a wider one than Windows, and a tablet has its own.
 */
import { appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { side } from './side';
import { axe, reach, settle, textSize, type Fault, type Look } from './reach';
import { toSplit } from './places';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 }, actionTimeout: 60_000 });
const ALL = process.env.SMALL_WINDOWS === 'all';
test.setTimeout(ALL ? 1_200_000 : 150_000);

const LOOKS: Look[] = ALL
  ? [1, 1.25].flatMap((text) => [[1440, 900], [1280, 720], [1024, 768], [900, 700], [768, 1024], [1180, 820], [1024, 576]].map(([width, height]) => ({ name: `${width}${text > 1 ? ' large text' : ''}`, width: width!, height: height!, text })))
  : [{ name: '1024', width: 1024, height: 768 }, { name: '900 large text', width: 900, height: 700, text: 1.25 }, { name: '768', width: 768, height: 1024 }];

/* eslint-disable @typescript-eslint/no-explicit-any -- the page's own test handle */
const cs = <T = any>(page: Page, f: (cs: any, a: any) => unknown, a?: unknown) => page.evaluate(`(${f.toString()})(window.__charmStudio, ${JSON.stringify(a ?? null)})`) as Promise<T>;
const idle = (page: Page) => cs(page, (c) => c.kernel.whenIdle());
const go = (page: Page, to: string, arg: string | null = null) => page.evaluate(async ([p, a]) => { const at = '/src/state/pages.ts'; ((await import(at)) as { openPage(p: string, a: string | null): void }).openPage(p!, a!); }, [to, arg] as const);
const id = (page: Page, name: string) => page.getByTestId(name);
const choose = (page: Page, kind: string) => cs(page, (c, k) => c.actions.setSelection([(Object.values(c.docStore.project.nodes) as any[]).find((n) => n.kind === k).id]), kind);

const found: { screen: string; at: string; fault: Fault }[] = [];
const errors: string[] = [];
test.beforeEach(async ({ page }) => {
  found.length = errors.length = 0;
  page.on('pageerror', (e) => errors.push(e.message));
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  if (process.env.FONT) await page.addInitScript((font) => document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.fontFamily = font; }), process.env.FONT);
  await page.goto('/');
  await expect(id(page, 'kernel-status')).toContainText('Ready', { timeout: 60_000 });
});
test.afterEach(({ page }, info) => {
  void page;
  const lines = new Map<string, string[]>();
  for (const f of found) {
    const key = `${f.screen} | ${f.fault.kind} | ${f.fault.what}`;
    lines.set(key, [...(lines.get(key) ?? []), `${f.at}: ${f.fault.why}`]);
  }
  const text = [...lines].map(([k, v]) => `${k}\n    ${v.slice(0, 2).join('\n    ')}${v.length > 2 ? `\n    and ${v.length - 2} more: ${v.slice(2).map((x) => x.split(':')[0]).join(', ')}` : ''}`);
  if (process.env.FAULTS) appendFileSync(`${process.env.FAULTS}/${info.title.replace(/\W+/g, '-')}.txt`, `${text.join('\n')}\n`);
  expect(text, 'faults').toEqual([]);
  expect(errors, 'page errors').toEqual([]);
});

/** Looks at the screen as it is, at every size, and puts the window back. */
async function look(page: Page, screen: string) {
  const before = page.viewportSize()!;
  for (const l of LOOKS) {
    await textSize(page, l.text ?? 1);
    await page.setViewportSize({ width: l.width, height: l.height });
    await settle(page);
    const n = found.length;
    for (const fault of await reach(page)) found.push({ screen, at: l.name, fault });
    if (found.length > n && process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${screen.replace(/\W+/g, '-')}-${l.name.replace(/\W+/g, '-')}.png` });
    // Colours do not change with the size, and names hardly: at one size of each kind, in both themes.
    if (l === LOOKS[0] || (ALL && !(l.text! > 1))) for (const theme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: theme });
      await settle(page);
      for (const fault of await axe(page)) found.push({ screen, at: `${l.name} ${theme}`, fault });
    }
    await page.emulateMedia({ colorScheme: 'light' });
  }
  await textSize(page, 1);
  await page.setViewportSize(before);
  await settle(page);
}

async function shapeSet(page: Page) {
  await go(page, 'studio');
  await id(page, 'studio-shape-heart').click();
  await id(page, 'studio-create').click();
  await expect(id(page, 'flow-export')).toContainText('Next step', { timeout: 60_000 });
  await idle(page);
}
async function goatSet(page: Page) {
  await go(page, 'picture');
  await id(page, 'import-file').setInputFiles(fileURLToPath(new URL('../../../fixtures/artwork/goat.svg', import.meta.url)));
  await expect(id(page, 'import-add')).toBeEnabled({ timeout: 90_000 });
}

test('start, shape, adding and saving', async ({ page }) => {
  await look(page, 'empty start');
  await go(page, 'studio');
  await id(page, 'studio-shape-heart').click();
  await look(page, 'choose a shape');
  await id(page, 'studio-create').click();
  await expect(id(page, 'flow-export')).toContainText('Next step', { timeout: 60_000 });
  await idle(page);
  await choose(page, 'stamp');
  await look(page, 'shape, stamp chosen');
  if (ALL) {
    await choose(page, 'cutter');
    await look(page, 'shape, cutter chosen');
    await cs(page, (c) => c.actions.setSelection([]));
    await look(page, 'shape, nothing chosen');
  }
  await id(page, 'add-panel-open').click();
  await look(page, 'Add panel');
  await id(page, 'add-panel-close').click();
  await id(page, 'flow-export').click();
  await expect(id(page, 'export-3mf')).toBeEnabled({ timeout: 90_000 });
  await look(page, 'Save for printing');
  const file = page.waitForEvent('download');
  await id(page, 'export-3mf').click();
  await file;
  await expect(id(page, 'export-finish')).toBeVisible();
  await look(page, 'saved');
});

test('picture, pieces and optimise', async ({ page }) => {
  await goatSet(page);
  await look(page, 'picture page');
  await id(page, 'import-add').click();
  await expect(id(page, 'flow-export')).toContainText('Next step', { timeout: 60_000 });
  await idle(page);
  await choose(page, 'stamp');
  await look(page, 'goat, stamp chosen');
  await id(page, 'view-split').click();
  await id(page, 'artwork-make-pieces').click();
  await page.locator('[data-testid^="artwork-piece-"]').nth(1).click();
  await expect(id(page, 'piece-panel')).toBeVisible();
  await look(page, 'piece chosen, both');
  if (!ALL) return;
  await id(page, 'view-2d').click();
  await look(page, 'piece chosen, 2D');
  await id(page, 'view-3d').click();
  await look(page, 'piece chosen, 3D');
  await go(page, 'printing', 'optimise');
  await look(page, 'optimise, simple');
  await go(page, 'designs');
  await look(page, 'My designs');
});

test('words, names, sizes and handles', async ({ page }) => {
  await go(page, 'text');
  await id(page, 'text-content').fill('Mia');
  await expect(id(page, 'text-apply')).toBeEnabled({ timeout: 60_000 });
  await look(page, 'Text page');
  await id(page, 'text-several').click();
  await id(page, 'names-list').fill('Mia\nLeo\nAnna\nChristopher');
  await expect(id(page, 'names-status')).toContainText('Every cookie is about', { timeout: 60_000 });
  await look(page, 'Names page');
  await page.keyboard.press('Escape');
  await go(page, 'text');
  // The names typed there are still there; one name again.
  await id(page, 'names-one').click();
  await id(page, 'text-content').fill('Mia');
  await id(page, 'text-apply').click();
  await expect(id(page, 'words-content')).toHaveValue('Mia');
  await idle(page);
  await look(page, 'text stamp chosen');
  await choose(page, 'stamp');
  await id(page, 'set-more-sizes').click();
  await id(page, 'sizes-small').click();
  await expect(page.locator('[data-testid^="sizes-cookie-"]').first()).toBeVisible({ timeout: 60_000 });
  await look(page, 'Sizes page');
  await page.keyboard.press('Escape');
  await id(page, 'tab-handles').click();
  await look(page, 'Handles page');
  if (!ALL) return;
  await id(page, 'sub-locks').click();
  await look(page, 'Locks page');
});

test('settings, keys and lessons', async ({ page }) => {
  await shapeSet(page);
  await id(page, 'open-settings').click();
  await look(page, 'Settings');
  if (ALL) for (const s of await page.locator('[data-testid="settings"] nav button').all()) { await s.click(); await look(page, `Settings, ${(await s.innerText()).trim()}`); }
  await page.keyboard.press('Escape');
  await id(page, 'help').click();
  await look(page, 'keys');
  await id(page, 'shortcuts-panel').getByTestId('learn-open').click();
  await look(page, 'lessons');
  await id(page, 'learn-size').click();
  await expect(id(page, 'lesson-card')).toBeVisible();
  await expect(id(page, 'welcome')).toHaveCount(0);
  await idle(page);
  await look(page, 'a lesson');
});

test('3D Editor', async ({ page }) => {
  await id(page, 'tab-cookie').press('ArrowRight');
  await expect(id(page, 'tab-editor')).toHaveAttribute('aria-selected', 'true');
  await look(page, 'Editor, start');
  await cs(page, async (c) => { await c.actions.addPrimitive('box'); await c.kernel.whenIdle(); c.actions.fitAll(); });
  await look(page, 'Editor, box chosen');
  const b = await cs<any>(page, (c) => [...c.useApp.getState().results.values()][0].bounds), top = [b.max[0] - 3, b.min[1] + 3, b.max[2]];
  for (let i = 0; i < 3 && !(await id(page, 'face-panel').isVisible()); i++) {
    const v = (await id(page, 'viewport').boundingBox())!, [x, y] = await cs<number[]>(page, (c, q) => c.viewport.screenPoint(q), top);
    await page.mouse.click(v.x + x!, v.y + y!);
    await page.waitForTimeout(500);
  }
  await expect(id(page, 'face-panel')).toBeVisible();
  await look(page, 'Editor, side chosen');
  if (!ALL) return;
  for (const t of ['printer', 'filaments', 'plates', 'optimise']) { await go(page, 'printing', t); await look(page, `Editor, printing ${t}`); }
  await go(page, 'export');
  await look(page, 'Editor, export');
  await page.keyboard.press('Escape');
  await id(page, 'tab-sketch').click();
  await look(page, 'Editor, sketch start');
});

test('3D Splitter', async ({ page }) => {
  await toSplit(page);
  await look(page, 'Splitter, start');
  // A box, its lower half blue and its upper half orange.
  const obj = `${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => `v ${i & 1 ? 20 : 0} ${i & 4 ? 40 : 0} ${i & 2 ? 0 : 20} ${i & 4 ? '1 0.5 0' : '0 0.5 1'}`).join('\n')}\nf 1 3 4 2\nf 5 6 8 7\nf 1 2 6 5\nf 3 7 8 4\nf 1 5 7 3\nf 2 4 8 6\n`;
  await id(page, 'model-input').setInputFiles({ name: 'Box.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(obj) });
  await expect(id(page, 'model-height')).toBeVisible();
  await expect(id(page, 'model-busy')).toHaveCount(0);
  await look(page, 'Splitter, model');
  await side(page, 'cut', 'model-cut');
  await id(page, 'model-cut-flat').click();
  await expect(id(page, 'model-cut-go')).toBeEnabled();
  await look(page, 'Splitter, cut');
  await id(page, 'model-cut-go').click();
  await expect(id(page, 'model-part')).toHaveCount(2);
  await look(page, 'Splitter, two parts');
});
