/** What a set with handles needs, said in one sentence with a button that does it: the 0.4 mm nozzle, and a plate of their own beside other filaments. */
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1024, height: 768 } });

interface Node { id: string; kind: string; transform: { position: number[] } }
type W = { __charmStudio: {
  docStore: { undoStack: unknown[]; undo(): void; project: { rootIds: string[]; nodes: Record<string, Node>; printing: { plates: unknown[]; printer: { nozzles: { diameterMm: number }[] } | null } } };
  commands: Record<string, (...a: unknown[]) => unknown>;
  kernel: { whenIdle(): Promise<boolean> };
  useApp: { getState(): { project: unknown; resultsProject: unknown; kernelStatus: string } };
} };

const ready = (page: Page) => page.waitForFunction(() => {
  const s = (window as unknown as Partial<W>).__charmStudio?.useApp.getState();
  return s?.kernelStatus === 'ready' && s.resultsProject === s.project;
});
/** A set with a handle. `two`: the cutter has a filament of its own, given to it after everything was placed on one plate. */
async function makeSet(page: Page, handle: boolean, two = false) {
  await page.goto('/');
  await ready(page);
  await page.evaluate(async (handle) => {
    const { commands, docStore, kernel } = (window as unknown as W).__charmStudio;
    const r = (a: number, b: number, c: number, d: number) => ({ outer: [[a, b], [c, b], [c, d], [a, d]], holes: [] });
    commands.addCookieSet!(docStore, { name: 'Cross', artwork: { detail: [r(-1, -15, 1, 15), r(-12, -1, 12, 1)], silhouette: [r(-20, -25, 20, 25)], source: null }, hole: true, handle });
    await kernel.whenIdle();
  }, handle);
  await ready(page);
  if (two) await page.evaluate(async () => {
    const { commands, docStore, kernel } = (window as unknown as W).__charmStudio;
    const slot = (colourName: string, hex: string) => commands.addFilament!(docStore, { vendor: 'Bambu Lab', name: 'Bambu PLA Tough+', type: 'PLA', productId: 'GFA10', colourName, colourCode: null, hex, custom: null, extruder: 'auto' });
    const ids = docStore.project.rootIds.slice(), first = slot('White', '#FFFFFF'), second = slot('Black', '#000000');
    commands.assignFilament!(docStore, ids, first);
    commands.assignFilament!(docStore, ids.filter((id) => docStore.project.nodes[id]!.kind === 'cutter'), second);
    await kernel.whenIdle();
  });
  await ready(page);
}
const now = (page: Page) => page.evaluate(() => {
  const { undoStack, project: p } = (window as unknown as W).__charmStudio.docStore;
  const at = (kind: string) => p.rootIds.map((id) => p.nodes[id]!).filter((n) => n.kind === kind).map((n) => n.transform.position);
  return { steps: undoStack.length, plates: p.printing.plates.length, nozzles: p.printing.printer?.nozzles.map((n) => n.diameterMm), stamp: at('stamp'), cutter: at('cutter'), handle: at('handle') };
});
const undo = (page: Page) => page.evaluate(() => (window as unknown as W).__charmStudio.docStore.undo());
const problems = async (page: Page) => (await new AxeBuilder({ page }).include('[role="dialog"]').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations.map((v) => v.id);

test('a set with a handle asks for the 0.4 mm nozzle, on both pages, and one button changes it', async ({ page }) => {
  await makeSet(page, true);
  await page.getByTestId('flow-export').click();
  const note = page.getByTestId('handle-nozzle');
  await expect(note).toContainText('made for a 0.4 mm nozzle, and 0.2 mm is chosen. Check which nozzle is in your printer.');
  await expect(page.getByTestId('cutter-note')).toHaveCount(0);
  expect(await problems(page)).toEqual([]);
  await page.getByTestId('export-change-printer').click();
  await expect(note).toBeVisible();
  const before = await now(page);
  await page.getByTestId('handle-nozzle-set').click();
  await expect(note).toHaveCount(0);
  await expect(page.locator('.toast', { hasText: 'Printer: Bambu Lab A1, 0.4 mm nozzle' })).toBeVisible();
  await expect(page.getByTestId('simple-nozzle-0.4')).toHaveAttribute('aria-pressed', 'true');
  const after = await now(page);
  expect(after.nozzles).toEqual([0.4]);
  expect(after.steps).toBe(before.steps + 1);
  await page.getByTestId('printing-next').click();
  await expect(page.getByTestId('export-dialog')).toBeVisible();
  await expect(note).toHaveCount(0);
  // With that nozzle the cutter has its own slow settings, which nobody has printed yet.
  await expect(page.getByTestId('cutter-note')).toContainText('not been tested in print yet');
  await page.getByTestId('export-quality-fast').click();
  await expect(page.getByTestId('cutter-note')).toHaveCount(0);
});

test('nothing is asked without a handle, or when the file holds shapes only', async ({ page }) => {
  await makeSet(page, false);
  await page.getByTestId('flow-export').click();
  await expect(page.getByTestId('export-parts')).toBeVisible();
  await expect(page.getByTestId('export-3mf')).toBeEnabled({ timeout: 60_000 });
  await expect(page.getByTestId('handle-nozzle')).toHaveCount(0);
  await expect(page.getByTestId('handles-together')).toHaveCount(0);
  await expect(page.getByTestId('sides-together')).toHaveCount(0);
  await makeSet(page, true);
  await page.getByTestId('flow-export').click();
  await expect(page.getByTestId('handle-nozzle')).toBeVisible();
  await page.getByTestId('export-quality-shapes').click();
  await expect(page.getByTestId('handle-nozzle')).toHaveCount(0);
});

test('a handle beside two filaments stays where it is until the button is pressed; undo is one step', async ({ page }) => {
  await makeSet(page, true, true);
  await page.getByTestId('flow-export').click();
  await page.getByTestId('handle-nozzle-set').click();
  const note = page.getByTestId('handles-together');
  await expect(note).toContainText('The handle shares a plate with another filament');
  expect(await problems(page)).toEqual([]);
  const before = await now(page);
  expect(before.plates).toBe(1);
  await page.getByTestId('handles-own-plate').click();
  await expect(note).toHaveCount(0);
  const after = await now(page);
  expect(after.plates).toBe(2);
  expect(after.steps).toBe(before.steps + 1);
  expect(after.stamp).toEqual(before.stamp);
  expect(after.cutter).toEqual(before.cutter);
  // Plates are more than 256 mm apart.
  expect(after.handle[0]![0]!).toBeGreaterThan(200);
  await expect(page.getByTestId('export-3mf')).toBeEnabled({ timeout: 60_000 });
  await undo(page);
  expect(await now(page)).toEqual(before);
  await expect(note).toBeVisible();
});

test('a stamp and a cutter with a filament each go on separate plates with one button, and are saved as two files', async ({ page }) => {
  await makeSet(page, false, true);
  await page.getByTestId('flow-export').click();
  const note = page.getByTestId('sides-together'), card = page.getByTestId('export-dialog');
  await expect(note).toContainText('have different filaments but share a plate');
  // Which part prints in which filament is said before saving.
  await expect(card).toContainText('with the Textured PEI Plate. Filament: Bambu PLA Tough+ White for the stamp, and Bambu PLA Tough+ Black for the cookie cutter.');
  expect(await problems(page)).toEqual([]);
  const before = await now(page);
  await page.getByTestId('sides-own-plates').click();
  await expect(note).toHaveCount(0);
  await expect(card).toContainText('two files: the stamps in one and the cutters in the other');
  expect((await now(page)).steps).toBe(before.steps + 1);
  const names: string[] = [];
  page.on('download', (d) => names.push(d.suggestedFilename()));
  await expect(page.getByTestId('export-3mf')).toBeEnabled({ timeout: 60_000 });
  await page.getByTestId('export-3mf').click();
  await expect(page.getByTestId('export-next-steps')).toContainText('The files are made for Bambu Lab A1 with a 0.2 mm nozzle and the Textured PEI Plate. Filament: Bambu PLA Tough+ White for the stamp');
  await expect.poll(() => names.map((n) => / - (Stamps|Cutters)-/.exec(n)?.[1])).toEqual(['Stamps', 'Cutters']);
  await undo(page);
  expect(await now(page)).toEqual(before);
  await expect(note).toBeVisible();
});

test('a new set in a design with two filaments gets its handle on a plate of its own, in the same undo step', async ({ page }) => {
  await makeSet(page, false, true);
  const before = await now(page);
  expect(before.plates).toBe(1);
  for (const more of [1, 2]) {
    await page.evaluate(async () => {
      const { commands, docStore, kernel } = (window as unknown as W).__charmStudio;
      const r = (a: number, b: number, c: number, d: number) => ({ outer: [[a, b], [c, b], [c, d], [a, d]], holes: [] });
      commands.addCookieSet!(docStore, { name: 'Bar', artwork: { detail: [r(-6, -1, 6, 1)], silhouette: [r(-10, -6, 10, 6)], source: null }, hole: true, handle: true });
      await kernel.whenIdle();
    });
    await expect.poll(async () => (await now(page)).handle.filter((h) => h[0]! > 200).length).toBe(more);
    const after = await now(page);
    // The second handle joins the first.
    expect(after.plates).toBe(2);
    expect(after.steps).toBe(before.steps + more);
    for (const q of [...after.stamp, ...after.cutter]) expect(q[0]!).toBeLessThan(200);
  }
  await page.getByTestId('flow-export').click();
  await page.getByTestId('handle-nozzle-set').click();
  await expect(page.getByTestId('handle-nozzle')).toHaveCount(0);
  await expect(page.getByTestId('handles-together')).toHaveCount(0);
  await undo(page);
  await undo(page);
  await undo(page);
  expect(await now(page)).toEqual(before);
});
