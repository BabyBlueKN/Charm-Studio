/** W-08: one snapping engine for the 3D handles and the sketch editor too. Real drags; the numbers are worked out by hand. */
import { expect, test, type Page } from '@playwright/test';
import { buildingAids, openSketch } from './ribbon';
import { toEdit } from './places';

type V3 = [number, number, number];
interface Hook {
  docStore: { project: { nodes: Record<string, { params: Record<string, number>; transform: { position: V3; rotation: V3 } }>; rootIds: string[] } };
  commands: { addPrimitive(s: unknown, kind: string): string; setParams(s: unknown, id: string, p: object): void; setTransform(s: unknown, id: string, t: object): void };
  kernel: { whenIdle(): Promise<void> };
  useApp: { setState(s: object): void; getState(): { selection: string[] } };
  viewport: {
    screenPoint(p: V3): [number, number]; setCameraView(v: object): void; setFlat(on: boolean): void; snapDrawn(): number[][]; mmPerPixelAlong(at: V3, way: V3): number;
    camera: { isOrthographicCamera?: boolean; top: number; bottom: number; zoom: number; fov: number; position: { toArray(): V3 } };
    gizmo: { size: number; object: { position: { toArray(): V3 } }; axis: string | null };
    snapGizmo: (d: unknown) => unknown;
  };
}
declare const window: { __charmStudio: Hook };

const errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
});
test.afterEach(() => expect(errors, 'console errors').toEqual([]));

interface Block { size: V3; at: V3; turn?: number }
/** Boxes standing on their middle; the first is selected. */
async function blocks(page: Page, list: Block[], mode = 'translate'): Promise<string[]> {
  return page.evaluate(async ({ list, mode }) => {
    const cs = window.__charmStudio;
    const ids = list.map(({ size: [width, depth, height], at, turn = 0 }) => {
      const id = cs.commands.addPrimitive(cs.docStore, 'box');
      cs.commands.setParams(cs.docStore, id, { ...cs.docStore.project.nodes[id]!.params, width, depth, height });
      cs.commands.setTransform(cs.docStore, id, { position: at, rotation: [0, 0, turn] });
      return id;
    });
    await cs.kernel.whenIdle();
    cs.useApp.setState({ selection: [ids[0]!], gizmoMode: mode });
    return ids;
  }, { list, mode });
}
const look = (page: Page, target: V3, direction: V3, half: number) => page.evaluate((v) => window.__charmStudio.viewport.setCameraView(v), { target, direction: direction.map((v) => v / Math.hypot(...direction)), half });
const part = (page: Page, id: string) => page.evaluate((id) => { const n = window.__charmStudio.docStore.project.nodes[id]!; return { at: n.transform.position, turn: n.transform.rotation, params: n.params }; }, id);
const shown = (page: Page) => page.evaluate(() => ({ lines: window.__charmStudio.viewport.snapDrawn().length / 2, labels: [...document.querySelectorAll('[data-testid="snap-label-3d"]')].map((e) => e.textContent) }));

/** Drag the handle that points along `way` so the pointer goes `mm` along `go`, plus `off` px further on the screen. */
async function drag(page: Page, way: V3, go: V3, mm: number, off = 0, o: { alt?: boolean; hold?: () => Promise<void>; press?: boolean } = {}): Promise<void> {
  await page.waitForTimeout(120);
  const box = (await page.getByTestId('viewport').boundingBox())!;
  const [a, b] = await page.evaluate(({ way, go, mm }) => {
    const v = window.__charmStudio.viewport, c = v.camera, at = v.gizmo.object.position.toArray(), eye = c.position.toArray();
    // The tip of a handle, as three.js sizes them.
    const far = c.isOrthographicCamera ? (c.top - c.bottom) / c.zoom : Math.hypot(...at.map((q, i) => q - eye[i]!)) * ((1.9 * Math.tan((Math.PI * c.fov) / 360)) / c.zoom);
    const tip = at.map((q, i) => q + (way[i]! * 0.5 * far * v.gizmo.size) / 4) as V3;
    return [v.screenPoint(tip), v.screenPoint(tip.map((q, i) => q + go[i]! * mm) as V3)];
  }, { way, go, mm });
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, to = [b[0] + ((b[0] - a[0]) / len) * off, b[1] + ((b[1] - a[1]) / len) * off] as const;
  await page.mouse.move(box.x + a[0] - 2, box.y + a[1] - 2);
  await page.mouse.move(box.x + a[0], box.y + a[1]);
  await expect.poll(() => page.evaluate(() => window.__charmStudio.viewport.gizmo.axis)).not.toBeNull();
  if (o.alt) await page.keyboard.down('Alt');
  await page.mouse.down();
  if (!o.press) await page.mouse.move(box.x + to[0], box.y + to[1], { steps: 10 });
  await o.hold?.();
  await page.mouse.up();
  if (o.alt) await page.keyboard.up('Alt');
  await page.evaluate(() => window.__charmStudio.kernel.whenIdle());
}
const X: V3 = [1, 0, 0], Y: V3 = [0, 1, 0], Z: V3 = [0, 0, 1];
const A: Block = { size: [20, 20, 10], at: [0.4123, 0, 0] }, B: Block = { size: [30, 14, 25], at: [50.3, 7.7, 0] };

test('3D move: a clean gap, edge to edge, on top, and free with Alt; the other directions keep what was typed', async ({ page }) => {
  const [a] = await blocks(page, [A, B]);
  await look(page, [40, 0, 10], [1, -1.4, 1], 70);

  // B begins at x 35.3. With 5 mm between them A ends at 30.3, so its middle is at 20.3.
  await drag(page, X, X, 20.3 - 0.4123, 3, { hold: async () => {
    expect(await shown(page)).toEqual({ lines: 1, labels: ['5 mm'] });
  } });
  expect((await part(page, a!)).at).toEqual([20.3, 0, 0]);
  // Nothing stays drawn, and one undo takes the whole drag back, to the value as it was typed.
  expect(await shown(page)).toEqual({ lines: 0, labels: [] });
  await page.getByTestId('undo').click();
  expect((await part(page, a!)).at).toEqual([0.4123, 0, 0]);

  // Seen from nearer by: the middle of the plate, 0.7 mm beside this one, is a target too.
  await look(page, [20, 5, 10], [0.6, -1, 1.6], 45);
  // B is 14 deep around y 7.7: its front side is at 0.7. A's front side goes there: middle 10.7.
  await drag(page, Y, Y, 10.7, 2, { hold: async () => expect((await shown(page)).lines).toBe(1) });
  expect((await part(page, a!)).at).toEqual([0.4123, 10.7, 0]);

  // On top of B: 25 mm up.
  await drag(page, Z, Z, 25, 3);
  expect((await part(page, a!)).at).toEqual([0.4123, 10.7, 25]);

  // Alt: where the pointer is, neither on the 1 mm grid nor lined up. Letting go of it in the drag brings the snap back.
  await drag(page, Z, Z, -5.5, 0, { alt: true });
  const free = (await part(page, a!)).at;
  expect(free.slice(0, 2)).toEqual([0.4123, 10.7]);
  expect(Math.abs(free[2] - 19.5)).toBeLessThan(0.15);
  await page.getByTestId('undo').click();
  await drag(page, Z, Z, -25, 3, { alt: true, hold: async () => {
    expect((await shown(page)).lines).toBe(0);
    await page.keyboard.up('Alt');
    expect((await shown(page)).lines).toBe(1);
  } });
  expect((await part(page, a!)).at).toEqual([0.4123, 10.7, 0]);

  // A press on a handle without a drag changes nothing, although x is not on the grid.
  await drag(page, X, X, 0, 0, { press: true });
  expect((await part(page, a!)).at).toEqual([0.4123, 10.7, 0]);
});

test('3D move: equal gaps between three parts, and the same pull on the screen at any zoom and turn of the view', async ({ page }) => {
  const [a] = await blocks(page, [{ size: [10, 10, 10], at: [0, 40, 0] }, { size: [10, 10, 10], at: [-40.4, 0, 0] }, { size: [10, 10, 10], at: [40, 0, 0] }]);
  // The snap menu of the status bar: only equal gaps from here.
  await buildingAids(page);
  await page.getByTestId('snap-menu-3d').click();
  for (const k of ['grid', 'edges', 'points']) await page.getByTestId(`snap-${k}`).uncheck();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('snap-panel')).toHaveCount(0);
  await page.evaluate((id) => { const cs = window.__charmStudio; cs.commands.setTransform(cs.docStore, id, { position: [8.3, 0, 0] }); return cs.kernel.whenIdle(); }, a!);

  // The room is from -35.4 to 35: the middle of the part goes to -0.2, with 29.8... on both sides.
  for (const [view, half, flat] of [[[0, -1, 1], 60, false], [[0, -1, 1], 25, false], [[1, -1.2, 0.6], 60, false], [[1, -1.2, 0.6], 60, true]] as const) {
    await page.evaluate((flat) => window.__charmStudio.viewport.setFlat(flat), flat);
    await look(page, [0, 0, 0], [...view], half);
    await drag(page, X, X, -8.5, 4, { hold: async () => {
      expect(await shown(page)).toEqual({ lines: 2, labels: ['30.2 mm', '30.2 mm'] });
    } });
    expect((await part(page, a!)).at).toEqual([-0.2, 0, 0]);
    await page.getByTestId('undo').click();
    // 9 px away nothing holds it.
    await drag(page, X, X, -8.5, 9);
    expect(Math.abs((await part(page, a!)).at[0] + 0.2), `free at ${view}, ${half}`).toBeGreaterThan(0.2);
    await page.getByTestId('undo').click();
  }
});

test('3D turn: steps of 15 degrees and parallel to a neighbour, in the flat view too; Alt is free', async ({ page }) => {
  const [a] = await blocks(page, [{ size: [20, 20, 10], at: [0, 0, 0] }, { size: [30, 14, 10], at: [40, 20, 0], turn: 20 }], 'rotate');
  // The ring about z is grabbed at its near side; the pointer goes along it.
  const near: V3 = [Math.SQRT1_2, -Math.SQRT1_2, 0], along: V3 = [Math.SQRT1_2, Math.SQRT1_2, 0];
  for (const flat of [false, true]) {
    await page.evaluate((flat) => window.__charmStudio.viewport.setFlat(flat), flat);
    await look(page, [0, 0, 0], [1, -1, 1.2], 60);
    // The handles turn 20 / distance radians per mm of the pointer; the flat view turns like one with perspective that shows as much.
    const mm = (deg: number) => page.evaluate((deg) => {
      const { camera: c, gizmo } = window.__charmStudio.viewport, eye = c.position.toArray(), half = (c.top - c.bottom) / 2 / c.zoom;
      const far = c.isOrthographicCamera ? half / Math.tan((40 * Math.PI) / 360) : Math.hypot(...gizmo.object.position.toArray().map((q, i) => q - eye[i]!));
      return ((deg * Math.PI) / 180 / 20) * far;
    }, deg);
    await drag(page, near, along, await mm(31), 0, { hold: async () => expect((await shown(page)).labels).toEqual(['30°']) });
    expect((await part(page, a!)).turn).toEqual([0, 0, 30]);
    await page.getByTestId('undo').click();
    await drag(page, near, along, await mm(20.8), 0, { hold: async () => expect(await shown(page)).toEqual({ lines: 3, labels: ['20°'] }) });
    expect((await part(page, a!)).turn).toEqual([0, 0, 20]);
    await page.getByTestId('undo').click();
    await drag(page, near, along, await mm(36), 0, { alt: true });
    const free = (await part(page, a!)).turn[2];
    expect(Math.abs(free - 36)).toBeLessThan(4);
    expect(free % 15).not.toBe(0);
    await page.getByTestId('undo').click();
  }
});

test('3D resize: to the size of a neighbour, else a round size, and what is shown is what it becomes', async ({ page }) => {
  const [a] = await blocks(page, [A, { size: [30.25, 14, 25], at: [50.3, 7.7, 0] }], 'scale');
  await look(page, [20, 0, 10], [0.5, -1.4, 1], 60);
  /** The pointer goes so far that the side `size` / 2 from the middle would be there. */
  const pull = (page: Page, size: number) => page.evaluate((size) => {
    const v = window.__charmStudio.viewport, at = v.gizmo.object.position.toArray(), eye = v.camera.position.toArray();
    const tip = (0.5 * Math.hypot(...at.map((q, i) => q - eye[i]!)) * 1.9 * Math.tan((Math.PI * v.camera.fov) / 360) * v.gizmo.size) / 4;
    return tip * (size / 20 - 1);
  }, size);
  await drag(page, X, X, await pull(page, 30.1), 0, { hold: async () => expect((await shown(page)).labels).toEqual(['30.25 mm', '30.25 mm']) });
  expect((await part(page, a!)).params).toMatchObject({ width: 30.25, depth: 20, height: 10 });
  await page.getByTestId('undo').click();
  await drag(page, X, X, await pull(page, 26.2), 0, { hold: async () => expect((await shown(page)).labels).toEqual(['26 mm']) });
  expect((await part(page, a!)).params).toMatchObject({ width: 26, depth: 20, height: 10 });
});

// ---- the sketch editor

const px = (page: Page, x: number, y: number) => page.getByTestId('sketch-canvas').evaluate((svg: SVGSVGElement, [x, y]) => {
  const p = svg.createSVGPoint();
  p.x = x!;
  p.y = -y!;
  const q = p.matrixTransform(svg.getScreenCTM()!);
  return [q.x, q.y] as [number, number];
}, [x, y]);
/** Point at (x, y) mm, `off` px right of and above it. */
const pointAt = async (page: Page, x: number, y: number, off = 0) => { const [a, b] = await px(page, x, y); await page.mouse.move(a + off, b - off); };
const clickAt = async (page: Page, x: number, y: number, off = 0) => { await pointAt(page, x, y, off); await page.mouse.down(); await page.mouse.up(); };
const points = (page: Page) => page.locator('[data-testid="sketch-canvas"] circle.sk-pt').evaluateAll((l) => l.map((c) => [Number(c.getAttribute('cx')), -Number(c.getAttribute('cy'))]));
const constraints = (page: Page) => page.getByTestId('sk-constraints').locator('li > span:first-child').allTextContents();

test('sketch: lines join points, land on middles, run straight and level, and get each constraint once', async ({ page }) => {
  await openSketch(page, 'sketch');
  // Off the grid with Alt, so the grid cannot do what the points should.
  await page.keyboard.down('Alt');
  await clickAt(page, 5.37, 2.21);
  await page.keyboard.up('Alt');
  const [first] = await points(page);
  expect(Math.abs(first![0]! - 5.37)).toBeLessThan(0.06);
  // Level with the first point, 3 px off; x on the 1 mm grid.
  await pointAt(page, 30, 2.21, 3);
  await expect(page.getByTestId('sk-guide-y')).toBeAttached();
  await clickAt(page, 30, 2.21, 3);
  // Straight up, then level with that and straight above the first point.
  await clickAt(page, 30, 18, 3);
  await pointAt(page, 5.37, 18, 3);
  await expect(page.getByTestId('sk-guide-x')).toBeAttached();
  await expect(page.getByTestId('sk-guide-y')).toBeAttached();
  await clickAt(page, 5.37, 18, 3);
  // Closing it: the ring marks the point it joins.
  await pointAt(page, 5.37, 2.21, 3);
  await expect(page.getByTestId('sk-snap-point')).toBeAttached();
  await clickAt(page, 5.37, 2.21, 3);
  expect(await points(page)).toEqual([first, [30, first![1]], [30, 18], [first![0], 18]]);
  await expect(page.getByTestId('sk-status')).toHaveText('The shape is closed.');
  await expect(page.getByTestId('sk-freedom')).toContainText('in 4 ways');
  expect((await constraints(page)).sort()).toEqual(['Level', 'Level', 'Upright', 'Upright']);

  // A line from the middle of the bottom side to the middle of the top one is upright. The closed shape ended the Line tool.
  await expect(page.getByTestId('sk-tool-select')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('sk-tool-line').click();
  const middle = (first![0]! + 30) / 2;
  await clickAt(page, middle, first![1]!, 3);
  await clickAt(page, middle, 18, 3);
  const all = await points(page);
  for (const [i, y] of [[4, first![1]!], [5, 18]] as const) {
    expect(all[i]![0]).toBeCloseTo(middle, 9);
    expect(all[i]![1]).toBeCloseTo(y, 9);
  }
  expect((await constraints(page)).filter((c) => c === 'Upright')).toHaveLength(3);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('sketch-dialog')).toBeVisible();
});

test('sketch: a dragged point snaps to the origin and other points, keeps its constraints, and follows the choices of the menu', async ({ page }) => {
  await openSketch(page, 'sketch');
  await clickAt(page, 12, 9);
  await clickAt(page, 33, 15);
  await page.keyboard.press('Escape');
  await page.getByTestId('sk-tool-select').click();
  const drag = async (from: [number, number], to: [number, number], off: number, during?: () => Promise<void>) => {
    await pointAt(page, ...from);
    await page.mouse.down();
    await pointAt(page, (from[0] + to[0]) / 2, (from[1] + to[1]) / 2);
    await pointAt(page, ...to, off);
    await during?.();
    await page.mouse.up();
    await expect(page.getByTestId('sk-status')).not.toContainText('Moving');
  };
  await drag([12, 9], [0, 0], 4, () => expect(page.getByTestId('sk-snap-point')).toBeAttached());
  expect((await points(page))[0]!.map((v) => Math.abs(v))).toEqual([expect.closeTo(0, 6), expect.closeTo(0, 6)]);
  // Level with the other end (y 15), the grid on x.
  await drag([0, 0], [8, 15], 3, () => expect(page.getByTestId('sk-guide-y')).toBeAttached());
  expect((await points(page))[0]).toEqual([expect.closeTo(8, 6), expect.closeTo(15, 6)]);

  // With everything off in the menu the point goes where the pointer goes.
  await page.getByTestId('snap-menu-sketch').click();
  for (const k of ['grid', 'edges', 'points']) await page.getByTestId(`snap-${k}`).uncheck();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('snap-panel')).toHaveCount(0);
  await expect(page.getByTestId('sketch-dialog')).toBeVisible();
  await drag([8, 15], [20, 15], 4, () => expect(page.getByTestId('sk-guide-y')).toHaveCount(0));
  const free = (await points(page))[0]!;
  expect(Math.abs(free[1]! - 15)).toBeGreaterThan(0.1);
  // The choices are the same ones in the other views.
  await page.getByTestId('snap-menu-sketch').click();
  await page.getByTestId('snap-edges').check();
  await page.keyboard.press('Escape');
  await page.getByTestId('sketch-close').click();
  await toEdit(page);
  await buildingAids(page);
  await page.getByTestId('snap-menu-3d').click();
  await expect(page.getByTestId('snap-edges')).toBeChecked();
  await expect(page.getByTestId('snap-points')).not.toBeChecked();
});

/** A closed ring as binary STL: `n` x `m` x 2 triangles, 60 mm across and 20 high. */
function ringStl(n: number, m: number): Buffer {
  const at = (i: number, j: number) => {
    const a = (2 * Math.PI * (i % n)) / n, b = (2 * Math.PI * (j % m)) / m, r = 20 + 10 * Math.cos(b);
    return [r * Math.cos(a), r * Math.sin(a), 10 + 10 * Math.sin(b)];
  };
  const out = Buffer.alloc(84 + 100 * n * m);
  out.writeUInt32LE(2 * n * m, 80);
  let o = 84;
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    const [a, b, c, d] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
    for (const t of [[a, b, c], [a, c, d]]) {
      t.flat().forEach((v, k) => out.writeFloatLE(v!, o + 12 + 4 * k));
      o += 50;
    }
  }
  return out;
}

test('3D move: smooth with 200 parts and beside a part of 400 000 triangles', async ({ page }) => {
  test.setTimeout(180_000);
  await page.getByTestId('open-input').setInputFiles({ name: 'ring.stl', mimeType: 'model/stl', buffer: ringStl(1000, 200) });
  await page.getByTestId('open-shapes').click();
  await expect.poll(() => page.evaluate(() => window.__charmStudio.docStore.project.rootIds.length), { timeout: 60_000 }).toBe(1);
  const row = Array.from({ length: 200 }, (_, i): Block => ({ size: [8, 8, 5], at: [(i % 20) * 12 - 114, Math.floor(i / 20) * 12 + 45, 0] }));
  await blocks(page, row);
  await look(page, [-60, 60, 0], [0.5, -1, 1.2], 70);
  await page.evaluate(() => {
    const v = window.__charmStudio.viewport as unknown as { snapGizmo(d: unknown): unknown; onGizmoStart(ids: string[]): void };
    const { snapGizmo, onGizmoStart } = v, w = window as unknown as { took: number[]; began: number };
    w.took = [];
    v.onGizmoStart = (ids) => { const t = performance.now(); onGizmoStart(ids); w.began = performance.now() - t; };
    v.snapGizmo = (d) => { const t = performance.now(), r = snapGizmo(d); w.took.push(performance.now() - t); return r; };
  });
  for (const way of [X, Y, Z]) await drag(page, way, way, 30, 0);
  const { took, began } = await page.evaluate(() => { const w = window as unknown as { took: number[]; began: number }; return { took: w.took.sort((a, b) => a - b), began: w.began }; });
  const middle = took[Math.floor(took.length / 2)]!, most = took.at(-1)!;
  console.log(`snapping with 200 parts and 400 000 triangles: start ${began.toFixed(1)} ms, step ${middle.toFixed(2)} ms, slowest of ${took.length} steps ${most.toFixed(1)} ms`);
  expect(took.length).toBeGreaterThan(20);
  // A frame at 60 per second is 16.7 ms.
  expect(middle).toBeLessThan(5);
  expect(began).toBeLessThan(200);
});
