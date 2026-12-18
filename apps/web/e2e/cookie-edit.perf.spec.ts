/**
 * Cookie editor benchmark (PERF=1): how long one artwork piece edit on the owner's jumpsuit takes
 * from the field's Enter to the rebuilt exact stamp, cutter and handle (directive §8: typical 3D
 * preview regeneration under 1 s). Budgets include about 30% headroom over the slower observed edits on the
 * CX-17 worktree (Chrome dev server, 2026-12-18).
 */
import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

test.skip(!process.env.PERF, 'set PERF=1 to run the benchmark');
test.use({ actionTimeout: 60_000 });

const fixture = (n: string) => fileURLToPath(new URL(`../../../fixtures/artwork/${n}`, import.meta.url));

/** Run one edit; returns ms from the edit to every part evaluated for it, and the worker's share. */
async function timed(page: Page, edit: () => Promise<void>): Promise<{ total: number; worker: number }> {
  await page.evaluate(() => {
    const w = window as unknown as { __charmStudio: { docStore: { project: unknown } }; __marked?: unknown; __t0?: number };
    w.__marked = w.__charmStudio.docStore.project;
    w.__t0 = performance.now();
  });
  await edit();
  return page.evaluate(async () => {
    const w = window as unknown as { __marked?: unknown; __t0: number; __charmStudio: { docStore: { project: { rootIds: string[]; nodes: Record<string, { visible: boolean }> } }; kernel: { whenIdle: () => Promise<void> }; useApp: { getState: () => { results: Map<string, unknown>; resultsProject: unknown; project: unknown; lastEvalMs: number } } } };
    for (let k = 0; k < 2000 && w.__charmStudio.docStore.project === w.__marked; k++) await new Promise((r) => setTimeout(r, 5));
    if (w.__charmStudio.docStore.project === w.__marked) throw new Error('The edit never reached the document.');
    for (let k = 0; k < 6000; k++) {
      await w.__charmStudio.kernel.whenIdle();
      const st = w.__charmStudio.useApp.getState();
      const p = w.__charmStudio.docStore.project;
      if (st.resultsProject === st.project && p.rootIds.every((id) => !p.nodes[id]!.visible || st.results.has(id))) break;
      await new Promise((r) => setTimeout(r, 5));
    }
    return { total: Math.round(performance.now() - w.__t0), worker: Math.round(w.__charmStudio.useApp.getState().lastEvalMs) };
  });
}

async function enter(page: Page, testId: string, v: (old: number) => number) {
  const f = page.getByTestId(testId);
  const old = Number(await f.inputValue());
  await f.click();
  await f.fill(String(v(old)));
  await f.press('Enter');
}

test('jumpsuit: one piece edit rebuilds the exact set quickly', async ({ page }) => {
  test.setTimeout(15 * 60_000);
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
  await page.getByTestId('new-menu').click();
  await page.getByTestId('open-studio').click();
  await page.getByTestId('studio-picture').click();
  await page.getByTestId('import-file').setInputFiles(fixture('jumpsuit.jpg'));
  await expect(page.getByTestId('import-summary')).not.toContainText('updating', { timeout: 120_000 });
  const build = await timed(page, () => page.getByTestId('import-add').click());
  const editable = await timed(page, () => page.getByTestId('design-make-pieces').click());
  await page.getByTestId(/^tree-pieces-toggle-/).first().click();
  await page.getByTestId('tree-piece-3').locator('.tree-name').click();
  const heights: { total: number; worker: number }[] = [];
  for (const h of [2.5, 2, 1.5]) heights.push(await timed(page, () => enter(page, 'design-selected-height', () => h)));
  const move = await timed(page, () => enter(page, 'design-sel-x', (x) => x + 0.5));
  const rows: [string, { total: number; worker: number }][] = [['build set', build], ['make pieces editable', editable], ...heights.map((h, i) => [`piece height ${i + 1}`, h] as [string, typeof h]), ['move piece 0.5 mm', move]];
  console.log('COOKIE EDIT TIMES (ms, total / worker)');
  for (const [n, t] of rows) console.log(`  ${n}: ${t.total} / ${t.worker}`);
  for (const h of heights) expect(h.total, 'piece height edit').toBeLessThan(1200);
  expect(move.total, 'piece move').toBeLessThan(1700);
});
