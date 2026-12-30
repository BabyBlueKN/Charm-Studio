/** The set is built while a page shows the cookie, for a shape and for a name as for a picture (import.spec.ts): the button then finds it finished. */
import { expect, test, type Page } from '@playwright/test';
import { openStudio } from './cookiePages';
import { create } from './places';
import { WITH_STEPS } from './ribbon';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
});

const now = (page: Page) => page.evaluate(async () => {
  const cs = (window as unknown as { __charmStudio: { docStore: { project: { nodes: object } }; kernel: { stats: () => Promise<{ shapes: number }> }; useApp: { getState: () => { lastEvalMs: number; results: Map<string, { error?: string }>; resultsProject: unknown } } } }).__charmStudio;
  const { lastEvalMs, results, resultsProject } = cs.useApp.getState();
  return {
    nodes: Object.keys(cs.docStore.project.nodes).length, built: (await cs.kernel.stats()).shapes, lastEvalMs,
    shown: resultsProject === cs.docStore.project ? results.size : -1, errors: [...results.values()].filter((r) => r.error).length,
  };
});

/** The stamp and the cutter (a handle is a choice) are ready, none of them in the design; then the button puts exactly those there. */
async function readyBefore(page: Page, button: string): Promise<void> {
  await expect(page.getByTestId(button)).toHaveAttribute('aria-disabled', 'false', { timeout: 60_000 });
  await expect.poll(async () => (await now(page)).built, { timeout: 60_000 }).toBe(2);
  expect(await now(page)).toMatchObject({ nodes: 0, shown: 0 });
  await page.getByTestId(button).click();
  await expect.poll(async () => (await now(page)).shown, { timeout: 60_000 }).toBe(2);
  const after = await now(page);
  expect(after).toMatchObject({ nodes: 2, built: 2, errors: 0 });
  // Building them takes seconds; finding them does not.
  expect(after.lastEvalMs).toBeLessThan(500);
}

test('a simple shape', async ({ page }) => {
  await openStudio(page);
  await page.getByTestId('studio-shape-heart').click();
  await readyBefore(page, 'studio-create');
});

test('a ready-made cookie', async ({ page }) => {
  await openStudio(page);
  await page.getByTestId('studio-library-bunny').click();
  await readyBefore(page, 'studio-create');
});

test.describe('words', () => {
  // The 3D Editor offers a text stamp in an empty design only with the cookie cutter steps on.
  test.use({ storageState: WITH_STEPS });
  test('a name', async ({ page }) => {
    await create(page, 'add-text');
    await page.getByTestId('text-content').fill('Mia');
    await expect(page.getByTestId('text-summary')).toContainText(/\d+ ms$/, { timeout: 30_000 });
    await readyBefore(page, 'text-apply');
  });
});
