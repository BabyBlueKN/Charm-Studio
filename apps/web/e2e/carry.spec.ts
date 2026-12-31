/**
 * Pick up and place (W-17): one click picks a shape up, it follows the pointer without a button
 * held, a click puts it down. Every check compares what was drawn with what the document and the
 * exact solid say afterwards, to 0.01 mm.
 */
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { openStudio } from './cookiePages';

type V3 = [number, number, number];
interface Transform { position: V3; rotation: V3 }
interface Drawn { at: V3; face: number; ghost: number; solid: boolean; matrix: number[]; grid: number; guides: number }
interface Hook {
  commands: { addPrimitive: (s: unknown, kind: string, o?: unknown) => string; addCookieSet: (s: unknown, o: unknown) => { stampId: string }; setTransform: (s: unknown, id: string, t: object) => void; setLocked: (s: unknown, ids: string[], on: boolean) => void };
  docStore: { project: { rootIds: string[]; nodes: Record<string, { id: string; kind: string; transform: Transform; settings?: { mirror: boolean; backingMm: number }; artwork?: { detail: unknown[]; design?: { entities: { outer: { segments: { start: [number, number] }[] } }[] } } }> } };
  kernel: { whenIdle: () => Promise<unknown> };
  actions: { fitAll: () => void; fitSelection: () => void; setSelection: (ids: string[]) => void };
  useApp: { getState: () => { project: unknown; resultsProject: unknown; results: Map<string, { bounds: { min: V3; max: V3 } }> } };
  viewport: { pick: (e: { clientX: number; clientY: number }, holes: boolean) => { id: string; point: V3; normal: V3 } | null; pickPlate: (e: object) => V3 | null; dropPreviewDrawn: () => Drawn | null };
  carry: { times: number[]; useCarry: { getState: () => { item: { key: string } | null } } };
}
type W = { __charmStudio: Hook };

const errors: string[] = [];
async function open(page: Page) {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText(/ready/i, { timeout: 60_000 });
}
test.beforeEach(({ page }) => open(page));
test.afterEach(() => expect(errors, 'console errors').toEqual([]));

const openAdd = async (p: Page) => { if (!(await p.getByTestId('add-panel').isVisible())) await p.getByTestId('add-panel-open').click(); };
const idle = (page: Page) => page.evaluate(async () => {
  const cs = (window as unknown as W).__charmStudio;
  for (let k = 0; k < 600; k++) {
    await cs.kernel.whenIdle();
    const s = cs.useApp.getState();
    if (s.resultsProject === s.project) return;
    await new Promise((r) => setTimeout(r, 50));
  }
});
const drawn = (page: Page) => page.evaluate(() => (window as unknown as W).__charmStudio.viewport.dropPreviewDrawn());
const inHand = (page: Page) => page.evaluate(() => (window as unknown as W).__charmStudio.carry.useCarry.getState().item?.key ?? null);
const roots = (page: Page) => page.evaluate(() => { const p = (window as unknown as W).__charmStudio.docStore.project; return p.rootIds.map((id) => ({ id, kind: p.nodes[id]!.kind, ...p.nodes[id]!.transform })); });
const bounds = async (page: Page, id: string) => { await idle(page); return page.evaluate((i) => (window as unknown as W).__charmStudio.useApp.getState().results.get(i)!.bounds, id); };
const size = async (page: Page, id: string) => { const b = await bounds(page, id); return b.max.map((v, a) => v - b.min[a]!); };

/** A box off the world's grid, so only its own faces' grids can give the expected places. */
async function addBox(page: Page, size = { width: 40, depth: 40, height: 30 }): Promise<string> {
  const id = await page.evaluate((params) => {
    const cs = (window as unknown as W).__charmStudio;
    const b = cs.commands.addPrimitive(cs.docStore, 'box', { params, offset: [0.3, 0.4, 0] });
    cs.actions.setSelection([]);
    return b;
  }, size);
  await idle(page);
  await page.evaluate(() => (window as unknown as W).__charmStudio.actions.fitAll());
  await page.waitForTimeout(500);
  return id;
}

/** The screen point whose pick on `id` (or on the empty plate) comes nearest to a world point. */
async function spot(page: Page, id: string | null, at: V3, normal?: V3): Promise<{ x: number; y: number; point: V3 }> {
  const found = await page.evaluate(({ id, at, normal }) => {
    const vp = (window as unknown as W).__charmStudio.viewport;
    const el = document.querySelector('.viewport-canvas')!.getBoundingClientRect();
    let best: { x: number; y: number; point: V3; d: number } | null = null;
    const look = (x0: number, y0: number, x1: number, y1: number, step: number) => {
      for (let y = y0; y < y1; y += step) for (let x = x0; x < x1; x += step) {
        const e = { clientX: Math.round(x), clientY: Math.round(y) };
        if (!document.elementFromPoint(e.clientX, e.clientY)?.closest('.viewport-canvas')) continue;
        const h = vp.pick(e, false), point = id ? (h?.id === id ? h.point : null) : h ? null : vp.pickPlate(e);
        if (!point || (normal && h && h.normal.reduce((s, v, a) => s + v * normal[a]!, 0) < 0.99)) continue;
        const d = Math.hypot(...point.map((v, a) => v - at[a]!));
        if (!best || d < best.d) best = { x: e.clientX, y: e.clientY, point, d };
      }
    };
    look(el.left + 4, el.top + 4, el.right - 4, el.bottom - 4, 8);
    const b = best as { x: number; y: number } | null;
    if (b) look(b.x - 8, b.y - 8, b.x + 9, b.y + 9, 1);
    return best as { x: number; y: number; point: V3 } | null;
  }, { id, at, normal });
  expect(found, `a point near ${at.join()} on screen`).not.toBeNull();
  return found!;
}

/** Move there in steps with no button held, and wait until the preview has settled on the exact face. */
async function hover(page: Page, p: { x: number; y: number }): Promise<Drawn> {
  await page.mouse.move(p.x, p.y, { steps: 6 });
  await expect.poll(() => drawn(page)).not.toBeNull();
  let last = '';
  await expect.poll(async () => { const now = JSON.stringify(await drawn(page)); const same = now === last; last = now; return same; }, { intervals: [150] }).toBe(true);
  return JSON.parse(last) as Drawn;
}
const near = (a: readonly number[], b: readonly number[], tol = 0.01) => a.forEach((v, i) => expect(Math.abs(v - b[i]!), `${a.join(', ')} is not ${b.join(', ')}`).toBeLessThanOrEqual(tol));

test('a cylinder picked up with one click lies flat on the top and then the side of a box, at the snapped place', async ({ page }) => {
  const box = await addBox(page);
  await openAdd(page);
  await page.getByTestId('add-cylinder').click();
  expect(await inHand(page)).toBe('solid:cylinder');
  await expect(page.getByTestId('carry-help')).toContainText('Click to put it down');
  expect(await roots(page)).toHaveLength(1);

  // Over the top, 5 mm and 3 mm from its middle: the face's own grid, not the world's.
  const top = await hover(page, await spot(page, box, [5.5, -2.7, 30], [0, 0, 1]));
  expect(top.solid).toBe(true);
  expect(top.ghost).toBeGreaterThan(20);
  expect(top.grid).toBeGreaterThan(20);
  near(top.at, [5.3, -2.6, 30]);
  await expect(page.getByTestId('drop-hint')).toHaveText('Cylinder on the top of Box');
  await expect(page.getByTestId('placing-gap')).toHaveCount(2);

  // Over the front side: it turns to stand on that face, still without a button.
  const at = await spot(page, box, [4.4, -19.6, 17.1], [0, -1, 0]);
  const side = await hover(page, at);
  near(side.at, [4.3, -19.6, 17]);
  near(side.matrix.slice(8, 11), [0, -1, 0], 1e-6);
  await page.mouse.click(at.x, at.y);
  await expect.poll(async () => (await roots(page)).length).toBe(2);
  expect(await inHand(page)).toBeNull();
  await expect.poll(() => drawn(page)).toBeNull();
  const placed = (await roots(page))[1]!;
  expect(placed.kind).toBe('primitive');
  near(placed.position, side.at);
  // The exact solid touches the side and stands out from it.
  const b = await bounds(page, placed.id);
  near([b.max[1]], [-19.6]);
  near([(b.min[0] + b.max[0]) / 2, (b.min[2] + b.max[2]) / 2], [4.3, 17]);

  // One undo step, and redo brings it back.
  await page.keyboard.press('Control+z');
  expect(await roots(page)).toHaveLength(1);
  await page.keyboard.press('Control+Shift+z');
  expect(await roots(page)).toHaveLength(2);
});

test('flush with an edge and in the middle of a face; on the build surface beside it; and on a curved side', async ({ page }) => {
  const box = await addBox(page);
  await openAdd(page);
  await page.getByTestId('add-box').click();
  const centre = await hover(page, await spot(page, box, [0.5, 0.6, 30], [0, 0, 1]));
  near(centre.at, [0.3, 0.4, 30]);
  expect(centre.guides).toBeGreaterThan(0);
  // Its own edge lines up with the edge of the face: 20 mm minus half its width.
  const b0 = await page.evaluate(() => { const p = (window as unknown as W).__charmStudio.docStore.project; return Object.keys(p.nodes).length; });
  expect(b0).toBe(1);
  const p = await spot(page, box, [10.4, 6.5, 30], [0, 0, 1]);
  await hover(page, p);
  await page.mouse.click(p.x, p.y);
  await expect.poll(async () => (await roots(page)).length).toBe(2);
  const small = (await roots(page))[1]!, w = (await size(page, small.id))[0]!;
  near([small.position[0] + w / 2], [20.3]);

  // Beside the box it stands on the build surface, on the world grid.
  await openAdd(page);
  await page.getByTestId('add-cylinder').click();
  await page.mouse.move(700, 400);
  await page.mouse.wheel(0, 600);
  await page.waitForTimeout(400);
  const plate = await spot(page, null, [45.2, -30.2, 0]);
  const on = await hover(page, plate);
  near(on.at, [Math.round(plate.point[0]), Math.round(plate.point[1]), 0]);
  await page.mouse.click(plate.x, plate.y);
  await expect.poll(async () => (await roots(page)).length).toBe(3);
  const cyl = (await roots(page))[2]!;

  // On the round side of that cylinder a box rests on the tangent plane where it touches.
  await idle(page);
  await openAdd(page);
  await page.getByTestId('add-box').click();
  const r = (await size(page, cyl.id))[0]! / 2, a = -Math.PI / 4;
  const curve = await spot(page, cyl.id, [cyl.position[0] + r * Math.cos(a), cyl.position[1] + r * Math.sin(a), 8]);
  const there = await hover(page, curve);
  expect(there.grid).toBeGreaterThan(0);
  await page.mouse.click(curve.x, curve.y);
  await expect.poll(async () => (await roots(page)).length).toBe(4);
  const onCurve = (await roots(page))[3]!;
  near([Math.hypot(onCurve.position[0] - cyl.position[0], onCurve.position[1] - cyl.position[1])], [r]);
});

test('Shift places several, Alt is off the grid, Esc and the right button let go', async ({ page }) => {
  const box = await addBox(page);
  await openAdd(page);
  await page.getByTestId('add-cylinder').click();
  const a = await spot(page, box, [-9.3, -9.3, 30], [0, 0, 1]), b = await spot(page, box, [10.6, 9.1, 30], [0, 0, 1]);
  await page.keyboard.down('Shift');
  await hover(page, a);
  await page.mouse.click(a.x, a.y);
  await expect.poll(async () => (await roots(page)).length).toBe(2);
  expect(await inHand(page)).toBe('solid:cylinder');
  await hover(page, b);
  await page.mouse.click(b.x, b.y);
  await expect.poll(async () => (await roots(page)).length).toBe(3);
  await page.keyboard.up('Shift');
  expect(await inHand(page)).toBe('solid:cylinder');

  // Alt, pressed without moving: the exact point under the pointer.
  const c = await spot(page, box, [13.43, -12.71, 30], [0, 0, 1]);
  const snapped = await hover(page, c);
  await page.keyboard.down('Alt');
  await expect.poll(async () => JSON.stringify((await drawn(page))!.at)).not.toBe(JSON.stringify(snapped.at));
  const free = (await drawn(page))!;
  near(free.at, c.point);
  expect(free.guides).toBe(0);
  await page.mouse.click(c.x, c.y);
  await page.keyboard.up('Alt');
  await expect.poll(async () => (await roots(page)).length).toBe(4);
  near((await roots(page))[3]!.position, c.point);
  expect(await inHand(page)).toBeNull();

  // Esc lets go without adding anything or clearing the selection; so does the right button.
  for (const letGo of [() => page.keyboard.press('Escape'), () => page.mouse.click(a.x, a.y, { button: 'right' })]) {
    await openAdd(page);
    await page.getByTestId('add-sphere').click();
    await hover(page, b);
    await letGo();
    await expect.poll(() => inHand(page)).toBeNull();
    await expect.poll(() => drawn(page)).toBeNull();
    await expect(page.getByTestId('drop-hint')).toHaveCount(0);
    await expect(page.getByTestId('carry-help')).toBeHidden();
    expect(await roots(page)).toHaveLength(4);
  }
  await expect(page.getByTestId('menu-pick-up')).toHaveCount(0);
});

test('an existing object is picked up and put on another face in one undo step; what cannot move says why', async ({ page }) => {
  const box = await addBox(page);
  const cone = await page.evaluate(() => { const cs = (window as unknown as W).__charmStudio; const id = cs.commands.addPrimitive(cs.docStore, 'cone', { offset: [60, -20, 0] }); cs.actions.setSelection([id]); return id; });
  await idle(page);
  await page.evaluate(() => (window as unknown as W).__charmStudio.actions.fitAll());
  await page.waitForTimeout(500);
  const before = await roots(page), coneSize = await size(page, cone);

  // From the menu on the object itself.
  const on = await spot(page, cone, [60, -20, 8]);
  await page.mouse.click(on.x, on.y, { button: 'right' });
  await page.getByTestId('menu-pick-up').click();
  await expect.poll(() => inHand(page)).toBe(`object:${cone}`);
  const at = await spot(page, box, [3.5, -19.6, 12.2], [0, -1, 0]);
  const shown = await hover(page, at);
  near(shown.at, [3.3, -19.6, 12]);
  await page.mouse.click(at.x, at.y);
  await expect.poll(async () => (await roots(page))[1]!.position[0]).not.toBe(60);
  expect(await roots(page)).toHaveLength(2);
  near((await roots(page))[1]!.position, [3.3, -19.6, 12]);
  const now = await bounds(page, cone);
  near([now.max[1], now.max[1] - now.min[1]], [-19.6, coneSize[2]!]);
  await page.keyboard.press('Control+z');
  expect(await roots(page)).toEqual(before);

  // With its key, and let go again: nothing changes.
  await page.keyboard.press('p');
  await expect.poll(() => inHand(page)).toBe(`object:${cone}`);
  await page.keyboard.press('Escape');
  expect(await inHand(page)).toBeNull();
  expect(await roots(page)).toEqual(before);
  await page.evaluate((id) => { const cs = (window as unknown as W).__charmStudio; cs.commands.setLocked(cs.docStore, [id], true); }, cone);
  await page.keyboard.press('p');
  await expect(page.getByText(/is locked\. Unlock it to move it/)).toBeVisible();
  expect(await inHand(page)).toBeNull();
});

/** A round cookie set with a bar and a dot raised on it. */
async function addSet(page: Page): Promise<string> {
  const id = await page.evaluate(async () => {
    const cs = (window as unknown as W).__charmStudio;
    const circle = (cx: number, cy: number, r: number, n = 96) => Array.from({ length: n }, (_, i) => [cx + r * Math.cos((2 * Math.PI * i) / n), cy + r * Math.sin((2 * Math.PI * i) / n)]);
    const detail = [{ outer: [[-18, -16], [18, -16], [18, -13], [-18, -13]], holes: [] }, { outer: circle(10, -4, 3), holes: [] }];
    const ids = cs.commands.addCookieSet(cs.docStore, { name: 'Probe', cutter: true, handle: true, artwork: { detail, silhouette: [{ outer: circle(0, 0, 30), holes: [] }], source: null } });
    cs.actions.setSelection([ids.stampId]);
    return ids.stampId;
  });
  await idle(page);
  await page.evaluate(() => (window as unknown as W).__charmStudio.actions.fitSelection());
  await page.waitForTimeout(600);
  return id;
}
const stamp = (page: Page, id: string) => page.evaluate((i) => {
  const n = (window as unknown as W).__charmStudio.docStore.project.nodes[i]!;
  const box = (ps: [number, number][]) => [0, 1].map((a) => (Math.min(...ps.map((p) => p[a]!)) + Math.max(...ps.map((p) => p[a]!))) / 2);
  return { transform: n.transform, ...n.settings!, middles: (n.artwork!.design?.entities ?? []).map((e) => box(e.outer.segments.map((s) => s.start))) };
}, id);

async function heartOnStamp(page: Page) {
  const id = await addSet(page), s = await stamp(page, id), m = s.mirror ? -1 : 1, [x, y, z] = s.transform.position;
  const before = s.middles.length;
  await openAdd(page);
  await page.getByTestId('art-shape-heart').click();
  // (-7.4, 12.3) on the artwork: the grid point (-7, 12), well away from everything else.
  const at = await spot(page, id, [x + m * -7.4, y + 12.3, z + s.backingMm], [0, 0, 1]);
  const shown = await hover(page, at);
  await expect(page.getByTestId('drop-hint')).toHaveText('Part of the stamp picture');
  expect(shown.ghost).toBeGreaterThan(10);
  expect(shown.grid).toBeGreaterThan(20);
  near(shown.at, [x + m * -7, y + 12, z + s.backingMm]);
  await page.mouse.click(at.x, at.y);
  await expect.poll(async () => (await stamp(page, id)).middles.length).toBeGreaterThan(before);
  near((await stamp(page, id)).middles.at(-1)!, [-7, 12]);
  return id;
}

test('a heart picked up in the Add panel lands on the artwork grid of a stamp in 3D as part of its picture', async ({ page }) => {
  await heartOnStamp(page);
  const cutter = (await roots(page)).find((n) => n.kind === 'cutter')!;
  // A cutter follows its stamp: it is not picked up, in plain words.
  await page.evaluate((i) => (window as unknown as W).__charmStudio.actions.setSelection([i]), cutter.id);
  await page.keyboard.press('p');
  await expect(page.getByText(/A cutter is shaped to fit its stamp/)).toBeVisible();
  expect(await inHand(page)).toBeNull();
});

test('in the 2D view the piece follows the pointer, snaps to the grid, and text is carried as its letters', async ({ page }) => {
  const id = await addSet(page);
  await page.getByTestId('view-2d').click();
  const canvas = page.getByTestId('artwork-canvas');
  await expect(canvas).toHaveAttribute('data-view', /\d/);
  const at = async (x: number, y: number) => {
    const [cx, cy, s] = (await canvas.getAttribute('data-view'))!.split(' ').map(Number) as V3, b = (await canvas.boundingBox())!;
    return [b.x + b.width / 2 + (x - cx) * s, b.y + b.height / 2 - (y - cy) * s] as const;
  };
  await openAdd(page);
  await page.getByTestId('art-shape-heart').click();
  await page.mouse.move(...(await at(-7.3, 12.2)), { steps: 5 });
  await expect(page.getByTestId('carry-ghost')).toHaveAttribute('data-at', '-7 12');
  await page.mouse.click(...(await at(-7.3, 12.2)));
  await expect.poll(async () => (await stamp(page, id)).middles.length).toBeGreaterThan(0);
  near((await stamp(page, id)).middles.at(-1)!, [-7, 12], 1e-6);
  await expect(page.getByTestId('carry-ghost')).toHaveCount(0);

  const n = (await stamp(page, id)).middles.length;
  await openAdd(page);
  await page.getByTestId('art-text').fill('I');
  await page.getByTestId('art-text-add').click();
  await page.mouse.move(...(await at(15.2, 4.1)), { steps: 5 });
  await expect(page.getByTestId('carry-ghost').locator('path')).toHaveCount(1, { timeout: 60_000 });
  // Near the other pieces it may line up with one of them instead of the grid; never far from the pointer.
  const ghost = (await page.getByTestId('carry-ghost').getAttribute('data-at'))!.split(' ').map(Number);
  near(ghost, [15.2, 4.1], 0.8);
  await page.mouse.click(...(await at(15.2, 4.1)));
  await expect.poll(async () => (await stamp(page, id)).middles.length).toBe(n + 1);
  near((await stamp(page, id)).middles.at(-1)!, ghost, 1e-6);
});

type Profile = { kind: string; height: number; name: string };
const node = (page: Page, id: string) => page.evaluate((i) => (window as unknown as W).__charmStudio.docStore.project.nodes[i] as unknown, id);

test('a heart on the side of a stamp is a separate raised shape, and the stamp picture is unchanged', async ({ page }) => {
  const id = await addSet(page), before = JSON.stringify(await node(page, id)), count = (await roots(page)).length;
  const b = await bounds(page, id), mid = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2];
  await openAdd(page);
  await page.getByTestId('art-shape-heart').click();
  // Close in on the front of the round edge, 2 mm up.
  await page.evaluate(([x, y]) => ((window as unknown as W).__charmStudio.viewport as unknown as { fit: (b: object, d: V3) => void }).fit({ min: [x! - 12, y! - 5, 0], max: [x! + 12, y! + 5, 6] }, [0.2, -1, 0.35]), [mid[0]!, b.min[1]] as number[]);
  await page.waitForTimeout(600);
  const at = await spot(page, id, [mid[0]!, b.min[1], 2]);
  const shown = await hover(page, at);
  expect(shown.solid).toBe(true);
  await expect(page.getByTestId('drop-hint')).toContainText('Separate raised shape on the');
  await expect(page.getByTestId('drop-hint')).toContainText('side of Probe stamp');
  await expect(page.getByTestId('carry-warn')).toHaveText('This may stop the stamp from fitting its cutter');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/stamp-side.png` });
  await page.mouse.click(at.x, at.y);
  await expect.poll(async () => (await roots(page)).length).toBe(count + 1);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/stamp-side-placed.png` });
  const heart = (await roots(page)).at(-1)!, made = (await node(page, heart.id)) as Profile;
  expect([made.kind, made.height, made.name]).toEqual(['profile', 3, 'Heart']);
  expect(JSON.stringify(await node(page, id))).toBe(before);
  // The exact solid stands out from the side by its 3 mm, as the ghost showed.
  const h = await bounds(page, heart.id);
  expect(h.min[1]).toBeLessThan(b.min[1] - 2.5);
  expect(h.min[1]).toBeGreaterThan(b.min[1] - 3.5);
  near(heart.position, shown.matrix.slice(12, 15), 0.02);
  // The message takes exactly this step back.
  await page.getByTestId('toast-action').last().click();
  expect(await roots(page)).toHaveLength(count);
  expect(JSON.stringify(await node(page, id))).toBe(before);
});

test('artwork and text stand on any object or the build surface, with no stamp at all', async ({ page }) => {
  const box = await addBox(page);
  await openAdd(page);
  // The Add panel has artwork only beside a stamp: here it is picked up as it does it.
  await expect(page.getByTestId('art-shape-heart')).toHaveCount(0);
  const pickUp = (payload: object, name: string) => page.evaluate(async ([payload, name]) => {
    const path = '/src/state/carry.ts', c = (await import(/* @vite-ignore */ path)) as { artItem: (p: unknown, n: unknown) => unknown; pickUp: (i: unknown) => void };
    c.pickUp(c.artItem(payload, name));
  }, [payload, name] as const);
  await pickUp({ kind: 'shape', shape: 'heart' }, 'Heart');
  const at = await spot(page, box, [4.4, -19.6, 17.1], [0, -1, 0]);
  const shown = await hover(page, at);
  near(shown.at, [4.3, -19.6, 17]);
  await expect(page.getByTestId('drop-hint')).toHaveText('Separate raised shape on the side of Box');
  await page.mouse.click(at.x, at.y);
  await expect.poll(async () => (await roots(page)).length).toBe(2);
  const b = await bounds(page, (await roots(page))[1]!.id);
  near([b.max[1], b.min[1], (b.min[0] + b.max[0]) / 2, (b.min[2] + b.max[2]) / 2], [-19.6, -22.6, 4.3, 17]);

  // The panel is still open for the next one. Text stays editable text.
  await expect(page.getByTestId('add-panel')).toBeVisible();
  await pickUp({ kind: 'text', text: 'Hi' }, '"Hi"');
  const top = await spot(page, box, [-6.6, 5.5, 30], [0, 0, 1]);
  await page.mouse.move(top.x, top.y, { steps: 4 });
  await expect(page.getByTestId('drop-hint')).toHaveText('Separate raised shape on the top of Box', { timeout: 60_000 });
  await expect.poll(async () => (await drawn(page))?.solid).toBe(true);
  await hover(page, top);
  await page.mouse.click(top.x, top.y);
  await expect.poll(async () => (await roots(page)).length).toBe(3);
  const text = (await roots(page))[2]!, t = await bounds(page, text.id);
  expect(text.kind).toBe('text');
  near([t.min[2], t.max[2]], [30, 33]);

  // The keyboard still adds a solid directly.
  await page.getByTestId('add-box').press('Enter');
  await expect.poll(async () => (await roots(page)).length).toBe(4);
  expect(await inHand(page)).toBeNull();
});

test('a surface is kept with H while the pointer moves off it, and let go again', async ({ page }) => {
  const box = await addBox(page);
  await openAdd(page);
  await page.getByTestId('add-cylinder').click();
  const side = await spot(page, box, [0.3, -19.6, 15], [0, -1, 0]), top = await spot(page, box, [5.5, 6.6, 30], [0, 0, 1]);
  await hover(page, side);
  await page.keyboard.press('h');
  await expect(page.getByTestId('carry-keep')).toHaveAttribute('aria-pressed', 'true');
  // Over the top of the box the cylinder still stands on the side, at its upper edge at most.
  const kept = await hover(page, top);
  near(kept.matrix.slice(8, 11), [0, -1, 0], 1e-6);
  near([kept.at[1]], [-19.6]);
  expect(kept.at[2]).toBeLessThanOrEqual(30.001);
  await page.mouse.click(top.x, top.y);
  await expect.poll(async () => (await roots(page)).length).toBe(2);
  near((await roots(page))[1]!.position, kept.at);

  // The button keeps the surface last rested on; pressing it again lets go.
  await page.getByTestId('add-cone').click();
  const left = await spot(page, box, [-15, -19.6, 25], [0, -1, 0]);
  await hover(page, left);
  await page.waitForTimeout(350);
  await page.getByTestId('carry-keep').click();
  expect(near([(await hover(page, top)).at[1]], [-19.6])).toBeUndefined();
  await page.keyboard.press('h');
  near([(await hover(page, await spot(page, box, [-12, 12, 30], [0, 0, 1]))).at[2]], [30]);
});

test('B steps to the surfaces behind: the far side, the underside and the build surface; the view turns while carrying', async ({ page }) => {
  const box = await addBox(page);
  await openAdd(page);
  await page.getByTestId('add-cylinder').click();
  const at = await spot(page, box, [0.3, 0.4, 30], [0, 0, 1]);
  const first = await hover(page, at);
  near([first.matrix[10]!], [1], 1e-6);
  const seen = new Map<string, Drawn>();
  for (let k = 0; k < 4; k++) {
    await page.keyboard.press('b');
    await page.waitForTimeout(400);
    seen.set((await page.getByTestId('drop-hint').innerText()).split('\n')[0]!, (await drawn(page))!);
  }
  const names = [...seen.keys()].join('; ');
  expect(names).toContain('Cylinder on the build surface');
  expect(names).toContain('Cylinder on the top of Box');
  const hidden = [...seen].find(([k]) => /(side|underside) of Box/.test(k));
  expect(hidden, names).toBeTruthy();
  // Step back to the hidden face and place there: exactly where it was drawn.
  for (let k = 0; k < 4 && !(await page.getByTestId('drop-hint').innerText()).startsWith(hidden![0]); k++) { await page.keyboard.press('b'); await page.waitForTimeout(400); }
  const shown = (await drawn(page))!;
  await page.mouse.click(at.x, at.y);
  await expect.poll(async () => (await roots(page)).length).toBe(2);
  near((await roots(page))[1]!.position, shown.at);

  // Turning the view with the right button keeps the shape in hand.
  await page.getByTestId('add-box').click();
  const v = (await page.locator('.viewport-canvas').boundingBox())!, c = [v.x + v.width / 2, v.y + v.height / 2] as const;
  await page.mouse.move(...c);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(c[0] + 40, c[1] - 380, { steps: 8 });
  await page.mouse.up({ button: 'right' });
  await page.waitForTimeout(500);
  expect(await inHand(page)).toBe('solid:box');
  const under = await spot(page, box, [0.3, 0.4, 0], [0, 0, -1]);
  const below = await hover(page, under);
  near([below.matrix[10]!, below.at[2]], [-1, 0], 1e-6);
  await expect(page.getByTestId('carry-warn')).toHaveText('This reaches below the build surface');
});

test('a library shape in hand offers a new cookie set instead', async ({ page }) => {
  await addSet(page);
  await openAdd(page);
  await page.getByTestId('library-pumpkin').click();
  expect(await inHand(page)).toBe('art:library:pumpkin');
  await page.getByTestId('carry-new-set').click();
  await expect(page.getByTestId('import-summary')).toBeVisible({ timeout: 60_000 });
  expect(await inHand(page)).toBeNull();
});

test('a shape stays where it stands when the object under it is resized, and what is beside moves away with what stands on it', async ({ page }) => {
  const box = await addBox(page);
  const put = (o: V3, params: object, kind = 'cylinder') => page.evaluate(([kind, offset, params]) => { const cs = (window as unknown as W).__charmStudio; return cs.commands.addPrimitive(cs.docStore, kind as string, { offset, params }); }, [kind, o, params] as const);
  await openAdd(page);
  const place = async (at: V3, n: V3) => {
    const count = (await roots(page)).length, p = await spot(page, box, at, n);
    await page.getByTestId('add-cylinder').click();
    await hover(page, p);
    await page.mouse.click(p.x, p.y);
    await expect.poll(async () => (await roots(page)).length).toBe(count + 1);
    await idle(page);
    return (await roots(page)).at(-1)!;
  };
  const onTop = await place([5.3, 5.4, 30], [0, 0, 1]), onSide = await place([0.3, -19.6, 15], [0, -1, 0]);
  const beside = await put([50, 0, 0], { width: 20, depth: 20, height: 10 }, 'box');
  await idle(page);
  // Nothing chosen: the properties, which lie over the right of the view, go away.
  await page.evaluate(() => (window as unknown as W).__charmStudio.actions.setSelection([]));
  await page.waitForTimeout(300);
  const p = await spot(page, beside, [(await roots(page)).at(-1)!.position[0], 0.5, 10], [0, 0, 1]);
  await page.getByTestId('add-cone').click();
  await hover(page, p);
  await page.mouse.click(p.x, p.y);
  await expect.poll(async () => (await roots(page)).length).toBe(5);
  await idle(page);
  const rider = (await roots(page)).at(-1)!.id;
  const was = await roots(page), pos = (l: typeof was, id: string) => l.find((n) => n.id === id)!.position;
  await page.evaluate((id) => (window as unknown as W).__charmStudio.actions.setSelection([id]), box);
  await page.getByTestId('param-width').fill('90');
  await page.getByTestId('param-width').press('Enter');
  await idle(page);
  await expect.poll(async () => pos(await roots(page), beside)[0]).toBeGreaterThan(pos(was, beside)[0] + 1);
  const now = await roots(page);
  near((await size(page, box)).slice(0, 1), [90]);
  for (const n of [onTop, onSide]) near(pos(now, n.id), n.position, 1e-9);
  near(pos(now, box), pos(was, box), 1e-9);
  // The cone on the neighbour went along with it.
  near(pos(now, rider).map((v, a) => v - pos(now, beside)[a]!), pos(was, rider).map((v, a) => v - pos(was, beside)[a]!), 1e-6);
  // One step back undoes the size and the move together.
  await page.getByTestId('undo').click();
  await idle(page);
  near(pos(await roots(page), beside), pos(was, beside), 1e-9);
  near((await size(page, box)).slice(0, 1), [40]);
});

/** Whether two things on the page cover each other; false when either is not there. */
const covers = (page: Page, a: string, b: string) => page.evaluate(([a, b]) => {
  const [p, q] = [a, b].map((s) => document.querySelector(s!)?.getBoundingClientRect());
  return !!p?.width && !!q?.width && p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom;
}, [a, b]);
const CUBE = '.view-cube-corner', HELP = '[data-testid="carry-help"]';

/** The whole way through in one tab: hint, view cube, message with Undo, the object list. */
async function walkTab(page: Page, name: string) {
  const id = await heartOnStamp(page);
  const undo = page.getByTestId('toast-action').last();
  await expect(undo).toBeVisible();
  await expect(page.locator('.toast', { has: undo })).toContainText('Heart added to the stamp picture');
  const n = (await stamp(page, id)).middles.length;
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/tab-${name}-placed.png` });
  await undo.click();
  await expect.poll(async () => (await stamp(page, id)).middles.length).toBeLessThan(n);

  // A separate shape on the build surface shows up in the list.
  await openAdd(page);
  const view = page.viewportSize()!;
  for (const size of [view, { width: 1024, height: 768 }]) {
    await page.setViewportSize(size);
    await page.getByTestId('art-shape-star').click();
    await expect(page.getByTestId('carry-help')).toBeVisible();
    expect(await covers(page, HELP, CUBE), `the hint and the view cube at ${size.width}`).toBe(false);
    const [h, v] = [(await page.locator(HELP).boundingBox())!, (await page.getByTestId('workspace').boundingBox())!];
    expect(h.x).toBeGreaterThanOrEqual(v.x);
    expect(h.width).toBeGreaterThan(200);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/tab-${name}-${size.width}.png` });
    await page.keyboard.press('Escape');
  }
  await page.setViewportSize(view);
  await page.waitForTimeout(400);
  await page.getByTestId('art-shape-star').click();
  // The cube still turns the view while a shape is in hand.
  await page.locator('.cube-home').click();
  await page.waitForTimeout(600);
  expect(await inHand(page)).toContain('star');
  const s = await stamp(page, id), [x, y] = s.transform.position, count = (await roots(page)).length;
  const at = await spot(page, null, [x, y - 45, 0]);
  await hover(page, at);
  await expect(page.getByTestId('drop-hint')).toHaveText('Separate raised shape on the build surface');
  await page.mouse.click(at.x, at.y);
  await expect.poll(async () => (await roots(page)).length).toBe(count + 1);
  await page.getByTestId('add-panel-close').click();
  await expect(page.getByTestId('tree-Star')).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/tab-${name}-list.png` });
}

test('in the 3D Editor tab the hint, the view cube, the message and the list work together; what is in hand is let go in another tab', async ({ page }) => {
  await walkTab(page, 'editor');
  await openAdd(page);
  await page.getByTestId('add-box').click();
  expect(await inHand(page)).toBe('solid:box');
  // Another tab lets go of it.
  await page.getByTestId('tab-cookie').click();
  expect(await inHand(page)).toBeNull();
});

test.describe('Cookie Cutter tab, first visit', () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  test('the hint, the view cube, the message and the parts list work together; a ready-made cookie starts a new cookie', async ({ page }) => {
    await walkTab(page, 'cookie');
    await openAdd(page);
    await page.getByTestId('library-pumpkin').click();
    expect(await inHand(page)).toBeNull();
    await expect(page.getByTestId('add-panel')).toHaveCount(0);
  });
});

// Looked at by hand: SHOTS=<folder> saves the ghost on a top, a side and a stamp, light and dark.
test('pictures of carrying, light and dark', async ({ page }) => {
  test.skip(!process.env.SHOTS, 'set SHOTS to a folder to save pictures');
  const box = await addBox(page);
  for (const theme of ['light', 'dark']) {
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; ((window as unknown as W).__charmStudio.viewport as unknown as { setTheme: (t: string) => void }).setTheme(t); }, theme);
    await openAdd(page);
    await page.getByTestId('add-cylinder').click();
    for (const [name, at, n] of [['top', [7.5, -5.7, 30], [0, 0, 1]], ['side', [6.4, -19.6, 17.1], [0, -1, 0]]] as [string, V3, V3][]) {
      await hover(page, await spot(page, box, at, n));
      await page.screenshot({ path: `${process.env.SHOTS}/${theme}-${name}.png` });
    }
    await page.keyboard.press('Escape');
  }
  await page.evaluate(() => { const cs = (window as unknown as W & { __charmStudio: { actions: { deleteSelection: () => void } } }).__charmStudio; cs.actions.setSelection(cs.docStore.project.rootIds); cs.actions.deleteSelection(); });
  const id = await addSet(page), s = await stamp(page, id), [x, y, z] = s.transform.position;
  await page.getByTestId('view-split').click();
  await page.waitForTimeout(500);
  await page.evaluate(() => (window as unknown as W).__charmStudio.actions.fitSelection());
  await page.waitForTimeout(600);
  for (const theme of ['dark', 'light']) {
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; ((window as unknown as W).__charmStudio.viewport as unknown as { setTheme: (t: string) => void }).setTheme(t); }, theme);
    await openAdd(page);
    await page.getByTestId('art-shape-heart').click();
    await hover(page, await spot(page, id, [x + 7.4, y + 12.3, z + s.backingMm], [0, 0, 1]));
    await page.screenshot({ path: `${process.env.SHOTS}/${theme}-stamp.png` });
    const b = (await page.getByTestId('artwork-canvas').boundingBox())!;
    await page.mouse.move(b.x + b.width * 0.4, b.y + b.height * 0.4, { steps: 4 });
    await expect(page.getByTestId('carry-ghost')).toBeVisible();
    await page.screenshot({ path: `${process.env.SHOTS}/${theme}-2d.png` });
    await page.keyboard.press('Escape');
  }
});

test('speed: following the pointer over the jumpsuit set', async ({ page }) => {
  test.skip(!process.env.PERF, 'set PERF=1 to run the benchmark');
  test.setTimeout(10 * 60_000);
  await openStudio(page);
  await page.getByTestId('studio-picture').click();
  await page.getByTestId('import-file').setInputFiles(fileURLToPath(new URL('../../../fixtures/artwork/jumpsuit.jpg', import.meta.url)));
  await expect(page.getByTestId('import-summary')).not.toContainText('updating', { timeout: 120_000 });
  await page.getByTestId('import-add').click();
  await expect.poll(async () => (await roots(page)).length, { timeout: 120_000 }).toBeGreaterThan(1);
  await idle(page);
  await page.evaluate(() => (window as unknown as W).__charmStudio.actions.fitAll());
  await page.waitForTimeout(800);
  const b = (await page.locator('.viewport-canvas').boundingBox())!;
  const report: Record<string, unknown> = {};
  for (const item of ['add-cylinder', 'art-shape-heart']) {
    await openAdd(page);
    await page.getByTestId(item).click();
    await page.evaluate(() => { (window as unknown as W).__charmStudio.carry.times.length = 0; });
    for (let k = 0; k <= 240; k++) await page.mouse.move(b.x + b.width * (0.15 + (0.6 * k) / 240), b.y + b.height * (0.5 + 0.28 * Math.sin(k / 9)));
    await page.waitForTimeout(200);
    const t = await page.evaluate(() => [...(window as unknown as W).__charmStudio.carry.times].sort((p, q) => p - q));
    expect(t.length).toBeGreaterThan(100);
    report[item] = { moves: t.length, medianMs: +t[t.length >> 1]!.toFixed(2), p95Ms: +t[Math.floor(t.length * 0.95)]!.toFixed(2), maxMs: +t.at(-1)!.toFixed(2) };
    expect(t[Math.floor(t.length * 0.95)]!).toBeLessThan(16);
    await page.keyboard.press('Escape');
  }
  console.log(`PERF ${JSON.stringify(report)}`);
});
