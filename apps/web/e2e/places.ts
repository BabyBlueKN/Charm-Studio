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
