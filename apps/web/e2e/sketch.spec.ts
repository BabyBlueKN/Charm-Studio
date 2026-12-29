/** Drawing a shape (W-63): nothing drawn gets lost, undo works, and an open shape says so and can be closed. The page itself is in `draw-page.spec.ts`. */
import { expect, test, type Page } from '@playwright/test';
import { openRules, openSketch } from './ribbon';
import { toEdit } from './places';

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

test('a house: Escape and a click beside the page keep it, undo steps back, and it can be closed with a button', async ({ page }) => {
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
  await page.getByTestId('undo').click();
  await expect(lines(page)).toHaveCount(3);
  await click(page, [10, 28]);
  await expect(lines(page)).toHaveCount(4);
  await expect(page.getByTestId('redo')).toBeDisabled();
  await page.getByTestId('undo').click();
  await click(page, [0, 20]);
  await expect(lines(page)).toHaveCount(4);

  // More Escapes than needed, and a click beside the page.
  for (let i = 0; i < 4; i++) await page.keyboard.press('Escape');
  await page.mouse.click(900, 885);
  await expect(dialog(page)).toBeVisible();
  await expect(lines(page)).toHaveCount(4);

  // It says what is missing, marks both ends, and closes it.
  await page.getByTestId('sketch-save').click();
  await expect(page.getByTestId('sketch-error')).toHaveText('The shape is not closed yet.');
  await expect(page.locator('.sk-pt.loose')).toHaveCount(2);
  await page.getByTestId('sk-tool-line').click();
  await page.getByTestId('undo').click();
  await expect(lines(page)).toHaveCount(3);
  await page.getByTestId('redo').click();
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

test('Blend shapes and Follow a path ask before they are left with something drawn, and not without', async ({ page }) => {
  await openSketch(page, 'sweep');
  await page.getByTestId('sketch-close').click();
  await expect(dialog(page)).toHaveCount(0);

  await page.getByTestId('sketch-sweep').click();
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
      await expect(page.getByTestId('undo')).toBeDisabled();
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

/** Ends of a line on the drawing, mm. */
const line = (page: Page, id: string) => page.locator(`[data-testid="sketch-canvas"] .sk-ent[data-id="${id}"]`).evaluate((l) => ['x1', 'y1', 'x2', 'y2'].map((k, i) => Number(l.getAttribute(k)) * (i % 2 ? -1 : 1) + 0));
const close = (...v: number[]) => v.map((x) => expect.closeTo(x, 5));

test('sizes on the drawing: 30 to 45 with one click and one number, undo, and a clash with the way out', async ({ page }) => {
  await openSketch(page, 'sketch');
  await page.getByTestId('sk-tool-rect').click();
  await click(page, [0, 0], [30, 20]);
  const field = page.getByTestId('sk-size-field');
  await expect(field).toHaveCount(0);

  // One click on the line, with the box tool still on, and one number.
  await click(page, [12, 0]);
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('30');
  await page.keyboard.type('45');
  await page.keyboard.press('Enter');
  await expect.poll(() => line(page, 'l1')).toEqual(close(0, 0, 45, 0));
  expect(await line(page, 'l4')).toEqual(close(0, 20, 0, 0));
  // One step back and forward, without leaving the keyboard.
  await page.keyboard.press('Control+z');
  await expect.poll(() => line(page, 'l1')).toEqual(close(0, 0, 30, 0));
  await page.keyboard.press('Control+y');
  await expect.poll(() => line(page, 'l1')).toEqual(close(0, 0, 45, 0));
  await page.keyboard.press('Escape');
  await expect(field).toHaveCount(0);
  await expect(page.getByTestId('sk-size-l1')).toHaveAttribute('data-typed', 'true');
  await expect(page.getByTestId('sk-size-l1')).toHaveText('45 mm');

  // The other side cannot be 60 as well: nothing changes, and one button puts it right in one step.
  await click(page, [12, 20]);
  await page.keyboard.type('60');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('sk-message')).toContainText('60 mm does not go with the 45 mm you typed. Nothing was changed.');
  expect(await line(page, 'l3')).toEqual(close(45, 20, 0, 20));
  await expect(page.getByTestId('sk-let-go')).toHaveText('Let go of 45 mm');
  await page.getByTestId('sk-let-go').click();
  await expect.poll(() => line(page, 'l3')).toEqual(close(60, 20, 0, 20));
  await expect(page.getByTestId('sk-message')).toHaveCount(0);
  await expect(page.getByTestId('sk-size-l1')).not.toHaveAttribute('data-typed', 'true');
  await page.keyboard.press('Control+z');
  await expect.poll(() => line(page, 'l3')).toEqual(close(45, 20, 0, 20));

  // Not a size: said, and nothing changes. A click beside the field takes a number over.
  await click(page, [12, 20]);
  await page.keyboard.type('0');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('sk-message')).toHaveText('A size has to be more than 0.');
  await click(page, [45, 10]);
  await expect(field).toHaveValue('20');
  await page.keyboard.type('26');
  await click(page, [20, 10]);
  await expect.poll(() => line(page, 'l2')).toEqual(close(45, 0, 45, 26));
  await expect(field).toHaveCount(0);
  await expect(lines(page)).toHaveCount(4);

  await page.getByTestId('sketch-save').click();
  const [n] = await nodes(page);
  expect((n!.sketch as { constraints: Array<{ kind: string; value?: number }> }).constraints.filter((c) => c.kind === 'distance').map((c) => c.value)).toEqual([45, 26]);
});

test('sizes by keyboard: Tab to the sizes, the arrow keys to another line, Enter and a number; a circle is typed across', async ({ page }) => {
  await openSketch(page, 'sketch');
  await page.getByTestId('sk-tool-rect').click();
  await click(page, [0, 0], [30, 20]);
  await page.getByTestId('sk-tool-circle').click();
  await click(page, [15, 10], [20, 10]);
  await page.getByTestId('sketch-canvas').focus();
  await page.keyboard.press('Tab');
  await expect(page.getByTestId('sk-size-l1')).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByTestId('sk-size-c1')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('sk-size-field')).toBeFocused();
  await page.keyboard.type('12');
  await page.keyboard.press('Enter');
  const circle = page.locator('.sk-ent[data-id="c1"]');
  await expect.poll(async () => Number(await circle.getAttribute('r'))).toBeCloseTo(6, 6);
  // The line stays chosen: digits open its size again.
  await page.keyboard.type('8');
  await page.keyboard.press('Enter');
  await expect.poll(async () => Number(await circle.getAttribute('r'))).toBeCloseTo(4, 6);
  // Delete takes the chosen one away.
  await page.keyboard.press('Delete');
  await expect(lines(page)).toHaveCount(4);
});

test('typing while drawing: the length goes in the direction of the pointer, and Enter puts the corner down', async ({ page }) => {
  await openSketch(page, 'sketch');
  const field = page.getByTestId('sk-size-field');
  await click(page, [0, 0]);
  await page.mouse.move(...(await px(page, 20, 0)));
  await expect(field).toHaveValue('20');
  await page.keyboard.type('32.5');
  await expect(field).toHaveValue('32.5');
  // The pointer still leads the direction.
  await page.mouse.move(...(await px(page, 22, 0)));
  await page.keyboard.press('Enter');
  await expect.poll(() => line(page, 'l1')).toEqual(close(0, 0, 32.5, 0));
  await expect(page.getByTestId('sk-size-l1')).toHaveText('32.5 mm');
  await page.mouse.move(...(await px(page, 32.5, 12)));
  await page.keyboard.type('18');
  // Escape lets go of the number first, not of the line.
  await page.keyboard.press('Escape');
  await expect(field).toHaveValue('12');
  await page.keyboard.type('18');
  await page.keyboard.press('Enter');
  await expect.poll(() => line(page, 'l2')).toEqual(close(32.5, 0, 32.5, 18));
  await page.keyboard.press('Control+z');
  await expect(lines(page)).toHaveCount(1);
  await page.keyboard.press('Control+y');
  await click(page, [0, 0]);
  await expect(status(page)).toHaveText('The shape is closed.');
  // The closed shape ends the Line tool: a click in the middle of a line opens its size. Undo goes on drawing.
  await click(page, [16.25, 0]);
  await expect(field).toHaveValue('32.5');
  await page.keyboard.press('Control+z');
  await expect(lines(page)).toHaveCount(2);
  await expect(page.getByTestId('sk-tool-line')).toHaveAttribute('aria-pressed', 'true');
  await click(page, [0, 18]);
  await expect(lines(page)).toHaveCount(3);
});

test('Wide and High: evenly with typed sizes, one side only, the chosen shape only, and in one step each', async ({ page }) => {
  await openSketch(page, 'sketch');
  await expect(page.getByTestId('sk-wide')).toHaveCount(0);
  await page.getByTestId('sk-tool-rect').click();
  await click(page, [0, 0], [30, 20]);
  const wide = page.getByTestId('sk-wide'), high = page.getByTestId('sk-high');
  await expect(wide).toHaveValue('30');
  await click(page, [12, 0]);
  await page.keyboard.type('30');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('sk-size-l1')).toHaveText('30 mm');
  await wide.fill('45');
  await wide.press('Enter');
  await expect(high).toHaveValue('30');
  await expect(page.getByTestId('sk-size-l1')).toHaveText('45 mm');
  await page.getByTestId('undo').click();
  await expect(high).toHaveValue('20');
  await expect(page.getByTestId('sk-size-l1')).toHaveText('30 mm');
  await page.getByTestId('sk-even').uncheck();
  await high.fill('10');
  await high.press('Enter');
  await expect.poll(() => line(page, 'l2')).toEqual(close(30, 0, 30, 10));

  // A second shape: only the chosen one changes, and a circle always stays round.
  await page.getByTestId('sk-tool-circle').click();
  await click(page, [45, 10], [50, 10]);
  await expect(wide).toHaveValue('50');
  await expect(page.getByTestId('sk-shape-size')).toContainText('The whole drawing');
  await click(page, [40, 10]);
  await expect(page.getByTestId('sk-shape-size')).toContainText('The chosen shape');
  await expect(page.getByTestId('sk-even')).toBeDisabled();
  await wide.fill('6');
  await wide.press('Enter');
  await expect(high).toHaveValue('6');
  expect(await line(page, 'l1')).toEqual(close(0, 0, 30, 0));
});

test('from the 3D Editor a drawing becomes a cookie cutter in an open cookie design', async ({ page }) => {
  // Without a stamp a drawing there becomes a 3D model only.
  await openSketch(page, 'sketch');
  await page.getByTestId('sk-tool-circle').click();
  await click(page, [20, 10], [30, 10]);
  await expect(page.getByTestId('sketch-save')).toBeEnabled();
  await expect(page.getByTestId('sketch-to-cookie')).toHaveCount(0);
  await page.getByTestId('sketch-clear').click();
  await page.keyboard.press('Escape');
  await toEdit(page);
  await page.evaluate(() => {
    const w = window.__charmStudio as unknown as { docStore: unknown; commands: { addCookieSet: (...a: unknown[]) => unknown } };
    const r = (x: number, y: number) => ({ outer: [[-x, -y], [x, -y], [x, y], [-x, y]], holes: [] });
    w.commands.addCookieSet(w.docStore, { name: 'Bar', cutter: true, handle: false, artwork: { detail: [r(12, 1.5)], silhouette: [r(20, 20)], source: null } });
  });
  await openSketch(page, 'sketch');
  await page.getByTestId('sk-tool-circle').click();
  await click(page, [20, 10], [30, 10]);
  await page.getByTestId('sketch-to-cookie').click();
  await expect(page.getByTestId('studio-drawn')).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('studio-create').click();
  await expect(page.getByTestId('studio-create')).toHaveCount(0);
  expect((await nodes(page)).map((n) => n.kind).sort()).toEqual(['cutter', 'cutter', 'stamp', 'stamp']);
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
    // Its size comes later: nothing asks for one here, but a line can be given one.
    await expect(page.getByTestId('sk-wide')).toHaveCount(0);
    await expect(page.getByTestId('sk-size-field')).toHaveCount(0);
    await page.getByTestId('sketch-save').click();
    await expect(dialog(page)).toHaveCount(0);

    // The page of the ready shapes, with the drawing chosen and its size.
    const create = page.getByTestId('studio-create');
    await expect(page.getByTestId('studio-drawn')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByText('you cannot go back to this drawing')).toHaveCount(0);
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
