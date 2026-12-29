import { expect, test, type Page } from '@playwright/test';
import { openStudio } from './cookiePages';
import { WITH_STEPS } from './ribbon';

/**
 * Owner target (2026-12-15): a text stamp or a library shape shows in the 3D view within 10 s of
 * asking for it. Timed from the click that creates it until every part (stamp, cutter, handle) is
 * evaluated for the new document and drawn. Opt-in: PERF=1.
 */
test.skip(process.env.PERF !== '1', 'Timing run: PERF=1');
const LIMIT_MS = 10_000;

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
});

/** Waits until a document change has been evaluated in full; returns ms since `t0` and the part kinds. */
async function shown(page: Page, before: unknown, t0: number): Promise<{ ms: number; kinds: string[]; errors: string[] }> {
  const r = await page.evaluate(async (count) => {
    type W = { __charmStudio: { docStore: { project: { rootIds: string[]; nodes: Record<string, { kind: string }> } }; kernel: { whenIdle: () => Promise<void> }; useApp: { getState: () => { results: Map<string, { error?: string }>; resultsProject: unknown; project: unknown } } } };
    const w = window as unknown as W;
    for (let k = 0; k < 1200; k++) {
      const p = w.__charmStudio.docStore.project;
      if (p.rootIds.length > count) {
        await w.__charmStudio.kernel.whenIdle();
        const st = w.__charmStudio.useApp.getState();
        if (st.resultsProject === st.project && st.project === w.__charmStudio.docStore.project && p.rootIds.every((id) => st.results.has(id))) {
          // One frame so the meshes are drawn, not only computed.
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          return { kinds: p.rootIds.map((id) => p.nodes[id]!.kind), errors: p.rootIds.map((id) => st.results.get(id)?.error).filter((e): e is string => !!e) };
        }
      }
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error('never shown');
  }, before as number);
  return { ms: Date.now() - t0, ...r };
}
const roots = (page: Page) => page.evaluate(() => (window as unknown as { __charmStudio: { docStore: { project: { rootIds: string[] } } } }).__charmStudio.docStore.project.rootIds.length);

for (const shape of ['heart', 'star', 'circle'] as const) {
  test(`library shape "${shape}" cookie set shows in 3D within 10 s`, async ({ page }) => {
    await openStudio(page);
    await page.getByTestId('studio-shape').click();
    await page.getByTestId(`studio-shape-${shape}`).click();
    const n = await roots(page);
    const t0 = Date.now();
    await page.getByTestId('studio-create').click();
    const r = await shown(page, n, t0);
    console.log(`CREATE shape ${shape}: ${r.ms} ms (${r.kinds.join(', ')})`);
    expect(r.errors).toEqual([]);
    expect(r.ms).toBeLessThan(LIMIT_MS);
  });
}

test.describe('text stamps', () => {
  // The 3D Editor offers a text stamp in an empty design only with the cookie cutter steps on.
  test.use({ storageState: WITH_STEPS });
  for (const text of ['Mia', 'Happy Birthday Emma'] as const) test(`text stamp "${text}" (Bút Lụa) shows in 3D within 10 s`, async ({ page }) => {
    await page.getByTestId('new-menu').click();
    await page.getByTestId('add-text').click();
    const t0 = Date.now();
    await page.getByTestId('text-content').fill(text);
    await expect(page.getByTestId('text-summary')).toContainText(/\d+ ms$/, { timeout: 30_000 });
    const preview = Date.now() - t0;
    const n = await roots(page);
    const t1 = Date.now();
    await page.getByTestId('text-apply').click();
    const r = await shown(page, n, t1);
    console.log(`CREATE text "${text}": preview ${preview} ms + build ${r.ms} ms = ${preview + r.ms} ms (${r.kinds.join(', ')})`);
    expect(r.errors).toEqual([]);
    expect(preview + r.ms).toBeLessThan(LIMIT_MS);
  });
});

test('a library shape and a text stamp added next to an existing jumpsuit set still show within 10 s', async ({ page }) => {
  test.setTimeout(5 * 60_000);
  const { fileURLToPath } = await import('node:url');
  await openStudio(page);
  await page.getByTestId('studio-picture').click();
  await page.getByTestId('import-file').setInputFiles(fileURLToPath(new URL('../../../fixtures/artwork/jumpsuit.jpg', import.meta.url)));
  await expect(page.getByTestId('import-summary')).not.toContainText('updating', { timeout: 120_000 });
  let n = await roots(page);
  await page.getByTestId('import-add').click();
  await shown(page, n, Date.now());
  await openStudio(page);
  await page.getByTestId('studio-shape').click();
  await page.getByTestId('studio-shape-heart').click();
  n = await roots(page);
  let t0 = Date.now();
  await page.getByTestId('studio-create').click();
  let r = await shown(page, n, t0);
  console.log(`CREATE heart beside the jumpsuit: ${r.ms} ms (${r.kinds.length} parts)`);
  expect(r.errors).toEqual([]);
  expect(r.ms).toBeLessThan(LIMIT_MS);
  await page.getByTestId('new-menu').click();
  await page.getByTestId('add-text').click();
  t0 = Date.now();
  await page.getByTestId('text-content').fill('Happy Birthday Emma');
  await expect(page.getByTestId('text-summary')).toContainText(/\d+ ms$/, { timeout: 30_000 });
  n = await roots(page);
  await page.getByTestId('text-apply').click();
  r = await shown(page, n, t0);
  console.log(`CREATE text beside the jumpsuit and heart: ${r.ms} ms (${r.kinds.length} parts)`);
  expect(r.errors).toEqual([]);
  expect(r.ms).toBeLessThan(LIMIT_MS);
});
