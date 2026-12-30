/** Cookie cutters and 3D models in one tab (W-82), behind its switch in Settings: the tiles follow the design, one row, and the same files as before. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { timeless } from './timeless';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 } });
test.setTimeout(300_000);

const id = (page: Page, name: string) => page.getByTestId(name);
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };
const joined = (page: Page, on: boolean, more: object = {}) => page.evaluate(async ([on, more]) => {
  const at = '/src/state/workspace.ts';
  ((await import(at)) as { setPrefs(p: object): void }).setPrefs({ joined: on, ...(more as object) });
}, [on, more] as const);
const ready = (page: Page) => expect(id(page, 'kernel-status')).toHaveClass(/kernel-ready/, { timeout: 90_000 });
const idle = (page: Page) => page.evaluate(() => (window as unknown as { __charmStudio: { kernel: { whenIdle(): Promise<boolean> } } }).__charmStudio.kernel.whenIdle());
const heart = async (page: Page) => {
  await page.getByTestId('welcome-shape').click();
  await id(page, 'studio-shape-heart').click();
  await id(page, 'studio-create').click({ timeout: 60_000 });
  await expect(id(page, 'studio-create')).toHaveCount(0);
  await idle(page);
};

test('the switch brings one tab, the tiles of a cookie, one row of designs and one start page', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await expect(id(page, 'tab-cookie')).toBeVisible();
  await expect(id(page, 'kind-cookie')).toHaveCount(0);
  await id(page, 'open-settings').click();
  await id(page, 'set-joined').click();
  await page.keyboard.press('Escape');
  await expect(id(page, 'tab-cookie')).toHaveCount(0);
  await expect(id(page, 'tab-editor')).toHaveAttribute('aria-selected', 'true');
  await expect(id(page, 'kind-cookie')).toHaveAttribute('aria-checked', 'true');
  await shot(page, 'start-cookie-light');
  await id(page, 'kind-editor').click();
  await expect(id(page, 'tile-edit')).toHaveAttribute('aria-selected', 'true');
  await shot(page, 'start-3d-light');
  await id(page, 'kind-cookie').click();
  await expect(id(page, 'tiles')).toHaveCount(0);
  await heart(page);
  const steps = page.getByRole('navigation', { name: 'Cookie cutter steps' }).getByRole('button');
  await expect(steps).toHaveCount(5);
  await shot(page, 'cookie-light');
  await id(page, 'flow-cutter').click();
  await expect(id(page, 'flow-cutter')).toHaveAttribute('aria-current', 'step');
  await shot(page, 'cutter-light');
  await joined(page, true, { theme: 'dark' });
  await shot(page, 'cutter-dark');
  await id(page, 'flow-check').click();
  await expect(id(page, 'flow-check-list')).toBeInViewport({ ratio: 1 });
  await shot(page, 'check-dark');
  await id(page, 'flow-artwork').click();
  await shot(page, 'picture-dark');
  await id(page, 'flow-print').click();
  await expect(id(page, 'print-view')).toBeVisible({ timeout: 90_000 });
  await expect(id(page, 'flow-print')).toHaveAttribute('aria-current', 'step');
  await shot(page, 'print-dark');
  await joined(page, true, { theme: 'light', view: '3d' });

  // A 3D design beside it: a click in the row changes the tiles with the design.
  await id(page, 'flow-cutter').click();
  await id(page, 'doc-new').click();
  await id(page, 'kind-editor').click();
  await id(page, 'start-box').click();
  await expect(id(page, 'doc-tab')).toHaveCount(2);
  await expect(id(page, 'tile-edit')).toBeVisible();
  await expect(id(page, 'flowbar')).toHaveCount(0);
  await shot(page, 'box-light');
  await id(page, 'doc-name').first().click();
  await expect(id(page, 'flow-cutter')).toBeVisible();
  await expect(id(page, 'tiles')).toHaveCount(0);
  // Over the inventory and a reload it is the same design with the same tiles.
  await id(page, 'tab-inventory').click();
  await id(page, 'tab-editor').click();
  await expect(id(page, 'flow-cutter')).toBeVisible();
  await page.reload();
  await expect(id(page, 'flow-cutter')).toBeEnabled({ timeout: 90_000 });
  await expect(id(page, 'doc-tab')).toHaveCount(2);

  // All tools on a cookie: still its own tiles, and one press leads back.
  await id(page, 'doc-name').first().click({ button: 'right' });
  await id(page, 'doc-menu-editor').click();
  await expect(id(page, 'flow-more')).toContainText('All tools');
  await idle(page);
  await shot(page, 'all-tools-light');
  await id(page, 'flow-cutter').click();
  await expect(id(page, 'flow-more')).toHaveCount(0);

  // Closing the cookie shows the box, with its own tiles.
  await id(page, 'doc-close').first().click();
  await expect(id(page, 'doc-tab')).toHaveCount(1);
  await expect(id(page, 'tile-edit')).toBeVisible();
  // Off again: two tabs, and the box is in the one for 3D.
  await joined(page, false);
  await expect(id(page, 'tab-cookie')).toBeVisible();
  await expect(id(page, 'tab-editor')).toHaveAttribute('aria-selected', 'true');
});

/** What stands in the bar over every design. */
const BAR = ['tab-editor', 'tab-inventory', 'new-project', 'open', 'save', 'project-menu', 'undo', 'redo', 'export-menu', 'help', 'theme-toggle', 'open-settings'];
const bar = (page: Page) => page.evaluate((names) => Object.fromEntries(names.map((n) => { const r = document.querySelector(`.toolbar [data-testid="${n}"]`)?.getBoundingClientRect(); return [n, r ? [r.x, r.y, r.width, r.height].map(Math.round).join(' ') : 'not there']; })), BAR);
for (const width of [1366, 1024]) {
  test(`one bar over a cookie and a 3D model, and no text names a tab that is not there, ${width} wide`, async ({ page }) => {
    await page.setViewportSize({ width, height: 768 });
    await page.goto('/');
    await ready(page);
    await joined(page, true);
    const plain = async (where: string) => expect(await page.evaluate(() => [document.body.innerText, ...[...document.querySelectorAll('[title],[aria-label]')].map((e) => `${e.getAttribute('title') ?? ''} ${e.getAttribute('aria-label') ?? ''}`)].join('\n')), where).not.toMatch(/Cookie Cutter\b(?! Studio)/);
    await plain('first page');
    await id(page, 'flow-print').click();
    await expect(id(page, 'print-nothing')).toContainText('Make a cookie first');
    await plain('nothing to print');
    await id(page, 'print-nothing').getByRole('button').click();
    await heart(page);
    const first = await bar(page);
    expect(first['export-menu']).not.toBe('not there');
    for (const step of ['flow-artwork', 'flow-cutter', 'flow-print']) {
      await id(page, step).click();
      await page.waitForTimeout(400);
      expect(await bar(page), step).toEqual(first);
      await plain(step);
    }
    // View of what is on the plate is in the row of open designs, so that the bar above stays as it is.
    await expect(page.getByRole('navigation', { name: 'Open designs' }).getByTestId('rb-fold-view')).toBeInViewport({ ratio: 1 });
    await expect(id(page, 'rb-fold-view')).toHaveCount(1);
    // The way back from Print, and the page that saves, over Print too.
    await expect(id(page, 'print-back')).toHaveText('Change the cookie');
    await id(page, 'export-menu').click();
    await expect(id(page, 'export-dialog')).toBeVisible();
    await plain('Save for printing');
    await page.keyboard.press('Escape');
    await expect(id(page, 'export-dialog')).toHaveCount(0);
    await id(page, 'print-back').click();
    await expect(id(page, 'view-switch')).toBeVisible();
    await expect(id(page, 'new-menu')).toBeVisible();
    await id(page, 'help').click();
    await plain('Help');
    await id(page, 'learn-open').click();
    await expect(id(page, 'learn-panel')).toContainText('Cookie cutters');
    await plain('Lessons');
    await page.keyboard.press('Escape');
    // A 3D design: every button is where it was.
    await id(page, 'doc-new').click();
    await id(page, 'kind-editor').click();
    await id(page, 'start-box').click();
    await expect(id(page, 'tile-edit')).toBeVisible();
    await idle(page);
    expect(await bar(page)).toEqual(first);
    await plain('a 3D design');
  });
}

/** A tetrahedron, 30 mm high. */
const STL = `solid t\n${[[0, 1, 2], [0, 3, 1], [1, 3, 2], [2, 3, 0]].map((t) => `facet normal 0 0 0\nouter loop\n${t.map((i) => `vertex ${[[0, 0, 0], [0, 20, 0], [20, 0, 0], [5, 5, 30]][i]!.join(' ')}`).join('\n')}\nendloop\nendfacet`).join('\n')}\nendsolid t\n`;
const letGo = (page: Page, name: string, type: string, text: string) => page.evaluate(([name, type, text]) => {
  const dataTransfer = new DataTransfer();
  dataTransfer.items.add(new File([text!], name!, { type: type! }));
  for (const what of ['dragover', 'drop']) (document.querySelector('[data-testid="welcome"]') ?? document.body).dispatchEvent(new DragEvent(what, { dataTransfer, bubbles: true, cancelable: true }));
}, [name, type, text]);

test('over several files Undo is that of the files, never of the cookie behind them', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await joined(page, true);
  await heart(page);
  await expect(id(page, 'undo')).toBeEnabled();
  await id(page, 'flow-print').click();
  await id(page, 'sheet-open').click({ timeout: 60_000 });
  const block = (name: string) => ({ name, mimeType: 'model/obj', buffer: Buffer.from('v 0 0 0\nv 20 0 0\nv 0 20 0\nv 0 0 20\nf 1 3 2\nf 1 2 4\nf 2 3 4\nf 3 1 4\n') });
  await id(page, 'sheet-input').setInputFiles([block('One.obj'), block('Two.obj')]);
  await expect(id(page, 'files-tab')).toBeVisible();
  await expect(id(page, 'undo')).toHaveAccessibleName(/^Nothing to undo here/);
  await expect(id(page, 'undo')).toBeDisabled();
  const steps = () => page.evaluate(() => (window as unknown as { __charmStudio: { docStore: { steps(): { undo: unknown[] } } } }).__charmStudio.docStore.steps().undo.length), before = await steps();
  await page.keyboard.press('Control+z');
  expect(await steps()).toBe(before);
});

test('every page stands beside the tiles of a cookie, not behind them', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await joined(page, true);
  await heart(page);
  const open = (name: string) => page.evaluate(async (name) => {
    const at = '/src/state/pages.ts', { nodes } = (window as unknown as { __charmStudio: { docStore: { project: { nodes: Record<string, { id: string; kind: string }> } } } }).__charmStudio.docStore.project;
    ((await import(at)) as { openPage(p: string, a: string | null): void }).openPage(name, name === 'sizes' ? Object.values(nodes).find((n) => n.kind === 'stamp')!.id : null);
  }, name);
  for (const width of [1440, 1024, 768]) {
    await page.setViewportSize({ width, height: 800 });
    for (const name of ['export', 'printing', 'designs', 'text', 'sizes', 'studio', 'picture']) {
      await open(name);
      const sheet = page.locator('.modal-backdrop.page');
      await expect(sheet, name).toHaveCount(1);
      const tiles = (await id(page, 'flowbar').boundingBox())!, box = (await sheet.boundingBox())!;
      expect([name, width, Math.round(box.x), Math.round(box.x + box.width)]).toEqual([name, width, Math.round(tiles.x + tiles.width), width]);
      // Its title can be read from the first letter on.
      const seen = await sheet.locator('h2').first().evaluate((h) => {
        const b = h.getBoundingClientRect(), top = document.elementFromPoint(b.left + 3, b.top + b.height / 2);
        return !!top && h.contains(top);
      });
      expect([name, width, seen]).toEqual([name, width, true]);
    }
  }
});

test('what Check found covers no tool, and the first press beside it counts', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await joined(page, true);
  await heart(page);
  await id(page, 'flow-artwork').click();
  for (const width of [1440, 1024]) {
    await page.setViewportSize({ width, height: 800 });
    const before = await id(page, 'flow-check').boundingBox();
    await id(page, 'flow-check').click();
    const note = id(page, 'flow-check-list');
    await expect(note).toBeInViewport({ ratio: 1 });
    expect(await id(page, 'flow-check').boundingBox(), 'the tile stays where it was').toEqual(before);
    const under = await note.evaluate((n) => {
      const r = n.getBoundingClientRect(), out = [...document.querySelectorAll<HTMLElement>('button, input, select, [role="slider"]')].filter((b) => !n.contains(b) && b.checkVisibility()).map((b) => ({ b, q: b.getBoundingClientRect() }));
      return out.filter(({ q }) => q.width > 0 && q.left < r.right - 1 && q.right > r.left + 1 && q.top < r.bottom - 1 && q.bottom > r.top + 1).map(({ b }) => b.getAttribute('aria-label') ?? b.textContent);
    });
    expect(under, `${width} wide`).toEqual([]);
    // The tools move up again when it closes: the press still reaches the one it was meant for.
    await page.getByRole('toolbar', { name: 'Tools' }).getByRole('button', { name: 'Turn', exact: true }).click();
    await expect(note).toHaveCount(0);
    await expect(page.getByRole('toolbar', { name: 'Tools' }).getByRole('button', { name: 'Turn', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('toolbar', { name: 'Tools' }).getByRole('button', { name: 'Move', exact: true }).click();
  }
  // Escape closes it too, and the tile has the keyboard again.
  await id(page, 'flow-check').click();
  await page.keyboard.press('Escape');
  await expect(id(page, 'flow-check-list')).toHaveCount(0);
  await expect(id(page, 'flow-check')).toBeFocused();
});

test('the layout of a phone has no tiles, and is the same with the switch on and off', async ({ browser }) => {
  const seen: Record<'start' | 'make' | 'save', string[]>[] = [];
  for (const on of [false, true]) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }), page = await context.newPage();
    /** Every button and text with its place, once nothing moves any more. */
    const looks = async () => {
      const read = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('button, a, input, select, h1, h2, h3, p')].filter((e) => e.checkVisibility()).map((e) => {
        const r = e.getBoundingClientRect();
        return [e.tagName, e.getAttribute('aria-label') ?? e.innerText, ...[r.x, r.y, r.width, r.height].map(Math.round)].join(' | ');
      }));
      let last = await read();
      await expect.poll(async () => { const now = await read(), same = now.join() === last.join(); last = now; return same; }, { intervals: [700] }).toBe(true);
      return last;
    };
    await page.goto('/');
    await joined(page, on);
    await page.reload();
    expect(await page.evaluate(async () => { const at = '/src/state/uiMode.ts'; return ((await import(at)) as { isJoined(): boolean }).isJoined(); })).toBe(on);
    await expect(id(page, 'phone-shapes')).toBeVisible({ timeout: 90_000 });
    const start = await looks();
    await id(page, 'phone-shapes').getByRole('button', { name: 'Bunny', exact: true }).tap();
    await expect(id(page, 'phone-next')).toHaveAttribute('aria-disabled', 'false', { timeout: 90_000 });
    await idle(page);
    const make = await looks();
    await id(page, 'phone-next').tap();
    await expect(id(page, 'phone-save')).toHaveAttribute('aria-disabled', 'false', { timeout: 90_000 });
    const save = await looks();
    for (const none of ['flowbar', 'tiles', 'tab-editor']) await expect(id(page, none)).toHaveCount(0);
    seen.push({ start, make, save });
    await context.close();
  }
  expect(seen[0]!.start.length).toBeGreaterThan(10);
  expect(seen[1]).toEqual(seen[0]);
});

test('a file let go on the first page of a cookie opens as what it is', async ({ page }) => {
  await page.addInitScript(() => { delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker; });
  await page.goto('/');
  await ready(page);
  await joined(page, true);
  // Exact shapes, made here: a 3D design with its own tiles.
  await id(page, 'kind-editor').click();
  await id(page, 'start-box').click();
  await idle(page);
  const wait = page.waitForEvent('download', { timeout: 120_000 });
  await page.evaluate(() => (window as unknown as Hook).__charmStudio.actions.exportStep(false));
  const step = readFileSync(await (await wait).path(), 'utf8');
  const cookiePage = async () => { await id(page, 'doc-new').click(); if (await id(page, 'kind-cookie').getAttribute('aria-checked') !== 'true') await id(page, 'kind-cookie').click(); await expect(id(page, 'flow-start')).toBeVisible(); };
  await cookiePage();
  await letGo(page, 'Block.step', '', step);
  await id(page, 'open-shapes').click({ timeout: 90_000 });
  await expect(id(page, 'tile-edit')).toHaveAttribute('aria-selected', 'true');
  await expect(id(page, 'flowbar')).toHaveCount(0);
  await expect(id(page, 'doc-tab')).toHaveCount(2);
  // A picture is the picture of a cookie.
  await cookiePage();
  await letGo(page, 'Square.svg', 'image/svg+xml', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><path d="M0 0H20V20H0Z"/></svg>');
  await expect(id(page, 'import-add')).toBeEnabled({ timeout: 90_000 });
  await page.keyboard.press('Escape');
  await expect(id(page, 'flow-start')).toBeVisible();
  // Beside a 3D design it is asked about, also when it comes without a kind, as Windows hands over the photos of an iPhone.
  await id(page, 'doc-name').first().click();
  await expect(id(page, 'tile-edit')).toBeVisible();
  await page.evaluate(() => document.body.dispatchEvent(new DragEvent('drop', { dataTransfer: (() => { const d = new DataTransfer(); d.items.add(new File(['x'], 'IMG_0042.HEIC')); return d; })(), bubbles: true, cancelable: true })));
  await expect(page.getByRole('button', { name: 'Make a cookie from it' })).toBeVisible();
  await cookiePage();
  // A 3D model opens at Prepare, with the tiles of a model. The first page it was let go on is not left behind as a design.
  await letGo(page, 'Tetra.stl', '', STL);
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 90_000 });
  await expect(id(page, 'tile-prepare')).toHaveAttribute('aria-selected', 'true');
  await expect(id(page, 'flowbar')).toHaveCount(0);
  await expect(id(page, 'model-tab')).toHaveCount(1);
  await expect(id(page, 'doc-tab')).toHaveCount(2);
});

type Hook = { __charmStudio: { actions: Record<'exportStl' | 'exportStep', (some: boolean) => Promise<void>> } };
const file = (at: string) => fileURLToPath(new URL(`../../../fixtures/${at}`, import.meta.url));

/** The one place of a STEP file that says when it was written. Two savings of the same design differ there and nowhere else. */
const STEP_TIME = /^(FILE_NAME\('[^']*',')\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d'/m;
function withoutTime(kind: string, bytes: Buffer): Buffer {
  if (kind === '3mf') return timeless(bytes);
  if (kind !== 'step') return bytes;
  const text = bytes.toString('latin1');
  expect(text).toMatch(STEP_TIME);
  return Buffer.from(text.replace(STEP_TIME, "$1'"), 'latin1');
}
/** Every file a design can be saved as, from a browser of its own. The clock of the page stands still; that of its workers cannot. */
async function filesOf(browser: Browser, on: boolean, design: { name: string; mimeType: string; buffer: Buffer }): Promise<Record<string, string>> {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true }), page = await context.newPage();
  await page.addInitScript(() => { delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker; });
  await page.clock.setFixedTime(new Date('2026-12-29T12:00:00Z'));
  await page.goto('/');
  await ready(page);
  await joined(page, on);
  await expect(id(page, 'tab-cookie')).toHaveCount(on ? 0 : 1);
  await id(page, 'welcome-open-input').setInputFiles(design);
  await expect(id(page, 'flow-check')).toBeEnabled({ timeout: 90_000 });
  await idle(page);
  const out: Record<string, string> = {}, keep = async (name: string, run: () => Promise<unknown>) => {
    const wait = page.waitForEvent('download', { timeout: 120_000 });
    await run();
    const bytes = readFileSync(await (await wait).path());
    expect(bytes.length, name).toBeGreaterThan(1000);
    out[name] = createHash('sha256').update(withoutTime(name, bytes)).digest('hex');
  };
  await keep('project', () => id(page, 'save').click());
  await keep('stl', () => page.evaluate(() => (window as unknown as Hook).__charmStudio.actions.exportStl(false)));
  await keep('step', () => page.evaluate(() => (window as unknown as Hook).__charmStudio.actions.exportStep(false)));
  await keep('3mf', async () => {
    await id(page, 'export-menu').click();
    await id(page, 'export-3mf').click({ timeout: 120_000 });
  });
  await context.close();
  return out;
}

test('the same design gives the same files with the switch on and off, byte for byte but for the time of saving', async ({ browser, page }) => {
  test.setTimeout(900_000);
  await page.addInitScript(() => { delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker; });
  const saved = async (name: string) => {
    await idle(page);
    const wait = page.waitForEvent('download');
    await id(page, 'save').click();
    return { name: `${name}.wcad`, mimeType: 'application/json', buffer: readFileSync(await (await wait).path()) };
  };
  await page.goto('/');
  await ready(page);
  await heart(page);
  const shape = await saved('heart');
  await id(page, 'new-project').click();
  await id(page, 'welcome-picture').click();
  await id(page, 'import-file').setInputFiles(file('artwork/cow-face.svg'));
  await id(page, 'import-add').click({ timeout: 120_000 });
  await id(page, 'import-add').waitFor({ state: 'hidden' });
  const picture = await saved('picture');
  // One that was saved by an older version.
  const old = { name: 'old.wcad', mimeType: 'application/json', buffer: readFileSync(file('designs/schema-28.wcad')) };
  for (const design of [shape, picture, old]) {
    const before = await filesOf(browser, false, design);
    expect(Object.keys(before)).toHaveLength(4);
    expect(await filesOf(browser, true, design), design.name).toEqual(before);
  }
});
