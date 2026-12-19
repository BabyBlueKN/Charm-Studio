/**
 * Workspace redesign: the 2D artwork view, the shared piece selection and face-aware drops. Every
 * check follows a user action through to the document and, where it matters, to the exact B-rep.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
const openAdd = async (p: import('@playwright/test').Page) => { if (!(await p.getByTestId('add-panel').isVisible())) await p.getByTestId('add-panel-open').click(); };

const errors: string[] = [];
const ART_SHAPE = 'application/x-charm-studio-artshape';
const ART_TEXT = 'application/x-charm-studio-arttext';
const fixture = (n: string) => fileURLToPath(new URL(`../../../fixtures/artwork/${n}`, import.meta.url));
/** studioDefaults.addPieceShapeMm: the longest side of a shape added to a design. */
const ADDED_SHAPE_MM = 8;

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

/** The parts of the app's test hook (`window.__charmStudio`) these tests use. */
interface Ent { id: string; name?: string; kind?: string; treatmentId: string; path?: { points: { at: [number, number] }[] }; outer?: { segments: { start: [number, number] }[] }; holes?: unknown[] }
interface Bounds { min: number[]; max: number[] }
interface StampLike { settings: { mirror: boolean; backingMm: number }; transform: { position: number[]; rotation: number[] }; artwork: { design?: { entities: Ent[]; treatments: { id: string; heightMm: number }[] } } }
interface Hook {
  commands: { addCookieSet: (store: unknown, opts: unknown) => { stampId: string } };
  docStore: { project: { nodes: Record<string, StampLike> } };
  kernel: { whenIdle: () => Promise<unknown> };
  actions: { fitAll: () => void; fitSelection: () => void; setSelection: (ids: string[]) => void };
  useApp: { getState: () => { resultsProject: unknown; results: Map<string, { bounds?: Bounds | null; error?: string }> } };
  viewport: { pick: (ev: { clientX: number; clientY: number }, includeHoles: boolean) => { id: string; point: number[]; normal: number[] } | null };
}

interface Piece { id: string; name?: string; min: [number, number]; max: [number, number]; cx: number; cy: number; w: number; h: number; heightMm: number; holes: number }
interface Snapshot { stampId: string; mirror: boolean; backingMm: number; position: number[]; rotation: number[]; pieces: Piece[]; size: number[] | null; error?: string }

/** An asymmetric test set: a ring (0), a rectangle (1), a bar (2) and a dot (3) inside a round cookie. */
async function addSet(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const cs = (window as unknown as { __charmStudio: Hook }).__charmStudio;
    const circle = (cx: number, cy: number, r: number, n = 48, cw = false) => Array.from({ length: n }, (_, i) => {
      const a = ((cw ? -1 : 1) * 2 * Math.PI * i) / n;
      return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    });
    const rect = (x0: number, y0: number, x1: number, y1: number) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    const detail = [
      { outer: circle(-12, 10, 7), holes: [circle(-12, 10, 4, 48, true)] },
      { outer: rect(4, 4, 16, 14), holes: [] },
      { outer: rect(-18, -16, 18, -13), holes: [] },
      { outer: circle(10, -4, 3), holes: [] },
    ];
    const ids = cs.commands.addCookieSet(cs.docStore, { name: 'Probe', mode: 'deboss', cutter: true, handle: true, artwork: { detail, silhouette: [{ outer: circle(0, 0, 30, 96), holes: [] }], source: null } });
    await cs.kernel.whenIdle();
    cs.actions.fitAll();
    return ids.stampId;
  });
}

/** The stamp's design and exact size, once the kernel has evaluated the current document. */
async function snap(page: Page, stampId: string): Promise<Snapshot> {
  return page.evaluate(async (id) => {
    const cs = (window as unknown as { __charmStudio: Hook }).__charmStudio;
    for (let k = 0; k < 600; k++) {
      await cs.kernel.whenIdle();
      const st = cs.useApp.getState();
      if (st.resultsProject === cs.docStore.project && st.results.has(id)) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    const n = cs.docStore.project.nodes[id]!;
    const r = cs.useApp.getState().results.get(id);
    const d = n.artwork.design;
    const pieces = (d?.entities ?? []).map((e) => {
      const pts: [number, number][] = e.kind === 'stroke' ? e.path!.points.map((q) => q.at) : e.outer!.segments.map((q) => q.start);
      const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
      const min: [number, number] = [Math.min(...xs), Math.min(...ys)], max: [number, number] = [Math.max(...xs), Math.max(...ys)];
      return { id: e.id, name: e.name, min, max, cx: (min[0] + max[0]) / 2, cy: (min[1] + max[1]) / 2, w: max[0] - min[0], h: max[1] - min[1], heightMm: d!.treatments.find((t) => t.id === e.treatmentId)!.heightMm, holes: e.holes?.length ?? 0 };
    });
    return {
      stampId: id, mirror: n.settings.mirror, backingMm: n.settings.backingMm, position: n.transform.position, rotation: n.transform.rotation, pieces,
      size: r?.bounds ? [r.bounds.max[0] - r.bounds.min[0], r.bounds.max[1] - r.bounds.min[1], r.bounds.max[2] - r.bounds.min[2]] : null, error: r?.error,
    };
  }, stampId);
}

/** The 2D view's pan and zoom: centre (mm) and pixels per millimetre. */
async function view2d(page: Page): Promise<{ cx: number; cy: number; s: number; left: number; top: number; width: number; height: number }> {
  const canvas = page.getByTestId('artwork-canvas');
  await expect(canvas).toHaveAttribute('data-view', /\d/);
  const [cx, cy, s] = (await canvas.getAttribute('data-view'))!.split(' ').map(Number) as [number, number, number];
  const box = (await canvas.boundingBox())!;
  return { cx, cy, s, left: box.x, top: box.y, width: box.width, height: box.height };
}
const toPx = (v: Awaited<ReturnType<typeof view2d>>, x: number, y: number): [number, number] => [v.left + v.width / 2 + (x - v.cx) * v.s, v.top + v.height / 2 - (y - v.cy) * v.s];

/** Type into a number field as a user does: focus it first (it then shows the exact stored value). */
async function setField(page: Page, testId: string, value: string): Promise<void> {
  const f = page.getByTestId(testId);
  await f.click();
  await f.fill(value);
  await f.press('Enter');
}

async function openPieces(page: Page): Promise<string> {
  const stampId = await addSet(page);
  await page.getByTestId('view-split').click();
  await page.getByTestId('artwork-make-pieces').click();
  await expect(page.getByTestId('artwork-piece-3')).toBeVisible();
  return stampId;
}

/**
 * A set with a thin ring (1 mm wide, radius 5 to 6 around (-12, 10)), thin enough to become a
 * line, and a dot, in the split view with editable pieces.
 */
async function thinRingSet(page: Page): Promise<string> {
  const stampId = await page.evaluate(async () => {
    const cs = (window as unknown as { __charmStudio: Hook }).__charmStudio;
    const circle = (cx: number, cy: number, r: number, n = 72, cw = false) => Array.from({ length: n }, (_, i) => {
      const a = ((cw ? -1 : 1) * 2 * Math.PI * i) / n;
      return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    });
    const detail = [{ outer: circle(-12, 10, 6), holes: [circle(-12, 10, 5, 72, true)] }, { outer: circle(10, -4, 3, 48), holes: [] }];
    const ids = cs.commands.addCookieSet(cs.docStore, { name: 'Probe', mode: 'deboss', cutter: true, handle: true, artwork: { detail, silhouette: [{ outer: circle(0, 0, 30, 96), holes: [] }], source: null } });
    await cs.kernel.whenIdle();
    cs.actions.fitAll();
    return ids.stampId;
  });
  await page.getByTestId('view-split').click();
  await page.getByTestId('artwork-make-pieces').click();
  await expect(page.getByTestId('artwork-piece-1')).toBeVisible();
  return stampId;
}

/** Deliver a drop: a palette shape (default), palette text (`mime` ART_TEXT) or a file (`file` = its name, `shape` = its text). */
async function drop(page: Page, target: string, shape: string, x: number, y: number, o: { mime?: string; file?: string } = {}): Promise<void> {
  const dataTransfer = await page.evaluateHandle(([mime, s, file]) => {
    const d = new DataTransfer();
    if (file) d.items.add(new File([s!], file, { type: 'image/svg+xml' }));
    else d.setData(mime!, s!);
    return d;
  }, [o.mime ?? ART_SHAPE, shape, o.file ?? '']);
  await page.dispatchEvent(`[data-testid="${target}"]`, 'drop', { dataTransfer, clientX: x, clientY: y, bubbles: true });
}

test('2D view: select, drag, type exact values, change one height, undo', async ({ page }) => {
  const stampId = await openPieces(page);
  const before = await snap(page, stampId);
  expect(before.pieces.map((p) => [p.cx, p.cy, p.w, p.h].map((v) => Math.round(v * 1000) / 1000))).toEqual([[-12, 10, 14, 14], [10, 9, 12, 10], [0, -14.5, 36, 3], [10, -4, 6, 6]]);
  expect(before.size![2]).toBeCloseTo(before.backingMm + 3, 2);

  // Click the rectangle: the same selection shows in the 2D view, the properties and the status bar.
  const v = await view2d(page);
  await page.mouse.click(...toPx(v, 10, 9));
  await expect(page.getByTestId('artwork-size')).toHaveText('12 × 10 mm');
  await expect(page.getByTestId('piece-x')).toHaveValue('10');
  await expect(page.getByTestId('piece-y')).toHaveValue('9');
  await expect(page.getByTestId('piece-size')).toContainText('1 piece: 12 × 10 mm');

  // Drag it with Alt (no snapping): the piece moves by exactly the dragged distance.
  const from = toPx(v, 10, 9), dxPx = -47, dyPx = 31;
  await page.keyboard.down('Alt');
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(from[0] + dxPx / 2, from[1] + dyPx / 2, { steps: 4 });
  await page.mouse.move(from[0] + dxPx, from[1] + dyPx, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.up('Alt');
  const moved = await snap(page, stampId);
  expect(moved.pieces[1]!.cx).toBeCloseTo(10 + dxPx / v.s, 4); // the scale is read from the screen, in rounded pixels
  expect(moved.pieces[1]!.cy).toBeCloseTo(9 - dyPx / v.s, 4);
  expect(moved.pieces[1]!.w).toBeCloseTo(12, 9);
  // Nothing else moved, and the stamp still builds.
  expect(moved.pieces[0]).toEqual(before.pieces[0]);
  expect(moved.error).toBeUndefined();

  // Type an exact position and width (0.01 mm values); the height follows the proportions.
  await setField(page, 'piece-x', '3.25');
  await setField(page, 'piece-y', '7.01');
  await setField(page, 'piece-w', '6.5');
  const typed = await snap(page, stampId);
  expect(typed.pieces[1]!.cx).toBeCloseTo(3.25, 9);
  expect(typed.pieces[1]!.cy).toBeCloseTo(7.01, 9);
  expect(typed.pieces[1]!.w).toBeCloseTo(6.5, 9);
  expect(typed.pieces[1]!.h).toBeCloseTo((6.5 * 10) / 12, 9);

  // One piece 5 mm high: only it changes, and the exact solid is backing + 5 mm tall.
  await setField(page, 'piece-height', '5');
  const tall = await snap(page, stampId);
  expect(tall.pieces.map((p) => p.heightMm)).toEqual([3, 5, 3, 3]);
  expect(tall.error).toBeUndefined();
  expect(tall.size![2]).toBeCloseTo(tall.backingMm + 5, 2);

  // Undo and redo run through the same history as every other edit.
  await page.getByTestId('undo').click();
  const undone = await snap(page, stampId);
  expect(undone.pieces.map((p) => p.heightMm)).toEqual([3, 3, 3, 3]);
  expect(undone.size![2]).toBeCloseTo(undone.backingMm + 3, 2);
  await page.getByTestId('redo').click();
  expect((await snap(page, stampId)).pieces[1]!.heightMm).toBe(5);
});

test('2D view: a dragged piece snaps exactly to edges, equal gaps and the outline margin, not with Alt, and the menu turns kinds off', async ({ page }) => {
  const stampId = await openPieces(page);
  // Put the rectangle off the grid, so landing on its edges cannot be the grid's doing:
  // x 4.37 to 16.37, y 4.21 to 14.21.
  const v = await view2d(page);
  await page.mouse.click(...toPx(v, 10, 9));
  await setField(page, 'piece-x', '10.37');
  await setField(page, 'piece-y', '9.21');
  const base = (await snap(page, stampId)).pieces;
  expect(base[1]!.min[0]).toBeCloseTo(4.37, 9);

  /** Drag the dot (6 mm wide, centre (10, -4)) so the pointer puts its centre at (x, y), check, undo. */
  const dragDot = async (x: number, y: number, during?: () => Promise<void>) => {
    const from = toPx(v, 10, -4), to = toPx(v, x, y);
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 3 });
    await page.mouse.move(...to, { steps: 3 });
    await during?.();
    await page.mouse.up();
    const after = (await snap(page, stampId)).pieces;
    expect([after[0], after[1], after[2]]).toEqual([base[0], base[1], base[2]]);
    await page.getByTestId('undo').click();
    expect((await snap(page, stampId)).pieces).toEqual(base);
    return after[3]!;
  };
  // Pointer targets are 3 px (half the snap radius) off the place to land on.
  const off = 3 / v.s;

  // Left edge to the rectangle's left edge, centre to the grid on y.
  const edge = await dragDot(7.37 + off, -7, () => expect(page.getByTestId('snap-guide-x')).toBeAttached());
  expect(Math.abs(edge.min[0] - 4.37)).toBeLessThan(1e-6);
  expect(Math.abs(edge.cy - -7)).toBeLessThan(1e-6);
  await expect(page.getByTestId('snap-guide-x')).toHaveCount(0);

  // The same drag with Alt goes where the pointer goes.
  await page.keyboard.down('Alt');
  const free = await dragDot(7.37 + off, -7 + off, () => expect(page.getByTestId('snap-guide-x')).toHaveCount(0));
  await page.keyboard.up('Alt');
  // (Fractional pointer positions reach the page rounded, to about 1e-5 mm here.)
  expect(free.cx).toBeCloseTo(7.37 + off, 4);
  expect(free.cy).toBeCloseTo(-7 + off, 4);
  expect(Math.abs(free.min[0] - 4.37)).toBeGreaterThan(0.1);

  // Only one kind on at a time from here: the menu turns the others off.
  await page.getByTestId('snap-menu').click();
  for (const k of ['grid', 'edges', 'points', 'inset']) await page.getByTestId(`snap-${k}`).uncheck();
  // A key in the menu is not for the selected piece; Escape closes the menu only.
  await page.getByTestId('snap-spacing').press('Delete');
  await page.getByTestId('snap-spacing').press('Escape');
  await expect(page.getByTestId('snap-panel')).toHaveCount(0);
  expect((await snap(page, stampId)).pieces).toEqual(base);

  // Spacing: in the column of the rectangle and the bar (top at -13) the dot sits with equal gaps,
  // and both gaps are shown.
  const middle = (4.21 - 13) / 2;
  const spaced = await dragDot(9 + off, middle + off, () => expect(page.getByTestId('snap-gap')).toHaveCount(2));
  expect(Math.abs(base[1]!.min[1] - spaced.max[1] - (spaced.min[1] - base[2]!.max[1]))).toBeLessThan(1e-6);
  expect(spaced.cx).toBeCloseTo(9 + off, 4);

  // Outline margin of 1.5 mm: the dot's box corner ends exactly that far inside the 30 mm outline.
  await page.getByTestId('snap-menu').click();
  await page.getByTestId('snap-spacing').uncheck();
  await page.getByTestId('snap-inset').check();
  await setField(page, 'snap-inset-mm', '1.5');
  const inset = await dragDot(25.1, -4, () => expect(page.getByTestId('snap-inset-band')).toBeAttached());
  // Distance from the box corner to the outline's 96-sided polygon (edges at 30 cos(pi/96) from the centre).
  const clearance = Math.min(...Array.from({ length: 96 }, (_, i) => {
    const a = ((2 * i + 1) * Math.PI) / 96;
    return 30 * Math.cos(Math.PI / 96) - (inset.max[0] * Math.cos(a) + inset.min[1] * Math.sin(a));
  }));
  expect(Math.abs(clearance - 1.5)).toBeLessThan(1e-6);

  // A corner handle snaps too: the dot's right side to the rectangle's right side (16.37).
  await page.getByTestId('snap-menu').click();
  await page.getByTestId('snap-edges').check();
  await page.getByTestId('snap-inset').uncheck();
  await page.keyboard.press('Escape');
  await page.mouse.click(...toPx(v, 10, -4));
  // From (13, -7) outwards along the diagonal of the box, whose opposite corner is (7, -1).
  const from = toPx(v, 13, -7), reach = 9.37 + off;
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(...toPx(v, 14, -8), { steps: 3 });
  await page.mouse.move(...toPx(v, 7 + reach, -1 - reach), { steps: 3 });
  await page.mouse.up();
  const sized = (await snap(page, stampId)).pieces[3]!;
  expect(Math.abs(sized.max[0] - 16.37)).toBeLessThan(1e-6);
  expect(Math.abs(sized.min[0] - 7)).toBeLessThan(1e-6);
  expect(sized.h).toBeCloseTo(sized.w, 9);

  // The choices are remembered in this browser.
  await page.waitForTimeout(1500); // autosave debounce
  await page.reload();
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
  await expect(page.getByTestId('artwork-canvas')).toBeVisible();
  await page.getByTestId('snap-menu').click();
  await expect(page.getByTestId('snap-edges')).toBeChecked();
  await expect(page.getByTestId('snap-spacing')).not.toBeChecked();
  await expect(page.getByTestId('snap-inset-mm')).toHaveValue('1.5');
});

test('2D view: edit a line point by point, then split it', async ({ page }) => {
  // A 1 mm bar (thin enough to become a line) in a round cookie.
  const stampId = await page.evaluate(async () => {
    const cs = (window as unknown as { __charmStudio: Hook }).__charmStudio;
    const circle = Array.from({ length: 96 }, (_, i) => [30 * Math.cos((2 * Math.PI * i) / 96), 30 * Math.sin((2 * Math.PI * i) / 96)]);
    // A 1 mm line with round ends, from (-18, -14.5) to (18, -14.5).
    const stadium = [...Array.from({ length: 25 }, (_, i) => { const a = -Math.PI / 2 + (Math.PI * i) / 24; return [18 + 0.5 * Math.cos(a), -14.5 + 0.5 * Math.sin(a)]; }),
      ...Array.from({ length: 25 }, (_, i) => { const a = Math.PI / 2 + (Math.PI * i) / 24; return [-18 + 0.5 * Math.cos(a), -14.5 + 0.5 * Math.sin(a)]; })];
    const ids = cs.commands.addCookieSet(cs.docStore, { name: 'Line', mode: 'deboss', cutter: true, handle: true, artwork: { detail: [{ outer: stadium, holes: [] }, { outer: [[-5, 5], [5, 5], [5, 12], [-5, 12]], holes: [] }], silhouette: [{ outer: circle, holes: [] }], source: null } });
    await cs.kernel.whenIdle();
    cs.actions.fitAll();
    return ids.stampId;
  });
  await page.getByTestId('view-split').click();
  await page.getByTestId('artwork-make-pieces').click();
  await expect(page.getByTestId('artwork-piece-1')).toBeVisible();
  const v = await view2d(page);
  // The bar becomes a line: its centre line from x -18 to 18 at y -14.5.
  await page.mouse.click(...toPx(v, 0, -14.5));
  await page.getByTestId('design-make-lines').click();
  const line = async () => (await page.evaluate((id) => {
    const cs = (window as unknown as { __charmStudio: Hook }).__charmStudio;
    return cs.docStore.project.nodes[id]!.artwork.design!.entities.filter((e) => e.kind === 'stroke').map((e) => ({ id: e.id, pts: e.path!.points.map((q) => q.at) }));
  }, stampId));
  await expect.poll(async () => (await line()).length).toBe(1);
  const [bar] = await line();
  const n = bar!.pts.length;
  await expect(page.getByTestId('artwork-points').locator('circle')).toHaveCount(n);

  // Drag the first point 4 mm up with Alt (no snapping): only that point moves.
  const p0 = bar!.pts[0]!;
  const from = toPx(v, p0[0], p0[1]);
  await page.keyboard.down('Alt');
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(from[0], from[1] - 2 * v.s, { steps: 3 });
  await page.mouse.move(from[0], from[1] - 4 * v.s, { steps: 3 });
  await page.mouse.up();
  await page.keyboard.up('Alt');
  await expect.poll(async () => (await line())[0]!.pts[0]![1]).toBeCloseTo(p0[1] + 4, 4);
  const dragged = (await line())[0]!;
  expect(dragged.pts[0]![0]).toBeCloseTo(p0[0], 4);
  expect(dragged.pts.slice(1)).toEqual(bar!.pts.slice(1));

  // Double-click the middle of the line: a point is added there; double-click it again: removed.
  // (On the line between its last two points, which the drag did not move.)
  const [qa, qb] = [dragged.pts.at(-2)!, dragged.pts.at(-1)!];
  const m: [number, number] = [qa[0] + 0.75 * (qb[0] - qa[0]), qa[1] + 0.75 * (qb[1] - qa[1])];
  await page.mouse.dblclick(...toPx(v, m[0], m[1]));
  await expect.poll(async () => (await line())[0]!.pts.length).toBe(n + 1);
  const added = (await line())[0]!.pts.findIndex((q) => Math.hypot(q[0] - m[0], q[1] - m[1]) < 0.5);
  expect(added).toBeGreaterThan(0);
  await page.getByTestId(`artwork-point-${added}`).dblclick();
  await expect.poll(async () => (await line())[0]!.pts.length).toBe(n);

  // Right-click the line at that same place: Split line here makes two lines meeting there.
  await page.mouse.click(...toPx(v, m[0], m[1]), { button: 'right' });
  await page.getByTestId('menu-split-line').click();
  await expect.poll(async () => (await line()).length).toBe(2);
  const parts = await line();
  const ends = parts.flatMap((p) => [p.pts[0]!, p.pts.at(-1)!]).filter((q) => Math.hypot(q[0] - m[0], q[1] - m[1]) < 0.5);
  expect(ends).toHaveLength(2);
  expect(ends[0]).toEqual(ends[1]);
  expect((await snap(page, stampId)).error).toBeUndefined();

  // Every step is one undo: split, remove, add and the drag come back in order.
  for (let k = 0; k < 4; k++) await page.getByTestId('undo').click();
  await expect.poll(async () => JSON.stringify(await line())).toBe(JSON.stringify([bar]));
});

test('pieces selected in 2D are outlined on the stamp in 3D', async ({ page }) => {
  const stampId = await openPieces(page);
  const highlight = () => page.evaluate(() => {
    const vp = (window as unknown as { __charmStudio: { viewport: { highlightObj: { geometry: { attributes: { position: { array: Float32Array } } } } | null } } }).__charmStudio.viewport;
    const a = vp.highlightObj?.geometry.attributes.position.array;
    if (!a) return null;
    const xs: number[] = [], ys: number[] = [], zs: number[] = [];
    for (let i = 0; i < a.length; i += 3) { xs.push(a[i]!); ys.push(a[i + 1]!); zs.push(a[i + 2]!); }
    return { segs: a.length / 6, w: Math.max(...xs) - Math.min(...xs), d: Math.max(...ys) - Math.min(...ys), z: [Math.min(...zs), Math.max(...zs)] };
  });
  await page.getByTestId('view-split').click();
  const v = await view2d(page);
  // The 12 × 10 mm rectangle: one 4-segment outline of that size, at the top of its 3 mm artwork.
  await page.mouse.click(...toPx(v, 10, 9));
  await expect.poll(highlight).not.toBeNull();
  const h = (await highlight())!;
  expect(h.segs).toBe(4);
  expect(h.w).toBeCloseTo(12, 4);
  expect(h.d).toBeCloseTo(10, 4);
  const s0 = await snap(page, stampId);
  expect(h.z[0]).toBeCloseTo(h.z[1], 6);
  expect(h.z[0]).toBeCloseTo(s0.position[2]! + s0.backingMm + 3, 4);
  // Clearing the selection clears the outline.
  await page.getByTestId('artwork-canvas').focus();
  await page.keyboard.press('Escape');
  await expect.poll(highlight).toBeNull();
});

test('an edited design survives a reload exactly and stays editable', async ({ page }) => {
  const stampId = await openPieces(page);
  const v = await view2d(page);
  // Edits: one piece 5 mm high, the rectangle moved, the ring made solid.
  await page.mouse.click(...toPx(v, 10, 9));
  await setField(page, 'piece-height', '5');
  await setField(page, 'piece-x', '6.37');
  await page.mouse.click(...toPx(v, -12, 15.5));
  await page.getByTestId('artwork-solid').click();
  const design = () => page.evaluate((id) => JSON.stringify((window as unknown as { __charmStudio: Hook }).__charmStudio.docStore.project.nodes[id]?.artwork.design), stampId);
  await expect.poll(async () => (await snap(page, stampId)).pieces[0]!.holes).toBe(0);
  const before = await snap(page, stampId);
  const json = await design();

  // The autosave brings back the same design, built to the same exact size.
  await expect(page.getByText(/Autosaved/)).toBeVisible();
  await page.waitForTimeout(1500); // autosave debounce
  await page.reload();
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
  await expect.poll(design).toBe(json);
  const after = await snap(page, stampId);
  expect(after.pieces).toEqual(before.pieces);
  expect(after.size).toEqual(before.size);

  // Its pieces are still editable: select the rectangle in the 2D view and type a new width.
  await page.getByTestId('view-split').click();
  const v2 = await view2d(page);
  await page.mouse.click(...toPx(v2, 6.37, 9));
  await expect(page.getByTestId('piece-x')).toHaveValue('6.37');
  await setField(page, 'piece-w', '9');
  expect((await snap(page, stampId)).pieces[1]!.w).toBeCloseTo(9, 9);
});

test('2D view: box select, duplicate, make solid, delete with the keyboard', async ({ page }) => {
  const stampId = await openPieces(page);
  const v = await view2d(page);
  // A box around the ring and the rectangle (top half of the cookie).
  const a = toPx(v, -22, 20), b = toPx(v, 19, 2);
  await page.mouse.move(...a);
  await page.mouse.down();
  await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 3 });
  await page.mouse.move(...b, { steps: 3 });
  await page.mouse.up();
  await expect(page.getByTestId('piece-size')).toContainText('2 pieces');

  await page.getByTestId('artwork-solid').click();
  expect((await snap(page, stampId)).pieces[0]!.holes).toBe(0);

  await page.getByTestId('artwork-duplicate').click();
  const copied = await snap(page, stampId);
  expect(copied.pieces).toHaveLength(6);
  await expect(page.getByTestId('piece-size')).toContainText('2 pieces');

  // Delete removes the selected copies only, even with the keyboard focus on a button (it was just
  // clicked): the stamp object itself stays.
  await page.keyboard.press('Delete');
  const left = await snap(page, stampId);
  expect(left.pieces.map((p) => p.id)).toEqual(copied.pieces.slice(0, 4).map((p) => p.id));
  expect(left.error).toBeUndefined();
  await expect(page.getByTestId('tree-Probe stamp')).toBeVisible();

  // Arrow keys nudge the selected piece by the grid step, not the 3D object.
  await page.mouse.click(...toPx(v, 10, -4));
  await expect(page.getByTestId('piece-size')).toContainText('1 piece: 6 × 6 mm');
  await page.keyboard.press('ArrowRight');
  const nudged = await snap(page, stampId);
  expect(nudged.pieces[3]!.cx).toBeCloseTo(11, 9);
  expect(nudged.position).toEqual(left.position);

  // Selecting another object lets the piece selection go; Delete then means that object.
  await page.getByTestId('tree-Probe handle').click();
  await expect(page.getByTestId('piece-size')).toHaveCount(0);
});

test('2D view: cut part of a line with two clicks, shared with the panel; Enter deletes it in one undo step', async ({ page }) => {
  const stampId = await thinRingSet(page);
  const v = await view2d(page);
  await page.mouse.click(...toPx(v, -6.5, 10));
  await expect(page.getByTestId('piece-size')).toContainText('1 piece');
  await page.getByTestId('design-make-lines').click();
  const lined = await snap(page, stampId);
  const ring = lined.pieces.find((p) => Math.abs(p.cx + 12) < 0.5 && Math.abs(p.cy - 10) < 0.5)!;
  expect(ring, 'the ring became a line').toBeDefined();
  const r = ring.w / 2;
  await expect(page.getByTestId('artwork-cut-start')).toBeVisible();

  // K starts cutting; a click away from the line picks nothing.
  await page.getByTestId('artwork-canvas').focus();
  await page.keyboard.press('k');
  await expect(page.getByTestId('artwork-cut-hint')).toHaveText('Click the first point');
  await page.mouse.click(...toPx(v, 10, 18));
  await expect(page.getByTestId('artwork-cut-point-0')).toHaveCount(0);
  await expect(page.getByTestId('artwork-cut-hint')).toHaveText('Click the first point');
  // Two clicks just off the line snap onto it: the right-hand point, then the top one.
  await page.mouse.click(...toPx(v, -12 + r + 0.3, 10));
  await page.mouse.click(...toPx(v, -12, 10 + r - 0.3));
  await expect(page.getByTestId('artwork-cut-preview')).toBeVisible();
  await expect(page.getByTestId('artwork-cut-hint')).toHaveText('Highlighted part goes');
  for (const [k, q] of [[-12 + r, 10], [-12, 10 + r]].entries()) {
    const m = page.getByTestId(`artwork-cut-point-${k}`);
    const at = [Number(await m.getAttribute('cx')), Number(await m.getAttribute('cy'))];
    expect(Math.hypot(at[0]! - q[0]!, at[1]! - q[1]!), `point ${k} is on the line`).toBeLessThan(0.15);
  }
  // The panel shows the same cut, with its exact length.
  await expect(page.getByTestId('design-cut')).toBeVisible();
  const quarter = (2 * Math.PI * r) / 4;
  const removedText = async () => Number(/Removes ([\d.]+) mm/.exec((await page.getByTestId('design-cut-length').textContent()) ?? '')![1]);
  const first = await removedText();
  // O takes the other part of the loop: a quarter or three quarters of it.
  await page.getByTestId('artwork-canvas').focus();
  await page.keyboard.press('o');
  const other = await removedText();
  expect(Math.min(first, other)).toBeCloseTo(quarter, 0);
  expect(first + other).toBeCloseTo(2 * Math.PI * r, 0);
  if (other > first) await page.keyboard.press('o');
  // Delete keys do not remove the line while cutting; Enter removes the highlighted part only.
  const before = await snap(page, stampId);
  await page.keyboard.press('Enter');
  const after = await snap(page, stampId);
  expect(after.error).toBeUndefined();
  expect(after.pieces).toHaveLength(before.pieces.length);
  const left = after.pieces.find((p) => !before.pieces.some((b) => b.id === p.id))!;
  expect(left, 'the rest of the line is a new piece').toBeDefined();
  // Three quarters stay: the open arc still reaches the left and bottom of the circle.
  expect(left.min[0]).toBeCloseTo(-12 - r, 0);
  expect(left.min[1]).toBeCloseTo(10 - r, 0);
  await expect(page.getByTestId('artwork-cut-preview')).toHaveCount(0);
  await expect(page.getByTestId('design-cut')).toHaveCount(0);
  // Everything else is exactly as it was.
  for (const p of before.pieces.filter((x) => x.id !== ring.id)) expect(after.pieces.find((x) => x.id === p.id)).toEqual(p);
  // One undo brings the whole loop back.
  await page.keyboard.press('Control+z');
  const undone = await snap(page, stampId);
  expect(undone.pieces.map((p) => p.id)).toEqual(before.pieces.map((p) => p.id));

  // The right-click menu starts a cut too, and Escape stops it without changing anything.
  await page.mouse.click(...toPx(v, -12 + r, 10));
  await page.mouse.click(...toPx(v, -12 + r, 10), { button: 'right' });
  await page.getByTestId('menu-cut-line').click();
  await expect(page.getByTestId('artwork-cut-hint')).toBeVisible();
  await page.getByTestId('artwork-canvas').focus();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('artwork-cut-hint')).toHaveCount(0);
  expect((await snap(page, stampId)).pieces).toEqual(undone.pieces);
});

test('3D view: the same cut picks its points on the stamp, is drawn there, and Enter deletes the part', async ({ page }) => {
  const stampId = await thinRingSet(page);
  const v = await view2d(page);
  await page.mouse.click(...toPx(v, -6.5, 10));
  await page.getByTestId('design-make-lines').click();
  const lined = await snap(page, stampId);
  const ring = lined.pieces.find((p) => Math.abs(p.cx + 12) < 0.5 && Math.abs(p.cy - 10) < 0.5)!;
  const r = ring.w / 2;
  await page.getByTestId('artwork-cut-start').click();

  // Screen points on the stamp whose artwork position is within 0.8 mm of the line's right-hand
  // and top points, found with the app's own 3D pick.
  const targets: [number, number][] = [[-12 + r, 10], [-12, 10 + r]];
  const found = await page.evaluate(async ({ id, targets, mirror, position }) => {
    const cs = (window as unknown as { __charmStudio: Hook }).__charmStudio;
    await cs.kernel.whenIdle();
    await new Promise((res) => setTimeout(res, 300));
    const el = document.querySelector('[data-testid="viewport"]')!.getBoundingClientRect();
    const best: ({ x: number; y: number; d: number } | null)[] = targets.map(() => null);
    for (let y = el.top + 10; y < el.bottom - 10; y += 2) {
      for (let x = el.left + 10; x < el.right - 10; x += 2) {
        const h = cs.viewport.pick({ clientX: x, clientY: y }, false);
        // Only where the 3D canvas itself is under the pointer (not a panel or bar over it).
        if (!h || h.id !== id || document.elementFromPoint(x, y)?.tagName !== 'CANVAS') continue;
        const ax = (mirror ? -1 : 1) * (h.point[0]! - position[0]!), ay = h.point[1]! - position[1]!;
        targets.forEach((t, k) => {
          const d = Math.hypot(ax - t[0], ay - t[1]);
          if (!best[k] || d < best[k]!.d) best[k] = { x, y, d };
        });
      }
    }
    return best;
  }, { id: stampId, targets, mirror: lined.mirror, position: lined.position });
  // (The split view shows the stamp at a few pixels per mm, so the nearest pixel can be ~0.5 mm off.)
  for (const f of found) expect(f && f.d, 'a screen point on the stamp near the line').toBeLessThan(0.8);

  await page.mouse.click(found[0]!.x, found[0]!.y);
  await page.mouse.click(found[1]!.x, found[1]!.y);
  // The clicks kept the stamp selected and set both points: the 2D view and the panel show the cut,
  // and the 3D view draws it on the stamp.
  await expect(page.getByTestId('artwork-cut-preview')).toBeVisible();
  await expect(page.getByTestId('design-cut')).toBeVisible();
  for (const [k, q] of targets.entries()) {
    const m = page.getByTestId(`artwork-cut-point-${k}`);
    const at = [Number(await m.getAttribute('cx')), Number(await m.getAttribute('cy'))];
    expect(Math.hypot(at[0]! - q[0]!, at[1]! - q[1]!), `point ${k} is on the line near its target`).toBeLessThan(found[k]!.d + 0.01);
  }
  const marks = () => page.evaluate(() => (window as unknown as { __charmStudio: { viewport: { marksDrawn: () => { lines: number; points: number } } } }).__charmStudio.viewport.marksDrawn());
  expect(await marks()).toEqual({ lines: 1, points: 2 });

  // Enter, with the 3D view used last, removes the smaller part (a quarter of the loop).
  const removed = Number(/Removes ([\d.]+) mm/.exec((await page.getByTestId('design-cut-length').textContent()) ?? '')![1]);
  if (removed > Math.PI * r) await page.keyboard.press('o');
  const before = await snap(page, stampId);
  await page.keyboard.press('Enter');
  const after = await snap(page, stampId);
  expect(after.error).toBeUndefined();
  const left = after.pieces.find((p) => !before.pieces.some((b) => b.id === p.id))!;
  expect(left).toBeDefined();
  expect(left.min[0]).toBeCloseTo(-12 - r, 0);
  expect(left.min[1]).toBeCloseTo(10 - r, 0);
  expect(await marks()).toEqual({ lines: 0, points: 0 });
  await expect(page.getByTestId('tree-Probe stamp')).toBeVisible();
});

test('object list: artwork pieces under their stamp; select, rename, lock and leave out from the list', async ({ page }) => {
  const stampId = await openPieces(page);
  // The stamp row opens on a piece selection and lists every piece with its height.
  await page.getByTestId('artwork-piece-1').click();
  await expect(page.getByTestId('tree-piece-3')).toBeVisible();
  await expect(page.getByTestId('tree-piece-1')).toHaveAttribute('aria-selected', 'true');
  // Clicking a row selects that piece, shared with the 2D view.
  await page.getByTestId('tree-piece-2').locator('.tree-name').click();
  await expect(page.getByTestId('artwork-piece-2')).toHaveClass(/\bon\b/);
  await expect(page.getByTestId('tree-piece-1')).toHaveAttribute('aria-selected', 'false');
  // Rename: the name is stored on the piece and shown.
  await page.getByTestId('tree-piece-2').locator('.tree-name').dblclick();
  await page.getByTestId('tree-piece-rename').fill('Bar');
  await page.getByTestId('tree-piece-rename').press('Enter');
  await expect(page.getByTestId('tree-piece-2')).toContainText('Bar');
  expect((await snap(page, stampId)).pieces[2]!.name).toBe('Bar');
  // Lock: a locked piece does not move with the arrow keys or delete; the others still do.
  const before = (await snap(page, stampId)).pieces;
  await page.getByTestId('tree-piece-lock-2').click();
  await page.getByTestId('tree-piece-2').locator('.tree-name').click();
  await page.getByTestId('artwork-canvas').focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Delete');
  await expect(page.locator('.toast').last()).toContainText('locked');
  let now = (await snap(page, stampId)).pieces;
  expect(now).toHaveLength(4);
  expect(now[2]!.cx).toBeCloseTo(before[2]!.cx, 6);
  await page.getByTestId('tree-piece-lock-2').click();
  // Leave out: the piece stays listed and editable but is not built.
  await page.getByTestId('tree-piece-hide-3').click();
  await expect(page.getByTestId('tree-piece-3')).toHaveClass(/hidden-node/);
  now = (await snap(page, stampId)).pieces;
  expect(now).toHaveLength(4);
  const excluded = await page.evaluate((id) => (window as unknown as { __charmStudio: Hook }).__charmStudio.docStore.project.nodes[id]!.artwork.design!.entities.map((e) => !!(e as { excluded?: boolean }).excluded), stampId);
  expect(excluded).toEqual([false, false, false, true]);
  expect((await snap(page, stampId)).error).toBeUndefined();
  // Folding the stamp row hides the pieces and clears the piece selection.
  await page.getByTestId('tree-pieces-toggle-Probe stamp').click();
  await expect(page.getByTestId('tree-piece-0')).toHaveCount(0);
});

test('2D view: handles, keys stay in the editor, fit, zoom and pan', async ({ page }) => {
  const stampId = await openPieces(page);
  const start = await snap(page, stampId);
  let v = await view2d(page);
  const drag = async (from: [number, number], to: [number, number], during?: () => Promise<void>) => {
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 3 });
    await during?.();
    await page.mouse.move(...to, { steps: 3 });
    await page.mouse.up();
  };

  // "Rotate by" steps 15° per arrow press: two presses turn the rectangle 30° in all, not 45°.
  await page.mouse.click(...toPx(v, 10, 9));
  await page.getByTestId('piece-rotate').click();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  const turned = await snap(page, stampId);
  const rad = Math.PI / 6;
  expect(turned.pieces[1]!.w).toBeCloseTo(12 * Math.cos(rad) + 10 * Math.sin(rad), 6);
  expect(turned.pieces[1]!.h).toBeCloseTo(12 * Math.sin(rad) + 10 * Math.cos(rad), 6);
  await page.getByTestId('undo').click();
  await page.getByTestId('undo').click();
  expect((await snap(page, stampId)).pieces[1]).toEqual(start.pieces[1]);
  // After the undo the field counts from 0 again: typing 15 turns 15°, not −15°.
  await expect(page.getByTestId('piece-rotate')).toHaveValue('0');
  await setField(page, 'piece-rotate', '15');
  expect((await snap(page, stampId)).pieces[1]!.w).toBeCloseTo(12 * Math.cos(rad / 2) + 10 * Math.sin(rad / 2), 6);
  await page.getByTestId('undo').click();
  expect((await snap(page, stampId)).pieces[1]).toEqual(start.pieces[1]);

  // Corner handle: the rectangle grows 1.5× and the opposite corner (4, 14) stays exactly put.
  await page.mouse.click(...toPx(v, 10, 9));
  await drag(toPx(v, 16, 4), toPx(v, 22, -1));
  const grown = await snap(page, stampId);
  expect(grown.pieces[1]!.w).toBeCloseTo(18, 3);
  expect(grown.pieces[1]!.h).toBeCloseTo(15, 3);
  expect(grown.pieces[1]!.min[0]).toBeCloseTo(4, 9);
  expect(grown.pieces[1]!.max[1]).toBeCloseTo(14, 9);
  // The whole drag is one undo step.
  await page.getByTestId('undo').click();
  expect((await snap(page, stampId)).pieces[1]).toEqual(start.pieces[1]);

  // Shift-click adds the dot; the round handle with Shift turns both a quarter turn clockwise
  // about the centre of the selection (10, 3.5).
  await page.keyboard.down('Shift');
  await page.mouse.click(...toPx(v, 10, -4));
  await expect(page.getByTestId('piece-size')).toContainText('2 pieces');
  const handle = toPx(v, 10, 14), centre = toPx(v, 10, 3.5);
  await drag([handle[0], handle[1] - 18], [centre[0] + 90, centre[1] + 4]);
  await page.keyboard.up('Shift');
  const quarter = await snap(page, stampId);
  expect(quarter.pieces[1]!.cx).toBeCloseTo(15.5, 6);
  expect(quarter.pieces[1]!.cy).toBeCloseTo(3.5, 6);
  expect(quarter.pieces[1]!.w).toBeCloseTo(10, 6);
  expect(quarter.pieces[3]!.cx).toBeCloseTo(2.5, 6);
  expect(quarter.pieces[3]!.cy).toBeCloseTo(3.5, 6);
  await page.getByTestId('undo').click();
  expect((await snap(page, stampId)).pieces).toEqual(start.pieces);

  // The view keys still work with pieces selected.
  await page.keyboard.press('2');
  await expect(page.getByTestId('workspace')).toHaveAttribute('data-view', '2d');
  await page.keyboard.press('3');
  await expect(page.getByTestId('workspace')).toHaveAttribute('data-view', 'split');

  // Choosing the stamp in the object list lets the pieces go: keys mean objects again.
  await page.getByTestId('tree-Probe stamp').click();
  await expect(page.getByTestId('piece-size')).toHaveCount(0);
  // With the stamp and its handle both selected, picking a piece selects the stamp alone, so the
  // properties panel shows that piece.
  await page.getByTestId('tree-Probe handle').click({ modifiers: ['Control'] });
  await page.mouse.click(...toPx(v, 10, 9));
  await expect(page.getByTestId('piece-x')).toHaveValue('10');
  // Keyboard only: objects own the keys, then focus enters the editor and Ctrl+A selects pieces;
  // with the focus back on a toolbar button the keys still belong to the artwork editor.
  await page.getByTestId('tree-Probe stamp').click();
  await page.getByTestId('artwork-canvas').focus();
  await page.keyboard.press('Control+a');
  await expect(page.getByTestId('piece-size')).toContainText('4 pieces');
  await page.getByTestId('undo').focus();

  // Escape lets the pieces go; Delete and the arrows then do nothing here: the stamp is neither
  // deleted nor moved from inside its artwork editor.
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('piece-size')).toHaveCount(0);
  await page.keyboard.press('Delete');
  await page.keyboard.press('ArrowRight');
  const kept = await snap(page, stampId);
  expect(kept.pieces).toEqual(start.pieces);
  expect(kept.position).toEqual(start.position);
  await expect(page.getByTestId('tree-Probe stamp')).toBeVisible();

  // Ctrl+A in the middle of a drag does not redirect it: only the dragged bar moves.
  v = await view2d(page);
  const bar = toPx(v, 0, -14.5);
  await drag(bar, [bar[0] + 30, bar[1] - 40], () => page.keyboard.press('Control+a'));
  const dragged = await snap(page, stampId);
  expect(dragged.pieces[2]!.cy).toBeGreaterThan(start.pieces[2]!.cy + 1);
  expect([dragged.pieces[0], dragged.pieces[1], dragged.pieces[3]]).toEqual([start.pieces[0], start.pieces[1], start.pieces[3]]);
  await expect(page.getByTestId('piece-size')).toContainText('1 piece');

  // Typed height (H) keeps the proportions; a piece typed far outside the outline is still shown by Fit.
  await setField(page, 'piece-h', '1.5');
  await setField(page, 'piece-x', '80');
  const far = await snap(page, stampId);
  expect(far.pieces[2]!.w).toBeCloseTo(18, 9);
  expect(far.pieces[2]!.cx).toBeCloseTo(80, 9);
  await page.getByTestId('artwork-fit').click();
  await expect.poll(async () => toPx(await view2d(page), 89, 0)[0]).toBeLessThan(v.left + v.width);
  v = await view2d(page);
  expect(toPx(v, -30, 0)[0]).toBeGreaterThan(v.left);

  // The wheel zooms about the cursor; a right-button drag pans by the dragged distance.
  // Whole pixels: wheel events report integer positions.
  const at: [number, number] = [Math.round(v.left + v.width * 0.3), Math.round(v.top + v.height * 0.35)];
  const mm = (w: typeof v) => [w.cx + (at[0] - w.left - w.width / 2) / w.s, w.cy - (at[1] - w.top - w.height / 2) / w.s];
  await page.mouse.move(...at);
  await page.mouse.wheel(0, -300);
  await expect.poll(async () => (await view2d(page)).s).toBeGreaterThan(v.s);
  const zoomed = await view2d(page);
  expect(mm(zoomed)[0]).toBeCloseTo(mm(v)[0]!, 6);
  expect(mm(zoomed)[1]).toBeCloseTo(mm(v)[1]!, 6);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(at[0] + 40, at[1] + 25, { steps: 3 });
  await page.mouse.up({ button: 'right' });
  const panned = await view2d(page);
  expect(panned.s).toBe(zoomed.s);
  expect(panned.cx).toBeCloseTo(zoomed.cx - 40 / zoomed.s, 6);
  expect(panned.cy).toBeCloseTo(zoomed.cy + 25 / zoomed.s, 6);
  expect((await snap(page, stampId)).pieces).toEqual(far.pieces);
});

test('drops: a shape lands where it is dropped in 2D, and on the artwork base in 3D', async ({ page }) => {
  const stampId = await openPieces(page);
  const start = await snap(page, stampId);
  expect(start.rotation).toEqual([0, 0, 0]);

  // 2D: dropped at (-6.3, -4.4) mm with the 1 mm grid → centred on (-6, -4).
  const v = await view2d(page);
  await drop(page, 'artwork-view', 'star', ...toPx(v, -6.3, -4.4));
  const two = await snap(page, stampId);
  expect(two.pieces).toHaveLength(5);
  expect(two.pieces[4]!.cx).toBeCloseTo(-6, 6);
  expect(two.pieces[4]!.cy).toBeCloseTo(-4, 6);
  expect(Math.max(two.pieces[4]!.w, two.pieces[4]!.h)).toBeCloseTo(ADDED_SHAPE_MM, 6);
  expect(two.pieces[4]!.heightMm).toBe(3);

  // The drag starts on a palette shape, so the 3D view can show its ghost.
  await openAdd(page);
  await page.getByTestId('art-shape-heart').dispatchEvent('dragstart', { dataTransfer: await page.evaluateHandle(() => new DataTransfer()) });

  // 3D: find a screen point on top of raised artwork and one on the bare working face.
  const hits = await page.evaluate(async (id) => {
    const cs = (window as unknown as { __charmStudio: Hook }).__charmStudio;
    await cs.kernel.whenIdle();
    cs.actions.setSelection([id]);
    cs.actions.fitSelection();
    await new Promise((r) => setTimeout(r, 600));
    const el = document.querySelector('[data-testid="viewport"]')!.getBoundingClientRect();
    const out: { x: number; y: number; point: number[] }[] = [];
    for (let y = el.top + 20; y < el.bottom - 20; y += 6) {
      for (let x = el.left + 20; x < el.right - 20; x += 6) {
        const h = cs.viewport.pick({ clientX: x, clientY: y }, false);
        if (h && h.id === id && Math.abs(h.normal[2]) > 0.99) out.push({ x, y, point: h.point });
      }
    }
    return out;
  }, stampId);
  const local = (p: number[]) => ({ x: (two.mirror ? -1 : 1) * (p[0]! - two.position[0]!), y: p[1]! - two.position[1]!, z: p[2]! - two.position[2]! });
  const inside = (q: { x: number; y: number }, p: Piece, pad = 0) => q.x >= p.min[0] - pad && q.x <= p.max[0] + pad && q.y >= p.min[1] - pad && q.y <= p.max[1] + pad;
  const top = hits.map((h) => ({ h, l: local(h.point) })).filter(({ l }) => Math.abs(l.z - (two.backingMm + 3)) < 0.05);
  const base = hits.map((h) => ({ h, l: local(h.point) })).filter(({ l }) => Math.abs(l.z - two.backingMm) < 0.05);
  expect(top.length).toBeGreaterThan(3);
  expect(base.length).toBeGreaterThan(3);
  // 3D → 2D accuracy: every point picked on a raised top lies inside a piece of the 2D design
  // (0.05 mm for the display mesh the pick uses), and no bare-face point lies well inside one.
  for (const { l } of top) expect(two.pieces.some((p) => inside(l, p, 0.05)), `top point ${l.x.toFixed(2)}, ${l.y.toFixed(2)}`).toBe(true);

  // Drop on top of raised artwork: the new piece sits on the base, at the base height.
  const onTop = top[Math.floor(top.length / 2)]!;
  // While dragging over it (W-06): the stamp's face lights up and a ghost sits on the base under the
  // pointer, not on the raised artwork; away from any stamp there is no preview and the label says so.
  const over = async (x: number, y: number) => page.dispatchEvent('[data-testid="viewport"]', 'dragover', {
    dataTransfer: await page.evaluateHandle((mime) => { const d = new DataTransfer(); d.setData(mime, 'heart'); return d; }, ART_SHAPE), clientX: x, clientY: y, bubbles: true,
  });
  const preview = () => page.evaluate(() => (window as unknown as { __charmStudio: { viewport: { dropPreviewDrawn: () => { at: number[]; face: number; ghost: number } | null } } }).__charmStudio.viewport.dropPreviewDrawn());
  await over(onTop.h.x, onTop.h.y);
  await expect(page.getByTestId('drop-hint')).toHaveText('Part of the stamp picture');
  const shown = (await preview())!;
  expect(shown.face).toBeGreaterThan(50);
  expect(shown.ghost).toBeGreaterThan(10);
  const at = local(shown.at);
  expect(at.z).toBeCloseTo(two.backingMm, 4);
  const vb = (await page.getByTestId('viewport').boundingBox())!;
  await over(vb.x + vb.width - 4, vb.y + vb.height - 4);
  await expect(page.getByTestId('drop-hint')).toHaveText(/Separate raised shape on the build surface|Point at the build surface/);
  await over(onTop.h.x, onTop.h.y);
  await expect.poll(preview).not.toBeNull();
  await drop(page, 'viewport', 'heart', onTop.h.x, onTop.h.y);
  await expect(page.getByTestId('drop-hint')).toHaveCount(0);
  expect(await preview()).toBeNull();
  const three = await snap(page, stampId);
  expect(three.pieces).toHaveLength(6);
  // Near the pointer: it snaps like the 2D view does (W-17), never by more than a few pixels.
  expect(Math.hypot(three.pieces[5]!.cx - onTop.l.x, three.pieces[5]!.cy - onTop.l.y)).toBeLessThan(1.5);
  // The piece landed exactly where the ghost was drawn.
  expect(three.pieces[5]!.cx).toBeCloseTo(at.x, 4);
  expect(three.pieces[5]!.cy).toBeCloseTo(at.y, 4);
  expect(three.pieces[5]!.heightMm).toBe(3);
  expect(three.error).toBeUndefined();
  // Not stacked on the artwork it was dropped on: the stamp is still backing + 3 mm tall.
  expect(three.size![2]).toBeCloseTo(three.backingMm + 3, 2);
  // The 2D view shows the same new piece, selected.
  await expect(page.getByTestId('artwork-piece-5')).toHaveClass(/on/);
});

test('text and pictures: typed text and a dropped picture become pieces where they are put', async ({ page }) => {
  const stampId = await openPieces(page);
  const start = await snap(page, stampId);
  const union = (ps: Piece[]) => {
    const x0 = Math.min(...ps.map((p) => p.min[0])), x1 = Math.max(...ps.map((p) => p.max[0])), y0 = Math.min(...ps.map((p) => p.min[1])), y1 = Math.max(...ps.map((p) => p.max[1]));
    return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
  };
  const added = (now: Snapshot, before: Snapshot) => now.pieces.filter((p) => !before.pieces.some((q) => q.id === p.id));

  // Text dropped on the 2D view at (-6.3, 22.4) mm, clear of the other pieces, lands on the grid next to that point.
  const v = await view2d(page);
  await drop(page, 'artwork-view', 'Hi', ...toPx(v, -6.3, 22.4), { mime: ART_TEXT });
  await expect(page.getByTestId('art-busy')).toHaveCount(0, { timeout: 60_000 });
  await expect.poll(async () => (await snap(page, stampId)).pieces.length).toBeGreaterThan(4);
  const withText = await snap(page, stampId);
  const letters = added(withText, start);
  expect(letters.length).toBeGreaterThanOrEqual(2);
  // The grid step follows the zoom, so the letters land on whole millimetres within a step of where they were dropped.
  const textAt = union(letters);
  expect(textAt.cx).toBeCloseTo(-6, 6);
  expect(Math.abs(textAt.cy - Math.round(textAt.cy))).toBeLessThan(1e-6);
  expect(Math.abs(textAt.cy - 22.4)).toBeLessThanOrEqual(1);
  expect(letters.every((p) => p.heightMm === 3)).toBe(true);
  expect(withText.error).toBeUndefined();
  // The new letters are the selection, in the 2D view and the properties panel.
  await expect(page.getByTestId('piece-size')).toContainText(`${letters.length} pieces`);

  // Typed in the palette and added with the button: lands in the middle of the artwork, one undo step.
  await openAdd(page);
  await page.getByTestId('art-text').fill('A');
  await page.getByTestId('art-text-add').press('Enter');
  await expect.poll(async () => (await snap(page, stampId)).pieces.length).toBe(withText.pieces.length + 1);
  const withA = await snap(page, stampId);
  expect(union(added(withA, withText)).cx).toBeCloseTo(0, 6);
  expect(union(added(withA, withText)).cy).toBeCloseTo(0, 6);
  await page.getByTestId('undo').click();
  expect((await snap(page, stampId)).pieces.map((p) => p.id)).toEqual(withText.pieces.map((p) => p.id));

  // A picture file dropped on the stamp in 3D, on top of raised artwork, lands on the artwork base
  // at the picked point: the stamp stays backing + 3 mm tall.
  const hit = await page.evaluate(async (id) => {
    const cs = (window as unknown as { __charmStudio: Hook }).__charmStudio;
    await cs.kernel.whenIdle();
    cs.actions.setSelection([id]);
    cs.actions.fitSelection();
    await new Promise((r) => setTimeout(r, 600));
    const el = document.querySelector('[data-testid="viewport"]')!.getBoundingClientRect();
    for (let y = el.top + 20; y < el.bottom - 20; y += 6) {
      for (let x = el.left + 20; x < el.right - 20; x += 6) {
        const h = cs.viewport.pick({ clientX: x, clientY: y }, false);
        if (h && h.id === id && Math.abs(h.normal[2]) > 0.99) return { x, y, point: h.point };
      }
    }
    return null;
  }, stampId);
  expect(hit).not.toBeNull();
  const before = await snap(page, stampId);
  const at = { x: (before.mirror ? -1 : 1) * (hit!.point[0]! - before.position[0]!), y: hit!.point[1]! - before.position[1]! };
  await drop(page, 'viewport', readFileSync(fixture('cow-face.svg'), 'utf8'), hit!.x, hit!.y, { file: 'cow-face.svg' });
  await expect.poll(async () => (await snap(page, stampId)).pieces.length, { timeout: 60_000 }).toBeGreaterThan(before.pieces.length);
  await expect(page.getByTestId('art-busy')).toHaveCount(0, { timeout: 60_000 });
  const withCow = await snap(page, stampId);
  const cow = added(withCow, before);
  expect(cow.length).toBeGreaterThan(2);
  // On the artwork grid point nearest to the pointer, as in the 2D view (W-17).
  expect(Math.hypot(union(cow).cx - at.x, union(cow).cy - at.y)).toBeLessThan(1.5);
  expect(cow.every((p) => p.heightMm === 3)).toBe(true);
  expect(withCow.error).toBeUndefined();
  expect(withCow.size![2]).toBeCloseTo(withCow.backingMm + 3, 2);
});

test('jumpsuit in the 2D view: box-select and delete the bear face, drop a cow face there, size it, fill a button', async ({ page }) => {
  test.setTimeout(15 * 60_000);
  await page.getByTestId('new-menu').click();
  await page.getByTestId('open-studio').click();
  await page.getByTestId('studio-picture').click();
  await page.getByTestId('import-file').setInputFiles(fixture('jumpsuit.jpg'));
  await expect(page.getByTestId('import-summary')).not.toContainText('updating', { timeout: 120_000 });
  await expect(page.getByTestId('import-add')).toBeEnabled();
  await page.getByTestId('import-add').click();
  const stampId = await page.evaluate(async () => {
    const cs = (window as unknown as { __charmStudio: Hook }).__charmStudio;
    await cs.kernel.whenIdle();
    return Object.entries(cs.docStore.project.nodes).find(([, n]) => (n as unknown as { kind: string }).kind === 'stamp')![0];
  });
  await page.getByTestId('view-split').click();
  await page.getByTestId('artwork-make-pieces').click();
  await expect(page.getByTestId('artwork-piece-0')).toBeVisible({ timeout: 120_000 });
  const start = await snap(page, stampId);
  expect(start.error).toBeUndefined();
  const tall = start.size![2]!;

  // The bear face: an 11 × 9 mm ring; its box (with a margin) holds the face and its details only.
  const face = start.pieces.find((p) => p.holes === 1 && p.w > 9 && p.w < 13 && p.h > 7 && p.h < 11)!;
  expect(face, 'bear face outline').toBeDefined();
  const m = 0.4;
  const within = (p: Piece) => p.min[0] >= face.min[0] - m && p.min[1] >= face.min[1] - m && p.max[0] <= face.max[0] + m && p.max[1] <= face.max[1] + m;
  const faceIds = start.pieces.filter(within).map((p) => p.id);
  expect(faceIds.length).toBeGreaterThanOrEqual(3);
  expect(faceIds.length).toBeLessThan(start.pieces.length / 2);

  // Box-select it in the 2D view (the body outline around it is not taken) and press Delete.
  // The press starts on empty space or on a piece that is not selected: use the box corner only if
  // no piece is under it, else the test would start a move.
  const v = await view2d(page);
  const a = toPx(v, face.min[0] - m, face.max[1] + m), b = toPx(v, face.max[0] + m, face.min[1] - m);
  expect(await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.getAttribute('data-piece') ?? null, a), 'box corner is on empty space').toBeNull();
  await page.mouse.move(...a);
  await page.mouse.down();
  await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 3 });
  await page.mouse.move(...b, { steps: 3 });
  await page.mouse.up();
  await expect(page.getByTestId('piece-size')).toContainText(`${faceIds.length} pieces`);
  await page.keyboard.press('Delete');
  const noFace = await snap(page, stampId);
  expect(noFace.error).toBeUndefined();
  expect(noFace.pieces.map((p) => p.id)).toEqual(start.pieces.filter((p) => !faceIds.includes(p.id)).map((p) => p.id));
  // Everything else is untouched.
  for (const p of noFace.pieces) expect(p).toEqual(start.pieces.find((q) => q.id === p.id));

  // Drop the cow face picture where the bear face was (Alt held would skip the 1 mm grid; here the
  // grid applies), then give it the old face's width by typing it.
  const cx = Math.round(face.cx), cy = Math.round(face.cy);
  await drop(page, 'artwork-view', readFileSync(fixture('cow-face.svg'), 'utf8'), ...toPx(v, cx + 0.2, cy - 0.2), { file: 'cow-face.svg' });
  await expect.poll(async () => (await snap(page, stampId)).pieces.length, { timeout: 120_000 }).toBeGreaterThan(noFace.pieces.length);
  await expect(page.getByTestId('art-busy')).toHaveCount(0, { timeout: 60_000 });
  let now = await snap(page, stampId);
  const cowIds = now.pieces.filter((p) => !noFace.pieces.some((q) => q.id === p.id)).map((p) => p.id);
  const cowBox = (s: Snapshot) => {
    const ps = s.pieces.filter((p) => cowIds.includes(p.id));
    const x0 = Math.min(...ps.map((p) => p.min[0])), x1 = Math.max(...ps.map((p) => p.max[0])), y0 = Math.min(...ps.map((p) => p.min[1])), y1 = Math.max(...ps.map((p) => p.max[1]));
    return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0 };
  };
  expect(cowIds.length).toBeGreaterThan(2);
  expect(cowBox(now).cx).toBeCloseTo(cx, 6);
  expect(cowBox(now).cy).toBeCloseTo(cy, 6);
  await expect(page.getByTestId('piece-size')).toContainText(`${cowIds.length} pieces`);
  // Type the old face's exact centre and width (0.01 mm), so the cow face sits where the bear was.
  const r2 = (x: number) => Math.round(x * 100) / 100;
  await setField(page, 'piece-x', String(r2(face.cx)));
  await setField(page, 'piece-y', String(r2(face.cy)));
  await setField(page, 'piece-w', String(r2(face.w)));
  now = await snap(page, stampId);
  expect(cowBox(now).w).toBeCloseTo(r2(face.w), 6);
  expect(cowBox(now).cx).toBeCloseTo(r2(face.cx), 6);
  expect(cowBox(now).cy).toBeCloseTo(r2(face.cy), 6);
  expect(now.error).toBeUndefined();
  // The cow face is 2 mm high; the rest keeps its height and the stamp its overall height.
  await setField(page, 'piece-height', '2');
  now = await snap(page, stampId);
  expect(now.pieces.filter((p) => cowIds.includes(p.id)).every((p) => p.heightMm === 2)).toBe(true);
  expect(now.pieces.filter((p) => !cowIds.includes(p.id)).every((p) => p.heightMm === start.pieces[0]!.heightMm)).toBe(true);
  expect(now.error).toBeUndefined();
  expect(now.size![2]).toBeCloseTo(tall, 2);
  await expect(page.locator('.statusbar')).toContainText('Geometry valid');
  await expect(page.getByRole('alert').filter({ hasText: /overlap/i })).toHaveCount(0);

  // A hollow button: click its ring in the 2D view, then "Make solid".
  const button = now.pieces.find((p) => !cowIds.includes(p.id) && p.holes === 1 && p.w > 2.4 && p.w < 3.6 && p.h > 2.4 && p.h < 3.6 && Math.abs(p.cx) > 5)!;
  expect(button, 'a hollow button').toBeDefined();
  const onRing = await page.evaluate((id) => {
    const el = document.querySelector(`[data-piece="${id}"]`)!;
    const r = el.getBoundingClientRect();
    // A pixel well inside the ring's band: its neighbours are on the ring too.
    const on = (x: number, y: number) => document.elementFromPoint(x, y) === el;
    for (let y = Math.ceil(r.top); y < r.bottom; y++) for (let x = Math.ceil(r.left); x < r.right; x++) if (on(x, y) && on(x - 1, y) && on(x + 1, y) && on(x, y - 1) && on(x, y + 1)) return [x, y] as [number, number];
    return null;
  }, button.id);
  expect(onRing).not.toBeNull();
  await page.mouse.click(...onRing!);
  await expect(page.getByTestId('piece-size')).toContainText('1 piece');
  expect(await page.locator('.art-piece.on').getAttribute('data-piece')).toBe(button.id);
  await page.getByTestId('artwork-solid').click();
  await expect(page.getByRole('alert').filter({ hasText: /overlap|could not|invalid/i })).toHaveCount(0);
  const solid = await snap(page, stampId);
  expect(solid.pieces.find((p) => p.id === button.id)!.holes).toBe(0);
  expect(solid.error).toBeUndefined();

  // One undo brings the hole back; the 3D solid follows.
  await page.getByTestId('undo').click();
  const back = await snap(page, stampId);
  expect(back.pieces.find((p) => p.id === button.id)!.holes).toBe(1);
  expect(back.error).toBeUndefined();
});

test('shell: views, panels and theme are remembered', async ({ page }) => {
  await expect(page.getByTestId('workspace')).toHaveAttribute('data-view', '3d');
  await page.keyboard.press('2');
  await expect(page.getByTestId('workspace')).toHaveAttribute('data-view', '2d');
  await expect(page.getByTestId('status-mode')).toHaveText('2D artwork');
  await expect(page.getByTestId('artwork-view')).toContainText('Make a cookie set first');

  await page.getByTestId('theme-toggle').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByTestId('toggle-left').click();
  await expect(page.locator('.parts-window .tree')).toHaveCount(0);
  await page.getByTestId('toggle-right').click();
  await expect(page.locator('.props-window')).toHaveCount(0);

  await page.reload();
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
  await expect(page.getByTestId('workspace')).toHaveAttribute('data-view', '2d');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('.parts-window .tree')).toHaveCount(0);

  // The 3D view comes back with its viewport intact.
  await page.getByTestId('view-3d').click();
  await page.getByTestId('toggle-left').click();
  await openAdd(page);
  await page.getByTestId('add-box').press('Enter');
  await expect(page.getByTestId('selection-size')).toContainText('mm');
});

test('placement modes: the preview and the drop agree for auto, free with an offset, and the selected stamp behind another object', async ({ page }) => {
  type V = { pickPlate: (e: { clientX: number; clientY: number }) => number[] | null; dropPreviewDrawn: () => { at: number[]; face: number; ghost: number } | null };
  const stampId = await addSet(page);
  await openAdd(page);
  const PRIM = 'application/x-charm-studio-primitive';
  const fire = async (type: string, mime: string, value: string, x: number, y: number, altKey = false) => page.dispatchEvent('[data-testid="viewport"]', type, {
    dataTransfer: await page.evaluateHandle(([m, v]) => { const d = new DataTransfer(); d.setData(m!, v!); return d; }, [mime, value]), clientX: x, clientY: y, altKey, bubbles: true,
  });
  const grab = async (id: string) => page.getByTestId(id).dispatchEvent('dragstart', { dataTransfer: await page.evaluateHandle(() => new DataTransfer()) });
  const preview = () => page.evaluate(() => (window as unknown as { __charmStudio: { viewport: V } }).__charmStudio.viewport.dropPreviewDrawn());
  const last = () => page.evaluate(() => {
    const p = (window as unknown as { __charmStudio: { docStore: { project: { rootIds: string[]; nodes: Record<string, { kind: string; transform: { position: number[] } }> } } } }).__charmStudio.docStore.project;
    const n = p.nodes[p.rootIds[p.rootIds.length - 1]!]!;
    return { count: p.rootIds.length, kind: n.kind, position: n.transform.position };
  });
  // A screen point over empty plate, and the exact plate point under it.
  const empty = await page.evaluate(() => {
    const vp = (window as unknown as { __charmStudio: { viewport: V & { pick: (e: object, h: boolean) => unknown } } }).__charmStudio.viewport;
    const el = document.querySelector('[data-testid="viewport"]')!.getBoundingClientRect();
    for (let y = el.bottom - 150; y > el.top + 120; y -= 7) for (let x = el.left + 60; x < el.right - 60; x += 11) {
      const e = { clientX: x, clientY: y };
      if (document.elementFromPoint(x, y)?.tagName !== 'CANVAS' || vp.pick(e, true)) continue;
      const at = vp.pickPlate(e);
      if (at && Math.abs(at[0]!) < 100 && Math.abs(at[1]!) < 100) return { x, y, at };
    }
    return null;
  });
  expect(empty).not.toBeNull();
  const before = (await last()).count;

  // Free, 2.5 mm off: the exact point under the pointer, not the grid.
  await page.getByTestId('place-mode').selectOption('free');
  await page.getByTestId('place-offset').fill('2.5');
  await grab('add-box');
  await fire('dragover', PRIM, 'box', empty!.x, empty!.y);
  await expect(page.getByTestId('drop-hint')).toHaveText(/Box at the pointer, 2\.5 mm off/);
  const shown = (await preview())!;
  await fire('drop', PRIM, 'box', empty!.x, empty!.y);
  await expect.poll(async () => (await last()).count).toBe(before + 1);
  const free = await last();
  expect(free.position[2]).toBeCloseTo(2.5, 4);
  expect(shown.at[0]).toBeCloseTo(empty!.at[0]!, 3);
  expect(shown.at[1]).toBeCloseTo(empty!.at[1]!, 3);
  expect(shown.at[2]).toBeCloseTo(2.5, 3);

  // Selected, with the cutter selected: pointed at empty space there is nothing to put artwork on, and nothing is added.
  await page.getByTestId('place-mode').selectOption('selected');
  await page.evaluate(() => {
    const cs = (window as unknown as { __charmStudio: Hook }).__charmStudio;
    const nodes = cs.docStore.project.nodes as unknown as Record<string, { id: string; kind: string }>;
    cs.actions.setSelection([Object.values(nodes).find((n) => n.kind === 'cutter')!.id]);
  });
  await openAdd(page);
  await grab('art-shape-heart');
  await fire('dragover', ART_SHAPE, 'heart', empty!.x, empty!.y);
  await expect(page.getByTestId('drop-hint')).toHaveText(/Point at Probe cutter/);
  expect(await preview()).toBeNull();

  // Selected, with the stamp selected: artwork lands on it through the pointer.
  await page.evaluate((id) => (window as unknown as { __charmStudio: Hook }).__charmStudio.actions.setSelection([id]), stampId);
  await page.evaluate(() => (window as unknown as { __charmStudio: Hook }).__charmStudio.actions.fitSelection());
  await page.waitForTimeout(600);
  const vb = (await page.getByTestId('viewport').boundingBox())!;
  const [cx, cy] = [vb.x + vb.width / 2, vb.y + vb.height / 2];
  await fire('dragover', ART_SHAPE, 'heart', cx, cy);
  await expect(page.getByTestId('drop-hint')).toHaveText('Part of the stamp picture');
  const pieces = (await snap(page, stampId)).pieces.length;
  await fire('drop', ART_SHAPE, 'heart', cx, cy);
  await expect.poll(async () => (await snap(page, stampId)).pieces.length).toBeGreaterThan(pieces);
  expect((await snap(page, stampId)).error).toBeUndefined();
});
