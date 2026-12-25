/**
 * W-13, slice 1: the cookie-cutter flow bar and the start, picture and text pages. A set is made
 * from each starting point without a dimmed modal, and every step of the bar lands where it says.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { openView, WITH_STEPS } from './ribbon';

test.use({ storageState: WITH_STEPS });
const errors: string[] = [];
const fixture = (n: string) => fileURLToPath(new URL(`../../../fixtures/artwork/${n}`, import.meta.url));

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

/** The choice in View, Layouts. */
async function toggleSteps(page: Page) {
  await openView(page);
  await page.getByTestId('layouts').click();
  await page.getByTestId('panel-stepsOpen').click();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
}

interface Hook {
  docStore: { project: { nodes: Record<string, { id: string; kind: string }> } };
  kernel: { whenIdle: () => Promise<unknown> };
  useApp: { getState: () => { selection: string[] } };
}

const states = (page: Page) => Promise.all(['start', 'artwork', 'cutter', 'check', 'export'].map((s) => page.getByTestId(`flow-${s}`).getAttribute('data-state')));
const idle = (page: Page) => page.evaluate(() => (window as unknown as { __charmStudio: Hook }).__charmStudio.kernel.whenIdle());
const kinds = (page: Page) => page.evaluate(() => Object.values((window as unknown as { __charmStudio: Hook }).__charmStudio.docStore.project.nodes).map((n) => n.kind));
const selectedKinds = (page: Page) => page.evaluate(() => {
  const cs = (window as unknown as { __charmStudio: Hook }).__charmStudio;
  return cs.useApp.getState().selection.map((id) => cs.docStore.project.nodes[id]!.kind);
});

/** A page fills the workspace under the bars and dims nothing: the top bar stays in reach. */
async function expectPage(page: Page, dialog: ReturnType<Page['locator']>) {
  await expect(dialog).toBeVisible();
  const backdrop = dialog.locator('xpath=..');
  await expect(backdrop).toHaveClass(/\bpage\b/);
  const look = await backdrop.evaluate((el) => {
    const c = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const bar = document.querySelector('[data-testid="flowbar"]')!.getBoundingClientRect();
    return { blur: c.backdropFilter, top: r.top, barBottom: bar.bottom, width: r.width, window: window.innerWidth };
  });
  expect(look.blur === 'none' || look.blur === '').toBe(true);
  expect(look.top).toBeGreaterThanOrEqual(look.barBottom - 0.5);
  expect(look.width).toBe(look.window);
  await expect(dialog).toHaveAttribute('aria-modal', 'false');
}

test('shape set: the start page needs no menu step, and the flow bar follows the set', async ({ page }) => {
  expect(await states(page)).toEqual(['todo', 'todo', 'todo', 'todo', 'todo']);
  for (const s of ['artwork', 'cutter', 'check']) await expect(page.getByTestId(`flow-${s}`)).toBeDisabled();

  await page.getByTestId('flow-start').click();
  const studio = page.getByRole('dialog', { name: /Cookie Cutter Studio/ });
  await expectPage(page, studio);
  await expect(page.getByTestId('flow-start')).toHaveAttribute('aria-current', 'step');
  // The shape form is there at once.
  await page.getByTestId('studio-shape-heart').click();
  await expect(page.getByTestId('studio-create')).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId('studio-create').click();
  await expect(studio).toHaveCount(0);
  await idle(page);
  expect((await kinds(page)).sort()).toEqual(['cutter', 'stamp']);
  await expect.poll(() => states(page), { timeout: 60_000 }).toEqual(['done', 'done', 'done', 'done', 'todo']);
  await expect(page.getByTestId('flow-export')).toContainText('Ready');

  // Artwork: the split view with the stamp selected.
  await page.getByTestId('flow-artwork').click();
  await expect(page.getByTestId('workspace')).toHaveAttribute('data-view', 'split');
  expect(await selectedKinds(page)).toEqual(['stamp']);
  await expect(page.getByTestId('flow-artwork')).toHaveAttribute('aria-current', 'step');

  // Cutter: the cutter selected, 3D still on screen.
  await page.getByTestId('flow-cutter').click();
  expect(await selectedKinds(page)).toEqual(['cutter']);
  await expect(page.getByTestId('workspace')).toHaveAttribute('data-view', 'split');
  await expect(page.getByTestId('flow-cutter')).toHaveAttribute('aria-current', 'step');

  // Check: a list, closed again by Escape.
  await page.getByTestId('flow-check').click();
  await expect(page.getByTestId('flow-check-list')).toContainText('No problems found');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('flow-check-list')).toHaveCount(0);

  // Export opens the export for this project.
  await page.getByTestId('flow-export').click();
  await expect(page.getByTestId('export-dialog')).toBeVisible();
  await expect(page.getByTestId('flow-export')).toHaveAttribute('aria-current', 'step');
  await page.keyboard.press('Escape');

  // Undo takes the set away and the bar goes back with it.
  await page.getByTestId('undo').click();
  await expect.poll(() => states(page)).toEqual(['todo', 'todo', 'todo', 'todo', 'todo']);
});

test('picture and text sets are made on pages, switching between starting points in place', async ({ page }) => {
  await page.getByTestId('flow-start').click();
  await page.getByTestId('studio-picture').click();
  const importer = page.getByRole('dialog', { name: 'Cookie Cutter Studio' });
  await expectPage(page, importer);
  await expect(page.getByTestId('flow-start')).toHaveAttribute('aria-current', 'step');
  await page.getByTestId('import-file').setInputFiles(fixture('goat.svg'));
  await expect(page.getByTestId('import-add')).toBeEnabled({ timeout: 60_000 });
  await page.getByTestId('import-add').click();
  await expect(importer).toHaveCount(0);
  await idle(page);
  expect((await kinds(page)).sort()).toEqual(['cutter', 'stamp']);
  await expect.poll(async () => (await states(page)).slice(0, 3), { timeout: 90_000 }).toEqual(['done', 'done', 'done']);

  // Text, from the start page again: a second set.
  await page.getByTestId('flow-start').click();
  await page.getByTestId('studio-name').click();
  const text = page.getByTestId('text-dialog');
  await expectPage(page, text);
  await page.getByTestId('text-content').fill('Mai');
  await expect(page.getByTestId('text-apply')).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId('text-apply').click();
  await expect(text).toHaveCount(0);
  await idle(page);
  expect((await kinds(page)).filter((k) => k === 'stamp')).toHaveLength(2);

  // A step of the bar leaves an open page instead of stacking on it.
  await page.getByTestId('flow-start').click();
  await expect(page.getByRole('dialog', { name: /Cookie Cutter Studio/ })).toBeVisible();
  await page.getByTestId('flow-export').click();
  await expect(page.getByRole('dialog', { name: /Cookie Cutter Studio/ })).toHaveCount(0);
  await expect(page.getByTestId('export-dialog')).toBeVisible();
});

/** A heart set made through the start page; resolves when it is built. */
async function heartSet(page: Page) {
  await page.getByTestId('new-menu').click();
  await page.getByTestId('open-studio').click();
  await page.getByTestId('studio-shape-heart').click();
  await expect(page.getByTestId('studio-create')).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId('studio-create').click();
  await idle(page);
  await expect.poll(() => states(page), { timeout: 60_000 }).toEqual(['done', 'done', 'done', 'done', 'todo']);
}
const pages = (page: Page) => page.locator('.modal-backdrop.page');
const nodesJson = (page: Page) => page.evaluate(() => JSON.stringify((window as unknown as { __charmStudio: Hook }).__charmStudio.docStore.project.nodes));

test('an open page shields the workspace: keys, one page at a time, undo leaves the page', async ({ page }) => {
  await heartSet(page);
  // The cutter is chosen as an object, so without the page Delete would remove it.
  await page.getByTestId('flow-cutter').click();
  expect(await selectedKinds(page)).toEqual(['cutter']);
  const before = await nodesJson(page);

  // Keys with the focus on the page, on one of its buttons and on the top bar.
  await page.getByTestId('new-menu').click();
  await page.getByTestId('open-studio').click();
  await expect(pages(page)).toHaveCount(1);
  for (const focus of [null, 'studio-shape-star', 'view-3d']) {
    if (focus) await page.getByTestId(focus).focus();
    for (const key of ['Delete', 'Backspace', 'ArrowLeft', 'Control+d', 'h', '2']) await page.keyboard.press(key);
  }
  expect(await nodesJson(page)).toBe(before);
  await expect(page.getByTestId('workspace')).toHaveAttribute('data-view', '3d');
  expect(await selectedKinds(page)).toEqual(['cutter']);
  // The workspace behind the page is out of reach of pointer and Tab.
  expect(await page.getByTestId('workspace').evaluate((el) => !!el.closest('[inert]'))).toBe(true);

  // Every launcher swaps the page instead of stacking another on it.
  await page.getByTestId('new-menu').click();
  await page.getByTestId('open-studio').click();
  await page.getByTestId('studio-picture').click();
  await expect(pages(page)).toHaveCount(1);
  await expect(page.getByRole('dialog', { name: 'Cookie Cutter Studio' })).toBeVisible();
  await page.getByTestId('new-menu').click();
  await page.getByTestId('add-text').click();
  await expect(pages(page)).toHaveCount(1);
  await expect(page.getByTestId('text-dialog')).toBeVisible();
  await page.getByTestId('new-menu').click();
  await page.getByTestId('open-studio').click();
  await expect(pages(page)).toHaveCount(1);
  await expect(page.getByRole('dialog', { name: /Cookie Cutter Studio/ })).toBeVisible();

  // Escape from the top bar closes the page and nothing else.
  await page.getByTestId('view-3d').focus();
  await page.keyboard.press('Escape');
  await expect(pages(page)).toHaveCount(0);
  expect(await selectedKinds(page)).toEqual(['cutter']);
  expect(await page.getByTestId('workspace').evaluate((el) => !!el.closest('[inert]'))).toBe(false);

  // Undo with a page open leaves the page, then undoes.
  await page.getByTestId('new-menu').click();
  await page.getByTestId('open-studio').click();
  await page.getByTestId('undo').click();
  await expect(pages(page)).toHaveCount(0);
  await expect.poll(() => kinds(page)).toEqual([]);
});

test('the Artwork step keeps the pieces being edited; Escape on the check list keeps the selection', async ({ page }) => {
  await heartSet(page);
  await page.getByTestId('flow-artwork').click();
  const make = page.getByTestId('artwork-make-pieces');
  if (await make.isVisible()) await make.click();
  await page.getByTestId('artwork-canvas').focus();
  await page.keyboard.press('Control+a');
  await expect(page.getByTestId('artwork-context')).toBeVisible();

  // Going to Artwork again changes nothing: the pieces stay selected and still own Delete.
  await page.getByTestId('flow-artwork').click();
  await expect(page.getByTestId('artwork-context')).toBeVisible();
  expect(await selectedKinds(page)).toEqual(['stamp']);

  // The check list takes Escape for itself.
  await page.getByTestId('flow-check').click();
  await expect(page.getByTestId('flow-check-list')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('flow-check-list')).toHaveCount(0);
  await expect(page.getByTestId('flow-check')).toBeFocused();
  await expect(page.getByTestId('artwork-context')).toBeVisible();
  expect(await selectedKinds(page)).toEqual(['stamp']);

  // With the focus on the flow bar the arrow still moves the pieces, not the stamp, and Delete
  // never removes the stamp.
  const stampNow = () => page.evaluate(() => {
    const n = Object.values((window as unknown as { __charmStudio: Hook }).__charmStudio.docStore.project.nodes).find((x) => x.kind === 'stamp') as unknown as { transform: unknown; artwork: unknown };
    return { transform: JSON.stringify(n.transform), artwork: JSON.stringify(n.artwork) };
  });
  const was = await stampNow();
  await page.getByTestId('flow-artwork').click();
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await stampNow()).artwork !== was.artwork).toBe(true);
  expect((await stampNow()).transform).toBe(was.transform);
  await page.keyboard.press('Delete');
  expect((await kinds(page)).sort()).toEqual(['cutter', 'stamp']);

  // The Cutter step chooses an object, so the cutter is selected and 3D stays on screen.
  await page.getByTestId('flow-cutter').click();
  expect(await selectedKinds(page)).toEqual(['cutter']);
  await expect(page.getByTestId('workspace')).toHaveAttribute('data-view', 'split');
});

test('printer settings and the export are pages too; the flow bar can be hidden and stays hidden', async ({ page }) => {
  await heartSet(page);
  await page.getByTestId('open-printing').click();
  await expectPage(page, page.getByTestId('printing-dialog'));
  await expect(page.getByTestId('flow-export')).toHaveAttribute('aria-current', 'step');
  // Moving on to the export swaps the page.
  await page.getByTestId('flow-export').click();
  await expect(pages(page)).toHaveCount(1);
  await expectPage(page, page.getByTestId('export-dialog'));
  // The start page from the top bar swaps it again; Escape closes it.
  await page.getByTestId('new-menu').click();
  await page.getByTestId('open-studio').click();
  await expect(pages(page)).toHaveCount(1);
  await expect(page.getByTestId('export-dialog')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(pages(page)).toHaveCount(0);

  // Hide the steps: the row is given back to the workspace, and a page starts under the open designs.
  const top = () => page.getByTestId('workspace').evaluate((el) => el.getBoundingClientRect().top);
  const withBar = await top();
  await toggleSteps(page);
  await expect(page.getByTestId('flowbar')).toHaveCount(0);
  expect(await top()).toBeLessThan(withBar - 20);
  await page.getByTestId('open-printing').click();
  const gap = await pages(page).evaluate((el) => el.getBoundingClientRect().top - document.querySelector('.doc-tabs')!.getBoundingClientRect().bottom);
  expect(Math.abs(gap)).toBeLessThan(1);
  await page.keyboard.press('Escape');

  // Remembered across a reload; shown again on request.
  await page.reload();
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
  await expect(page.getByTestId('flowbar')).toHaveCount(0);
  await toggleSteps(page);
  await expect(page.getByTestId('flowbar')).toBeVisible();
});

test('replace a set\'s picture in place: same stamp, settings, cutter and size; one undo', async ({ page }) => {
  await page.getByTestId('new-menu').click();
  await page.getByTestId('open-studio').click();
  await page.getByTestId('studio-picture').click();
  await page.getByTestId('import-file').setInputFiles(fixture('goat.svg'));
  await expect(page.getByTestId('import-add')).toBeEnabled({ timeout: 60_000 });
  await page.getByTestId('import-add').click();
  await idle(page);
  await expect.poll(async () => (await states(page)).slice(0, 3), { timeout: 90_000 }).toEqual(['done', 'done', 'done']);

  interface SetHook {
    commands: { setCutterSettings: (s: unknown, id: string, p: unknown) => void; setStampSettings: (s: unknown, id: string, p: unknown) => void };
    docStore: { project: { nodes: Record<string, { id: string; kind: string; transform: unknown; settings: { heightMm?: number }; artwork?: { source: { fileName: string } | null; design?: unknown } }> } };
    kernel: { whenIdle: () => Promise<unknown> };
    useApp: { getState: () => { resultsProject: unknown; results: Map<string, { bounds?: { min: number[]; max: number[] } | null; error?: string }> } };
  }
  // The user's own sizes, which a replacement must keep.
  await page.evaluate(() => {
    const cs = (window as unknown as { __charmStudio: SetHook }).__charmStudio;
    const ns = Object.values(cs.docStore.project.nodes);
    cs.commands.setCutterSettings(cs.docStore, ns.find((n) => n.kind === 'cutter')!.id, { heightMm: 22, clearanceMm: 1.2 });
    cs.commands.setStampSettings(cs.docStore, ns.find((n) => n.kind === 'stamp')!.id, { backingMm: 5 });
  });
  const snap = () => page.evaluate(async () => {
    const cs = (window as unknown as { __charmStudio: SetHook }).__charmStudio;
    let current = false;
    for (let k = 0; k < 600 && !current; k++) {
      await cs.kernel.whenIdle();
      current = cs.useApp.getState().resultsProject === cs.docStore.project;
      if (!current) await new Promise((r) => setTimeout(r, 100));
    }
    if (!current) throw new Error('results never caught up with the project');
    const ns = Object.values(cs.docStore.project.nodes);
    const st = ns.find((n) => n.kind === 'stamp')!, cu = ns.find((n) => n.kind === 'cutter')!;
    const res = cs.useApp.getState().results;
    // Every part must have been built: a missing result or missing bounds is a failure, not a zero.
    for (const n of ns) {
      const r = res.get(n.id);
      if (!r || r.error || !r.bounds || !r.bounds.min.every(Number.isFinite) || !r.bounds.max.every(Number.isFinite)) throw new Error(`no geometry for ${n.kind}: ${r?.error ?? 'no result'}`);
    }
    const b = res.get(st.id)!.bounds!;
    const cb = res.get(cu.id)!.bounds!;
    return {
      cutterOuter: Math.max(cb.max[0]! - cb.min[0]!, cb.max[1]! - cb.min[1]!),
      ids: ns.map((n) => n.id).sort(), stampId: st.id, transform: JSON.stringify(st.transform), settings: JSON.stringify(st.settings),
      file: st.artwork!.source?.fileName, cutterHeight: cu.settings.heightMm,
      longest: Math.max(b.max[0]! - b.min[0]!, b.max[1]! - b.min[1]!), height: b.max[2]! - b.min[2]!,
      errors: ns.map((n) => res.get(n.id)?.error).filter(Boolean),
    };
  });
  const before = await snap();
  expect(before.file).toBe('goat.svg');
  expect(before.errors).toEqual([]);

  await page.getByTestId('flow-artwork').click();
  await page.getByTestId('stamp-replace-artwork').click();
  const dialog = page.getByRole('dialog', { name: /Replace artwork/ });
  await expectPage(page, dialog);
  await expect(page.getByTestId('flow-artwork')).toHaveAttribute('aria-current', 'step');
  await page.getByTestId('import-file').setInputFiles(fixture('cow-face.svg'));
  await expect(page.getByTestId('import-add')).toBeEnabled({ timeout: 60_000 });
  await expect(page.getByTestId('import-replacing')).toBeVisible();
  await expect(page.getByTestId('import-create')).toHaveCount(0);
  await expect(page.getByTestId('import-add')).toHaveText('Replace artwork');
  await page.getByTestId('import-add').click();
  await expect(dialog).toHaveCount(0);

  const after = await snap();
  expect(after.ids).toEqual(before.ids);
  expect(after.stampId).toBe(before.stampId);
  expect(after.file).toBe('cow-face.svg');
  expect(after.transform).toBe(before.transform);
  expect(after.settings).toBe(before.settings);
  expect(after.cutterHeight).toBe(22);
  expect(after.errors).toEqual([]);
  // Same stamp size as before (the page starts at the stamp's current footprint) and same height.
  expect(before.longest).toBeGreaterThan(20);
  expect(Math.abs(after.longest - before.longest)).toBeLessThan(0.1);
  expect(Math.abs(after.height - before.height)).toBeLessThan(0.01);
  // The cutter was rebuilt around the new outline (the cow face is not the goat's shape) and exists.
  expect(after.cutterOuter).toBeGreaterThan(after.longest);

  await page.getByTestId('undo').click();
  expect((await snap()).file).toBe('goat.svg');

  // The stamp disappears while its replace page is open: the page must not add a new set instead.
  await page.getByTestId('flow-artwork').click();
  await page.getByTestId('stamp-replace-artwork').click();
  await page.getByTestId('import-file').setInputFiles(fixture('cow-face.svg'));
  await expect(page.getByTestId('import-add')).toBeEnabled({ timeout: 60_000 });
  const left = await page.evaluate((id) => {
    const cs = (window as unknown as { __charmStudio: SetHook & { commands: { delete: (s: unknown, ids: string[]) => unknown } } }).__charmStudio;
    cs.commands.delete(cs.docStore, [id]);
    return Object.keys(cs.docStore.project.nodes).length;
  }, before.stampId);
  await expect(page.getByTestId('import-replace-gone')).toBeVisible();
  await expect(page.getByTestId('import-add')).toBeDisabled();
  await expect(page.getByTestId('import-add')).toHaveText('Replace artwork');
  expect(await page.evaluate(() => Object.keys((window as unknown as { __charmStudio: SetHook }).__charmStudio.docStore.project.nodes).length)).toBe(left);
});

test('openImport: a file handed over by code is loaded with its size and name; autoAdd adds the set by itself', async ({ page }) => {
  const svg = readFileSync(fixture('cow-face.svg'), 'utf8');
  interface ImportHook {
    pages: { openImport: (p: { file: File; longestMm?: number; basis?: 'stamp' | 'bore'; name?: string; autoAdd?: boolean }) => void };
    docStore: { project: { nodes: Record<string, { kind: string; name: string; artwork?: { source: { fileName: string } | null } }> } };
  }
  const open = (autoAdd: boolean) => page.evaluate(([text, auto]) => {
    const cs = (window as unknown as { __charmStudio: ImportHook }).__charmStudio;
    cs.pages.openImport({ file: new File([text as string], 'cow-face.svg', { type: 'image/svg+xml' }), longestMm: 64, basis: 'stamp', name: 'Daisy', autoAdd: auto as boolean });
  }, [svg, autoAdd] as const);
  const stamps = () => page.evaluate(() => Object.values((window as unknown as { __charmStudio: ImportHook }).__charmStudio.docStore.project.nodes)
    .filter((n) => n.kind === 'stamp').map((n) => `${n.name}|${n.artwork?.source?.fileName}`));

  // Without autoAdd: the page shows the file and size and waits for the click.
  await open(false);
  const dialog = page.getByRole('dialog', { name: 'Cookie Cutter Studio' });
  await expectPage(page, dialog);
  await expect(dialog.getByText('cow-face.svg', { exact: false }).first()).toBeVisible();
  await expect(page.getByTestId('import-add')).toBeEnabled({ timeout: 60_000 });
  await expect(page.getByTestId('import-longest')).toHaveValue(/^64(\.0+)?$/);
  await page.waitForTimeout(500);
  expect(await stamps()).toEqual([]);
  await page.getByTestId('import-add').click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(stamps).toEqual(['Daisy stamp|cow-face.svg']);

  // With autoAdd: nothing to click; one more set, then the page closes.
  await open(true);
  await expect.poll(stamps, { timeout: 60_000 }).toHaveLength(2);
  await expect(page.getByRole('dialog', { name: 'Cookie Cutter Studio' })).toHaveCount(0);
});
