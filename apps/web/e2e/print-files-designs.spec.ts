/** Saved designs on the list of several files (W-83 a): chosen by their pictures or as a file, with names and colors, without opening them. */
import { mkdirSync, readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { toPrint } from './places';
import { axe, reach, settle } from './reach';

test.use({ actionTimeout: 30_000, viewport: { width: 1440, height: 900 } });
const id = (page: Page, name: string): Locator => page.getByTestId(name), SHOTS = process.env.PRINT_SHOTS;
/** Designs of plain blocks, as text of their files. */
const made = (page: Page) => page.evaluate(async () => {
  const { chosen, commands, createProject, DocumentStore, firstChoice, serializeProject } = await import(/* @vite-ignore */ '/@id/@charm-studio/document' as string) as typeof import('@charm-studio/document');
  const design = (name: string, blocks: readonly (readonly [string, string, number, boolean])[]): string => {
    const store = new DocumentStore(createProject(name));
    blocks.forEach(([called, color, width, visible], i) => {
      const one = commands.addPrimitive(store, 'box', { params: { width, depth: 20, height: 12 } as never, offset: [i * 60, 0, 0] });
      store.transact('Name', (d) => { d.nodes[one] = { ...d.nodes[one]!, name: called, color, visible }; });
      // For a metal insert.
      if (called === 'Board') commands.addFeature(store, one, { kind: 'hardware', ...chosen(firstChoice('insert'), {}), own: false, point: [0, 0, 12], normal: [0, 0, 1], turnDeg: 0 } as never);
    });
    return serializeProject(store.project);
  };
  return { shelf: design('Shelf', [['Board', '#c12e1f', 50, true], ['Foot', '#0a2989', 20, true], ['Spare', '#0a2989', 20, false]]), lamp: design('Lamp', [['Foot', '#0a2989', 30, true]]) };
});
const file = (name: string, text: string) => ({ name, mimeType: 'application/json', buffer: Buffer.from(text) });
async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  for (const theme of ['light', 'dark']) for (const [width, height] of [[1440, 900], [1024, 768]] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${SHOTS}/${name}-${width}-${theme}.png` });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
}

test('saved designs print together with files, and none of them is opened', async ({ page }) => {
  test.setTimeout(240_000);
  await page.addInitScript(() => localStorage.setItem('charm-studio:splitter-printer', 'N2S'));
  await page.goto('/');
  const { shelf, lamp } = await made(page);
  // Changed after it was opened, so that it is one of My designs.
  await id(page, 'open-input').setInputFiles(file('Old.wcad', shelf));
  await expect(page.locator('.doc-tab').filter({ hasText: 'Shelf' })).toHaveCount(1, { timeout: 60_000 });
  await page.evaluate(() => (window as unknown as { __charmStudio: { actions: { renameProject(n: string): void } } }).__charmStudio.actions.renameProject('New shelf'));
  // Chosen on its own page.
  await page.evaluate(async () => {
    const { changeOwn, designSubject } = await import('/src/printing/ownPrint.ts' as string), { project } = (window as unknown as { __charmStudio: { docStore: { project: { rootIds: string[] } } } }).__charmStudio.docStore;
    changeOwn(designSubject(project), project.rootIds[1], 'follow_layers', '1');
    changeOwn(designSubject(project), project.rootIds[0], 'wall_loops', '4');
    changeOwn(designSubject(project), project.rootIds[0], 'top_shell_layers', '7');
  });
  const tabs = await page.locator('.doc-tab').count();
  await toPrint(page);
  const chooser = page.waitForEvent('filechooser');
  await id(page, 'sheet-open').click();
  // One saved as a file.
  await (await chooser).setFiles(file('Lamp.wcad', lamp));
  await expect(id(page, 'sheet-file')).toHaveCount(1, { timeout: 60_000 });
  await id(page, 'sheet-designs').click();
  const add = id(page, 'sheet-designs-add');
  await expect(add).toBeDisabled();
  await id(page, 'sheet-design').filter({ hasText: 'New shelf' }).getByRole('button').click();
  await expect(add).toHaveText('Add 1 design');
  await settle(page);
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
  await shot(page, 'designs');
  await add.click();
  await expect(id(page, 'sheet-file')).toHaveCount(2, { timeout: 60_000 });
  const of = id(page, 'sheet-file').filter({ hasText: 'New shelf' });
  await expect(of.getByTestId('sheet-name')).toHaveText(['Board', 'Foot']);
  // It is as large as it was made.
  await expect(of.getByTestId('sheet-height')).toHaveCount(0);
  await expect(of.getByTestId('sheet-left')).toHaveText('1 hidden part left out.');
  await expect(id(page, 'sheet-problem')).toHaveCount(0);
  await expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 });
  await expect(id(page, 'print-colours')).toContainText('Foot (Lamp) and 1 more');
  await expect(of.getByTestId('sheet-part').filter({ hasText: 'Foot' })).toContainText('own settings');
  await expect(id(page, 'sheet-part').filter({ hasText: 'own settings' })).toHaveCount(2);
  await of.getByTestId('sheet-name').first().click();
  await expect(of.getByTestId('sheet-more')).toContainText('50 × 20 × 12 mm');
  await expect(of.getByTestId('sheet-brought')).toContainText('From its design. Solid layers on top: 7.');
  await settle(page);
  expect((await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);
  await shot(page, 'designs-in-list');
  // What it brought along is in the file, until it is taken back.
  const settings = async (): Promise<string> => { await expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 }); const [d] = await Promise.all([page.waitForEvent('download', { timeout: 90_000 }), id(page, 'print-save').click()]); return strFromU8(unzipSync(new Uint8Array(readFileSync((await d.path())!)))['Metadata/model_settings.config']!); };
  const first = await settings();
  expect(first).toContain('key="top_shell_layers" value="7"');
  expect(first).toContain('key="wall_loops" value="4"');
  // Solid round the insert, as in a file from its own page.
  expect(first.split('solid round the thread')).toHaveLength(2);
  await of.getByTestId('sheet-brought-off').click();
  await expect(of.getByTestId('sheet-brought')).toHaveCount(0);
  const then = await settings();
  expect(then).not.toContain('key="top_shell_layers"');
  expect(then).toContain('key="wall_loops" value="4"');
  // One more in the row: the list itself.
  await expect(page.locator('.doc-tab')).toHaveCount(tabs + 1);
  await expect(page.locator('.doc-tab').filter({ hasText: 'Several files' })).toHaveCount(1);
});
