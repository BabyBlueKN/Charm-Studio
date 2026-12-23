/** Drawing a shape (W-63): nothing drawn gets lost, undo works, and an open shape says so and can be closed. */
import { expect, test, type Page } from '@playwright/test';
import { openRules, openSketch } from './ribbon';

const errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toHaveText(/^(Kernel ready|Ready)/, { timeout: 60_000 });
});
test.afterEach(() => expect(errors, 'console errors').toEqual([]));

async function px(page: Page, x: number, y: number): Promise<[number, number]> {
  return page.getByTestId('sketch-canvas').evaluate((svg: SVGSVGElement, [x, y]) => {
    const p = svg.createSVGPoint();
    p.x = x!; p.y = -y!;
    const q = p.matrixTransform(svg.getScreenCTM()!);
    return [q.x, q.y] as [number, number];
  }, [x, y]);
}
const click = async (page: Page, ...pts: Array<[number, number]>) => { for (const p of pts) await page.mouse.click(...(await px(page, ...p))); };
const lines = (page: Page) => page.locator('[data-testid="sketch-canvas"] .sk-ent');
const dialog = (page: Page) => page.getByTestId('sketch-dialog');
const status = (page: Page) => page.getByTestId('sk-status');
interface Shown { kind: string; sketch?: unknown; sections?: unknown; profile?: unknown; path?: unknown; operation?: unknown }
const nodes = (page: Page) => page.evaluate(() => Object.values(window.__charmStudio!.docStore!.project.nodes) as unknown as Shown[]);
const HOUSE: Array<[number, number]> = [[0, 0], [30, 0], [30, 20], [15, 30], [0, 20]];

test('a house: Escape and a click beside the window keep it, undo steps back, and it can be closed with a button', async ({ page }) => {
  await openSketch(page, 'sketch');
  await expect(status(page)).toHaveText('Nothing drawn yet.');
  // What an engineer needs is not in view.
  await expect(page.getByTestId('sk-c-equal')).toBeHidden();
  await click(page, ...HOUSE);
  await expect(lines(page)).toHaveCount(4);
  await expect(status(page)).toHaveText('Not closed yet.');

  // Undo takes off the last corner, and drawing goes on from the one before.
  await page.keyboard.press('Control+z');
  await expect(lines(page)).toHaveCount(3);
  await page.keyboard.press('Control+y');
  await expect(lines(page)).toHaveCount(4);
  await page.getByTestId('sketch-undo').click();
  await expect(lines(page)).toHaveCount(3);
  await click(page, [10, 28]);
  await expect(lines(page)).toHaveCount(4);
  await expect(page.getByTestId('sketch-redo')).toBeDisabled();
  await page.getByTestId('sketch-undo').click();
  await click(page, [0, 20]);
  await expect(lines(page)).toHaveCount(4);

  // More Escapes than needed, and a click beside the window.
  for (let i = 0; i < 4; i++) await page.keyboard.press('Escape');
  await page.mouse.click(4, 450);
  await expect(dialog(page)).toBeVisible();
  await expect(lines(page)).toHaveCount(4);

  // It says what is missing, marks both ends, and closes it.
  await page.getByTestId('sketch-save').click();
  await expect(page.getByTestId('sketch-error')).toHaveText('The shape is not closed yet.');
  await expect(page.locator('.sk-pt.loose')).toHaveCount(2);
  await page.getByTestId('sk-tool-line').click();
  await page.getByTestId('sketch-undo').click();
  await expect(lines(page)).toHaveCount(3);
  await page.getByTestId('sketch-redo').click();
  await page.getByTestId('sk-close').click();
  await expect(status(page)).toHaveText('The shape is closed.');
  await expect(page.getByTestId('sk-close')).toHaveCount(0);
  await expect(page.getByTestId('sketch-error')).toHaveCount(0);
  // The keys still work on the drawing after the button is gone.
  await page.keyboard.press('Control+z');
  await expect(status(page)).toHaveText('Not closed yet.');
  await page.keyboard.press('Control+Shift+z');
  await expect(status(page)).toHaveText('The shape is closed.');

  await page.getByTestId('sketch-save').click();
  await expect(dialog(page)).toHaveCount(0);
  expect((await nodes(page)).map((n) => n.kind)).toEqual(['sketch']);
  // In the design the whole drawing is one step.
  await page.getByTestId('undo').click();
  expect(await nodes(page)).toEqual([]);
});

test('leaving asks when something was drawn, and not when nothing was', async ({ page }) => {
  await openSketch(page, 'sketch');
  await page.getByTestId('sketch-close').click();
  await expect(dialog(page)).toHaveCount(0);

  await page.getByTestId('sketch-sketch').click();
  await page.getByTestId('sk-tool-rect').click();
  await click(page, [0, 0], [30, 20]);
  // A box begun and not wanted: undo lets go of its corner only.
  await click(page, [40, 0]);
  await page.keyboard.press('Control+z');
  await expect(lines(page)).toHaveCount(4);
  await click(page, [45, 5]);
  await expect(lines(page)).toHaveCount(4);
  await page.keyboard.press('Escape');

  await page.getByTestId('sketch-close').click();
  await expect(page.getByTestId('sketch-ask')).toHaveText('Leave without your drawing?');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('sketch-ask')).toHaveCount(0);
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByTestId('sketch-keep').click();
  await expect(lines(page)).toHaveCount(4);
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByTestId('sketch-throw').click();
  await expect(dialog(page)).toHaveCount(0);
  expect(await nodes(page)).toEqual([]);
});

test('drawings made before open as they were and save unchanged; a click on a point does not move it', async ({ page }) => {
  // One of each kind, with sizes, rules, a curve and points off the grid.
  const ids = await page.evaluate(() => {
    const { commands, docStore } = window.__charmStudio as unknown as { docStore: unknown; commands: Record<string, (...a: unknown[]) => string> };
    const transform = { position: [0, 0, 0], quaternion: [0, 0, 0, 1], scale: [1, 1, 1] };
    const half = { points: [{ id: 'p1', x: 0.37, y: 0.21 }, { id: 'p2', x: 10.37, y: 0.21 }, { id: 'p3', x: -9.63, y: 0.21 }], entities: [{ id: 'a1', kind: 'arc', c: 'p1', a: 'p2', b: 'p3' }, { id: 'l1', kind: 'line', a: 'p3', b: 'p2' }], constraints: [{ id: 'k1', kind: 'horizontal', line: 'l1' }, { id: 'k2', kind: 'radius', entity: 'a1', value: 10 }] };
    const ring = (r: number) => ({ points: [{ id: 'p1', x: 0, y: 0 }], entities: [{ id: 'c1', kind: 'circle', c: 'p1', r }], constraints: [] });
    const path = { points: [{ id: 'p1', x: 0, y: 0 }, { id: 'p2', x: 0, y: 25.5 }], entities: [{ id: 'l1', kind: 'line', a: 'p1', b: 'p2' }], constraints: [] };
    return [
      commands.addSketchNode!(docStore, { sketch: half, operation: { kind: 'extrude', depthMm: 6, draftDeg: 2, symmetric: true }, transform }),
      commands.addLoft!(docStore, { sections: [{ zMm: 0, sketch: ring(12) }, { zMm: 9, sketch: ring(7) }, { zMm: 15, sketch: ring(3) }], ruled: true, transform }),
      commands.addSweep!(docStore, { profile: ring(2), path, transform }),
    ];
  });
  const before = await nodes(page);
  for (const [i, kind] of (['sketch', 'loft', 'sweep'] as const).entries()) {
    const open = () => page.evaluate(([kind, id]) => (window.__charmStudio!.useApp as unknown as { setState: (s: unknown) => void }).setState({ sketchDialog: { kind, id } }), [kind, ids[i]!]);
    await open();
    await expect(dialog(page)).toBeVisible();
    // Nothing was changed, so nothing is asked.
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);
    await open();
    if (kind === 'sketch') {
      // Its typed size is in view, because someone used it.
      await expect(page.getByTestId('sk-dim-k2')).toBeVisible();
      await page.getByTestId('sk-tool-select').click();
      const [x, y] = await px(page, 10.37, 0.21);
      await page.mouse.click(x + 2, y - 2);
      await expect(page.getByTestId('sketch-undo')).toBeDisabled();
    }
    await page.getByTestId('sketch-save').click();
    await expect(dialog(page)).toHaveCount(0);
  }
  expect(await nodes(page)).toEqual(before);
});

test('Blend shapes: undo goes back to the outline where the change was made', async ({ page }) => {
  await openSketch(page, 'loft');
  await page.getByTestId('loft-tab-1').click();
  await openRules(page);
  await page.getByTestId('sk-tool-circle').click();
  await click(page, [0, 0], [3, 0]);
  await expect(lines(page)).toHaveCount(5);
  await page.getByTestId('loft-tab-0').click();
  await expect(lines(page)).toHaveCount(4);
  await page.getByTestId('sketch-undo').click();
  await expect(page.getByTestId('loft-tab-1')).toHaveAttribute('aria-selected', 'true');
  await expect(lines(page)).toHaveCount(4);
  await page.getByTestId('loft-add').click();
  await expect(page.getByTestId('loft-tab-2')).toHaveAttribute('aria-selected', 'true');
  await page.getByTestId('sketch-undo').click();
  await expect(page.getByTestId('loft-tab-2')).toHaveCount(0);
});

test('from the 3D Editor a drawing becomes a cookie cutter in the open design', async ({ page }) => {
  await openSketch(page, 'sketch');
  await page.getByTestId('sk-tool-circle').click();
  await click(page, [20, 10], [30, 10]);
  await page.getByTestId('sketch-to-cookie').click();
  await expect(page.getByTestId('studio-drawn')).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('studio-create').click();
  await expect(page.getByTestId('studio-create')).toHaveCount(0);
  expect((await nodes(page)).map((n) => n.kind).sort()).toEqual(['cutter', 'stamp']);
  await expect(page.getByTestId('sketch-start')).toHaveCount(0);
  await expect(page.getByTestId('tab-editor')).toHaveAttribute('aria-selected', 'true');
});

test.describe('first time, in the Cookie Cutter', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('draw a cookie: from the start page to a cutter and stamp, with the way back to the drawing', async ({ page }) => {
    await page.getByTestId('welcome-draw').click();
    await expect(dialog(page)).toContainText('Its line is where the cutter cuts');
    await expect(page.getByTestId('op-extrude')).toHaveCount(0);
    // Two shapes are not one cookie, and it is said where it can be put right.
    await page.getByTestId('sk-tool-rect').click();
    await click(page, [-10, 0], [0, 10], [40, 0], [50, 10]);
    await page.getByTestId('sketch-save').click();
    await expect(page.getByTestId('sketch-error')).toContainText('There are 2 separate shapes');
    await page.getByTestId('sketch-clear').click();
    await expect(status(page)).toHaveText('Nothing drawn yet.');

    await page.getByTestId('sk-tool-line').click();
    await click(page, ...HOUSE);
    await page.getByTestId('sk-close').click();
    await page.getByTestId('sketch-save').click();
    await expect(dialog(page)).toHaveCount(0);

    // The page of the ready shapes, with the drawing chosen, its size, and what it cannot do later.
    const create = page.getByTestId('studio-create');
    await expect(page.getByTestId('studio-drawn')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('drawn-kept')).toContainText('you cannot go back to this drawing');
    await expect(create).toHaveText('Make my cookie cutter');
    await expect(page.getByTestId('studio-size')).toHaveValue('30');
    await expect(page.getByTestId('drawn-notes').locator('.plain-note')).toHaveCount(0);

    // Back to the drawing, as it was, and forward again; leaving the page does not lose it either.
    await page.getByTestId('drawn-change').click();
    await expect(lines(page)).toHaveCount(5);
    await page.getByTestId('sketch-close').click();
    await expect(dialog(page)).toHaveCount(0);
    await page.getByTestId('welcome-draw').click();
    await expect(lines(page)).toHaveCount(5);
    await page.getByTestId('sketch-save').click();

    await page.getByTestId('studio-size-medium').click();
    await expect(create).toHaveText('Make my cookie cutter');
    await create.click();
    await expect(create).toHaveCount(0);
    expect((await nodes(page)).map((n) => n.kind).sort()).toEqual(['cutter', 'stamp']);
    const size = () => page.evaluate(() => {
      const w = window.__charmStudio!, p = w.docStore!.project as unknown as { nodes: Record<string, { kind: string }> };
      const results = (w.useApp as unknown as { getState: () => { results: Map<string, { bounds?: { min: number[]; max: number[] } }> } }).getState().results;
      const id = Object.keys(p.nodes).find((k) => p.nodes[k]!.kind === 'stamp')!, b = results.get(id)?.bounds;
      return b ? Math.max(b.max[0]! - b.min[0]!, b.max[1]! - b.min[1]!) : 0;
    });
    await expect.poll(size, { timeout: 60_000 }).toBeCloseTo(65, 1);

    // The next drawing starts empty.
    await page.getByTestId('new-menu').click();
    await page.getByTestId('create-draw').click();
    await expect(status(page)).toHaveText('Nothing drawn yet.');
  });

  test('a shape that is too narrow says so, and is not made', async ({ page }) => {
    await page.getByTestId('welcome-draw').click();
    await page.getByTestId('sk-tool-rect').click();
    await click(page, [-10, 0], [50, 5]);
    await page.getByTestId('sketch-save').click();
    await expect(page.getByTestId('drawn-notes')).toContainText('too narrow for a cookie');
    await page.getByTestId('studio-create').click({ force: true });
    await page.waitForTimeout(500);
    expect(await nodes(page)).toEqual([]);
    await expect(page.getByTestId('drawn-change')).toBeVisible();
  });
});
