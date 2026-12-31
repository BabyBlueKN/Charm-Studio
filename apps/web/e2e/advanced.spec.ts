/** Phase 8: sketches with constraints, extrude/revolve, loft, feature history and exact measurement. */
import { expect, test, type Page } from '@playwright/test';
import { openCard } from './open';
import { readFile } from 'node:fs/promises';
import { openRules, openSketch, ribbonTool } from './ribbon';
const openAdd = async (p: import('@playwright/test').Page) => { if (!(await p.getByTestId('add-panel').isVisible())) await p.getByTestId('add-panel-open').click(); };

const errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  // Saves fall back to a download (no native file picker in automated runs).
  await page.addInitScript(() => {
    delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker;
  });
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
});

test.afterEach(() => {
  expect(errors, 'console errors').toEqual([]);
});

interface Res {
  id: string;
  kind: string;
  volume: number | null;
  bounds: { min: number[]; max: number[] } | null;
  error?: string;
  features: number;
}

/** Wait for the kernel to evaluate the current document, then return every root's result. */
async function results(page: Page): Promise<Res[]> {
  return page.evaluate(async () => {
    type W = { __charmStudio: { docStore: { project: { rootIds: string[]; nodes: Record<string, { kind: string; features?: unknown[] }> } }; kernel: { whenIdle: () => Promise<void> }; useApp: { getState: () => { results: Map<string, Omit<Res, 'id' | 'kind' | 'features'>>; resultsProject: unknown; project: unknown } } } };
    const w = window as unknown as W;
    for (let k = 0; k < 600; k++) {
      await w.__charmStudio.kernel.whenIdle();
      const st = w.__charmStudio.useApp.getState();
      if (st.resultsProject === st.project && w.__charmStudio.docStore.project.rootIds.every((id) => st.results.has(id))) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    const p = w.__charmStudio.docStore.project;
    return p.rootIds.map((id) => {
      const r = w.__charmStudio.useApp.getState().results.get(id);
      return { id, kind: p.nodes[id]!.kind, volume: r?.volume ?? null, bounds: r?.bounds ?? null, error: r?.error, features: p.nodes[id]!.features?.length ?? 0 };
    });
  });
}

/** Click the sketch canvas at sketch coordinates (mm). */
async function clickMm(page: Page, x: number, y: number, opts: { shift?: boolean } = {}): Promise<void> {
  const at = () =>
    page.getByTestId('sketch-canvas').evaluate((svg: SVGSVGElement, [x, y]) => {
      const p = svg.createSVGPoint();
      p.x = x;
      p.y = -y;
      const q = p.matrixTransform(svg.getScreenCTM()!);
      return { x: q.x, y: q.y };
    }, [x, y] as const);
  await page.mouse.move((await at()).x, (await at()).y);
  // Measure again after the pointer is over the canvas (layout must not have moved).
  const pt = await at();
  await page.mouse.move(pt.x, pt.y);
  if (opts.shift) await page.keyboard.down('Shift');
  await page.mouse.click(pt.x, pt.y);
  if (opts.shift) await page.keyboard.up('Shift');
}

/** Sketch coordinates (mm) → page pixels. */
async function pxOf(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  return page.getByTestId('sketch-canvas').evaluate((svg: SVGSVGElement, [x, y]) => {
    const p = svg.createSVGPoint();
    p.x = x;
    p.y = -y;
    const q = p.matrixTransform(svg.getScreenCTM()!);
    return { x: q.x, y: q.y };
  }, [x, y] as const);
}

test('dragging a rectangle corner moves it with its constraints kept (solved in a worker; review 2026-12-11)', async ({ page }) => {
  await openSketch(page, 'sketch');
  await openRules(page);
  await page.getByTestId('sk-tool-rect').click();
  await clickMm(page, 0, 0);
  await clickMm(page, 30, 20);
  await page.getByTestId('sk-tool-select').click();
  await clickMm(page, 0, 0);
  await page.getByTestId('sk-c-fixed').click();
  await expect(page.getByTestId('sk-freedom')).toContainText('in 2 ways');
  const from = await pxOf(page, 30, 20), to = await pxOf(page, 40, 26);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(from.x + ((to.x - from.x) * i) / 12, from.y + ((to.y - from.y) * i) / 12);
  await page.mouse.up();
  // Round 2: a click on another point right after the release must not commit a target of the
  // first drag (its replies may still be arriving).
  const other = await pxOf(page, 0, 0);
  await page.mouse.move(other.x, other.y);
  await page.mouse.down();
  await page.mouse.up();
  await expect(page.getByTestId('sk-status')).toHaveText('The shape is closed.');
  await expect(page.getByTestId('sk-freedom')).toContainText('in 2 ways');
  await page.getByTestId('sketch-save').click();
  await expect(page.getByTestId('sketch-error')).toHaveCount(0);
  await expect(page.getByTestId('sketch-dialog')).toBeHidden();
  const [r] = await results(page);
  const b = r!.bounds!;
  // Snapped to the 1 mm grid: the corner lands exactly on (40, 26); the fixed corner stays.
  expect(b.max[0] - b.min[0]).toBeCloseTo(40, 6);
  expect(b.max[1] - b.min[1]).toBeCloseTo(26, 6);
});

test('draws a rectangle, dimensions it, and extrudes it with exact size', async ({ page }) => {
  await openSketch(page, 'sketch');
  await expect(page.getByTestId('sketch-dialog')).toBeVisible();
  await page.getByTestId('sk-tool-rect').click();
  await clickMm(page, 0, 0);
  await clickMm(page, 30, 20);
  await expect(page.getByTestId('sk-status')).toHaveText('The shape is closed.');
  await openRules(page);
  await expect(page.getByTestId('sk-freedom')).toContainText('in 4 ways');
  // Fix the corner at the origin.
  await page.getByTestId('sk-tool-select').click();
  await clickMm(page, 0, 0);
  await page.getByTestId('sk-c-fixed').click();
  await expect(page.getByTestId('sk-freedom')).toContainText('in 2 ways');
  // Select the bottom edge and give it a 42.5 mm length.
  await clickMm(page, 15, 0);
  await page.getByTestId('sk-c-distance').click();
  const dim = page.locator('[data-testid^="sk-dim-"]').first();
  await expect(dim).toHaveValue('30');
  await dim.fill('42.5');
  await dim.press('Enter');
  await expect(page.getByTestId('sk-freedom')).toContainText('in 1 way.');
  // A conflicting constraint is refused with a message, not applied.
  await clickMm(page, 21.25, 0);
  await page.getByTestId('sk-c-vertical').click();
  await expect(page.getByTestId('sk-message')).toContainText('“Upright” does not go with the rules of this drawing. Nothing was changed.');
  await page.getByTestId('op-depth').fill('7.5');
  await page.getByTestId('op-depth').press('Enter');
  await page.getByTestId('sketch-save').click();
  await expect(page.getByTestId('sketch-dialog')).toBeHidden();
  const [r] = await results(page);
  expect(r!.kind).toBe('sketch');
  expect(r!.error).toBeUndefined();
  expect(r!.volume).toBeCloseTo(42.5 * 20 * 7.5, 6);
  const b = r!.bounds!;
  expect(b.max[0] - b.min[0]).toBeCloseTo(42.5, 6);
  expect(b.max[2] - b.min[2]).toBeCloseTo(7.5, 6);
  // Draft from the properties panel narrows the top.
  await page.getByTestId('sketch-draft').fill('3');
  await page.getByTestId('sketch-draft').press('Enter');
  const [d] = await results(page);
  const top = (w: number) => w - 2 * 7.5 * Math.tan((3 * Math.PI) / 180);
  const a1 = 42.5 * 20, a2 = top(42.5) * top(20);
  // Frustum of a rectangle: V = h/6 (A1 + A2 + 4·Am).
  const am = ((42.5 + top(42.5)) / 2) * ((20 + top(20)) / 2);
  expect(d!.volume).toBeCloseTo((7.5 / 6) * (a1 + a2 + 4 * am), 4);
});

test('feature history on a box: fillet, suppress, reorder with a pattern, delete, undo, save and reload', async ({ page }) => {
  await openAdd(page);
  await page.getByTestId('add-box').press('Enter');
  const [box] = await results(page);
  expect(box!.volume).toBeCloseTo(8000, 6);
  await ribbonTool(page, 'edges', 'rb-fillet');
  await expect(page.getByTestId('feature-history')).toBeVisible();
  await page.getByTestId('feat-fillet-size').fill('2');
  await page.getByTestId('feat-fillet-size').press('Enter');
  await page.getByTestId('feat-fillet-edges').selectOption('vertical');
  let [r] = await results(page);
  expect(r!.volume).toBeCloseTo(8000 - 4 * (4 - Math.PI) * 20, 5);
  await ribbonTool(page, 'copies', 'rb-row');
  [r] = await results(page);
  // Default pattern: 3 copies, one width + 5 mm apart (no overlap).
  expect(r!.volume).toBeCloseTo(3 * (8000 - 4 * (4 - Math.PI) * 20), 4);
  await page.getByTestId('feature-0-suppress').click();
  [r] = await results(page);
  expect(r!.volume).toBeCloseTo(3 * 8000, 5);
  // Reorder: the pattern first, then the (suppressed) fillet.
  await page.getByTestId('feature-1-up').click();
  await expect(page.getByTestId('feature-0')).toContainText('Linear pattern');
  // A fillet too large to fit is reported on the object, naming the feature.
  await page.getByTestId('feature-1-suppress').click();
  await page.getByTestId('feat-fillet-size').fill('15');
  await page.getByTestId('feat-fillet-size').press('Enter');
  [r] = await results(page);
  expect(r!.error).toMatch(/Feature 2: Fillet of 15 mm does not fit/);
  await page.getByTestId('undo').click();
  [r] = await results(page);
  expect(r!.error).toBeUndefined();
  // Round-trip through a saved file keeps the history.
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('save').click()]);
  const file = await readFile((await download.path())!);
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Delete');
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByTestId('open-input').setInputFiles({ name: 'features.wcad', mimeType: 'application/json', buffer: file });
  // Open confirms and then reads the file asynchronously (unsaved-work protection): wait for the
  // opened box before measuring, or the still-empty project is measured.
  await expect(page.getByTestId('tree-Box')).toBeVisible();
  [r] = await results(page);
  expect(r!.volume).toBeCloseTo(3 * (8000 - 4 * (4 - Math.PI) * 20), 4);
  await page.getByTestId('tree-Box').click();
  const features = await page.evaluate(() => {
    const w = window as unknown as { __charmStudio: { docStore: { project: { rootIds: string[]; nodes: Record<string, { features?: Array<{ kind: string; suppressed: boolean }> }> } } } };
    const p = w.__charmStudio.docStore.project;
    return p.nodes[p.rootIds[0]!]!.features!.map((f) => `${f.kind}:${f.suppressed}`);
  });
  expect(features).toEqual(['linearPattern:false', 'fillet:false']);
  await page.getByTestId('feature-1-delete').click();
  await page.getByTestId('feature-0-delete').click();
  [r] = await results(page);
  expect(r!.features).toBe(0);
  expect(r!.volume).toBeCloseTo(8000, 6);
});

test('no-support fixes: overhang edges on a bevel, a teardrop from Add, and a flat round hole made a teardrop', async ({ page }) => {
  await openAdd(page);
  await page.getByTestId('add-box').press('Enter');
  await ribbonTool(page, 'edges', 'rb-chamfer');
  await page.getByTestId('feat-chamfer-edges').selectOption('overhang');
  await expect(page.getByTestId('feat-chamfer-overhang-hint')).toContainText('print without support');
  let [r] = await results(page);
  // Resting on the plate, nothing sticks out: the chamfer changes nothing.
  expect(r!.error).toBeUndefined();
  expect(r!.volume).toBeCloseTo(8000, 6);
  // Turned 30° onto an edge, its three steep lower edges are slanted (0.5 mm): three d²/2 prisms less two mitres.
  await openCard(page, 'Rotation');
  await page.getByTestId('rot-y').fill('30');
  await page.getByTestId('rot-y').press('Enter');
  [r] = await results(page);
  expect(r!.volume).toBeCloseTo(8000 - 0.125 * 60 + (2 * 0.125) / 3, 4);
  // A teardrop from the Add panel lies along X with its point up.
  await openAdd(page);
  await page.getByTestId('add-teardrop').press('Enter');
  let all = await results(page);
  expect(all[1]!.volume).toBeCloseTo(25 * (0.75 * Math.PI + 1) * 20, 4);
  // A cylinder made a hole: standing up it needs no teardrop; lying down it gets one, the same size.
  await openAdd(page);
  await page.getByTestId('add-cylinder').press('Enter');
  await ribbonTool(page, 'combine', 'rb-hole');
  await openCard(page, 'Dimensions');
  await expect(page.getByTestId('teardrop-hole')).toBeDisabled();
  await expect(page.getByTestId('teardrop-why')).toContainText('upright');
  await openCard(page, 'Rotation');
  await page.getByTestId('rot-y').fill('90');
  await page.getByTestId('rot-y').press('Enter');
  await openCard(page, 'Dimensions');
  await page.getByTestId('teardrop-hole').click();
  all = await results(page);
  const made = await page.evaluate((id) => {
    const w = window as unknown as { __charmStudio: { docStore: { project: { nodes: Record<string, { primitive?: string; role: string; params?: Record<string, number> }> } } } };
    const n = w.__charmStudio.docStore.project.nodes[id]!;
    return { primitive: n.primitive, role: n.role, params: n.params };
  }, all[2]!.id);
  expect(made).toEqual({ primitive: 'teardrop', role: 'hole', params: { diameter: 20, length: 20, tipAngle: 45 } });
  expect(all[2]!.volume).toBeCloseTo(100 * (0.75 * Math.PI + 1) * 20, 3);
});

test('loft and revolve from the dialog; exact measurement between objects and faces', async ({ page }) => {
  // Default loft: 30 mm square at Z 0 to a 15 mm square at Z 20, ruled.
  await openSketch(page, 'loft');
  await page.getByTestId('loft-ruled').check();
  await page.getByTestId('sketch-save').click();
  // Revolve: a 2 × 30 mm rectangle 8 mm from the axis is a tube.
  await openSketch(page, 'sketch');
  await page.getByTestId('op-revolve').click();
  await page.getByTestId('sk-tool-rect').click();
  await clickMm(page, 8, 0);
  await clickMm(page, 10, 30);
  await page.getByTestId('sketch-save').click();
  const rs = await results(page);
  expect(rs.map((r) => r.kind)).toEqual(['loft', 'sketch']);
  expect(rs[0]!.volume).toBeCloseTo((20 / 3) * (900 + 225 + 450), 4);
  expect(rs[1]!.volume).toBeCloseTo(Math.PI * (100 - 64) * 30, 4);
  // Arrange them apart, then measure the gap between them with the exact kernel query.
  await page.evaluate(() => {
    const w = window as unknown as { __charmStudio: { docStore: unknown; commands: { setTransform: (s: unknown, id: string, t: unknown) => void }; useApp: { setState: (s: unknown) => void } } };
    const p = (w.__charmStudio.docStore as { project: { rootIds: string[] } }).project;
    w.__charmStudio.commands.setTransform(w.__charmStudio.docStore, p.rootIds[0]!, { position: [0, 0, 0] });
    w.__charmStudio.commands.setTransform(w.__charmStudio.docStore, p.rootIds[1]!, { position: [50, 0, 0] });
    w.__charmStudio.useApp.setState({ selection: p.rootIds });
  });
  await results(page);
  await openCard(page, 'Exact measurement');
  await page.getByTestId('measure-objects').click();
  // The loft's widest point is x = 15 at its base; the tube's outer radius 10 at x = 40.
  await expect(page.getByTestId('measure-gap')).toContainText('25 mm');
  // Face to face: the tube's top and the loft's base face opposite ways, 30 mm apart.
  await ribbonTool(page, 'measure', 'rb-measure');
  await page.evaluate(async () => {
    const w = window as unknown as { __charmStudio: { docStore: { project: { rootIds: string[] } }; actions: { measurePick: (h: unknown) => Promise<void> } } };
    const [loft, tube] = w.__charmStudio.docStore.project.rootIds;
    await w.__charmStudio.actions.measurePick({ id: tube, point: [59, 0, 30.01], normal: [0, 0, 1] });
    await w.__charmStudio.actions.measurePick({ id: loft, point: [0, 0, 0.01], normal: [0, 0, -1] });
  });
  await expect(page.getByTestId('measure-distance')).toBeVisible();
  await expect(page.getByTestId('measure-angle')).toHaveText('180°');
  await expect(page.getByTestId('measure-normal-gap')).toHaveText('30 mm');
});
