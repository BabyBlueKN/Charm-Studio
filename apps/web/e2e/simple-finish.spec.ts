/** W-16d: a first-time user finishes a cookie set: printer, saving, next steps, and plain messages. */
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from './axe';
import { unzipSync, strFromU8 } from 'fflate';

// A first-time user: nothing stored, so the app starts in simple mode.
test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1024, height: 768 } });

type W = {
  __charmStudio: {
    docStore: { project: { rootIds: string[]; nodes: Record<string, { transform: { position: number[] } }> } };
    commands: Record<string, (...a: unknown[]) => unknown>;
    kernel: { whenIdle: () => Promise<boolean> };
    useApp: { setState: (s: unknown) => void; getState: () => { project: unknown; resultsProject: unknown; kernelStatus: string } };
  };
};

const errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page);
});
test.afterEach(() => expect(errors, 'console errors').toEqual([]));

async function open(page: Page) {
  await page.goto('/');
  await page.waitForFunction(() => !!(window as unknown as Partial<W>).__charmStudio);
  await page.waitForFunction(() => {
    const s = (window as unknown as W).__charmStudio.useApp.getState();
    return s.kernelStatus === 'ready' && s.resultsProject === s.project;
  });
}

async function makeSet(page: Page, standard?: 'legacy') {
  await page.evaluate(async (standard) => {
    const w = (window as unknown as W).__charmStudio;
    const r = (a: number, b: number, c: number, d: number) => ({ outer: [[a, b], [c, b], [c, d], [a, d]], holes: [] });
    w.commands.addCookieSet!(w.docStore, { ...(standard ? { standard } : {}), name: 'Cross', artwork: { detail: [r(-1, -15, 1, 15), r(-12, -1, 12, 1)], silhouette: [r(-20, -25, 20, 25)], source: null } });
    await w.kernel.whenIdle();
  }, standard);
}

async function openExport(page: Page) {
  await page.getByTestId('flow-export').click();
  await expect(page.getByTestId('export-dialog')).toBeVisible();
}

/** The 3D Editor has no steps of a cookie: there it is in the Export menu. */
async function openExportInEditor(page: Page) {
  await page.getByTestId('export-menu').click();
  await page.getByTestId('export-bambu').click();
  await expect(page.getByTestId('export-dialog')).toBeVisible();
}

async function save(page: Page) {
  await expect(page.getByTestId('export-3mf')).toBeEnabled({ timeout: 60_000 });
  const next = page.waitForEvent('download');
  await page.getByTestId('export-3mf').click();
  const d = await next;
  return { name: d.suggestedFilename(), entries: flat(readFileSync(await d.path())) };
}

/** Every file in the download as text, with the files of the 3MFs inside a ZIP spelled out. */
function flat(data: Uint8Array, at = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, bytes] of Object.entries(unzipSync(data))) {
    if (name.endsWith('.3mf')) Object.assign(out, flat(bytes, `${at}${name}/`));
    else out[at + name] = strFromU8(bytes, true);
  }
  return out;
}

/** The open page or dialog. */
const PAGE = '[role="dialog"], [role="alertdialog"]';

async function scan(page: Page, label: string) {
  await page.evaluate(() => Promise.race([Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))), new Promise((r) => setTimeout(r, 1500))]));
  const r = await new AxeBuilder({ page }).include(PAGE).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  return r.violations.map((v) => `${label}: ${v.id} ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
}

/** Nothing is wider than its box, the main action is on screen, and no text is under 12 px. */
async function expectFits(page: Page, action: string) {
  const bad = await page.locator(PAGE).evaluate((d) => {
    const out: string[] = [];
    for (const e of [d, ...d.querySelectorAll<HTMLElement>('*')]) {
      if (e instanceof SVGElement) continue;
      const el = e as HTMLElement;
      const s = getComputedStyle(el);
      if (s.overflowX !== 'visible' && s.textOverflow !== 'ellipsis' && el.scrollWidth > el.clientWidth + 1) out.push(`wide: ${el.className}`);
      if ([...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()) && el.offsetParent && parseFloat(s.fontSize) < 12) out.push(`small: ${el.textContent}`);
    }
    return out;
  });
  expect(bad).toEqual([]);
  await expect(page.getByTestId(action)).toBeInViewport({ ratio: 1 });
}

test('the pages say what the saved file holds, for the quality that is chosen', async ({ page }) => {
  await makeSet(page);
  await openExport(page);
  const lead = page.locator('.finish-lead'), printerPage = page.getByTestId('printing-dialog');
  // With print settings (the first choice) nothing says "shapes only".
  await page.getByTestId('export-change-printer').click();
  await expect(printerPage).toContainText('Your file is made for this printer and this nozzle');
  await expect(printerPage).not.toContainText('shapes only');
  await page.getByTestId('printing-next').click();
  // Stamps and cutters apart: the handles are in the file of the stamps, unless only shapes are saved.
  await page.evaluate(() => {
    const w = (window as unknown as { __charmStudio: { docStore: { project: { printing: { plates: unknown[] } } }; commands: { setApart: (...a: unknown[]) => void } } }).__charmStudio;
    w.commands.setApart(w.docStore, true, w.docStore.project.printing.plates, []);
  });
  await expect(lead.first()).toContainText('two files');
  await expect(lead.first()).not.toContainText('The handles get a file');
  await page.getByTestId('export-quality-shapes').click();
  await expect(lead.first()).toContainText('as shapes only. The handles get a file with their print settings');
  await page.getByTestId('export-change-printer').click();
  await expect(printerPage).toContainText('Your saved file holds the shapes only');
});

test('a first-time user chooses a printer, saves the set and sees what to do next', async ({ page }) => {
  await makeSet(page);
  await openExport(page);
  await expect(page.getByTestId('export-title')).toContainText('Your cookie set is ready to save');
  // Fine detail print settings are the first choice; this test saves shapes only.
  await expect(page.getByTestId('export-quality-fine')).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('export-quality-shapes').click();
  const parts = page.getByTestId('export-parts').getByRole('listitem');
  await expect(parts).toHaveCount(3);
  await expect(parts.nth(0)).toContainText('mm tall');
  await expect(page.getByTestId('export-more')).not.toHaveAttribute('open', '');
  // Nothing is presented as tested.
  await expect(page.getByTestId('export-untested')).toContainText('Not tested in print yet');
  await expect(page.getByTestId('export-untested')).toContainText('Printing is on hold');
  await expect(page.getByTestId('export-gates').getByText('Not done')).toHaveCount(5);

  await page.getByTestId('export-change-printer').click();
  await page.getByTestId('printer-card-N1').click();
  await expect(page.getByTestId('printer-card-N1').getByRole('radio')).toBeChecked();
  await page.getByTestId('printing-next').click();
  await expect(page.getByTestId('export-printer')).toContainText('A1 mini');

  // The file is not for that printer and has no settings, and the page says so.
  await expect(page.getByTestId('export-dialog')).toContainText('The file is not made for this printer');

  const simple = await save(page);
  expect(simple.name).toMatch(/GeometryOnly\.zip$/);
  await expect(page.getByTestId('export-title')).toContainText(simple.name);
  await expect(page.getByTestId('export-next-steps').getByRole('listitem')).toHaveCount(5);
  await expect(page.getByTestId('export-next-steps')).toContainText('glue the handle in');
  await expect(page.getByTestId('export-next-steps')).toContainText('“Sparse infill density” to 100%');
  await expect(page.getByTestId('export-next-steps')).toContainText('The files named GeometryOnly hold shapes only, with no print settings');
  // Saving does not make it tested.
  await expect(page.getByTestId('export-untested')).toBeVisible();
  expect(JSON.parse(simple.entries['Targets.json']!).gates.slicing).toBe('NOT RUN');
  await page.getByTestId('export-finish').click();
  await expect(page.getByTestId('export-dialog')).toHaveCount(0);

  // The same set saved from all tools is the same file.
  await openExport(page);
  await page.getByTestId('export-more').locator('summary').click();
  await page.getByTestId('export-all-tools').click();
  await expect(page.getByTestId('printing-tab-plates')).toHaveAttribute('aria-selected', 'true');
  await openExportInEditor(page);
  await expect(page.getByTestId('export-dialog')).toContainText('Native preset required');
  const full = await save(page);
  expect(full.name).toBe(simple.name);
  expect(full.entries).toEqual(simple.entries);
});

test('a printer chosen in simple mode saves the same parts and settings as in all tools', async ({ page }) => {
  await makeSet(page, 'legacy');
  await openExport(page);
  await page.getByTestId('export-change-printer').click();
  await page.getByTestId('printer-card-C12').click();
  await page.getByTestId('simple-nozzle-0.4').click();
  await page.getByTestId('printing-next').click();
  await expect(page.getByTestId('export-untested')).toContainText('Not checked in Bambu Studio yet');
  const simple = await save(page);
  expect(simple.name).toMatch(/\.3mf$/);

  // A new user session that never sees simple mode, with the printer chosen on the full page.
  const context = await page.context().browser()!.newContext({ acceptDownloads: true, viewport: { width: 1600, height: 900 } });
  const other = await context.newPage();
  await other.addInitScript(() => localStorage.setItem('charm-studio:mode', 'full'));
  await open(other);
  await makeSet(other, 'legacy');
  await other.getByTestId('print-unfold').click();
  await other.getByTestId('printer-chip').click();
  await other.getByTestId('printer-model').selectOption({ label: 'Bambu Lab P1S' });
  await other.getByTestId('nozzle-0-size').selectOption('0.4');
  await other.getByTestId('printer-apply').click();
  await expect(other.getByTestId('printer-apply')).toBeDisabled();
  await other.keyboard.press('Escape');
  await openExportInEditor(other);
  const full = await save(other);
  await context.close();
  expect(full.name).toBe(simple.name);
  expect(Object.keys(full.entries).sort()).toEqual(Object.keys(simple.entries).sort());
  expect(JSON.parse(simple.entries['Metadata/project_settings.config']!)).toEqual(JSON.parse(full.entries['Metadata/project_settings.config']!));
  // Pictures aside, every file matches.
  for (const [name, text] of Object.entries(full.entries)) if (!/\.png$/.test(name)) expect(simple.entries[name] === text, name).toBe(true);
});

test('a part outside the printing area is named and put back with one button', async ({ page }) => {
  await makeSet(page, 'legacy');
  await page.evaluate(async () => {
    const w = (window as unknown as W).__charmStudio;
    const id = w.docStore.project.rootIds[2]!;
    const t = w.docStore.project.nodes[id]!.transform;
    w.commands.setTransform!(w.docStore, id, { ...t, position: [t.position[0]! + 400, t.position[1]!, t.position[2]!] });
    await w.kernel.whenIdle();
  });
  await openExport(page);
  await expect(page.getByTestId('export-report')).toContainText('"Cross handle" is outside the printing area');
  await expect(page.getByTestId('export-3mf')).toBeDisabled();
  await page.getByTestId('export-arrange').click();
  await expect(page.getByTestId('export-report')).not.toContainText('Cross handle');
  await expect(page.getByTestId('export-3mf')).toBeEnabled();
});

test('a problem is told in plain words, with the technical text one click away', async ({ page }) => {
  await page.evaluate(() => (window as unknown as W).__charmStudio.useApp.setState({
    toasts: [{ id: 1, kind: 'error', text: 'Resize did not work. Only 0.50 mm would remain under the handle recess; at least 1.5 mm must remain. Increase the backing.' }],
  }));
  const toast = page.locator('.toast');
  const raw = toast.getByText('would remain under the handle recess');
  await expect(toast).toBeVisible();
  await expect(raw).toBeHidden();
  await toast.getByText('Details').click();
  await expect(raw).toBeVisible();
});

for (const theme of ['light', 'dark'] as const) {
  test(`${theme} theme: the finishing pages fit 1024 × 768 and pass WCAG contrast`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.evaluate((t) => {
      localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t }));
      localStorage.setItem('charm-studio:shortcuts', JSON.stringify({ export: ['Ctrl+Shift+E'] }));
    }, theme);
    await open(page);
    const bad: string[] = [];
    // Nothing to save yet: the steps wait, and the page, opened by a shortcut the user chose, offers to make a cookie cutter.
    await expect(page.getByTestId('flow-export')).toBeDisabled();
    await page.keyboard.press('Control+Shift+E');
    await expect(page.getByTestId('export-dialog')).toBeVisible();
    await expect(page.getByTestId('export-3mf')).toHaveCount(0);
    await expectFits(page, 'export-make');
    bad.push(...(await scan(page, 'empty')));
    await page.keyboard.press('Escape');

    await makeSet(page);
    await openExport(page);
    await expect(page.getByTestId('export-3mf')).toBeEnabled();
    await expectFits(page, 'export-3mf');
    bad.push(...(await scan(page, 'save')));
    await save(page);
    await expect(page.getByTestId('export-next-steps')).toBeVisible();
    await expectFits(page, 'export-finish');
    bad.push(...(await scan(page, 'saved')));
    await page.getByTestId('export-change-printer').click();
    await expect(page.getByTestId('printer-cards')).toBeVisible();
    await expectFits(page, 'printing-next');
    bad.push(...(await scan(page, 'printer')));
    await page.keyboard.press('Escape');

    await page.evaluate(() => {
      const s = (window as unknown as W).__charmStudio.useApp;
      s.setState({ recovery: { name: 'Flower', savedAt: '2026-12-15T09:24:00.000Z', sessionId: 'x', project: s.getState().project } });
    });
    await expect(page.getByTestId('recover')).toBeVisible();
    await expectFits(page, 'recover');
    bad.push(...(await scan(page, 'recovery')));
    expect(bad).toEqual([]);
  });
}

test('the stamp for an X2D with two nozzle sizes: its own file, and a reason when a stamp cannot use it', async ({ page }) => {
  await makeSet(page);
  await openExport(page);
  // Under More options only; the main file stays shapes only.
  await page.getByTestId('export-more').locator('summary').click();
  const row = page.getByTestId('fine-stamp');
  await expect(row).toBeEnabled({ timeout: 60_000 });
  await expect(page.getByTestId('export-more')).toContainText('has not been printed yet');
  const next = page.waitForEvent('download');
  await row.click();
  const d = await next;
  expect(d.suggestedFilename()).toBe('Cross-X2D-TwoNozzles-NotSliced.3mf');
  const z = flat(readFileSync(await d.path()));
  const cfg = JSON.parse(z['Metadata/project_settings.config']!) as Record<string, string | string[]>;
  expect(cfg).toMatchObject({ printer_model: 'Bambu Lab X2D', filament_map: ['2', '1'], sparse_infill_density: '100%' });
  expect(z['Metadata/model_settings.config']).toContain('Cross stamp');
  expect(z['Metadata/model_settings.config']).not.toContain('Cross cutter');
  await expect(page.locator('.toast')).toContainText('not with Bambu Studio alone');
  await expectFits(page, 'export-3mf');
  expect(await scan(page, 'two nozzles')).toEqual([]);

  await page.evaluate(async () => {
    const w = (window as unknown as W).__charmStudio;
    const id = w.docStore.project.rootIds.find((i) => (w.docStore.project.nodes[i] as unknown as { kind: string }).kind === 'stamp')!;
    w.commands.setStampSettings!(w.docStore, id, { detailMm: 2 });
    await w.kernel.whenIdle();
  });
  await expect(row).toBeDisabled();
  await expect(page.getByTestId('fine-stamp-why')).toContainText('2 mm picture. This file needs 4 mm and 3 mm.');
});
