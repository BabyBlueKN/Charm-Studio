/** Print shows the same from every tile: the parts of the model, with one printer, one nozzle and one set of filaments. */
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { openBalls, split } from './balls';
import { tile } from './places';
import { side } from './side';

const id = (page: Page, name: string) => page.getByTestId(name);
const STEPS = ['prepare', 'edit', 'edit at once', 'split', 'paint', 'join'] as const;
type Hook = { docStore: { project: { rootIds: string[] }; transact(label: string, change: (d: { rootIds: string[]; nodes: Record<string, { transform: { rotation: number[] } }> }) => void): void } };
const inEdit = (page: Page) => page.evaluate(() => (window as unknown as { __charmStudio: Hook }).__charmStudio.docStore.project.rootIds.length);
const BLUE = '0.1 0.2 0.8';
/** What is printed, and with what. */
const shown = async (page: Page) => {
  await expect(id(page, 'print-view')).toHaveAttribute('data-parts', /[1-9]/, { timeout: 90_000 });
  await expect(id(page, 'print-colour').first()).toBeVisible({ timeout: 60_000 });
  return {
    parts: await id(page, 'print-view').getAttribute('data-parts'),
    printer: await id(page, 'print-printer').inputValue(),
    nozzle: await id(page, 'print-nozzle').inputValue(),
    filaments: await id(page, 'print-colour').evaluateAll((all) => all.map((c) => c.textContent)),
  };
};

test('a split model: the same parts, printer, nozzle and filaments, whichever tile was open before', async ({ page }) => {
  test.setTimeout(400_000);
  await page.addInitScript(() => localStorage.setItem('charm-studio:splitter-printer', 'N2S'));
  await page.goto('/');
  await split(page);
  // The parts of the model go to Edit and come back.
  await tile(page, 'edit');
  await expect.poll(() => inEdit(page)).toBe(2);
  await id(page, 'tile-print').click();
  await expect(id(page, 'print-tab')).toBeVisible();
  // Not the usual nozzle, so that another printer page cannot have it by chance.
  await id(page, 'print-nozzle').selectOption('0.6');
  // A filament chosen by hand counts too.
  await shown(page);
  await id(page, 'print-filament').first().click();
  await page.getByRole('button', { name: 'Bambu PLA Basic Turquoise', exact: true }).click({ timeout: 30_000 });
  await expect.poll(async () => (await shown(page)).filaments).toEqual([expect.stringContaining('Turquoise')]);
  const first = await shown(page);
  expect(first).toMatchObject({ parts: '2', printer: 'N2S', nozzle: '0.6' });
  for (const step of STEPS) {
    await tile(page, step === 'edit at once' ? 'edit' : step);
    await expect(id(page, 'print-tab')).toHaveCount(0);
    if (step === 'edit') await expect.poll(() => inEdit(page)).toBe(2);
    await id(page, 'tile-print').click();
    await expect(id(page, 'print-tab')).toBeVisible({ timeout: 60_000 });
    await expect.poll(() => shown(page), { message: `Print from ${step}`, timeout: 60_000 }).toEqual(first);
  }
});

test('what was changed in Edit is what is printed, or the split that was there, as one answers', async ({ page }) => {
  test.setTimeout(300_000);
  await page.addInitScript(() => localStorage.setItem('charm-studio:splitter-printer', 'N2S'));
  await page.goto('/');
  await split(page);
  const change = async () => {
    await tile(page, 'edit');
    await expect.poll(() => inEdit(page)).toBe(2);
    await page.evaluate(() => (window as unknown as { __charmStudio: Hook }).__charmStudio.docStore.transact('Turn', (d) => { const r = d.nodes[d.rootIds[0]!]!.transform; r.rotation = [0, 0, r.rotation[2]! + 30]; }));
    await id(page, 'tile-print').click();
    await expect(id(page, 'shared-ask')).toBeVisible({ timeout: 60_000 });
  };
  await change();
  await id(page, 'shared-keep').click();
  await expect(id(page, 'print-tab')).toBeVisible({ timeout: 60_000 });
  expect(await shown(page)).toMatchObject({ parts: '2', printer: 'N2S' });
  await change();
  await id(page, 'shared-use').click();
  await expect(id(page, 'print-tab')).toBeVisible({ timeout: 60_000 });
  await expect(id(page, 'print-machine')).toBeVisible();
  // The question said so: the changed shape comes in one piece.
  const first = await shown(page);
  expect(first).toMatchObject({ parts: '1', printer: 'N2S' });
  await tile(page, 'prepare');
  await id(page, 'tile-print').click();
  await expect.poll(() => shown(page), { timeout: 60_000 }).toEqual(first);
});

test('a 3D model beside a design of exact shapes: each is printed when it is chosen above, the model as from its tiles', async ({ page }) => {
  test.setTimeout(300_000);
  await page.addInitScript(() => localStorage.setItem('charm-studio:splitter-printer', 'N2S'));
  await page.goto('/');
  await split(page);
  await tile(page, 'edit');
  await expect.poll(() => inEdit(page)).toBe(2);
  await id(page, 'doc-new').click();
  await page.evaluate(() => (window as unknown as { __charmStudio: { actions: { addPrimitive(k: string): void } } }).__charmStudio.actions.addPrimitive('box'));
  await id(page, 'tile-print').click();
  await expect(id(page, 'print-view')).toHaveAttribute('data-parts', '1', { timeout: 60_000 });
  await expect(id(page, 'print-halves')).toHaveCount(0);
  await id(page, 'model-tab').locator('.doc-name').click();
  await expect(id(page, 'print-halves')).toBeVisible({ timeout: 60_000 });
  expect(await shown(page)).toMatchObject({ parts: '2', printer: 'N2S' });
});

/** A block 20 mm wide, as a file. */
const block = { name: 'One.obj', mimeType: 'application/octet-stream', buffer: Buffer.from([...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => `v ${i & 1 ? 20 : 0} ${i & 2 ? 20 : 0} ${i & 4 ? 20 : 0}`),
  'f 1 3 4', 'f 1 4 2', 'f 5 6 8', 'f 5 8 7', 'f 1 2 6', 'f 1 6 5', 'f 3 7 8', 'f 3 8 4', 'f 1 5 7', 'f 1 7 3', 'f 2 4 8', 'f 2 8 6'].join('\n')) };
async function open(page: Page) {
  await page.addInitScript(() => localStorage.setItem('charm-studio:splitter-printer', 'N2S'));
  await page.goto('/');
  await tile(page, 'edit');
  await id(page, 'add-panel-open').click();
  await id(page, 'add-file-input').setInputFiles(block);
  await id(page, 'open-shapes').click({ timeout: 60_000 });
  await expect.poll(() => inEdit(page), { timeout: 60_000 }).toBe(1);
}

test('two models side by side in Edit, never split: two parts in Print, each for itself, also after a look at Prepare', async ({ page }) => {
  test.setTimeout(240_000);
  await page.addInitScript(() => localStorage.setItem('charm-studio:splitter-printer', 'N2S'));
  await page.goto('/');
  await openBalls(page);
  await tile(page, 'edit');
  await expect.poll(() => inEdit(page)).toBe(1);
  await page.evaluate(() => { const { actions, docStore } = (window as unknown as { __charmStudio: { docStore: Hook['docStore']; actions: { setSelection(ids: string[]): void; duplicateSelection(): void } } }).__charmStudio; actions.setSelection([docStore.project.rootIds[0]!]); actions.duplicateSelection(); });
  await expect.poll(() => inEdit(page)).toBe(2);
  await id(page, 'tile-print').click();
  await expect(id(page, 'print-view')).toHaveAttribute('data-parts', '2', { timeout: 90_000 });
  await tile(page, 'prepare');
  await side(page, 'ready', 'model-size');
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 60_000 });
  await tile(page, 'edit');
  await expect.poll(() => inEdit(page)).toBe(2);
  await id(page, 'tile-print').click();
  await expect(id(page, 'print-view')).toHaveAttribute('data-parts', '2', { timeout: 90_000 });
});

test('a file without colours is printed from Edit too', async ({ page }) => {
  await open(page);
  for (let i = 0; i < 2; i++) {
    await id(page, 'tile-print').click();
    await expect(id(page, 'print-view')).toHaveAttribute('data-parts', '1', { timeout: 90_000 });
    await tile(page, 'edit');
    await expect.poll(() => inEdit(page)).toBe(1);
  }
});

test('a model that was not split: with a support that was set in Edit, the support is in the file', async ({ page }) => {
  test.setTimeout(240_000);
  await page.addInitScript(() => localStorage.setItem('charm-studio:splitter-printer', 'N2S'));
  await page.goto('/');
  // One colour, so that one filament does for it.
  await openBalls(page, [BLUE, BLUE, BLUE]);
  await tile(page, 'edit');
  await expect.poll(() => inEdit(page)).toBe(1);
  await id(page, 'tile-print').click();
  expect(await shown(page)).toMatchObject({ parts: '1', printer: 'N2S', nozzle: '0.4' });
  await tile(page, 'edit');
  await expect.poll(() => inEdit(page)).toBe(1);
  await page.evaluate(() => { const cs = (window as unknown as { __charmStudio: { docStore: Hook['docStore']; commands: { setSupport(s: unknown, id: string, v: string): void } } }).__charmStudio; cs.commands.setSupport(cs.docStore, cs.docStore.project.rootIds[0]!, 'normal'); });
  await id(page, 'tile-print').click();
  await expect(id(page, 'print-support')).toHaveValue('normal', { timeout: 60_000 });
  await expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 });
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 90_000 }), id(page, 'print-save').click()]);
  expect(strFromU8(unzipSync(readFileSync((await d.path())!))['Metadata/model_settings.config']!)).toContain('key="enable_support" value="1"');
});

test('a split model after a reload in Edit is still printed as from its tiles, and with a shape beside it nothing is joined', async ({ page }) => {
  test.setTimeout(240_000);
  await page.addInitScript(() => localStorage.setItem('charm-studio:splitter-printer', 'N2S'));
  await page.goto('/');
  await split(page);
  await tile(page, 'edit');
  await expect.poll(() => inEdit(page)).toBe(2);
  await expect(page.getByText(/^(Kept on this computer|Saved by itself)/).first()).toBeVisible({ timeout: 60_000 });
  await page.reload();
  await expect.poll(() => inEdit(page), { timeout: 60_000 }).toBe(2);
  await id(page, 'tile-print').click();
  await expect(id(page, 'print-half-plates')).toBeVisible({ timeout: 90_000 });
  expect(await shown(page)).toMatchObject({ parts: '2', printer: 'N2S', nozzle: '0.4' });
  await tile(page, 'edit');
  await expect.poll(() => inEdit(page)).toBe(2);
  await page.evaluate(() => (window as unknown as { __charmStudio: { actions: { addPrimitive(k: string): void } } }).__charmStudio.actions.addPrimitive('box'));
  await expect.poll(() => inEdit(page)).toBe(3);
  await id(page, 'tile-print').click();
  await expect(id(page, 'print-view')).toHaveAttribute('data-parts', '3', { timeout: 90_000 });
});
