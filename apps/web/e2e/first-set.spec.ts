/** Found while rehearsing the first cookie set: the printer chosen last, handles that stay by themselves, and the steps bar. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

// A first-time user: nothing stored, so the app starts in simple mode.
test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1280, height: 800 } });
test.setTimeout(180_000);

type Printer = { modelId: string; bedType: string; nozzles: { diameterMm: number }[] };
type Cs = {
  docStore: { undo(): void; project: { schemaVersion: number; rootIds: string[]; nodes: Record<string, { kind: string }>; printing: { printer: Printer } } };
  kernel: { whenIdle(): Promise<boolean> };
};
const cs = <T>(page: Page, f: (c: Cs) => T | Promise<T>) => page.evaluate(`(${f.toString()})(window.__charmStudio)`) as Promise<T>;
const printer = (page: Page) => cs(page, (c) => { const p = c.docStore.project.printing.printer; return `${p.modelId} ${p.nozzles.map((n) => n.diameterMm).join('+')} ${p.bedType}`; });
const kinds = (page: Page) => cs(page, (c) => c.docStore.project.rootIds.map((id) => c.docStore.project.nodes[id]!.kind).sort().join(' '));
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };

const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });

async function start(page: Page) {
  await page.goto('/');
  await page.waitForFunction(() => !!(window as unknown as { __charmStudio?: Cs }).__charmStudio?.kernel);
}
async function newDesign(page: Page) {
  await expect(async () => {
    if (!(await page.getByTestId('new-project').isVisible()) && await page.getByTestId('project-menu').isVisible()) await page.getByTestId('project-menu').click();
    await page.getByTestId('new-project').click({ timeout: 2000 });
  }).toPass({ timeout: 30_000 });
}
async function shape(page: Page, id: string) {
  await page.getByTestId(`studio-shape-${id}`).click();
  await page.getByTestId('studio-create').click({ timeout: 30_000 });
  await expect(page.getByTestId('studio-create')).toHaveCount(0);
}
async function create(page: Page, item: 'open-studio' | 'create-picture') {
  await page.getByTestId('new-menu').click();
  await page.getByTestId(item).click();
}
async function handles(page: Page) {
  await page.getByTestId('welcome-handles').click();
  await page.getByTestId('handles-make').click();
  await expect(page.getByTestId('handles-page')).toHaveCount(0);
}

test('a new design keeps the printer, nozzle and plate chosen last; Undo and opened files keep their own', async ({ page }) => {
  await start(page);
  const first = await printer(page);
  expect(first).toContain('N2S 0.2 ');
  await page.getByTestId('welcome-shape').click();
  await shape(page, 'heart');
  const download = page.waitForEvent('download');
  await page.evaluate(() => {
    Object.assign(window, { showSaveFilePicker: undefined });
    return (window as unknown as { __charmStudio: { actions: { saveProject(): Promise<void> } } }).__charmStudio.actions.saveProject();
  });
  const file = readFileSync(await (await download).path(), 'utf8');

  await page.getByTestId('flow-export').click();
  await page.getByTestId('export-change-printer').click();
  await page.getByTestId('simple-nozzle-0.4').click();
  await expect.poll(() => printer(page)).toContain('N2S 0.4 ');
  await page.getByTestId('printer-more').locator('summary').click();
  const plate = page.getByTestId('simple-surface'), other = await plate.locator('option').evaluateAll((l) => l.map((o) => (o as HTMLOptionElement).value).find((v) => v !== 'Textured PEI Plate')!);
  await plate.selectOption(other);
  await expect.poll(() => printer(page)).toBe(`N2S 0.4 ${other}`);

  // Undo is about this design; the choice stays for the next one.
  await cs(page, (c) => { c.docStore.undo(); c.docStore.undo(); });
  expect(await printer(page)).toBe(first);
  await newDesign(page);
  expect(await printer(page)).toBe(`N2S 0.4 ${other}`);

  // Also after the app is opened again, and nothing of it is an edit that Undo could take away.
  await page.reload();
  await page.waitForFunction(() => !!(window as unknown as { __charmStudio?: Cs }).__charmStudio?.kernel);
  await newDesign(page);
  await cs(page, (c) => c.docStore.undo());
  expect(await printer(page)).toBe(`N2S 0.4 ${other}`);

  // A file that was made for another printer is not changed.
  await page.evaluate(async (text) => {
    const { actions } = (window as unknown as { __charmStudio: { actions: { openProjectFile(f: File): Promise<void> } } }).__charmStudio;
    await actions.openProjectFile(new File([text], 'heart.charm'));
  }, file);
  await expect.poll(() => kinds(page)).toContain('stamp');
  expect(await printer(page)).toBe(first);
});

test('a cookie made after "Make handles only" gets a design of its own, and the steps fit a plate of handles', async ({ page }) => {
  await start(page);
  await handles(page);
  const plate = await kinds(page);
  expect(plate).toMatch(/^handle( handle)*$/);
  // Three steps: what it is, the check, and saving.
  await expect(page.getByTestId('flow-start')).toHaveText(/Handles/);
  await expect(page.getByTestId('flow-start')).toHaveAttribute('data-state', 'done');
  await expect(page.getByTestId('flowbar')).not.toContainText('Start here');
  await expect(page.getByTestId('flow-artwork')).toHaveCount(0);
  await expect(page.getByTestId('flow-cutter')).toHaveCount(0);
  await expect(page.getByTestId('flow-check')).toContainText('No problems found', { timeout: 60_000 });
  await expect(page.getByTestId('flow-export')).toContainText('Next step');
  await page.getByTestId('flow-check').click();
  await expect(page.getByTestId('flow-check-list')).toHaveText('No problems found.');
  await shot(page, 'first-set-handles');
  await page.keyboard.press('Escape');

  await create(page, 'open-studio');
  await shape(page, 'heart');
  expect(await kinds(page)).toBe('cutter stamp');
  await expect(page.getByText('Your handles are still in their own tab')).toBeVisible();
  await expect(page.getByTestId('flow-artwork')).toBeVisible();
  await shot(page, 'first-set-after-handles');
  // The handles are where they were.
  await page.getByRole('button', { name: '10 handles', exact: true }).click();
  await expect.poll(() => kinds(page)).toBe(plate);
});

test('a picture after "Make handles only" gets a design of its own too', async ({ page }) => {
  await start(page);
  await handles(page);
  await create(page, 'create-picture');
  await page.getByTestId('import-file').setInputFiles(fileURLToPath(new URL('../../../fixtures/artwork/goat.svg', import.meta.url)));
  await page.getByTestId('import-add').click({ timeout: 90_000 });
  await expect.poll(() => kinds(page), { timeout: 30_000 }).toBe('cutter stamp');
});

test('the steps of designs opened together do not go back to the picture', async ({ page }) => {
  await start(page);
  for (const [i, s] of ['heart', 'star'].entries()) {
    if (i) await newDesign(page);
    await page.getByTestId('welcome-shape').click();
    await shape(page, s);
  }
  await expect(async () => {
    if (!(await page.getByTestId('open').isVisible()) && await page.getByTestId('project-menu').isVisible()) await page.getByTestId('project-menu').click();
    await page.getByTestId('open').click({ timeout: 2000 });
  }).toPass({ timeout: 30_000 });
  await page.getByTestId('designs-choose').click();
  await page.getByTestId('designs-all').click();
  await page.getByTestId('designs-together').click();
  await expect(page.getByTestId('side-choice')).toBeVisible({ timeout: 60_000 });
  for (const id of ['start', 'artwork', 'cutter', 'check']) await expect(page.getByTestId(`flow-${id}`)).toHaveAttribute('data-state', 'done', { timeout: 60_000 });
  await expect(page.getByTestId('flow-export')).toContainText('Next step');
  await expect(page.locator('.flow-step.on')).toHaveCount(0);
  await shot(page, 'first-set-together');
  await page.getByTestId('flow-check').click();
  await expect(page.getByTestId('flow-check-list')).toBeVisible();
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
  test('a new cookie is for the printer chosen last on this device, and there is nothing to choose', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('charm-studio:last-printer', JSON.stringify({ modelId: 'N2S', modelName: 'Bambu Lab A1', bedType: 'Textured PEI Plate', nozzles: [{ diameterMm: 0.4, material: 'stainless_steel', flow: 'Standard' }] })));
    await start(page);
    await page.getByTestId('phone-shapes').getByRole('button').first().tap();
    await expect(page.getByTestId('phone-next')).toBeEnabled({ timeout: 90_000 });
    await page.getByTestId('phone-next').tap();
    const tile = page.getByTestId('phone-printer');
    await expect(tile.locator('b')).toHaveText('A1', { timeout: 90_000 });
    await expect(tile.locator('small')).toHaveText('0.4 mm nozzle');
    expect(await printer(page)).toBe('N2S 0.4 Textured PEI Plate');
    await expect(page.getByTestId('phone').locator('[data-testid^="printer"], [data-testid^="simple-nozzle"], [data-testid="export-change-printer"]')).toHaveCount(0);
  });
});
