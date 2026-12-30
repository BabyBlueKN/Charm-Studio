/**
 * The whole way of a cookie set as somebody who never saw the app: a shape, a picture or words; change it, look at the check, save it, open it
 * again, and Undo at every step. On the computer, and with a finger on a phone 390 px wide. Nothing that was typed or chosen may be lost on the
 * way, and the file holds what is on the screen.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Download, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { unusable } from './phoneUse';

test.setTimeout(240_000);
const goat = fileURLToPath(new URL('../../../fixtures/artwork/goat.png', import.meta.url));

type Bounds = { min: number[]; max: number[] };
type W = { __charmStudio: {
  docStore: { project: { rootIds: string[]; nodes: Record<string, { id: string; kind: string; visible: boolean; artwork?: { text?: { content: string } | null; design?: { entities: { name: string }[] } } }> } };
  kernel: { whenIdle(): Promise<boolean> };
  actions: { setSelection(ids: string[]): void; saveProject(): Promise<void>; renameProject(name: string): void };
  commands: { addCookieSet(s: unknown, o: unknown): { stampId: string } };
  useApp: { getState(): { project: unknown; resultsProject: unknown; results: Map<string, { bounds?: Bounds; error?: string }> } };
} };

const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });

async function open(page: Page) {
  await page.goto('/');
  await page.waitForFunction(() => !!(window as unknown as Partial<W>).__charmStudio?.kernel);
}
/** Every part of the design as it is, once nothing moves any more: the parts are made and have found their places. */
async function settled(page: Page, parts = 1): Promise<string> {
  let was = '', same = 0;
  await expect.poll(async () => {
    const now = await page.evaluate(async (least) => {
      const cs = (window as unknown as W).__charmStudio;
      await cs.kernel.whenIdle();
      const s = cs.useApp.getState(), p = cs.docStore.project, seen = p.rootIds.filter((id) => p.nodes[id]!.visible);
      return s.resultsProject === s.project && seen.length >= least && seen.every((id) => s.results.get(id)?.bounds) ? JSON.stringify(p.nodes) : '';
    }, parts);
    same = now && now === was ? same + 1 : 0;
    was = now;
    return same;
  }, { timeout: 90_000, intervals: [250] }).toBeGreaterThan(2);
  return was;
}
/** How wide and deep each part of the design is, the smaller number first; the parts in order of size. */
const sizes = (page: Page) => page.evaluate(() => {
  const cs = (window as unknown as W).__charmStudio, p = cs.docStore.project, { results } = cs.useApp.getState();
  return p.rootIds.filter((id) => p.nodes[id]!.visible).map((id) => {
    const b = results.get(id)!.bounds!;
    return [b.max[0]! - b.min[0]!, b.max[1]! - b.min[1]!].sort((x, y) => x - y);
  }).sort((x, y) => x[1]! - y[1]! || x[0]! - y[0]!);
});
/** The same of the parts in a saved 3MF, or in a ZIP of them. */
function sizesIn(data: Uint8Array): number[][] {
  const out: number[][] = [];
  for (const [name, bytes] of Object.entries(unzipSync(data))) {
    if (name.endsWith('.3mf')) out.push(...sizesIn(bytes));
    else if (name.endsWith('.model')) for (const [mesh] of strFromU8(bytes).matchAll(/<mesh>[\s\S]*?<\/mesh>/g)) {
      const at = (axis: string) => { let a = Infinity, b = -Infinity; for (const m of mesh.matchAll(new RegExp(`<vertex[^>]*\\b${axis}="([^"]+)"`, 'g'))) { const v = Number(m[1]); a = Math.min(a, v); b = Math.max(b, v); } return b - a; };
      out.push([at('x'), at('y')].sort((x, y) => x - y));
    }
  }
  return out.sort((x, y) => x[1]! - y[1]! || x[0]! - y[0]!);
}
async function sameInFile(page: Page, file: Download) {
  const had = sizesIn(readFileSync(await file.path())), want = await sizes(page);
  expect(had.length).toBe(want.length);
  want.forEach((w, i) => w.forEach((mm, k) => expect(had[i]![k], `part ${i + 1} of the file`).toBeCloseTo(mm, 1)));
}
/** A set with a line of 0.3 mm that has no room to be made thicker. */
const thinBar = (page: Page) => page.evaluate(() => {
  const cs = (window as unknown as W).__charmStudio;
  const box = (x0: number, x1: number, y = 6) => ({ outer: [[x0, -y], [x1, -y], [x1, y], [x0, y]], holes: [] });
  cs.actions.setSelection([cs.commands.addCookieSet(cs.docStore, { name: 'Bars', artwork: { detail: [box(-12, -0.6), box(-0.15, 0.15), box(0.6, 12)], silhouette: [box(-16, 16, 10)], source: null } }).stampId]);
});
/** Letters take this long to draw, as on a slow computer. */
const slowLetters = (page: Page, ms: number) => page.evaluate(async (wait) => {
  const path = '/src/text/fonts.ts', { fonts } = (await import(/* @vite-ignore */ path)) as { fonts(): { outlines(...a: unknown[]): Promise<unknown> } };
  const f = fonts(), real = f.outlines.bind(f);
  f.outlines = async (...a) => { await new Promise((ok) => setTimeout(ok, wait)); return real(...a); };
}, ms);
const words = (page: Page) => page.evaluate(() => Object.values((window as unknown as W).__charmStudio.docStore.project.nodes).flatMap((n) => n.artwork?.text?.content ?? n.artwork?.design?.entities.map((e) => e.name) ?? []));

test.describe('on the computer', () => {
  test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1366, height: 768 } });

  const START: Record<string, (page: Page) => Promise<void>> = {
    'a library shape': async (page) => {
      await page.getByTestId('welcome-shape').click();
      await page.getByTestId('studio-library-bunny').click();
      await page.getByTestId('studio-create').click();
    },
    'a picture': async (page) => {
      await page.getByTestId('welcome-shape').click();
      await page.getByTestId('studio-picture').click();
      await page.getByTestId('import-file').setInputFiles(goat);
      await page.getByTestId('import-add').click();
    },
    words: async (page) => {
      await page.getByTestId('welcome-name').click();
      await page.getByTestId('text-content').fill('Emma');
      await page.getByTestId('text-apply').click();
    },
  };
  for (const [what, start] of Object.entries(START)) {
    test(`from ${what} to the file and back`, async ({ page }) => {
      await open(page);
      await start(page);
      const steps = [await settled(page, 2)];
      const change = async (act: () => Promise<void>, parts = 2) => {
        await act();
        await expect.poll(() => page.evaluate(() => JSON.stringify((window as unknown as W).__charmStudio.docStore.project.nodes))).not.toBe(steps.at(-1));
        steps.push(await settled(page, parts));
      };
      // The size, or for words the letters; then the kind of stamp, and a handle with it.
      await change(async () => {
        const size = page.getByTestId(what === 'words' ? 'words-size' : 'cookie-size');
        await size.fill(what === 'words' ? '14' : '80');
        await size.press('Enter');
      });
      // After a library shape the cutter is chosen: the kind of stamp is a matter of the stamp.
      await page.locator('.tree-row').filter({ hasText: / stamp/ }).first().locator('.tree-label').click();
      await change(() => page.getByTestId('stamp-mode-emboss').click());
      await change(() => page.getByTestId('set-with-handle').click(), 3);
      for (let i = steps.length - 2; i >= 0; i--) {
        await page.getByTestId('undo').click();
        expect(await settled(page, 2) === steps[i], `undo to step ${i}`).toBe(true);
      }
      for (let i = 1; i < steps.length; i++) {
        await page.getByTestId('redo').click();
        expect(await settled(page, 2) === steps[i], `redo to step ${i}`).toBe(true);
      }

      await expect(page.getByTestId('flow-check')).not.toContainText('Working');
      await page.getByTestId('flow-export').click();
      await page.getByTestId('export-quality-shapes').click();
      const file = page.waitForEvent('download');
      await page.getByTestId('export-3mf').click();
      await sameInFile(page, await file);
      await expect(page.getByTestId('export-next-steps')).toBeVisible();
      await page.getByTestId('export-finish').click();

      // The same after a reload, and from My designs after another was begun.
      const last = await settled(page, 3);
      await page.reload();
      await page.waitForFunction(() => !!(window as unknown as Partial<W>).__charmStudio?.kernel);
      expect(await settled(page, 3) === last, 'after a reload').toBe(true);
      await expect(async () => {
        if (!(await page.getByTestId('new-project').isVisible())) await page.getByTestId('project-menu').click();
        await page.getByTestId('new-project').click({ timeout: 2000 });
      }).toPass({ timeout: 30_000 });
      await page.getByTestId('welcome-design').click();
      expect(await settled(page, 3) === last, 'from My designs').toBe(true);
    });
  }

  test('a name, a list of names and a picture are still there after a look at the other ways to start', async ({ page }) => {
    await open(page);
    await page.getByTestId('welcome-name').click();
    await page.getByTestId('text-content').fill('Emma');
    await page.getByTestId('text-backing-shape-heart').click();
    await page.getByTestId('studio-shape').click();
    await page.getByTestId('studio-name').click();
    await expect(page.getByTestId('text-content')).toHaveValue('Emma');
    await expect(page.getByTestId('text-backing-shape-heart')).toHaveAttribute('aria-checked', 'true');

    await page.getByTestId('text-several').click();
    await page.getByTestId('names-list').fill('Emma\nMia\nLeo');
    await page.getByTestId('names-one').click();
    await expect(page.getByTestId('text-content')).toHaveValue('Emma');
    await page.getByTestId('text-content').fill('Anna');
    await page.getByTestId('text-several').click();
    await expect(page.getByTestId('names-list')).toHaveValue('Anna\nMia\nLeo');

    await page.getByTestId('studio-picture').click();
    await page.getByTestId('import-file').setInputFiles(goat);
    await expect(page.getByTestId('import-add')).toBeEnabled({ timeout: 60_000 });
    await page.getByTestId('studio-name').click();
    await expect(page.getByTestId('names-list')).toHaveValue('Anna\nMia\nLeo');
    // Escape is pressed by mistake easily.
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('names-dialog')).toHaveCount(0);
    await page.getByTestId('welcome-name').click();
    await expect(page.getByTestId('names-list')).toHaveValue('Anna\nMia\nLeo');

    await page.getByTestId('studio-picture').click();
    await expect(page.getByTestId('import-summary')).toBeVisible();
    await expect(page.getByAltText('Original artwork')).toBeVisible();
    await expect(page.getByTestId('import-add')).toHaveAttribute('aria-disabled', 'false', { timeout: 60_000 });
    await page.getByTestId('import-add').click();
    await settled(page, 2);
    // Once it is made, the page is empty for the next one.
    await page.getByTestId('flow-start').click();
    await page.getByTestId('studio-picture').click();
    await expect(page.getByTestId('import-drop')).toBeVisible();
    // Cancel is meant: what was begun goes.
    await page.getByTestId('studio-name').click();
    await page.getByTestId('names-dialog').getByRole('button', { name: 'Cancel' }).click();
    await page.getByTestId('flow-start').click();
    await page.getByTestId('studio-name').click();
    await expect(page.getByTestId('text-content')).toHaveValue('Bánh quy');
  });

  test('words changed just before saving are in the file', async ({ page }) => {
    await open(page);
    await START.words!(page);
    await settled(page, 2);
    await slowLetters(page, 4000);
    await page.getByTestId('words-content').fill('Annabelle');
    await page.getByTestId('flow-export').click();
    await page.getByTestId('export-quality-shapes').click();
    const file = page.waitForEvent('download');
    await page.getByTestId('export-3mf').click();
    const saved = await file;
    expect(await words(page)).toEqual(['Annabelle']);
    await settled(page, 2);
    await sameInFile(page, saved);
  });

  test('words that are still being typed are in the saved design, and come back after a reload', async ({ page }) => {
    await page.addInitScript(() => { delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker; });
    await open(page);
    await START.words!(page);
    await settled(page, 2);
    await slowLetters(page, 2000);
    await page.getByTestId('words-content').fill('Annabelle');
    // As with the keys: the box is not left first.
    const file = page.waitForEvent('download');
    await page.evaluate(() => { void (window as unknown as W).__charmStudio.actions.saveProject(); });
    const saved = JSON.parse(readFileSync(await (await file).path(), 'utf8')) as { nodes?: object };
    expect(JSON.stringify(saved)).toContain('"content":"Annabelle"');
    await settled(page, 2);
    // Reloaded in the pause before the letters are made, and while they are drawn.
    for (const [text, wait] of [['Mia', 0], ['Bánh quy', 900]] as const) {
      await slowLetters(page, 2000);
      await page.getByTestId('words-content').fill(text);
      await page.waitForTimeout(wait);
      await page.reload();
      await page.waitForFunction(() => !!(window as unknown as Partial<W>).__charmStudio?.kernel);
      await expect.poll(() => words(page), { timeout: 60_000 }).toEqual([text]);
      await settled(page, 2);
      // Nothing is chosen after a reload.
      await page.locator('.tree-row').filter({ hasText: / stamp/ }).first().locator('.tree-label').click();
    }
  });

  test('a change made while the file is written does not count as saved', async ({ page }) => {
    await open(page);
    await START['a library shape']!(page);
    await settled(page, 2);
    await page.getByTestId('flow-export').click();
    await page.getByTestId('export-quality-shapes').click();
    await page.evaluate(async () => {
      const path = '/src/printing/printing.ts', { usePrinting } = (await import(/* @vite-ignore */ path)) as { usePrinting: { subscribe(f: (s: { exporting: boolean }) => void): () => void } };
      const cs = (window as unknown as W).__charmStudio, stop = usePrinting.subscribe((s) => {
        if (!s.exporting) return;
        stop();
        cs.actions.renameProject('Changed meanwhile');
      });
    });
    const file = page.waitForEvent('download');
    await page.getByTestId('export-3mf').click();
    await file;
    await expect(page.getByTestId('export-3mf')).toBeEnabled();
    await expect(page.getByTestId('export-title')).toContainText('ready to save');
    // Without a change it is said.
    const again = page.waitForEvent('download');
    await page.getByTestId('export-3mf').click();
    await again;
    await expect(page.getByTestId('export-title')).toContainText('Saved!');
  });

  test('words typed in the Add window are still there after it was closed', async ({ page }) => {
    await open(page);
    await START['a library shape']!(page);
    await settled(page, 2);
    await page.locator('.tree-row').filter({ hasText: / stamp/ }).first().locator('.tree-label').click();
    const box = page.getByTestId('art-text'), panel = (there: boolean) => page.evaluate(async (on) => {
      const path = '/src/ui/Library.tsx', L = (await import(/* @vite-ignore */ path)) as { openAddPanel(): void; closeAddPanel(): void };
      if (on) L.openAddPanel(); else L.closeAddPanel();
    }, there);
    await panel(true);
    await box.fill('For Emma');
    await panel(false);
    await expect(box).toBeHidden();
    await panel(true);
    await expect(box).toHaveValue('For Emma');
    // On the stamp they are used up.
    await box.press('Enter');
    await expect.poll(() => words(page), { timeout: 60_000 }).toContainEqual(expect.stringContaining('For Emma'));
    await panel(false);
    await panel(true);
    await expect(box).toHaveValue('');
  });

  test('the page for saving names what the check found', async ({ page }) => {
    await open(page);
    await thinBar(page);
    await expect(page.getByTestId('flow-check')).toContainText('1 thing to look at', { timeout: 60_000 });
    await page.getByTestId('flow-export').click();
    await expect(page.getByTestId('export-notes')).toContainText('1 thing to look at before printing');
    await expect(page.getByTestId('export-notes')).toContainText('lines too thin to print');
  });
});

test.describe('with a finger, 390 px wide', () => {
  test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, storageState: { cookies: [], origins: [] } });
  const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });
  const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true });
  const next = (page: Page) => page.getByTestId('phone-next');

  const START: Record<string, (page: Page) => Promise<void>> = {
    'a library shape': (page) => page.getByTestId('phone-shapes').getByRole('button').first().tap(),
    'a picture': async (page) => {
      await button(page, 'Use a picture').tap();
      await page.getByTestId('phone-picture').setInputFiles(goat);
    },
    words: async (page) => {
      await button(page, 'Write a name').tap();
      await page.getByLabel('Name', { exact: true }).fill('Emma');
      await button(page, 'Use this name').tap();
    },
  };
  for (const [what, start] of Object.entries(START)) {
    test(`from ${what} to the file and back`, async ({ page }) => {
      await open(page);
      await start(page);
      await expect(next(page)).toHaveAttribute('aria-disabled', 'false', { timeout: 90_000 });
      const steps = [await settled(page, 2)];
      const change = async (act: () => Promise<void>, parts = 2) => {
        await act();
        await expect.poll(() => page.evaluate(() => JSON.stringify((window as unknown as W).__charmStudio.docStore.project.nodes)), { timeout: 60_000 }).not.toBe(steps.at(-1));
        steps.push(await settled(page, parts));
        // Whatever is chosen, the way on stays in sight.
        await expect(next(page)).toBeInViewport({ ratio: 1 });
        expect(await unusable(page)).toEqual([]);
      };
      await change(() => button(page, /^Large/).tap());
      await tab(page, 'Style').tap();
      await change(() => page.getByTestId('stamp-mode-emboss').tap());
      await tab(page, 'Parts').tap();
      await change(() => page.getByTestId('phone-with-handle').tap(), 3);
      for (let i = steps.length - 2; i >= 0; i--) {
        await button(page, 'Undo').tap();
        expect(await settled(page, 2) === steps[i], `undo to step ${i}`).toBe(true);
      }
      for (let i = 1; i < steps.length; i++) {
        await button(page, 'Redo').tap();
        expect(await settled(page, 2) === steps[i], `redo to step ${i}`).toBe(true);
      }

      await next(page).tap();
      await page.getByTestId('phone-save').tap();
      await expect(page.getByTestId('phone-ready')).toBeVisible({ timeout: 90_000 });
      const file = page.waitForEvent('download');
      await button(page, 'Keep on phone').tap();
      const saved = await file;
      expect(saved.suggestedFilename()).toMatch(/\.(3mf|zip)$/);
      await sameInFile(page, saved);
      const last = await settled(page, 3);
      await page.reload();
      await page.waitForFunction(() => !!(window as unknown as Partial<W>).__charmStudio?.kernel);
      expect(await settled(page, 3) === last, 'after a reload').toBe(true);
    });
  }

  test('words that were typed and not added are on the cookie and in the file', async ({ page }) => {
    await open(page);
    await START['a library shape']!(page);
    await expect(next(page)).toHaveAttribute('aria-disabled', 'false', { timeout: 90_000 });
    const before = await settled(page, 2);
    await slowLetters(page, 3000);
    await tab(page, 'Words').tap();
    await page.getByTestId('phone-words').fill('Mia');
    await next(page).tap();
    await page.getByTestId('phone-save').tap();
    await expect(page.getByTestId('phone-ready')).toBeVisible({ timeout: 90_000 });
    // A piece for each letter, and each letter once.
    expect((await words(page)).filter((w) => w.includes('Mia')).sort()).toEqual([1, 2, 3].map((k) => `"Mia" ${k}`));
    // Once, and one step back.
    await button(page, 'Back').tap();
    await button(page, 'Back').tap();
    await expect(page.getByTestId('phone-words')).toHaveValue('');
    await button(page, 'Undo').tap();
    expect(await settled(page, 2) === before).toBe(true);
  });

  test('the Save step tells of lines that are too thin', async ({ page }) => {
    await open(page);
    await thinBar(page);
    await settled(page, 2);
    await page.reload();
    await expect(next(page)).toHaveAttribute('aria-disabled', 'false', { timeout: 90_000 });
    await settled(page, 2);
    await next(page).tap();
    await expect(page.getByTestId('phone-notes')).toContainText('to look at', { timeout: 30_000 });
    await page.getByTestId('phone-notes').locator('summary').tap();
    await expect(page.getByTestId('phone-notes')).toContainText('too thin to print');
  });

  test('a name that is typed stays while looking at the shapes', async ({ page }) => {
    await open(page);
    await button(page, 'Write a name').tap();
    await page.getByLabel('Name', { exact: true }).fill('Emma');
    await button(page, 'Pick a shape').tap();
    await button(page, 'Write a name').tap();
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Emma');
  });
});
