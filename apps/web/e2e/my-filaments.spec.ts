/** W-23a: a filament as a part's colour, from every brand or from the own list, in both workspaces. The list here is made up. */
import { readFileSync } from 'node:fs';
import AxeBuilder from './axe';
import { expect, test, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1280, height: 860 } });
test.setTimeout(180_000);

const errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => expect(errors, 'console errors').toEqual([]));

const ORDER = `Items Qty
PLA Matte
SKU: A01-R3-1.75-1000-SPLFREE
Variant: Plum (11204) / Refill / 1kg
2
PLA Silk+
SKU: A06-R2-1.75-1000-SPL
Variant: Pink (13207) / Filament with spool / 1 kg
1
Polymaker G-Flex PETG Black`;

interface Slot { id: string; name: string; colourName: string; hex: string }
interface Node { id: string; kind: string; parentId: string | null; filamentId?: string | null }
type W = { __charmStudio: {
  kernel: { whenIdle(): Promise<void> };
  docStore: { undoStack: unknown[]; undo(): void; project: { nodes: Record<string, Node>; printing: { filaments: Slot[] } } };
  actions: { setSelection(ids: string[]): void };
  pages: { openImport(o: object): void };
} };
const seen = (page: Page) => page.evaluate(() => {
  const d = (window as unknown as W).__charmStudio.docStore;
  const f = d.project.printing.filaments;
  const of = (kind: string) => { const n = Object.values(d.project.nodes).find((x) => x.kind === kind)!; return (f.find((s) => s.id === n.filamentId) ?? f[0])?.colourName ?? null; };
  return { steps: d.undoStack.length, slots: f.map((s) => s.colourName), stamp: of('stamp'), cutter: of('cutter') };
});
const select = (page: Page, kind: string) => page.evaluate((k) => {
  const cs = (window as unknown as W).__charmStudio;
  cs.actions.setSelection(Object.values(cs.docStore.project.nodes).filter((n) => n.kind === k).map((n) => n.id));
}, kind);

async function goat(page: Page) {
  await page.goto('/');
  await page.waitForFunction(() => !!(window as unknown as Partial<W>).__charmStudio);
  const svg = readFileSync('../../fixtures/artwork/goat.svg', 'utf8');
  await page.evaluate((s) => (window as unknown as W).__charmStudio.pages.openImport({ file: new File([s], 'goat.svg', { type: 'image/svg+xml' }), autoAdd: true }), svg);
  await page.waitForFunction(() => Object.values((window as unknown as W).__charmStudio.docStore.project.nodes).some((n) => n.kind === 'cutter'), undefined, { timeout: 90_000 });
  await page.evaluate(() => (window as unknown as W).__charmStudio.kernel.whenIdle());
}
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };

test('an order becomes my filaments; a colour goes on one part; all brands shows what is owned', async ({ page }) => {
  await goat(page);
  await select(page, 'stamp');
  await page.getByTestId('section-simple-colour').click();
  await page.getByTestId('colour-filament').click();
  await page.getByTestId('filaments-mine').click();
  await page.getByTestId('mine-text').fill(ORDER);
  await page.getByTestId('mine-add').click();
  await expect(page.getByTestId('mine-count')).toHaveText('You have 3 colours, 4 rolls.', { timeout: 20_000 });
  const groups = page.getByTestId('filament-groups');
  await expect(groups.getByRole('button')).toHaveCount(3);

  const filter = page.getByRole('combobox', { name: 'Finish', exact: true });
  await filter.selectOption('Silk+');
  await expect(groups.getByRole('button')).toHaveCount(1);
  await expect(groups).toContainText('Pink');
  await filter.selectOption('');

  // The first choice colours the whole set and says so; the next one only the chosen part.
  await groups.getByRole('button', { name: 'Bambu PLA Matte Plum' }).click();
  await expect(page.locator('.toast').filter({ hasText: 'other parts show this filament too' })).toBeVisible();
  expect(await seen(page)).toMatchObject({ stamp: 'Plum', cutter: 'Plum' });
  await expect(page.getByTestId('filament-chosen')).toContainText('Plum · Matte');
  await expect(page.getByTestId('filament-rolls')).toHaveValue('2');
  await select(page, 'cutter');
  const before = await seen(page);
  await groups.getByRole('button', { name: 'Bambu PLA Silk+ Pink' }).click();
  await groups.getByRole('button', { name: 'G-Flex' }).click();
  expect(await seen(page)).toEqual({ steps: before.steps + 2, slots: ['Plum', 'Black'], stamp: 'Plum', cutter: 'Black' });
  await page.evaluate(() => (window as unknown as W).__charmStudio.docStore.undo());
  expect((await seen(page)).cutter).toBe('Pink');
  await shot(page, 'mine');

  // Every brand: search, see what is owned, look at a colour that is not, then mark it.
  await page.getByTestId('filaments-all').click();
  await page.getByTestId('choice-search').fill('matte plum');
  await expect(groups.getByRole('button', { name: 'Bambu PLA Matte Plum, you have this one' })).toBeVisible();
  await page.getByTestId('choice-search').fill('matte sky blue');
  await groups.getByRole('button', { name: 'Bambu PLA Matte Sky Blue' }).click();
  await expect(page.getByTestId('filament-have')).not.toBeChecked();
  await page.getByTestId('filament-have').check();
  await expect(page.getByTestId('filaments-all')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('choice-search').fill('');
  await shot(page, 'all');

  // The list is kept, and saving the set still works.
  await page.waitForTimeout(1500);
  await page.reload();
  await page.waitForFunction(() => !!(window as unknown as Partial<W>).__charmStudio);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('charm-studio:my-filaments')!).length)).toBe(4);
  // The saved design comes back from the browser's storage after the page is ready: wait for it
  // (CI read null here once, 2026-12-19).
  await expect.poll(async () => (await seen(page)).cutter, { timeout: 15_000 }).toBe('Sky Blue');
  await page.evaluate(() => (window as unknown as W).__charmStudio.kernel.whenIdle());
  await page.getByTestId('open-export').or(page.getByRole('button', { name: 'Save for printing' })).first().click();
  await expect(page.getByTestId('export-3mf')).toBeEnabled({ timeout: 60_000 });
});

test('any colour takes the filaments off; a saved list opens again', async ({ page }) => {
  await goat(page);
  await select(page, 'stamp');
  await page.getByTestId('section-simple-colour').click();
  await page.getByTestId('colour-filament').click();
  await page.getByTestId('filaments-mine').click();
  await page.getByTestId('mine-text').fill('PLA Matte Plum\nsomething else');
  await page.getByTestId('mine-add').click();
  await expect(page.getByTestId('mine-said')).toContainText(/Added 1 colour, 1 roll\.\s*Not recognised: something else/, { timeout: 20_000 });
  await expect(page.getByTestId('mine-said')).toBeVisible();
  const saved = page.waitForEvent('download');
  await page.getByTestId('mine-save').click();
  const file = await (await saved).path();
  await page.getByTestId('filament-groups').getByRole('button').first().click();
  await page.getByTestId('filament-have').uncheck();
  await expect(page.getByTestId('mine-count')).toHaveCount(0);
  await page.getByTestId('mine-file').setInputFiles({ name: 'my-filaments.json', mimeType: 'application/json', buffer: readFileSync(file) });
  await expect(page.getByTestId('mine-count')).toHaveText('You have 1 colour, 1 roll.');
  await page.getByTestId('colour-any').click();
  await page.getByTestId('filament-clear').click();
  await expect(page.getByTestId('colour-hex')).toBeVisible();
  expect((await seen(page)).slots).toEqual([]);
});

for (const theme of ['light', 'dark'] as const) test(`it fits and can be read, ${theme}`, async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
  // The light one starts from the list the Splitter kept first, which is taken over.
  await page.addInitScript((t) => { localStorage.setItem(t === 'light' ? 'charm-studio:my-spools' : 'charm-studio:my-filaments', JSON.stringify([{ productId: 'GFA01', colour: 'Plum', rolls: 2 }, { productId: 'GFA01', colour: 'Charcoal', rolls: 1 }])); localStorage.setItem('charm-studio.theme', t); }, theme);
  await goat(page);
  await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
  await select(page, 'stamp');
  await page.getByTestId('section-simple-colour').click();
  await page.getByTestId('colour-filament').click();
  await page.getByTestId('filament-groups').getByRole('button').first().click();
  for (const which of ['mine', 'all']) {
    await page.getByTestId(`filaments-${which}`).click();
    await expect(page.getByTestId('filament-groups').getByRole('button').first()).toBeVisible();
    await page.waitForTimeout(400);
    await shot(page, `${which}-${theme}`);
    const r = await new AxeBuilder({ page }).include('[data-testid="filament-choice"]').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`), which).toEqual([]);
    expect(await page.locator('.mine-switch button').evaluateAll((l) => l.filter((b) => b.scrollWidth > b.clientWidth).length), 'cut off').toBe(0);
    expect(await page.getByTestId('filament-choice').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  }
});

test('the 3D Editor: the same choice for a part, and the switch in the printing page', async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem('charm-studio:my-filaments', JSON.stringify([{ productId: 'GFA01', colour: 'Plum', rolls: 2 }])); });
  await goat(page);
  await page.getByRole('tab', { name: '3D Editor' }).or(page.getByRole('button', { name: '3D Editor' })).first().click();
  await select(page, 'stamp');
  const section = page.getByTestId('section-part-filament');
  if ((await section.getAttribute('aria-expanded')) === 'false') await section.click();
  await page.getByTestId('filament-groups').getByRole('button', { name: 'Bambu PLA Matte Plum' }).click();
  expect((await seen(page)).stamp).toBe('Plum');
  await page.getByTestId('open-printing').click();
  await page.getByRole('tab', { name: /Filaments/ }).or(page.getByRole('button', { name: /^Filaments/ })).first().click();
  await expect(page.getByTestId('filament-row')).toHaveCount(1);
  await expect(page.getByTestId('filament-colours').getByRole('button')).toHaveCount(1);
  await shot(page, 'editor');
  await page.getByTestId('filament-picker').getByTestId('filaments-all').click();
  await expect(page.getByTestId('filament-status')).toContainText(/^\d{2,} filaments/, { timeout: 20_000 });
});

test('opening a list makes it available on an unassigned part', async ({ page }) => {
  await goat(page);
  await select(page, 'stamp');
  await page.getByTestId('section-simple-colour').click();
  await page.getByTestId('colour-filament').click();
  await page.getByTestId('filaments-mine').click();
  await page.getByTestId('mine-file').setInputFiles({ name: 'order.txt', mimeType: 'text/plain', buffer: Buffer.from(ORDER) });
  await expect(page.getByTestId('mine-count')).toContainText('3 colours');
  await select(page, 'cutter');
  await expect(page.getByTestId('filament-groups').getByRole('button')).toHaveCount(3);
  await expect(page.getByTestId('filament-groups')).toContainText('Plum');
  expect((await seen(page)).slots).toEqual([]);
});

test('a list opened in Printing also populates the Properties picker', async ({ page }) => {
  await goat(page);
  await page.getByRole('tab', { name: '3D Editor' }).click();
  await select(page, 'stamp');
  await page.getByTestId('section-part-filament').click();
  await page.getByTestId('choice-search').fill('does not match');
  await page.getByTestId('open-printing').click();
  const dialog = page.getByTestId('printing-dialog');
  await dialog.getByText('Filaments', { exact: true }).first().click();
  await dialog.getByTestId('filaments-mine').click();
  await dialog.getByTestId('mine-file').setInputFiles({ name: 'order.txt', mimeType: 'text/plain', buffer: Buffer.from(ORDER) });
  await expect(dialog.getByTestId('mine-count')).toContainText('3 colours');
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  const groups = page.getByTestId('filament-groups');
  await expect(groups.getByRole('button')).toHaveCount(3);
  await expect(groups).toContainText('G-Flex');
  expect((await seen(page)).slots).toEqual([]);
});

test('finish filter and silk gradient on the goat', async ({ page }) => {
  await goat(page);
  await select(page, 'stamp');
  await page.getByTestId('section-simple-colour').click();
  await page.getByTestId('colour-filament').click();
  const finish = page.getByRole('combobox', { name: 'Finish', exact: true });
  const groups = page.getByTestId('filament-groups');
  const choose = async (label: string, name: string) => {
    await finish.selectOption({ label });
    await page.getByTestId('choice-search').fill('Bambu PLA ' + label + ' ' + name);
    await groups.getByRole('button', { name: 'Bambu PLA ' + label + ' ' + name, exact: true }).click({ timeout: 15000 });
    await expect(page.getByTestId('filament-chosen')).toContainText(name);
  };
  const orbit = async () => page.evaluate(async () => {
    const vp = (window as unknown as { __charmStudio: { viewport: { benchmarkOrbit(ms: number): Promise<{ avgMs: number; frames: number; triangles: number }> } } }).__charmStudio.viewport;
    await vp.benchmarkOrbit(1200);
    return vp.benchmarkOrbit(5000);
  });
  await choose('Basic', 'Orange');
  if (process.env.SPOOL_PERF) console.log('Basic', await orbit());
  await choose('Silk', 'South Beach');
  await expect(groups.getByText('PLA Basic')).toHaveCount(0);
  await expect(page.getByTestId('filament-chosen')).toContainText('Silk · Gradient');
  if (process.env.SPOOL_PERF) console.log('Silk gradient', await orbit());
  await select(page, 'cutter');
  await choose('Silk', 'Neon City');
  await expect(page.getByTestId('filament-chosen')).toContainText('Side by side');
  expect(await seen(page)).toMatchObject({ stamp: 'South Beach', cutter: 'Neon City' });
  await page.setViewportSize({ width: 1600, height: 960 });
  await page.getByTestId('cube-home').click();
  // Read the WebGL canvas alone. Swatches and menu colours must not satisfy this check.
  await expect.poll(() => page.evaluate(async () => {
    const vp = (window as unknown as { __charmStudio: { viewport: { screenshot(): string } } }).__charmStudio.viewport;
    const image = new Image();
    image.src = vp.screenshot();
    await image.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, image.width, image.height).data;
    let teal = 0, purple = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const r = pixels[i]!, g = pixels[i + 1]!, b = pixels[i + 2]!;
      if (g > r + 20 && b > r + 15 && Math.abs(b - g) < 20) teal++;
      if (r > g + 35 && b > g + 30) purple++;
    }
    return Math.min(teal, purple);
  })).toBeGreaterThan(100);
  for (const theme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: theme });
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
    await page.waitForTimeout(500);
    await shot(page, 'silk-' + theme);
  }
});

// Owner, 2026-12-20: a filament picked from the own list is the colour in the saved file; none picked, no colour.
test('Save for printing carries the picked filament, with print settings and as shapes only', async ({ page }) => {
  await goat(page);
  const save = async () => {
    await page.getByRole('button', { name: /Save for printing/ }).first().click();
    await expect(page.getByTestId('export-3mf')).toBeEnabled({ timeout: 60_000 });
  };
  const download = async () => {
    const d = page.waitForEvent('download');
    await page.getByTestId('export-3mf').click();
    const file = await d;
    return { name: file.suggestedFilename(), zip: unzipSync(readFileSync(await file.path())) };
  };
  const model = (zip: Record<string, Uint8Array>) => Object.entries(zip).filter(([k]) => k.endsWith('-GeometryOnly.3mf')).map(([, v]) => strFromU8(unzipSync(v)['3D/3dmodel.model']!)).join('');

  // Nothing picked: shapes only has no colour.
  await save();
  await page.getByTestId('export-quality-shapes').click();
  const plain = await download();
  expect(plain.name).toMatch(/GeometryOnly\.zip$/);
  expect(model(plain.zip)).not.toContain('displaycolor');
  await page.keyboard.press('Escape');

  await select(page, 'stamp');
  await page.getByTestId('section-simple-colour').click();
  await page.getByTestId('colour-filament').click();
  await page.getByTestId('filaments-mine').click();
  await page.getByTestId('mine-text').fill(ORDER);
  await page.getByTestId('mine-add').click();
  await expect(page.getByTestId('mine-count')).toHaveText('You have 3 colours, 4 rolls.', { timeout: 20_000 });
  await page.getByTestId('filament-groups').getByRole('button', { name: 'Bambu PLA Matte Plum' }).click();

  // Shapes only: both parts carry Plum, as they show on screen.
  await save();
  await page.getByTestId('export-quality-shapes').click();
  const shapes = await download();
  expect(model(shapes.zip).match(/displaycolor="#[0-9A-F]{8}"/g)).toEqual(['displaycolor="#950051FF"', 'displaycolor="#950051FF"']);
  expect(JSON.parse(strFromU8(shapes.zip['Targets.json']!)).colours).toContain('Bambu PLA Matte Plum #950051');

  // With print settings: the project's filament is Plum, with its Bambu settings.
  await page.keyboard.press('Escape');
  await save();
  await page.getByTestId('export-quality-fine').click();
  await expect(page.getByTestId('export-3mf')).toBeEnabled({ timeout: 60_000 });
  const fine = await download();
  expect(fine.name).toMatch(/\.3mf$/);
  const cfg = JSON.parse(strFromU8(fine.zip['Metadata/project_settings.config']!)) as Record<string, string[]>;
  expect(cfg.filament_colour).toEqual(['#950051']);
  expect(cfg.filament_settings_id![0]).toMatch(/^Bambu PLA Matte @BBL/);
});

// Orca research items 1 and 3 (owner, 2026-12-20): brim and seam on a cutter reach the saved project. Small ears are no longer offered: Bambu Studio makes none.
test('Printing: a brim and the seam on a cutter are saved with print settings', async ({ page }) => {
  await goat(page);
  await select(page, 'cutter');
  await expect(page.getByTestId('print-brim').locator('option')).toHaveText(['As the slicer decides', 'Nothing extra', 'A full ring around it']);
  await page.getByTestId('print-brim').selectOption('full');
  await page.getByTestId('print-seam').selectOption('back');
  await page.getByTestId('print-ironing').selectOption('topmost');
  await page.getByRole('button', { name: /Save for printing/ }).first().click();
  await page.getByTestId('export-quality-fine').click();
  await expect(page.getByTestId('export-3mf')).toBeEnabled({ timeout: 60_000 });
  const d = page.waitForEvent('download');
  await page.getByTestId('export-3mf').click();
  const zip = unzipSync(readFileSync(await (await d).path()));
  const settings = strFromU8(zip['Metadata/model_settings.config']!);
  const cutter = settings.split('<object ').find((o) => o.includes('cutter'))!;
  expect(cutter).toContain('<metadata key="brim_type" value="outer_only"/>');
  expect(cutter).toContain('<metadata key="seam_position" value="back"/>');
  expect(cutter).toContain('<metadata key="ironing_type" value="topmost"/>');
  const stamp = settings.split('<object ').find((o) => o.includes('stamp'))!;
  expect(stamp).not.toContain('brim_type');
});
