/** Pose (docs/design/POSE_TOOL.md): two clicks and a drag lift an arm, on a figure made up for the tests; Undo and Redo, by keyboard, what goes along by hand, and an arm that has grown together with the skirt. */
import { mkdirSync, readFileSync } from 'node:fs';
import AxeBuilder from './axe';
import { expect, test, type Page } from '@playwright/test';
import { toEdit, toSplit } from './places';
import { poseObj } from './poseFile';
import { split } from './balls';
import { side } from './side';

const errors: string[] = [];
test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1280, height: 800 } });
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toHaveText(/^(Kernel ready|Ready)/, { timeout: 60_000 });
  await toEdit(page);
});
test.afterEach(() => expect(errors, 'console errors').toEqual([]));

type P = [number, number, number];
const id = (page: Page, name: string) => page.getByTestId(name);
/** Pictures to look over, only when asked for. */
const snap = async (page: Page, name: string) => { if (process.env.POSE_PICS) { mkdirSync(process.env.POSE_PICS, { recursive: true }); await page.screenshot({ path: `${process.env.POSE_PICS}/${name}.png` }); } };
/** How far left, right and up the figure reaches, as the app has built it; empty while it is busy. */
const reach = (page: Page) => page.evaluate(() => {
  const s = (window.__charmStudio!.useApp as unknown as { getState: () => { project: unknown; resultsProject: unknown; results: Map<string, { bounds?: { min: number[]; max: number[] } }> } }).getState();
  const b = s.resultsProject === s.project ? [...s.results.values()][0]?.bounds : undefined;
  return b ? [b.min[0]!, b.max[0]!, b.max[2]! - b.min[2]!].map((v) => Math.round(10 * v) / 10) : [];
});
const right = async (page: Page) => (await reach(page))[1] ?? 0;
/** The shape in the design, and its steps to undo. */
const shape = (page: Page) => page.evaluate(() => { const s = window.__charmStudio!.docStore as unknown as { project: { nodes: Record<string, { positions: string; paint?: { of: string } }> } }, n = Object.values(s.project.nodes)[0]!; return { positions: n.positions, paint: n.paint?.of }; });
/** Where a place of the figure is on the screen. */
const seen = (page: Page, at: P) => page.evaluate((at) => {
  const vp = window.__charmStudio!.viewport as unknown as { screenPoint(p: number[]): [number, number]; renderer: { domElement: HTMLElement } }, r = vp.renderer.domElement.getBoundingClientRect(), [x, y] = vp.screenPoint(at);
  return [r.left + x, r.top + y] as [number, number];
}, at);
async function figure(page: Page, stuck = false) {
  await id(page, 'open-input').setInputFiles({ name: 'Figure.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(await poseObj(2, stuck)) });
  await id(page, 'open-shapes').click();
  await expect.poll(async () => (await reach(page))[2] ?? 0, { timeout: 60_000 }).toBeGreaterThan(100);
  await page.evaluate(() => { const vp = window.__charmStudio!.viewport as unknown as { fit(b: unknown, d: number[]): void }; vp.fit({ min: [-45, -20, 0], max: [45, 20, 110] }, [0, -1, 0]); });
  await page.waitForTimeout(700);
}
const SHOULDER: P = [16.5, -4.2, 58], HAND: P = [25, -4.2, 33.5];
async function twoClicks(page: Page, start: P, end: P) {
  await page.mouse.click(...await seen(page, start));
  await expect(id(page, 'pose-start')).toBeVisible();
  await page.mouse.click(...await seen(page, end));
}
const middle = async (page: Page, name: string): Promise<[number, number]> => { const b = (await id(page, name).boundingBox())!; return [b.x + b.width / 2, b.y + b.height / 2]; };
const done = (page: Page) => expect(id(page, 'pose-panel')).toHaveAttribute('aria-busy', 'false');

test('an arm is lifted live, taken back with Undo, and turned by keyboard', async ({ page }) => {
  test.setTimeout(120_000);
  await expect(id(page, 'tool-pose')).toBeDisabled();
  await figure(page);
  const before = await shape(page), wide = await right(page);
  await id(page, 'tool-pose').click();
  await expect(id(page, 'pose-says')).toContainText('Click where the movement starts');
  await expect(id(page, 'tool-move')).toHaveAttribute('aria-pressed', 'false');
  await snap(page, '1-start');
  await twoClicks(page, SHOULDER, HAND);
  await expect(id(page, 'pose-end')).toBeVisible();
  await snap(page, '2-found');
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(violations.flatMap((v) => v.nodes.map((n) => [v.id, n.target, n.failureSummary]))).toEqual([]);

  // Up and out: the design changes when the pointer lets go, not before.
  const [x, y] = await middle(page, 'pose-end'), [, up] = await seen(page, [40, -4, 58]);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 60, y - 40, { steps: 5 });
  await page.mouse.move(x + 90, up, { steps: 8 });
  await page.waitForTimeout(100);
  await snap(page, '3-dragging');
  expect((await shape(page)).positions).toBe(before.positions);
  await page.mouse.up();
  await expect.poll(async () => (await shape(page)).positions !== before.positions).toBe(true);
  await done(page);
  await expect.poll(() => right(page)).toBeGreaterThan(wide + 8);
  await snap(page, '4-made');
  const lifted = await shape(page);
  // The colours are the same, and the other arm stays where it was.
  expect(lifted.paint).toBe(before.paint);
  expect((await reach(page))[0]).toBeCloseTo(-wide, 0);

  // One drag is one step; the handle goes back with it, and forward again.
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await shape(page)).positions === before.positions).toBe(true);
  await expect(id(page, 'pose-back')).toBeDisabled();
  await expect.poll(async () => Math.abs((await middle(page, 'pose-end'))[1] - y)).toBeLessThan(2);
  await page.keyboard.press('Control+Shift+z');
  await expect.poll(async () => (await shape(page)).positions === lifted.positions).toBe(true);
  await expect(id(page, 'pose-back')).toBeEnabled();

  // By keyboard, several presses are one step.
  await id(page, 'pose-end').focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown');
  await expect.poll(async () => (await shape(page)).positions !== lifted.positions).toBe(true);
  await done(page);
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await shape(page)).positions === lifted.positions).toBe(true);

  await id(page, 'pose-back').click();
  await expect.poll(async () => (await shape(page)).positions === before.positions).toBe(true);
  await id(page, 'pose-done').click();
  await expect(id(page, 'pose-panel')).toHaveCount(0);
});

test('the whole arm turns at the shoulder; a click at the elbow moves only what is below it', async ({ page }) => {
  test.setTimeout(120_000);
  await figure(page);
  const before = await shape(page);
  /** How far the elbow and the upper arm went up, mm. */
  const up = () => page.evaluate((was) => {
    const read = (text: string) => new Float32Array(Uint8Array.from(atob(text), (c) => c.charCodeAt(0)).buffer), now = read(Object.values((window.__charmStudio!.docStore as unknown as { project: { nodes: Record<string, { positions: string }> } }).project.nodes)[0]!.positions), old = read(was);
    let low = Infinity, left = Infinity, right = -Infinity;
    for (let i = 0; i < old.length; i += 3) { low = Math.min(low, old[i + 2]!); left = Math.min(left, old[i]!); right = Math.max(right, old[i]!); }
    const mean = (x0: number, x1: number, z0: number, z1: number) => { let n = 0, sum = 0; for (let i = 0; i < old.length; i += 3) { const x = old[i]! - (left + right) / 2, z = old[i + 2]! - low; if (x > x0 && x < x1 && z > z0 && z < z1) { n++; sum += now[i + 2]! - old[i + 2]!; } } return n ? sum / n : NaN; };
    return { elbow: mean(17, 25, 43, 49), upper: mean(14, 21, 51, 54) };
  }, before.positions);
  const lift = async (name: string) => {
    const [x, y] = await middle(page, 'pose-end'), [tx, ty] = await seen(page, [38, -4, 60]);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move((x + tx) / 2 + 15, (y + ty) / 2 + 15, { steps: 5 });
    await page.mouse.move(tx, ty, { steps: 6 });
    await page.waitForTimeout(100);
    await snap(page, name + '-dragging');
    await page.mouse.up();
    await expect.poll(async () => (await shape(page)).positions !== before.positions).toBe(true);
    await done(page);
    await snap(page, name + '-made');
  };
  await id(page, 'tool-pose').click();
  await twoClicks(page, SHOULDER, HAND);
  await expect(id(page, 'pose-end')).toBeVisible();
  await snap(page, 'G-found');
  await lift('G-shoulder');
  const whole = await up();
  expect(whole.elbow).toBeGreaterThan(9);
  expect(whole.upper).toBeGreaterThan(3);
  await id(page, 'pose-back').click();
  await expect.poll(async () => (await shape(page)).positions === before.positions).toBe(true);
  await id(page, 'pose-next').click();
  await twoClicks(page, [20.8, -3.7, 46], HAND);
  await expect(id(page, 'pose-end')).toBeVisible();
  await lift('G-elbow');
  const lower = await up();
  expect(Math.abs(lower.upper)).toBeLessThan(0.01);
  expect(lower.elbow).toBeLessThan(3);
});

test('a head is turned about its own length, softly, and a part of it is told to stay', async ({ page }) => {
  test.setTimeout(120_000);
  await figure(page);
  const before = await shape(page);
  await id(page, 'tool-pose').click();
  await twoClicks(page, [0, -4.6, 67], [0, -16, 80]);
  await expect(id(page, 'pose-end')).toBeVisible();
  await id(page, 'pose-turn').fill('40');
  await id(page, 'pose-turn').press('Enter');
  await expect.poll(async () => (await shape(page)).positions !== before.positions).toBe(true);
  await done(page);
  await snap(page, '5-head');
  const turned = await shape(page);
  await id(page, 'pose-more').click();
  await id(page, 'pose-soft').fill('30');
  await id(page, 'pose-soft').press('Enter');
  await expect.poll(async () => (await shape(page)).positions !== turned.positions).toBe(true);
  await done(page);
  const soft = await shape(page);
  await id(page, 'pose-stays').click();
  await snap(page, '6-brush');
  const [x, y] = await seen(page, [0, -4, 95]);
  await page.mouse.move(x - 15, y);
  await page.mouse.down();
  await page.mouse.move(x + 15, y, { steps: 6 });
  await page.mouse.up();
  await expect(id(page, 'pose-unpaint')).toBeVisible();
  await expect.poll(async () => (await shape(page)).positions !== soft.positions).toBe(true);
  await done(page);
  await snap(page, '7-painted');
  // Undo takes the stroke back on the screen too, and Redo brings it again.
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await shape(page)).positions === soft.positions).toBe(true);
  await expect(id(page, 'pose-unpaint')).toHaveCount(0);
  await snap(page, '7-undone');
  await page.keyboard.press('Control+Shift+z');
  await expect(id(page, 'pose-unpaint')).toBeVisible();
  await id(page, 'pose-next').click();
  await expect(id(page, 'pose-says')).toContainText('Click where the movement starts');
  await page.keyboard.press('Escape');
  await expect(id(page, 'pose-panel')).toHaveCount(0);
});

test('a file that is asked for right after Done has the last drag in it', async ({ page }) => {
  test.setTimeout(120_000);
  await figure(page);
  const before = await shape(page), wide = await right(page);
  await id(page, 'tool-pose').click();
  await twoClicks(page, SHOULDER, HAND);
  await expect(id(page, 'pose-end')).toBeVisible();
  const [x, y] = await middle(page, 'pose-end'), [, up] = await seen(page, [40, -4, 58]);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 90, up, { steps: 8 });
  await page.mouse.up();
  const file = page.waitForEvent('download');
  // At once, before the exact shape can be there.
  await page.evaluate(async () => {
    const press = (name: string): boolean => { const e = document.querySelector<HTMLElement>(`[data-testid="${name}"]`); e?.click(); return !!e; };
    press('pose-done');
    press('export-menu');
    while (!press('export-stl')) await new Promise((next) => requestAnimationFrame(next));
  });
  const bytes = readFileSync((await (await file).path())!), count = bytes.readUInt32LE(80);
  let most = -Infinity;
  for (let t = 0; t < count; t++) for (let k = 0; k < 3; k++) most = Math.max(most, bytes.readFloatLE(84 + 50 * t + 12 + 12 * k));
  expect((await shape(page)).positions).not.toBe(before.positions);
  expect(most).toBeGreaterThan(wide + 8);
});

test('a bent leg leaves the figure on the plate, and one Undo takes both back', async ({ page }) => {
  test.setTimeout(120_000);
  await figure(page);
  const stands = () => page.evaluate(() => { const n = Object.values((window.__charmStudio!.docStore as unknown as { project: { nodes: Record<string, { positions: string; transform: { position: number[] } }> } }).project.nodes)[0]!, b = [...(window.__charmStudio!.useApp as unknown as { getState: () => { project: unknown; resultsProject: unknown; results: Map<string, { bounds: { min: number[] } }> } }).getState().results.values()][0]!.bounds; return { low: Math.abs(b.min[2]!) < 0.05, z: n.transform.position[2]!, shape: n.positions.length + n.positions.slice(0, 4000) }; });
  const before = await stands(), was = await shape(page);
  // Seen from the side, both legs are behind each other; one is bent forwards, which lifts its foot, and then down past the other.
  await page.evaluate(() => { const vp = window.__charmStudio!.viewport as unknown as { fit(b: unknown, d: number[]): void }; vp.fit({ min: [-45, -40, -10], max: [45, 40, 100] }, [0.5, -1, 0.1]); });
  await page.waitForTimeout(700);
  await id(page, 'tool-pose').click();
  await twoClicks(page, [8, -5.4, 14], [8, -12, 4]);
  await expect(id(page, 'pose-end')).toBeVisible();
  const [x, y] = await middle(page, 'pose-end');
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 25, y + 12, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await shape(page)).positions !== was.positions).toBe(true);
  await done(page);
  await expect.poll(async () => (await reach(page)).length).toBe(3);
  expect((await stands()).low).toBe(true);
  await snap(page, '7b-leg');
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await shape(page)).positions === was.positions).toBe(true);
  expect((await stands()).z).toBe(before.z);
});

test('an arm that has grown together with the skirt is said, moves with the skirt pulled along, and the tool that frees it opens', async ({ page }) => {
  test.setTimeout(120_000);
  await figure(page, true);
  const before = await shape(page);
  await id(page, 'tool-pose').click();
  await twoClicks(page, SHOULDER, HAND);
  await expect(id(page, 'pose-why')).toContainText('has grown to the');
  // The ring stands where the hand reaches the skirt, and turns with the view.
  const ring = await middle(page, 'pose-held'), [hx, hy] = await seen(page, [16, 0, 33]);
  expect(Math.hypot(ring[0] - hx, ring[1] - hy)).toBeLessThan(45);
  await snap(page, '8-grown');
  expect((await shape(page)).positions).toBe(before.positions);
  // It moves all the same and takes the skirt along there; nothing is said while it is moved.
  await expect(id(page, 'pose-why')).toContainText('pulled along');
  await id(page, 'pose-end').focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowUp');
  await expect.poll(async () => (await shape(page)).positions !== before.positions).toBe(true);
  await expect(id(page, 'pose-says')).toContainText(/Moved \d+\.\d mm/);
  await expect(id(page, 'pose-why')).toHaveCount(0);
  await snap(page, '8-pulled');
  await id(page, 'pose-back').click();
  await expect.poll(async () => (await shape(page)).positions === before.positions).toBe(true);
  await id(page, 'pose-free').click();
  await expect(id(page, 'free-says').or(id(page, 'free-go')).first()).toBeVisible({ timeout: 60_000 });
  await snap(page, '9-free');
});

/** Names and places of the parts in the design. */
const partsNow = (page: Page) => page.evaluate(() => { const p = (window.__charmStudio!.docStore as unknown as { project: { rootIds: string[]; nodes: Record<string, { name: string; positions: string }> } }).project; return p.rootIds.map((i) => ({ name: p.nodes[i]!.name, positions: p.nodes[i]!.positions })); });
const calm = (page: Page) => expect(id(page, 'shared-busy')).toHaveCount(0, { timeout: 120_000 });

test('of a split model the whole figure is posed, and Close or Undo brings its parts back as they were', async ({ page }) => {
  test.setTimeout(120_000);
  await split(page);
  await toEdit(page);
  await calm(page);
  await expect(id(page, 'tool-pose')).toBeEnabled({ timeout: 60_000 });
  await expect.poll(async () => (await partsNow(page)).length, { timeout: 60_000 }).toBe(2);
  const was = await partsNow(page);
  for (const end of ['close', 'undo'] as const) {
    await id(page, 'tool-pose').click();
    await expect(id(page, 'pose-split')).toContainText('The whole figure is here');
    await calm(page);
    expect(await partsNow(page)).toHaveLength(1);
    if (end === 'close') await id(page, 'pose-done').click(); else await page.keyboard.press('Control+z');
    await expect(id(page, 'pose-panel')).toHaveCount(0);
    await expect.poll(() => partsNow(page)).toEqual(was);
  }
});

test('a split figure is posed: Done cuts it again the same way, Undo brings the old split back, Redo the new one', async ({ page }) => {
  test.setTimeout(480_000);
  await toSplit(page);
  await id(page, 'model-input').setInputFiles({ name: 'Figure.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(await poseObj(2)) });
  await expect(id(page, 'model-split')).toBeVisible({ timeout: 60_000 });
  await expect(id(page, 'model-busy')).toHaveCount(0, { timeout: 120_000 });
  await side(page, 'cut', 'tool-split');
  await id(page, 'tool-split').click({ timeout: 30_000 });
  await expect(id(page, 'plan-cut')).toBeEnabled({ timeout: 200_000 });
  await id(page, 'plan-cut').click();
  await expect(id(page, 'auto-stop')).toBeVisible();
  await expect(id(page, 'auto-stop')).toHaveCount(0, { timeout: 200_000 });
  await expect(id(page, 'model-busy')).toHaveCount(0, { timeout: 200_000 });
  await toEdit(page);
  await calm(page);
  await expect.poll(async () => (await partsNow(page)).length, { timeout: 120_000 }).toBeGreaterThan(4);
  await calm(page);
  const was = await partsNow(page);
  await snap(page, 'split-1-parts');

  await id(page, 'tool-pose').click();
  await calm(page);
  expect(await partsNow(page)).toHaveLength(1);
  await page.evaluate(() => { const vp = window.__charmStudio!.viewport as unknown as { fit(b: unknown, d: number[]): void }; vp.fit({ min: [-45, -20, 0], max: [45, 20, 110] }, [0, -1, 0]); });
  await page.waitForTimeout(700);
  await twoClicks(page, [21, -3.6, 46], HAND);
  await expect(id(page, 'pose-end')).toBeVisible();
  await snap(page, 'split-2-whole');
  await id(page, 'pose-end').focus();
  for (let i = 0; i < 6; i++) await page.keyboard.press('Shift+ArrowRight');
  await expect(id(page, 'pose-back')).toBeEnabled();
  await done(page);
  await snap(page, 'split-3-posed');
  const view = () => page.evaluate(() => JSON.stringify((window.__charmStudio!.viewport as unknown as { cameraView(): { target: number[]; direction: number[] } }).cameraView(), (_, v: unknown) => (typeof v === 'number' ? Math.round(10 * v) / 10 : v))), seenFrom = await view();
  await id(page, 'pose-done').click();
  await expect(id(page, 'shared-busy')).toBeVisible();
  await expect(page.getByText('made again in the new pose')).toBeVisible({ timeout: 240_000 });
  await calm(page);
  expect(await partsNow(page)).toHaveLength(was.length);
  const now = await partsNow(page);
  expect(now.map((p) => p.name)).toEqual(was.map((p) => p.name));
  expect(now).not.toEqual(was);
  // And one looks at it from the same place.
  expect(await view()).toBe(seenFrom);
  await snap(page, 'split-4-cut-again');

  await page.keyboard.press('Control+z');
  await calm(page);
  await expect.poll(async () => JSON.stringify(await partsNow(page)) === JSON.stringify(was), { timeout: 60_000 }).toBe(true);
  await page.keyboard.press('Control+Shift+z');
  await calm(page);
  await expect.poll(async () => JSON.stringify(await partsNow(page)) === JSON.stringify(now), { timeout: 60_000 }).toBe(true);
});

test('the menu to save stays open when the exact shape arrives, and the last key press counts', async ({ page }) => {
  test.setTimeout(120_000);
  await figure(page);
  const before = await shape(page);
  await id(page, 'tool-pose').click();
  await twoClicks(page, SHOULDER, HAND);
  await id(page, 'pose-end').focus();
  await page.keyboard.press('Shift+ArrowRight');
  // Before the key press is let go by itself, and before the shape can be there.
  await page.evaluate(() => { for (const name of ['pose-done', 'export-menu']) document.querySelector<HTMLElement>(`[data-testid="${name}"]`)!.click(); });
  await expect.poll(async () => (await shape(page)).positions).not.toBe(before.positions);
  await expect(id(page, 'pose-making')).toHaveCount(0);
  // The figure is chosen after Done, and the open menu knows it.
  await expect(id(page, 'export-stl-some')).toBeEnabled();
  const file = page.waitForEvent('download');
  await id(page, 'export-stl').click();
  await file;
  // Any other change still closes it.
  await id(page, 'export-menu').click();
  await expect(id(page, 'context-menu')).toBeVisible();
  await page.evaluate(() => { document.querySelector<HTMLElement>('[data-testid="undo"]')!.click(); });
  await expect(id(page, 'context-menu')).toHaveCount(0);
});
