import { expect, type Page } from '@playwright/test';

type Tile = 'prepare' | 'edit' | 'split' | 'paint' | 'join' | 'print';
/** Opens a tile of the 3D Editor, as a person does: the tab first, when another one is open. */
export async function tile(page: Page, name: Tile): Promise<void> {
  const tab = page.getByTestId('tab-editor');
  if ((await tab.getAttribute('aria-selected')) !== 'true') await tab.click();
  const it = page.getByTestId(`tile-${name}`);
  await it.click();
  await expect(it).toHaveAttribute('aria-selected', 'true');
}
/** Where one builds and changes shapes. */
export const toEdit = (page: Page): Promise<void> => tile(page, 'edit');
/** Where a 3D model is split. */
export const toSplit = (page: Page): Promise<void> => tile(page, 'split');

/** From here on each load of this page begins with the start page, not with the 3D model that was open: the note of it goes before the app reads it.
 * No import from /src, so that it works on the finished build too. one-editor.spec.ts tests that the model comes back. */
export async function startFresh(page: Page): Promise<void> {
  await page.addInitScript(() => sessionStorage.removeItem('charm-studio:model-in-view'));
}
/** Tests that open a card of My designs need the start page after a reload. */
export async function reloadForLibrary(page: Page): Promise<void> {
  await startFresh(page);
  await page.reload();
}

const IN_EDIT = { 'add-text': 'rb-text', 'new-shape': 'add-panel-open' } as const;
/** Something new: from Create in the Cookie Cutter, from the tools at the left in Edit. */
export async function create(page: Page, item: keyof typeof IN_EDIT): Promise<void> {
  const menu = page.getByTestId('new-menu');
  // The bar is there: on a phone the settings are under More.
  await page.locator('.toolbar').waitFor();
  if (!(await menu.count())) return page.getByTestId(IN_EDIT[item]).click();
  await menu.click();
  await page.getByTestId(item).click();
}
/** What a narrow window has under More in the top bar. */
export async function more(page: Page, item: string): Promise<void> {
  await page.getByTestId('more-menu').click();
  await page.getByTestId(item).click();
}
/** Export, in the same place in every tile, then one of its entries: `save-parts` for the parts of a model. */
export async function exportAs(page: Page, item = 'save-parts'): Promise<void> {
  await page.getByTestId('export-menu').click();
  await page.getByTestId(item).click();
}
/** The Print page: the last step of the Cookie Cutter, the last tile of the 3D Editor. From the inventory it is of the one that was open before. */
export async function toPrint(page: Page): Promise<void> {
  // The bar is there: on a phone the settings are under More.
  await page.locator('.toolbar').waitFor();
  const on = async (id: string): Promise<boolean> => (await page.getByTestId(id).getAttribute('aria-selected')) === 'true', it = page.getByTestId('print-tab');
  if (['tab-inventory', 'tab-printers'].includes((await page.locator('.app-tabs [aria-selected="true"]').first().getAttribute('data-testid')) ?? '')) await page.getByTestId((await page.evaluate(() => localStorage.getItem('charm-studio:print-from'))) === 'cookie' ? 'tab-cookie' : 'tab-editor').click();
  if (!(await it.count())) await page.getByTestId((await on('tab-cookie')) ? 'flow-print' : 'tile-print').click();
  await it.waitFor();
}
/** Wait until the shapes are made and the parts have stopped moving, so that each edit is one undo step. */
export const placed = (page: Page) => page.evaluate(async () => {
  const w = window.__charmStudio as unknown as { docStore: { project: unknown }; kernel: { whenIdle(): Promise<unknown> }; useApp: { getState(): { resultsProject: unknown; project: unknown } } };
  for (let quiet = 0, last = w.docStore.project; quiet < 5;) {
    await w.kernel.whenIdle();
    await new Promise((r) => setTimeout(r, 100));
    const s = w.useApp.getState();
    quiet = w.docStore.project === last && s.resultsProject === s.project ? quiet + 1 : 0;
    last = w.docStore.project;
  }
});
