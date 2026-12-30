/** Print shows the same from every tile: the parts of the model, with one printer, one nozzle and one set of filaments. */
import { expect, test, type Page } from '@playwright/test';
import { split } from './balls';
import { tile } from './places';

const id = (page: Page, name: string) => page.getByTestId(name);
const STEPS = ['prepare', 'edit', 'edit at once', 'split', 'paint', 'join'] as const;
type Hook = { docStore: { project: { rootIds: string[] }; transact(label: string, change: (d: { rootIds: string[]; nodes: Record<string, { transform: { rotation: number[] } }> }) => void): void } };
const inEdit = (page: Page) => page.evaluate(() => (window as unknown as { __charmStudio: Hook }).__charmStudio.docStore.project.rootIds.length);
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
  const first = await shown(page);
  expect(first.printer).toBe('N2S');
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
