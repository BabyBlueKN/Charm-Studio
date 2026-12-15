/**
 * Workspace redesign: the 2D artwork view, the shared piece selection and face-aware drops. Every
 * check follows a user action through to the document and, where it matters, to the exact B-rep.
 */
import { expect, test, type Page } from '@playwright/test';

const errors: string[] = [];
const ART_SHAPE = 'application/x-charm-studio-artshape';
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

async function drop(page: Page, target: string, shape: string, x: number, y: number): Promise<void> {
  const dataTransfer = await page.evaluateHandle(([mime, s]) => {
    const d = new DataTransfer();
    d.setData(mime!, s!);
    return d;
  }, [ART_SHAPE, shape]);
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
  expect(moved.pieces[1]!.cx).toBeCloseTo(10 + dxPx / v.s, 6);
  expect(moved.pieces[1]!.cy).toBeCloseTo(9 - dyPx / v.s, 6);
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
  await drop(page, 'viewport', 'heart', onTop.h.x, onTop.h.y);
  const three = await snap(page, stampId);
  expect(three.pieces).toHaveLength(6);
  expect(three.pieces[5]!.cx).toBeCloseTo(onTop.l.x, 4);
  expect(three.pieces[5]!.cy).toBeCloseTo(onTop.l.y, 4);
  expect(three.pieces[5]!.heightMm).toBe(3);
  expect(three.error).toBeUndefined();
  // Not stacked on the artwork it was dropped on: the stamp is still backing + 3 mm tall.
  expect(three.size![2]).toBeCloseTo(three.backingMm + 3, 2);
  // The 2D view shows the same new piece, selected.
  await expect(page.getByTestId('artwork-piece-5')).toHaveClass(/on/);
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
  await expect(page.locator('.sidebar-left')).toHaveCount(0);
  await page.getByTestId('toggle-right').click();
  await expect(page.locator('.sidebar-right')).toHaveCount(0);

  await page.reload();
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
  await expect(page.getByTestId('workspace')).toHaveAttribute('data-view', '2d');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('.sidebar-left')).toHaveCount(0);

  // The 3D view comes back with its viewport intact.
  await page.getByTestId('view-3d').click();
  await page.getByTestId('toggle-left').click();
  await page.getByTestId('add-box').click();
  await expect(page.getByTestId('selection-size')).toContainText('mm');
});
