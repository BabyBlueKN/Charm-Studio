import { expect, type Page } from '@playwright/test';

/**
 * Opens a tile of the 3D Editor for the model, as a person does, and opens a folded card in it. Nothing is clicked when it shows
 * already, nor while no model is open.
 */
export async function side(page: Page, step: 'ready' | 'cut' | 'join' | 'save', card?: string) {
  // A page that is busy for longer than that says nothing, which is not the same as no model: count() waits for its answer.
  const model = page.getByTestId('model-split');
  // On the Print page the model is away, and its other half brings it back.
  if (!(await model.waitFor({ timeout: 2000 }).then(() => true, () => false)) && !(await model.count()) && !(await page.getByTestId('print-half-parts').count())) return;
  const tab = page.getByTestId(`tile-${{ ready: 'prepare', cut: 'split', join: 'join', save: 'print' }[step]}`), top = card ? page.getByTestId(`section-${card}`) : null;
  await tab.waitFor({ timeout: 60_000 });
  if ((await tab.getAttribute('aria-selected')) !== 'true') await tab.click();
  // Print has two halves: the page with the plates, and the parts, whose cards are meant here.
  const parts = page.getByTestId('print-half-parts');
  if (step === 'save') {
    await parts.waitFor({ timeout: 30_000 });
    if ((await parts.getAttribute('aria-checked')) !== 'true') await parts.click();
    await model.waitFor({ timeout: 30_000 });
  }
  // On a slow computer the step shows seconds after the click, its cards with it; some cards a moment later.
  await expect(tab).toHaveAttribute('aria-selected', 'true', { timeout: 30_000 });
  if (top) await top.waitFor({ timeout: 2000 }).catch(() => undefined);
  if (top && (await top.count()) && (await top.getAttribute('aria-expanded')) === 'false') {
    await top.click();
    await expect(top).toHaveAttribute('aria-expanded', 'true');
  }
}

/** The colours of the model are looked at: by the button of the card, or already since the page with the plates was open, which looks at them itself. */
export async function checkColours(page: Page) {
  const start = page.getByTestId('inks-start'), done = page.getByTestId('inks-verdict');
  await expect(start.or(done).first()).toBeVisible({ timeout: 30_000 });
  if (await start.isVisible()) await start.click();
  await expect(done).toBeVisible({ timeout: 30_000 });
}

/**
 * Waits until a plan is cut. Its list goes away as soon as cutting begins, so that is no sign of the end: the button to stop is there for as long as
 * parts are cut, and what is done to the parts after that shows as busy. Each stage has its own time.
 */
export async function planCut(page: Page, timeout = 400_000) {
  const stop = page.getByTestId('auto-stop'), begun = Date.now();
  await expect(page.getByTestId('plan-list')).toHaveCount(0, { timeout: 60_000 });
  await expect(stop).toHaveCount(0, { timeout });
  const cut = Date.now();
  await expect(page.getByTestId('model-busy')).toHaveCount(0, { timeout: 200_000 });
  if (process.env.TIMES) console.log(`cut ${((cut - begun) / 1000).toFixed(1)} s, after it ${((Date.now() - cut) / 1000).toFixed(1)} s`);
}
