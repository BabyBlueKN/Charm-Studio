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
    const w = window as unknown as { __charmStudio: { docStore: { project: unknown } }; __marked?: unknown };
    w.__marked = w.__charmStudio.docStore.project;
  });
}

async function parts(page: Page): Promise<Part[]> {
  return page.evaluate(async () => {
    type W = { __charmStudio: { docStore: { project: { rootIds: string[]; nodes: Record<string, { kind: string; name: string }> } }; kernel: { whenIdle: () => Promise<void> }; useApp: { getState: () => { results: Map<string, Omit<Part, 'id' | 'kind' | 'name'>> } } } };
    const w = window as unknown as W & { __marked?: unknown };
    // After a marked edit, first wait for the edit to reach the document (UI updates are async).
    // Up to 30 s: a slow CI runner can take longer than 5 s to add a part.
    for (let k = 0; k < 600 && w.__marked !== undefined && w.__charmStudio.docStore.project === w.__marked; k++) await new Promise((r) => setTimeout(r, 50));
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

test('goat artwork becomes a debossing stamp, a fitting cutter and a handle, all exact solids', async ({ page }) => {
  await page.getByTestId('new-menu').click();
  await page.getByTestId('open-studio').click();
  await page.getByTestId('studio-picture').click();
  await page.getByTestId('import-file').setInputFiles(fixture('goat.svg'));
  await expect(page.getByTestId('import-summary')).not.toContainText('updating', { timeout: 60_000 });
  await expect(page.getByTestId('import-create')).toHaveValue('deboss');
  await page.getByTestId('import-with-handle').check();
  const t0 = Date.now();
  await mark(page);
  await page.getByTestId('import-add').click();
  const ps = await parts(page);
  const buildMs = Date.now() - t0;
  expect(ps.map((p) => p.kind)).toEqual(['stamp', 'cutter', 'handle']);
  for (const p of ps) expect(p.error, p.name).toBeUndefined();
  const [stamp, cutter, handle] = ps as [Part, Part, Part];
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
  // The part card's main action opens the artwork beside the 3D view.
  await expect(page.getByTestId('workspace')).toHaveAttribute('data-view', '3d');
  await page.getByTestId('set-edit-artwork').click();
  await expect(page.getByTestId('workspace')).toHaveAttribute('data-view', 'split');
  await expect(page.getByTestId('artwork-canvas')).toBeVisible();
  // Technical sections are folded; each shows its current value until opened.
  await expect(page.getByTestId('section-stamp-recess')).toContainText('WedgeLock');
  await page.getByTestId('section-stamp-recess').click();
  await expect(page.getByTestId('recess-info')).toBeVisible();
  await page.screenshot({ path: 'test-results/cookie-stamp.png' });

  // Embossing: 7.0 mm slab, so 3.0 mm engravings leave the 1.5 mm web above the 2.5 mm V7 recess.
  await mark(page);
  await page.getByTestId('stamp-mode-emboss').click();
  let after = await parts(page);
  expect(after[0]!.error).toBeUndefined();
  expect(height(after[0]!)).toBeCloseTo(7, 6);
  expect(after[0]!.info!.minRemainingMm).toBeGreaterThanOrEqual(1.5 - 1e-6);
  await expect(page.getByTestId('stamp-remaining')).toContainText('left under the engravings');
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
  await expect(page.getByTestId('cutter-section')).toBeHidden();
  await page.getByTestId('section-cutter-advanced').click();
  await expect(page.getByTestId('cutter-section')).toBeVisible();
  await expect(page.getByTestId('cutter-clearance-measured')).toContainText('0.35');
  await page.screenshot({ path: 'test-results/cookie-cutter.png' });
  await mark(page);
  await setField(page, 'cutter-heightMm', '19');
  after = await parts(page);
  expect(height(after[1]!)).toBeCloseTo(19, 6);
});

test('a stamp given a larger backing shape no longer overlaps its neighbours (moved or re-packed); one undo restores everything', async ({ page }) => {
  await page.getByTestId('new-menu').click();
  await page.getByTestId('open-studio').click();
  await page.getByTestId('studio-picture').click();
  await page.getByTestId('import-file').setInputFiles(fixture('goat.svg'));
  await expect(page.getByTestId('import-summary')).not.toContainText('updating', { timeout: 60_000 });
  await mark(page);
  await page.getByTestId('import-add').click();
  const before = await parts(page);
  const [stamp] = before as [Part, Part, Part];
  await page.getByText(stamp.name, { exact: true }).click();
  await page.getByTestId('section-stamp-backing').click();
  await mark(page);
  await page.getByTestId('backing-shape').selectOption('pill'); // twice the goat's width: reaches the cutter and the handle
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
  await page.getByTestId('new-menu').click();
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
  expect(after.map((p) => p.kind)).toEqual(['stamp', 'cutter']);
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
  expect(cookies).toEqual({ shown: 1, nodes: 2, exported: 2 });
  await page.screenshot({ path: 'test-results/studio-heart-cookie.png' });
  await page.getByTestId('cookie-preview-toggle').click();
  await expect(page.getByTestId('cookie-preview-toggle')).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(() => page.evaluate(() => (window as unknown as { __charmStudio: { viewport?: { cookieCount: () => number } } }).__charmStudio.viewport?.cookieCount())).toBe(0);
});

test('Cookie Cutter Studio: cutter only keeps the outline as a hidden stamp; a dough stamp from a picture has no cutter', async ({ page }) => {
  await page.getByTestId('new-menu').click();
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

  // Dough stamp: the picture flow with the cutter unticked and no hole for a handle.
  await mark(page);
  await page.getByTestId('new-menu').click();
  await page.getByTestId('open-studio').click();
  await page.getByTestId('studio-picture').click();
  await page.getByTestId('import-file').setInputFiles(fixture('goat.svg'));
  await page.getByTestId('import-with-cutter').uncheck();
  await page.getByTestId('import-with-hole').uncheck();
  await page.getByTestId('import-add').click();
  after = await parts(page);
  expect(after.map((p) => p.kind)).toEqual(['stamp', 'cutter', 'stamp']);
  expect(after[2]!.error).toBeUndefined();
});

test('set toggles: a set has the hole and no handle; no hole builds a flat back with a flat handle; lock off builds the pin handle (owner 2026-12-16)', async ({ page }) => {
  const stampSettings = () => page.evaluate(() => {
    const nodes = (window as unknown as { __charmStudio: { docStore: { project: { nodes: Record<string, { kind: string; settings: { standard: string; recess: { enabled: boolean } } }> } } } }).__charmStudio.docStore.project.nodes;
    return Object.values(nodes).filter((n) => n.kind === 'stamp' || n.kind === 'handle').map((n) => [n.kind, n.settings.standard, n.kind === 'stamp' ? n.settings.recess.enabled : null]);
  });
  await page.getByTestId('new-menu').click();
  await page.getByTestId('open-studio').click();
  await page.getByTestId('studio-picture').click();
  await page.getByTestId('import-file').setInputFiles(fixture('goat.png'));
  await expect(page.getByTestId('import-with-hole')).toBeChecked();
  await expect(page.getByTestId('import-with-handle')).not.toBeChecked();
  await page.getByTestId('import-with-hole').uncheck();
  await expect(page.getByTestId('import-handle-type')).toContainText('Flat handle');
  await page.getByTestId('import-with-handle').check();
  await mark(page);
  await page.getByTestId('import-add').click();
  let after = await parts(page);
  expect(after.map((p) => p.kind)).toEqual(['stamp', 'cutter', 'handle']);
  expect(after.every((p) => !p.error)).toBe(true);
  expect(height(after[2]!)).toBeCloseTo(15.1, 4);
  expect(await stampSettings()).toEqual([['stamp', 'V7.1', false], ['handle', 'V7.1F', null]]);

  // A handle, twist lock off: the R23.3-P1 push-fit handle and its pin seat.
  await page.getByTestId('new-menu').click();
  await page.getByTestId('open-studio').click();
  await page.getByTestId('studio-picture').click();
  await page.getByTestId('import-file').setInputFiles(fixture('goat.png'));
  await page.getByTestId('import-handle-type').click();
  await page.getByTestId('handle-type-pin').click();
  await page.getByTestId('import-with-handle').check();
  await mark(page);
  await page.getByTestId('import-add').click();
  after = await parts(page);
  expect(after.slice(3).map((p) => p.kind)).toEqual(['stamp', 'cutter', 'handle']);
  expect(after.slice(3).every((p) => !p.error)).toBe(true);
  expect((await stampSettings()).slice(2)).toEqual([['stamp', 'R23.3-P1', true], ['handle', 'R23.3-P1', null]]);
});

test('set switches on an existing set: the hole, the handle, the twist lock and the cutter come and go on their own (owner 2026-12-16)', async ({ page }) => {
  const settings = () => page.evaluate(() => {
    const nodes = (window as unknown as { __charmStudio: { docStore: { project: { nodes: Record<string, { kind: string; settings: { standard: string; recess: { enabled: boolean } } }> } } } }).__charmStudio.docStore.project.nodes;
    return Object.values(nodes).filter((n) => n.kind === 'stamp' || n.kind === 'handle').map((n) => [n.kind, n.settings.standard, n.kind === 'stamp' ? n.settings.recess.enabled : null]);
  });
  const kinds = async () => (await parts(page)).map((p) => p.kind);
  await page.getByTestId('new-menu').click();
  await page.getByTestId('open-studio').click();
  await page.getByTestId('studio-picture').click();
  await page.getByTestId('import-file').setInputFiles(fixture('goat.png'));
  await mark(page);
  await page.getByTestId('import-add').click();
  expect(await kinds()).toEqual(['stamp', 'cutter']);
  await page.getByTestId('tree-goat stamp').click();
  await expect(page.getByTestId('set-with-cutter')).toBeChecked();
  await expect(page.getByTestId('set-with-hole')).toBeChecked();
  await expect(page.getByTestId('set-handle-type')).toContainText('Twist-in handle');
  await expect(page.getByTestId('set-with-handle')).not.toBeChecked();

  // A handle of its own leaves the stamp as it is.
  await mark(page);
  await page.getByTestId('set-with-handle').check();
  let after = await parts(page);
  expect(after.every((p) => !p.error)).toBe(true);
  expect(await settings()).toEqual([['stamp', 'V7.1', true], ['handle', 'V7.1', null]]);

  // Hole off: the back is flat and the handle becomes the flat one; a thin stamp is then fine.
  await mark(page);
  await page.getByTestId('set-with-hole').uncheck();
  after = await parts(page);
  expect(after.every((p) => !p.error)).toBe(true);
  expect(await settings()).toEqual([['stamp', 'V7.1', false], ['handle', 'V7.1F', null]]);
  await mark(page);
  await setField(page, 'stamp-backingMm', '2');
  after = await parts(page);
  expect(after[0]!.error).toBeUndefined();
  expect(height(after[0]!)).toBeCloseTo(5, 6);

  // Hole on: the stamp is made thick enough for it again.
  await mark(page);
  await page.getByTestId('set-with-hole').check();
  after = await parts(page);
  expect(after.every((p) => !p.error)).toBe(true);
  expect(height(after[0]!)).toBeCloseTo(7, 6);

  // Lock off: the R23.3-P1 pin handle and its pin seat, built without errors.
  await mark(page);
  await page.getByTestId('set-handle-type').click();
  await page.getByTestId('handle-type-pin').click();
  after = await parts(page);
  expect(after.map((p) => p.kind)).toEqual(['stamp', 'cutter', 'handle']);
  expect(after.every((p) => !p.error)).toBe(true);
  expect(await settings()).toEqual([['stamp', 'R23.3-P1', true], ['handle', 'R23.3-P1', null]]);

  // Cutter off and on; one undo brings the removed cutter back.
  await mark(page);
  await page.getByTestId('set-with-cutter').uncheck();
  expect(await kinds()).toEqual(['stamp', 'handle']);
  await mark(page);
  await page.getByTestId('undo').click();
  after = await parts(page);
  expect(after.map((p) => p.kind).sort()).toEqual(['cutter', 'handle', 'stamp']);
  expect(after.every((p) => !p.error)).toBe(true);
});

test('artwork pieces (owner\'s goat): each piece gets its own height on the exact stamp, the cookie keeps its size, and edits undo', async ({ page }) => {
  test.setTimeout(180_000);
  await page.getByTestId('new-menu').click();
  await page.getByTestId('open-studio').click();
  await page.getByTestId('studio-picture').click();
  await page.getByTestId('import-file').setInputFiles(fixture('goat.png'));
  await expect(page.getByTestId('import-summary')).not.toContainText('updating', { timeout: 120_000 });
  await mark(page);
  await page.getByTestId('import-add').click();
  const before = await parts(page);
  const [stamp0, cutter0] = before as [Part, Part];
  expect(height(stamp0)).toBeCloseTo(7, 6);
  const width = (p: Part) => p.bounds!.max[0] - p.bounds!.min[0];

  // Make the pieces editable: same solids, same cutter size.
  await mark(page);
  await page.getByTestId('design-make-pieces').click();
  await page.getByTestId(/^tree-pieces-toggle-/).first().click();
  const pieces = page.locator('.piece-row');
  const count = await pieces.count();
  expect(count).toBeGreaterThan(2);
  let ps = await parts(page);
  expect(height(ps[0]!)).toBeCloseTo(7, 6);
  expect(width(ps[1]!)).toBeCloseTo(width(cutter0), 3);

  // Inline changes are per row and leave the selection alone.
  const heightField = page.getByTestId('design-height-0');
  await heightField.press('ArrowUp');
  await expect(heightField).toHaveValue('3.1');
  await expect(page.getByTestId('design-height-1')).toHaveValue('3');
  await expect(pieces.first()).toHaveAttribute('aria-selected', 'false');
  await heightField.press('ArrowDown');
  await expect(heightField).toHaveValue('3');
  await heightField.blur();

  // Two pieces at 4 mm: the stamp is now backing 4 + 4 tall; the rest stay at 3 mm.
  await pieces.nth(0).locator('.tree-name').click();
  await pieces.nth(1).locator('.tree-name').click({ modifiers: ['Shift'] });
  await mark(page);
  await setField(page, 'design-selected-height', '4');
  ps = await parts(page);
  for (const p of ps) expect(p.error, p.name).toBeUndefined();
  expect(height(ps[0]!)).toBeCloseTo(8, 6);
  await expect(page.getByTestId('design-height-0')).toHaveValue('4');
  await expect(page.getByTestId('design-height-2')).toHaveValue('3');

  // Delete one piece, then undo it.
  await mark(page);
  await page.getByTestId(`design-delete-${count - 1}`).click();
  await expect(pieces).toHaveCount(count - 1);
  await parts(page);
  await page.keyboard.press('Control+z');
  await expect(pieces).toHaveCount(count);
});

test('artwork pieces: a hollow button is filled solid in one undoable step', async ({ page }) => {
  await page.getByTestId('new-menu').click();
  await page.getByTestId('open-studio').click();
  await page.getByTestId('studio-picture').click();
  await page.getByTestId('import-file').setInputFiles({ name: 'button.svg', mimeType: 'image/svg+xml',
    buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 30"><path fill-rule="evenodd" d="M0 0H30V30H0Z M8 8H22V22H8Z"/><path d="M36 10H60V20H36Z"/></svg>') });
  await expect(page.getByTestId('import-summary')).not.toContainText('updating', { timeout: 60_000 });
  await mark(page);
  await page.getByTestId('import-add').click();
  await parts(page);
  await mark(page);
  await page.getByTestId('design-make-pieces').click();
  await parts(page);
  const holes = () => page.evaluate(() => {
    const w = window as unknown as { __charmStudio: { docStore: { project: { nodes: Record<string, { kind: string; artwork?: { design?: { entities: { holes?: unknown[] }[] } } }> } } } };
    const st = Object.values(w.__charmStudio.docStore.project.nodes).find((x) => x.kind === 'stamp')!;
    return st.artwork!.design!.entities.reduce((a, e) => a + (e.holes?.length ?? 0), 0);
  });
  expect(await holes()).toBe(1);
  await page.getByTestId(/^tree-pieces-toggle-/).first().click();
  await page.getByTestId('tree-piece-0').locator('.tree-name').click();
  const fill = page.locator('[data-testid^="design-fill-"]');
  await expect(fill).toHaveCount(1);
  await mark(page);
  await fill.click();
  const ps = await parts(page);
  for (const p of ps) expect(p.error, p.name).toBeUndefined();
  expect(await holes()).toBe(0);
  await expect(fill).toHaveCount(0);
  await page.keyboard.press('Control+z');
  await expect(fill).toHaveCount(1);
});

test('cookie library: search, a shape becomes a whole cookie set, and a shape dragged onto a stamp becomes pieces', async ({ page }) => {
  await page.getByTestId('add-panel-open').click();
  const lib = page.getByTestId('cookie-library');
  await expect(lib).toBeVisible();
  // Search by tag: "rabbit" finds the bunny; a group chip narrows the list.
  await page.getByTestId('library-search').fill('rabbit');
  await expect(page.getByTestId('library-bunny')).toBeVisible();
  await expect(page.getByTestId('library-pumpkin')).toHaveCount(0);
  await page.getByTestId('library-search').fill('');
  await page.getByTestId('library-group-nature').click();
  await expect(page.getByTestId('library-pumpkin')).toBeVisible();
  await expect(page.getByTestId('library-bunny')).toHaveCount(0);
  await page.getByTestId('library-search').fill('zzz');
  await expect(page.getByTestId('library-empty')).toBeVisible();
  await page.getByTestId('library-search').fill('');

  // Click: the import preview opens with the shape; adding it builds the stamp and cutter.
  await page.getByTestId('library-pumpkin').click();
  await expect(page.getByTestId('import-summary')).not.toContainText('updating', { timeout: 60_000 });
  await expect(page.getByTestId('import-add')).toBeEnabled({ timeout: 60_000 });
  await mark(page);
  await page.getByTestId('import-add').click();
  const ps = await parts(page);
  expect(ps.map((p) => p.kind)).toEqual(['stamp', 'cutter']);
  for (const p of ps) expect(p.error, p.name).toBeUndefined();
  expect(ps[0]!.name).toContain('Pumpkin');

  // Drag the bunny onto the stamp in the 2D view: it becomes raised pieces on the artwork base.
  await page.getByTestId('tree-' + ps[0]!.name).click();
  await page.getByTestId('view-split').click();
  await page.getByTestId('artwork-make-pieces').click();
  const count = () => page.evaluate((id) => {
    const cs = (window as unknown as { __charmStudio: { docStore: { project: { nodes: Record<string, { artwork: { design?: { entities: unknown[] } } }> } } } }).__charmStudio;
    return cs.docStore.project.nodes[id]!.artwork.design?.entities.length ?? 0;
  }, ps[0]!.id);
  await expect.poll(count).toBeGreaterThan(0);
  const before = await count();
  const box = (await page.getByTestId('artwork-canvas').boundingBox())!;
  const dt = await page.evaluateHandle(() => { const d = new DataTransfer(); d.setData('application/x-charm-studio-library', 'bunny'); return d; });
  await page.dispatchEvent('[data-testid="artwork-view"]', 'drop', { dataTransfer: dt, clientX: box.x + box.width / 2, clientY: box.y + box.height / 2, bubbles: true });
  await expect.poll(count, { timeout: 30_000 }).toBeGreaterThan(before);
  const after = await parts(page);
  expect(after.find((p) => p.id === ps[0]!.id)!.error).toBeUndefined();
});
