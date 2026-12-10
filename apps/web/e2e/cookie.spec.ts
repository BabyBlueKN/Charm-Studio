/** Phase 3: a cookie set (stamp, cutter, handle) from imported artwork, edited in the inspector. */
import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const fixture = (n: string) => fileURLToPath(new URL(`../../../fixtures/artwork/${n}`, import.meta.url));
const errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
});

test.afterEach(() => {
  expect(errors, 'console errors').toEqual([]);
});

interface Part {
  id: string;
  kind: string;
  name: string;
  bounds: { min: number[]; max: number[] } | null;
  error?: string;
  issues?: { severity: string; code: string }[];
  info?: Record<string, number>;
}

/** Remember the current document, so the next `parts()` waits until an edit has replaced it. */
async function mark(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __webcad: { docStore: { project: unknown } }; __marked?: unknown };
    w.__marked = w.__webcad.docStore.project;
  });
}

async function parts(page: Page): Promise<Part[]> {
  return page.evaluate(async () => {
    type W = { __webcad: { docStore: { project: { rootIds: string[]; nodes: Record<string, { kind: string; name: string }> } }; kernel: { whenIdle: () => Promise<void> }; useApp: { getState: () => { results: Map<string, Omit<Part, 'id' | 'kind' | 'name'>> } } } };
    const w = window as unknown as W & { __marked?: unknown };
    // After a marked edit, first wait for the edit to reach the document (UI updates are async).
    for (let k = 0; k < 100 && w.__marked !== undefined && w.__webcad.docStore.project === w.__marked; k++) await new Promise((r) => setTimeout(r, 50));
    if (w.__marked !== undefined && w.__webcad.docStore.project === w.__marked) throw new Error('The edit never reached the document.');
    w.__marked = undefined;
    // Wait until the evaluation for the current document has been published for every part.
    for (let k = 0; k < 600; k++) {
      await w.__webcad.kernel.whenIdle();
      const st = w.__webcad.useApp.getState() as unknown as { resultsProject: unknown; project: unknown; results: Map<string, unknown> };
      if (st.resultsProject === st.project && w.__webcad.docStore.project.rootIds.every((id) => st.results.has(id))) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    const p = w.__webcad.docStore.project;
    return p.rootIds.map((id) => {
      const r = w.__webcad.useApp.getState().results.get(id);
      return { id, kind: p.nodes[id]!.kind, name: p.nodes[id]!.name, bounds: r?.bounds ?? null, error: r?.error, issues: r?.issues, info: r?.info };
    });
  });
}

const height = (p: Part) => p.bounds!.max[2] - p.bounds!.min[2];

async function setField(page: Page, testId: string, v: string) {
  const f = page.getByTestId(testId);
  await f.click();
  await f.fill(v);
  await f.press('Enter');
}

test('teddy artwork becomes a debossing stamp, a fitting cutter and a handle, all exact solids', async ({ page }) => {
  await page.getByTestId('import-artwork').click();
  await page.getByTestId('import-file').setInputFiles(fixture('teddy-bear.svg'));
  await expect(page.getByTestId('import-summary')).not.toContainText('updating', { timeout: 60_000 });
  await expect(page.getByTestId('import-create')).toHaveValue('deboss');
  const t0 = Date.now();
  await mark(page);
  await page.getByTestId('import-add').click();
  const ps = await parts(page);
  const buildMs = Date.now() - t0;
  expect(ps.map((p) => p.kind)).toEqual(['stamp', 'cutter', 'handle']);
  for (const p of ps) expect(p.error, p.name).toBeUndefined();
  const [stamp, cutter, handle] = ps as [Part, Part, Part];
  expect(height(stamp)).toBeCloseTo(7, 6);
  expect(height(cutter)).toBeCloseTo(20, 6);
  expect(height(handle)).toBeGreaterThan(1.5);
  expect(cutter.info!.clearanceMm).toBeGreaterThanOrEqual(1.0);
  expect(cutter.info!.clearanceMm).toBeLessThanOrEqual(1.01); // ±0.01 mm tolerance, never below 1.0
  expect(stamp.info!.recessX).toBeDefined();
  // Nothing overlaps on the plate.
  const sorted = [handle, stamp, cutter].map((p) => p.bounds!);
  expect(sorted[0]!.max[0]).toBeLessThan(sorted[1]!.min[0]);
  expect(sorted[1]!.max[0]).toBeLessThan(sorted[2]!.min[0]);
  console.log(`cookie set build ${buildMs} ms`);

  // Stamp inspector: measured size, recess position and notes are shown.
  await expect(page.getByTestId('stamp-info')).toContainText('× 7 mm');
  await expect(page.getByTestId('recess-info')).toBeVisible();
  await page.screenshot({ path: 'test-results/cookie-stamp.png' });

  // Embossing: 6.5 mm slab, engravings leave 1.9 mm above the recess.
  await mark(page);
  await page.getByTestId('stamp-mode-emboss').click();
  let after = await parts(page);
  expect(after[0]!.error).toBeUndefined();
  expect(height(after[0]!)).toBeCloseTo(6.5, 6);
  expect(after[0]!.info!.minRemainingMm).toBeGreaterThanOrEqual(1.9 - 1e-6);
  await expect(page.getByTestId('stamp-info')).toContainText('left under the engravings');
  // A configuration that leaves too little material is refused, with the reason shown.
  await mark(page);
  await setField(page, 'stamp-backingMm', '5.5');
  after = await parts(page);
  expect(after[0]!.error).toMatch(/remain/);
  await expect(page.getByTestId('part-issues')).toContainText('1.2 mm');
  await mark(page);
  await page.getByTestId('undo').click();
  after = await parts(page);
  expect(after[0]!.error).toBeUndefined();

  // Cutter: cross-section shown, height edit rebuilds, the cutter follows its stamp.
  await page.getByText(cutter.name, { exact: true }).click();
  await expect(page.getByTestId('cutter-section')).toBeVisible();
  await expect(page.getByTestId('cutter-clearance-measured')).toContainText('1.00');
  await page.screenshot({ path: 'test-results/cookie-cutter.png' });
  await mark(page);
  await setField(page, 'cutter-heightMm', '15');
  after = await parts(page);
  expect(height(after[1]!)).toBeCloseTo(15, 6);
});
