/** Phase 3: a cookie set (stamp, cutter, handle) from imported artwork, edited in the inspector. */
import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const fixture = (n: string) => n === 'benchmark-baby-goat.webp' && process.env.OWNER_GOAT_PNG
  ? process.env.OWNER_GOAT_PNG : fileURLToPath(new URL(`../../../fixtures/artwork/${n}`, import.meta.url));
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
    const w = window as unknown as { __charmStudio: { docStore: { project: unknown } }; __marked?: unknown };
    w.__marked = w.__charmStudio.docStore.project;
  });
}

async function parts(page: Page): Promise<Part[]> {
  return page.evaluate(async () => {
    type W = { __charmStudio: { docStore: { project: { rootIds: string[]; nodes: Record<string, { kind: string; name: string }> } }; kernel: { whenIdle: () => Promise<void> }; useApp: { getState: () => { results: Map<string, Omit<Part, 'id' | 'kind' | 'name'>> } } } };
    const w = window as unknown as W & { __marked?: unknown };
    // After a marked edit, first wait for the edit to reach the document (UI updates are async).
    for (let k = 0; k < 100 && w.__marked !== undefined && w.__charmStudio.docStore.project === w.__marked; k++) await new Promise((r) => setTimeout(r, 50));
    if (w.__marked !== undefined && w.__charmStudio.docStore.project === w.__marked) throw new Error('The edit never reached the document.');
    w.__marked = undefined;
    // Wait until the evaluation for the current document has been published for every part.
    for (let k = 0; k < 600; k++) {
      await w.__charmStudio.kernel.whenIdle();
      const st = w.__charmStudio.useApp.getState() as unknown as { resultsProject: unknown; project: unknown; results: Map<string, unknown> };
      // Hidden parts are not evaluated.
      const pj = w.__charmStudio.docStore.project as unknown as { rootIds: string[]; nodes: Record<string, { visible: boolean }> };
      if (st.resultsProject === st.project && pj.rootIds.every((id) => !pj.nodes[id]!.visible || st.results.has(id))) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    const p = w.__charmStudio.docStore.project;
    return p.rootIds.map((id) => {
      const r = w.__charmStudio.useApp.getState().results.get(id);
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
  expect(Math.max(...stamp.bounds!.max.slice(0,2).map((v,i) => v - stamp.bounds!.min[i]!))).toBeCloseTo(65,1);
  expect(height(stamp)).toBeCloseTo(7, 6);
  expect(height(cutter)).toBeCloseTo(17, 6);
  expect(height(handle)).toBeGreaterThan(1.5);
  expect(cutter.info!.clearanceMm).toBeGreaterThanOrEqual(0.35);
  expect(cutter.info!.clearanceMm).toBeLessThanOrEqual(0.36); // ±0.01 mm tolerance, never below 0.35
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

  // Embossing: 6.5 mm slab, engravings leave 1.5 mm above the 2.0 mm V3 socket (1.9 with the 1.0 recess).
  await mark(page);
  await page.getByTestId('stamp-mode-emboss').click();
  let after = await parts(page);
  expect(after[0]!.error).toBeUndefined();
  expect(height(after[0]!)).toBeCloseTo(6.5, 6);
  expect(after[0]!.info!.minRemainingMm).toBeGreaterThanOrEqual(1.5 - 1e-6);
  await expect(page.getByTestId('stamp-info')).toContainText('left under the engravings');
  // A configuration that leaves too little material is refused, with the reason shown.
  await mark(page);
  await setField(page, 'stamp-backingMm', '5.5');
  after = await parts(page);
  expect(after[0]!.error).toMatch(/remain/);
  await expect(page.getByTestId('part-issues')).toContainText('1.5 mm');
  await mark(page);
  await page.getByTestId('undo').click();
  after = await parts(page);
  expect(after[0]!.error).toBeUndefined();

  // Cutter: cross-section shown, height edit rebuilds, the cutter follows its stamp.
  await page.getByText(cutter.name, { exact: true }).click();
  await expect(page.getByTestId('cutter-section')).toBeVisible();
  await expect(page.getByTestId('cutter-clearance-measured')).toContainText('0.35');
  await page.screenshot({ path: 'test-results/cookie-cutter.png' });
  await mark(page);
  await setField(page, 'cutter-heightMm', '19');
  after = await parts(page);
  expect(height(after[1]!)).toBeCloseTo(19, 6);
});

test('a stamp given a larger backing shape no longer overlaps its neighbours (moved or re-packed); one undo restores everything', async ({ page }) => {
  await page.getByTestId('import-artwork').click();
  await page.getByTestId('import-file').setInputFiles(fixture('teddy-bear.svg'));
  await expect(page.getByTestId('import-summary')).not.toContainText('updating', { timeout: 60_000 });
  await mark(page);
  await page.getByTestId('import-add').click();
  const before = await parts(page);
  const [stamp] = before as [Part, Part, Part];
  await page.getByText(stamp.name, { exact: true }).click();
  await mark(page);
  await page.getByTestId('backing-shape').selectOption('circle');
  let after = await parts(page);
  // Wait for the follow-up move (a second evaluation) to land.
  for (let k = 0; k < 50; k++) {
    const b = after.map((p) => p.bounds!);
    const overlap = b.some((x, i) => b.some((y, j) => i < j && x.min[0] < y.max[0] && y.min[0] < x.max[0] && x.min[1] < y.max[1] && y.min[1] < x.max[1]));
    if (!overlap) break;
    await page.waitForTimeout(200);
    after = await parts(page);
  }
  const b = after.map((p) => p.bounds!);
  expect(b[0]!.max[0] - b[0]!.min[0]).toBeGreaterThan(before[0]!.bounds!.max[0] - before[0]!.bounds!.min[0] + 1);
  for (let i = 0; i < b.length; i++)
    for (let j = i + 1; j < b.length; j++) {
      const gx = Math.max(b[i]!.min[0], b[j]!.min[0]) - Math.min(b[i]!.max[0], b[j]!.max[0]);
      const gy = Math.max(b[i]!.min[1], b[j]!.min[1]) - Math.min(b[i]!.max[1], b[j]!.max[1]);
      expect(Math.max(gx, gy), `${after[i]!.name} / ${after[j]!.name}`).toBeGreaterThanOrEqual(5 - 1e-6);
    }
  // One undo puts the backing and every part back.
  await mark(page);
  await page.getByTestId('undo').click();
  const undone = await parts(page);
  undone.forEach((p, i) => {
    expect(p.bounds!.min[0]).toBeCloseTo(before[i]!.bounds!.min[0], 6);
    expect(p.bounds!.min[1]).toBeCloseTo(before[i]!.bounds!.min[1], 6);
  });
});

test('Cookie Cutter Studio: a non-default heart cutter with a stamp, its exact size, and a cookie preview that is never exported', async ({ page }) => {
  await page.getByTestId('open-studio').click();
  await page.getByTestId('studio-shape').click();
  await page.getByTestId('studio-shape-heart').click();
  // Non-default size, height and cutting edge.
  await expect(page.getByTestId('studio-height')).toHaveValue('17');
  await expect(page.getByTestId('studio-edge')).toHaveValue('0.5');
  await page.getByTestId('studio-size').fill('90');
  await page.getByTestId('studio-height').fill('15');
  await page.getByTestId('studio-edge').fill('0.8');
  await expect(page.getByTestId('studio-summary')).toContainText('× 15 mm');
  await page.getByTestId('studio-create').click();
  const after = await parts(page);
  expect(after.map((p) => p.kind)).toEqual(['stamp', 'cutter', 'handle']);
  for (const p of after) expect(p.error, p.name).toBeUndefined();
  const cutter = after[1]!;
  expect(height(cutter)).toBeCloseTo(15, 6);
  // Heart box 90 × 83.33 (aspect 1.08); inside = shape + 0.35 clearance per side; lip 2 + 4 beyond it.
  const w = cutter.bounds!.max[0] - cutter.bounds!.min[0];
  expect(w).toBeCloseTo(90 + 2 * (0.35 + 2 + 4), 1);
  // The stamp's backing is the heart at exactly the chosen size.
  const stampW = after[0]!.bounds!.max[0] - after[0]!.bounds!.min[0];
  expect(Math.abs(stampW - 90)).toBeLessThan(0.05); // the heart's sides are smooth: no flare rounding there

  // Cookie preview: on by default (1.1.1), not a document node, not in the exported meshes.
  await expect(page.getByTestId('cookie-preview-toggle')).toHaveAttribute('aria-pressed', 'true');
  const cookies = await page.evaluate(async () => {
    const w = window as unknown as { __charmStudio: { viewport?: { cookieCount: () => number }; docStore: { project: { nodes: Record<string, unknown> } }; kernel: { exportMeshes: (p: unknown) => Promise<unknown[]> } } };
    for (let k = 0; k < 50 && (w.__charmStudio.viewport?.cookieCount() ?? 0) === 0; k++) await new Promise((r) => setTimeout(r, 100));
    const exported = await w.__charmStudio.kernel.exportMeshes(w.__charmStudio.docStore.project);
    return { shown: w.__charmStudio.viewport?.cookieCount() ?? 0, nodes: Object.keys(w.__charmStudio.docStore.project.nodes).length, exported: exported.length };
  });
  expect(cookies).toEqual({ shown: 1, nodes: 3, exported: 3 });
  await page.screenshot({ path: 'test-results/studio-heart-cookie.png' });
  await page.getByTestId('cookie-preview-toggle').click();
  await expect(page.getByTestId('cookie-preview-toggle')).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(() => page.evaluate(() => (window as unknown as { __charmStudio: { viewport?: { cookieCount: () => number } } }).__charmStudio.viewport?.cookieCount())).toBe(0);
});

test('Cookie Cutter Studio: cutter only keeps the outline as a hidden stamp; a dough stamp from a picture has no cutter', async ({ page }) => {
  await page.getByTestId('open-studio').click();
  await page.getByTestId('studio-shape').click();
  await page.getByTestId('studio-shape-star').click();
  await page.getByTestId('studio-make-cutter').click();
  await page.getByTestId('studio-create').click();
  let after = await parts(page);
  expect(after.map((p) => p.kind)).toEqual(['stamp', 'cutter']);
  const hidden = await page.evaluate(() => Object.values((window as unknown as { __charmStudio: { docStore: { project: { nodes: Record<string, { kind: string; visible: boolean }> } } } }).__charmStudio.docStore.project.nodes).map((n) => [n.kind, n.visible]));
  expect(hidden).toEqual([['stamp', false], ['cutter', true]]);
  expect(after[1]!.error).toBeUndefined();

  // Dough stamp: the picture flow with the cutter and handle unticked.
  await mark(page);
  await page.getByTestId('open-studio').click();
  await page.getByTestId('studio-dough-stamp').click();
  await page.getByTestId('import-file').setInputFiles(fixture('teddy-bear.svg'));
  await page.getByTestId('import-with-cutter').uncheck();
  await page.getByTestId('import-with-handle').uncheck();
  await page.getByTestId('import-add').click();
  after = await parts(page);
  expect(after.map((p) => p.kind)).toEqual(['stamp', 'cutter', 'stamp']);
  expect(after[2]!.error).toBeUndefined();
});

test('explicit bore sizing uses the measured cutter once and records the request', async ({ page }) => {
  await page.getByTestId('import-artwork').click();
  await page.getByTestId('import-file').setInputFiles(fixture('teddy-bear.svg'));
  await page.getByTestId('import-basis').selectOption('bore');
  const input = page.getByTestId('import-longest');
  await input.fill('81');
  await input.press('Enter');
  await expect(page.getByTestId('import-size-proof')).toContainText(/Inside bore 8(1|0\.99)/);
  await page.getByTestId('import-add').click();
  const ps = await parts(page);
  expect(ps[1]!.error).toBeUndefined();
  expect(Math.max(...ps[1]!.bounds!.max.slice(0,2).map((v,i) => v-ps[1]!.bounds!.min[i]!))).toBeCloseTo(93,1);
  const size = await page.evaluate(() => {
    const p = (window as unknown as { __charmStudio: { docStore: { project: import('@charm-studio/document').Project } } }).__charmStudio.docStore.project;
    const stamp = p.nodes[p.rootIds[0]!]!;
    return stamp.kind === 'stamp' && stamp.artwork.sizing;
  });
  expect(size).toEqual({ basis: 'bore', longestMm: 81, explicit: true });
});

test('image cookie export requires current approval and cancels review on edits', async ({ page }) => {
  await page.getByTestId('import-artwork').click();
  await page.getByTestId('import-file').setInputFiles(fixture('teddy-bear.svg'));
  await page.getByTestId('import-add').click();
  await parts(page);
  const review = page.getByRole('dialog', { name: 'Review cookie design' });
  async function request() {
    await page.getByTestId('export-menu').click();
    await page.getByTestId('export-stl').click();
    await expect(review).toBeVisible();
    await expect(page.getByTestId('approve-design')).toBeEnabled({ timeout: 30000 });
  }
  await request();
  await page.getByText('Back to design').click();
  await expect(review).toHaveCount(0);
  await request();
  await page.evaluate(() => {
    const w = (window as unknown as { __charmStudio: { docStore: import('@charm-studio/document').DocumentStore } }).__charmStudio;
    w.docStore.transact('Change after proof', p => { p.name += ' edited'; });
  });
  await expect(review).toHaveCount(0);
  await request();
  const download = page.waitForEvent('download');
  await page.getByTestId('approve-design').click();
  expect((await download).suggestedFilename()).toMatch(/\.stl$/);
});

for (const file of ['benchmark-teddy-jumpsuit.png', 'benchmark-baby-goat.webp']) {
  test('owner benchmark cookie export ' + file, async ({ page }) => {
    test.setTimeout(150_000);
    await page.getByTestId('import-artwork').click();
    await page.getByTestId('import-file').setInputFiles(fixture(file));
    await expect(page.getByTestId('import-size-proof')).toBeVisible({ timeout: 45_000 });
    await expect(page.getByTestId('import-add')).toBeEnabled({ timeout: 3000 });
    await mark(page);
    await page.getByTestId('import-add').click();
    const result = await parts(page);
    expect(result.map(p => p.error).filter(Boolean)).toEqual([]);
    expect(result).toHaveLength(3);
    const revisions = await page.evaluate(() => {
      const p = (window as unknown as { __charmStudio: { docStore: { project: import('@charm-studio/document').Project } } }).__charmStudio.docStore.project;
      return p.rootIds.map(id => p.nodes[id]!).map(n => 'settings' in n && 'standard' in n.settings ? n.settings.standard : null);
    });
    expect(revisions).toEqual(['V6.0','R23.5','V6.0']);
    console.log(file, 'CAD ready', result[0]!.info?.minRemainingMm);
    expect(result[0]!.info?.minRemainingMm).toBeGreaterThanOrEqual(1.5);
    await page.getByTestId('export-menu').click();
    await page.getByTestId('export-stl').click();
    const approve = page.getByTestId('approve-design');
    await expect(approve).toBeEnabled({ timeout: 60_000 });
    const download = page.waitForEvent('download');
    await approve.click();
    const stl = await Promise.race([download, page.getByText(/^STL export failed/).waitFor({timeout:125000}).then(async () => {
      throw new Error(await page.getByText(/^STL export failed/).innerText());
    })]);
    expect(await stl.failure()).toBeNull();
    await stl.saveAs(test.info().outputPath(file + '.stl'));
  });
}
