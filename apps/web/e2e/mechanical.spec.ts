/** Holes for hardware (docs/design/MECHANICAL.md): placed with a click, another size, too little plastic, moved, undone, in an opened model, saved. */
import AxeBuilder from './axe';
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { toEdit, toPrint } from './places';
import { openTools, ribbonTool } from './ribbon';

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

interface Hole { type: string; size: string; point: number[]; holeMm: number; depthMm: number | null; insertMm: number }
const id = (page: Page, name: string) => page.getByTestId(name);
const holes = (page: Page) => page.evaluate(() => { const n = Object.values(window.__charmStudio!.docStore!.project.nodes)[0] as unknown as { features?: { kind: string }[]; holes?: { list: unknown[] } }; return (n.holes?.list ?? n.features?.filter((f) => f.kind === 'hardware') ?? []) as unknown; }) as Promise<Hole[]>;
const volume = (page: Page) => page.evaluate(() => { const s = (window.__charmStudio!.useApp as unknown as { getState: () => { project: unknown; resultsProject: unknown; results: Map<string, { volume: number | null }> } }).getState(); return s.resultsProject === s.project ? Math.round([...s.results.values()][0]?.volume ?? 0) : -1; });
const seen = (page: Page, at: [number, number, number]) => page.evaluate((at) => { const vp = window.__charmStudio!.viewport as unknown as { screenPoint(p: number[]): [number, number]; renderer: { domElement: HTMLElement } }, r = vp.renderer.domElement.getBoundingClientRect(), [x, y] = vp.screenPoint(at); return [r.left + x, r.top + y] as [number, number]; }, at);
const look = async (page: Page) => { await page.evaluate(() => (window.__charmStudio!.viewport as unknown as { fit(b: unknown, d: number[]): void }).fit({ min: [-20, -20, 0], max: [20, 20, 20] }, [0.4, -1, 1])); await page.waitForTimeout(600); };
const sound = async (page: Page, state: string) => { const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze(); expect.soft(violations.flatMap((v) => v.nodes.map((n) => [v.id, n.target, n.failureSummary])), state).toEqual([]); };
/** A block of 40 x 40 x 20 mm. */
async function block(page: Page) {
  await page.evaluate(() => (window.__charmStudio as unknown as { actions: { addPrimitive(k: string): unknown } }).actions.addPrimitive('box'));
  await page.evaluate(() => { const a = window.__charmStudio as unknown as { docStore: { project: { nodes: object }; transact(l: string, f: (d: { nodes: Record<string, { params: Record<string, number>; transform: { position: number[] } }> }) => void): void } }; a.docStore.transact('Size', (d) => { const n = Object.values(d.nodes)[0]!; Object.assign(n.params, { width: 40, depth: 40, height: 20 }); n.transform.position = [0, 0, 0]; }); });
  await expect.poll(() => volume(page)).toBe(32_000);
  await look(page);
}

test('an insert goes in with one click, gets another size, says when the wall is thin, moves and goes again', async ({ page }) => {
  test.setTimeout(120_000);
  await block(page);
  await ribbonTool(page, 'mechanical', 'rb-hole-insert');
  await expect(id(page, 'hole-hint')).toBeVisible();
  const top = await seen(page, [0, 0, 20]);
  await page.mouse.move(top[0] - 30, top[1]); await page.mouse.move(...top, { steps: 4 });
  await page.screenshot({ path: test.info().outputPath('1-pointer.png') });
  await page.mouse.click(...top);
  await expect.poll(() => holes(page)).toMatchObject([{ type: 'insert', size: 'M3', holeMm: 4, depthMm: 6.7 }]);
  await expect(id(page, 'hole-panel')).toBeVisible();
  await expect.poll(() => volume(page)).toBe(31_915); // 85 mm3 less: a cylinder of 4 x 6.7 mm with its small slope
  await expect(id(page, 'hole-walls')).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('2-placed.png') });
  await sound(page, 'panel');

  // Larger, then beside the edge: too little plastic, and a size that fits is offered.
  await id(page, 'hole-size-M5').click();
  await expect.poll(async () => (await holes(page))[0]!.holeMm).toBe(6.4);
  await id(page, 'hole-right').fill('14.5'); await id(page, 'hole-right').press('Enter');
  await expect(id(page, 'hole-walls')).toContainText('2 mm of plastic is left beside the hole. An M5 insert needs 2.6 mm');
  await page.screenshot({ path: test.info().outputPath('3-thin.png') });
  await id(page, 'hole-smaller').click();
  await expect(id(page, 'hole-walls')).toHaveCount(0);
  expect((await holes(page))[0]!.size).toBe('M4');

  // One step back each, and the hole that is open follows.
  await page.keyboard.press('Control+z');
  await expect(id(page, 'hole-size-M5')).toHaveAttribute('aria-pressed', 'true');
  await expect(id(page, 'hole-walls')).toBeVisible();

  // Dragged over the top; done; opened again by a click on it.
  const from = await seen(page, [14.5, 0, 20]), to = await seen(page, [-8, 6, 20]);
  await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move(...to, { steps: 8 }); await page.mouse.up();
  await expect.poll(async () => { const [x, y, z] = (await holes(page))[0]!.point; return Math.hypot(x! + 8, y! - 6) < 1 && Math.abs(z! - 20) < 1e-6; }).toBe(true);
  await page.keyboard.press('Escape');
  await expect(id(page, 'hole-panel')).toHaveCount(0);
  await expect.poll(() => volume(page)).toBeLessThan(32_000);
  await page.mouse.click(...await seen(page, (await holes(page))[0]!.point.map((v, d) => v - (d === 2 ? 1 : 0)) as [number, number, number]));
  await expect(id(page, 'hole-panel')).toBeVisible();
  await id(page, 'hole-delete').click();
  await expect.poll(() => volume(page)).toBe(32_000);
  expect(await holes(page)).toEqual([]);
});

test('every other kind can be placed, and a nut slides in from the side', async ({ page }) => {
  test.setTimeout(120_000);
  await block(page);
  let n = 0;
  for (const [type, at] of [['through', [-14, -8, 20]], ['countersunk', [0, -8, 20]], ['counterbored', [14, -8, 20]], ['tapped', [-14, 10, 20]], ['nut', [6, 10, 20]]] as const) {
    await ribbonTool(page, 'mechanical', `rb-hole-${type}`);
    await page.mouse.click(...await seen(page, at as unknown as [number, number, number]));
    await expect.poll(async () => (await holes(page)).length).toBe(++n);
    await expect(id(page, 'hole-error')).toHaveCount(0);
  }
  const before = await volume(page);
  await id(page, 'hole-nut-from-side').click();
  await expect.poll(() => volume(page)).toBeGreaterThan(0);
  await expect.poll(() => volume(page)).not.toBe(before);
  await id(page, 'hole-own').click();
  await id(page, 'hole-at').fill('5'); await id(page, 'hole-at').press('Enter');
  await expect(id(page, 'hole-usual')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('4-kinds.png') });
  await sound(page, 'nut panel');
  await id(page, 'hole-done').click();
  await expect(id(page, 'feature-history')).toContainText('Flat head M3');
  await id(page, 'feature-history').getByTestId('feat-hardware-open').first().click();
  await expect(id(page, 'hole-panel')).toContainText('Screw hole');
});

test('an opened 3D model takes holes too, keeps them when saved, and is whole again without them', async ({ page }) => {
  test.setTimeout(120_000);
  // A block of 40 x 40 x 20 as a file of triangles.
  const c = [-20, 20].flatMap((x) => [-20, 20].flatMap((y) => [0, 20].map((z) => [x, y, z]))), faces = [[0, 1, 3], [0, 3, 2], [4, 6, 7], [4, 7, 5], [0, 4, 5], [0, 5, 1], [2, 3, 7], [2, 7, 6], [0, 2, 6], [0, 6, 4], [1, 5, 7], [1, 7, 3]];
  const stl = `solid block\n${faces.map((f) => `facet normal 0 0 0\nouter loop\n${f.map((v) => `vertex ${c[v]!.join(' ')}`).join('\n')}\nendloop\nendfacet`).join('\n')}\nendsolid block\n`;
  await id(page, 'open-input').setInputFiles({ name: 'block.stl', mimeType: 'model/stl', buffer: Buffer.from(stl) });
  await page.getByRole('dialog').getByRole('button', { name: 'Open', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (Object.values(window.__charmStudio!.docStore!.project.nodes)[0] as { kind?: string } | undefined)?.kind)).toBe('mesh');
  const plain = await page.evaluate(() => (Object.values(window.__charmStudio!.docStore!.project.nodes)[0] as unknown as { positions: string }).positions);
  await page.evaluate(() => (window.__charmStudio!.viewport as unknown as { fitShown(): void }).fitShown());
  await look(page);
  await openTools(page, 'mechanical', 'rb-hole-counterbored');
  await id(page, 'rb-hole-counterbored').click();
  const box = await page.evaluate(() => { const s = (window.__charmStudio!.useApp as unknown as { getState: () => { results: Map<string, { bounds: { min: number[]; max: number[] }; localBounds: { max: number[] } }> } }).getState(), r = [...s.results.values()][0]!; return { ...r.bounds, top: r.localBounds.max[2]! }; });
  await page.mouse.click(...await seen(page, [(box.min[0]! + box.max[0]!) / 2, (box.min[1]! + box.max[1]!) / 2, box.max[2]!]));
  await expect.poll(() => holes(page), { timeout: 30_000 }).toMatchObject([{ type: 'counterbored', size: 'M3' }]);
  // On the top that was clicked, not on the face behind it.
  expect((await holes(page))[0]!.point[2]).toBeCloseTo(box.top, 3);
  await id(page, 'hole-size-M4').click();
  await expect.poll(async () => (await holes(page))[0]!.size, { timeout: 20_000 }).toBe('M4');
  await expect(id(page, 'hole-panel')).toHaveAttribute('aria-busy', 'false');
  await page.screenshot({ path: test.info().outputPath('5-model.png') });
  await expect(id(page, 'hole-walls')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(id(page, 'holes-on-part')).toBeVisible();
  await id(page, 'holes-on-part').getByRole('button', { name: 'Change Round head M4' }).click();
  await page.keyboard.press('Delete');
  await expect.poll(() => page.evaluate(() => (Object.values(window.__charmStudio!.docStore!.project.nodes)[0] as unknown as { positions: string }).positions)).toBe(plain);
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await holes(page)).length).toBe(1);

  // A thread in a model that is mirrored is cut the other way round in the same step, so that an ordinary bolt still goes in; undo takes both back.
  await page.evaluate(() => { const a = window.__charmStudio as unknown as { docStore: { project: { nodes: Record<string, object> } }; useApp: { setState(s: object): void } }; a.useApp.setState({ selection: Object.keys(a.docStore.project.nodes) }); });
  await page.keyboard.press('Escape');
  await openTools(page, 'mechanical', 'rb-hole-threaded');
  await id(page, 'rb-hole-threaded').click();
  await page.mouse.click(...await seen(page, [(box.min[0]! + box.max[0]!) / 2 + 12, (box.min[1]! + box.max[1]!) / 2 + 12, box.max[2]!]));
  await expect.poll(async () => (await holes(page)).length, { timeout: 30_000 }).toBe(2);
  await page.keyboard.press('Escape');
  const left = () => page.evaluate(() => { const n = Object.values(window.__charmStudio!.docStore!.project.nodes)[0] as unknown as { transform: { mirror: boolean[] }; holes: { left?: true } }; return [n.transform.mirror.filter(Boolean).length % 2 === 1, n.holes.left ?? false]; });
  expect(await left()).toEqual([false, false]);
  await page.evaluate(() => { const a = window.__charmStudio as unknown as { docStore: { project: { nodes: Record<string, object> } }; actions: { mirrorSelection(axis: number): Promise<void> }; useApp: { setState(s: object): void } }; a.useApp.setState({ selection: Object.keys(a.docStore.project.nodes) }); void a.actions.mirrorSelection(0); });
  await expect.poll(left, { timeout: 30_000 }).toEqual([true, true]);
  await page.keyboard.press('Control+z');
  await expect.poll(left).toEqual([false, false]);
});

test('a bolt lands on the plate, gets another head and size, and the nut that fits comes with it', async ({ page }) => {
  test.setTimeout(150_000);
  type Part = { type: string; size: string | null; head?: string; wideMm?: number; lengthMm?: number; lying?: boolean };
  const parts = () => page.evaluate(() => Object.values(window.__charmStudio!.docStore!.project.nodes).filter((n) => (n.kind as string) === 'mechanical').map((n) => ({ name: n.name, ...(n as unknown as { part: object }).part }))) as Promise<(Part & { name: string })[]>;
  const built = () => page.evaluate(() => { const s = (window.__charmStudio!.useApp as unknown as { getState: () => { project: unknown; resultsProject: unknown; results: Map<string, { volume: number | null; error?: string }> } }).getState(); return s.resultsProject === s.project ? [...s.results.values()].filter((r) => (r.volume ?? 0) > 0 && !r.error).length : -1; });
  await ribbonTool(page, 'mechanical', 'rb-mech-bolt');
  await expect.poll(built, { timeout: 40_000 }).toBe(1);
  expect(await parts()).toMatchObject([{ name: 'Bolt M8 × 20', head: 'hex', lying: false }]);
  await id(page, 'mech-head-button').click();
  await id(page, 'mech-size-M10').click();
  await id(page, 'mech-length').fill('16'); await id(page, 'mech-length').press('Enter');
  await expect.poll(parts).toMatchObject([{ name: 'Bolt M10 × 16', size: 'M10', head: 'button', lengthMm: 16, lying: true }]);
  await sound(page, 'bolt panel');
  // Numbers that cannot be made are said in words, and the bolt stays as it was.
  await id(page, 'mech-own').click();
  await id(page, 'mech-head-wide').fill('9'); await id(page, 'mech-head-wide').press('Enter');
  await expect(id(page, 'mech-wrong')).toContainText('wider than the bolt');
  expect((await parts())[0]!.size).toBe('M10');
  await sound(page, 'own numbers');
  await id(page, 'mech-partner').click();
  await expect.poll(async () => (await parts()).map((p) => p.name)).toEqual(['Bolt M10 × 16', 'Nut M10']);
  await expect.poll(built, { timeout: 40_000 }).toBe(2);
  await page.screenshot({ path: test.info().outputPath('6-bolt-and-nut.png') });
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await parts()).length).toBe(1);
});

test('a threaded hole goes into a block', async ({ page }) => {
  await block(page);
  await ribbonTool(page, 'mechanical', 'rb-hole-threaded');
  await page.mouse.click(...await seen(page, [0, 0, 20]));
  await expect.poll(() => holes(page)).toMatchObject([{ type: 'threaded', size: 'M8' }]);
  await expect(id(page, 'hole-error')).toHaveCount(0);
  // Until the new shape is there the volume counts as -1.
  await expect.poll(async () => { const v = await volume(page); return v > 30_000 && v < 31_500; }, { timeout: 40_000 }).toBe(true);
  await sound(page, 'threaded hole panel');
});

test('a gear gets other teeth and a hole for its shaft, and a second one stands where they turn together', async ({ page }) => {
  test.setTimeout(150_000);
  const gears = () => page.evaluate(() => Object.values(window.__charmStudio!.docStore!.project.nodes).map((n) => ({ name: n.name, x: n.transform.position[0], ...(n as unknown as { part: { teeth: number; slant: string; hole: string; lean: number } }).part })));
  await ribbonTool(page, 'mechanical', 'rb-mech-gear');
  await expect(id(page, 'gear-fields')).toBeVisible();
  await expect.poll(gears).toMatchObject([{ name: 'Gear, 20 teeth', slant: 'straight', hole: 'round' }]);
  await expect(id(page, 'gear-pair')).toContainText('2 times slower');
  await expect(id(page, 'gear-apart')).toHaveText(/^60 mm$/);
  await sound(page, 'gear panel');
  await id(page, 'gear-teeth').fill('12'); await id(page, 'gear-teeth').press('Enter');
  await id(page, 'gear-slant-arrow').click();
  await id(page, 'gear-hole-flat').click();
  await expect.poll(gears).toMatchObject([{ name: 'Gear, 12 teeth', slant: 'arrow', hole: 'flat' }]);
  // A shaft that is too thick is said in words, and the gear stays as it was.
  await id(page, 'gear-size-1').click();
  await id(page, 'gear-shaft-12').click();
  await expect(id(page, 'gear-wrong')).toContainText('too wide');
  await id(page, 'gear-size-2').click();
  await id(page, 'gear-other-teeth').fill('24'); await id(page, 'gear-other-teeth').press('Enter');
  await id(page, 'gear-place-runs').click();
  await id(page, 'gear-add').click();
  await expect.poll(async () => (await gears()).length).toBe(2);
  const [a, b] = await gears();
  expect(b!.lean).toBe(-a!.lean);
  expect(b!.x - a!.x).toBeGreaterThan(36);
  expect(b!.x - a!.x).toBeLessThan(42);
  await page.screenshot({ path: test.info().outputPath('7-gears.png') });
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await gears()).length).toBe(1);
});

test('a screw post, a knob and a hinge are changed in their panels, and the hinge gets its other half', async ({ page }) => {
  test.setTimeout(150_000);
  const parts = () => page.evaluate(() => Object.values(window.__charmStudio!.docStore!.project.nodes).map((n) => ({ name: n.name, part: (n as unknown as { part: unknown }).part })));
  await ribbonTool(page, 'mechanical', 'rb-mech-post');
  await expect(id(page, 'fitting-fields')).toBeVisible();
  await expect.poll(parts).toMatchObject([{ name: 'Screw post M3 × 10', part: { ribs: 4, wideMm: 9.2 } }]);
  await sound(page, 'post panel');
  await id(page, 'post-size-M4').click();
  await expect.poll(parts).toMatchObject([{ name: 'Screw post M4 × 11', part: { wideMm: 12.6 } }]);
  await id(page, 'post-hold-through').click();
  await expect.poll(parts).toMatchObject([{ name: 'Spacer M4 × 11', part: { ribs: 0 } }]);

  await ribbonTool(page, 'mechanical', 'rb-mech-knob');
  await expect(id(page, 'knob-wide')).toBeVisible();
  await id(page, 'knob-hold-shaft').click();
  await id(page, 'knob-shape-round').click();
  await expect.poll(async () => (await parts())[1]).toMatchObject({ name: 'Knob', part: { shape: 'round', hole: null, shaft: { holeMm: 6.2 } } });
  await sound(page, 'knob panel');

  await ribbonTool(page, 'mechanical', 'rb-mech-hinge');
  await expect(id(page, 'hinge-long')).toBeVisible();
  await id(page, 'hinge-pin-1.75').click();
  await sound(page, 'hinge panel');
  await id(page, 'hinge-other').click();
  await expect.poll(async () => (await parts()).slice(2)).toMatchObject([{ name: 'Hinge', part: { half: 'outer', pinMm: 2 } }, { part: { half: 'inner', pinMm: 2 } }]);
  await page.screenshot({ path: test.info().outputPath('8-others.png') });
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await parts()).length).toBe(3);
});

test('a seat for a ball bearing goes into a block', async ({ page }) => {
  await block(page);
  await ribbonTool(page, 'mechanical', 'rb-hole-bearing');
  await page.mouse.click(...await seen(page, [0, 0, 20]));
  await expect.poll(() => holes(page)).toMatchObject([{ type: 'bearing', size: '608', holeMm: 18.5, depthMm: null }]);
  await expect(id(page, 'hole-error')).toHaveCount(0);
  // 22.25 mm wide and 7 deep, then 18.5 mm through the other 13.
  await expect.poll(async () => { const v = await volume(page); return v > 25_600 && v < 25_900; }).toBe(true);
  await id(page, 'hole-fit-close').click();
  await expect.poll(async () => (await holes(page))[0]).toMatchObject({ topMm: 22.1 });
  await sound(page, 'bearing panel');
});

test('what holds a thread prints solid: said on the Print page, in its file, and in a file that cannot carry it', async ({ page }) => {
  test.setTimeout(300_000);
  await block(page);
  await ribbonTool(page, 'mechanical', 'rb-hole-insert');
  await page.mouse.click(...await seen(page, [0, 0, 20]));
  await expect.poll(() => holes(page)).toMatchObject([{ type: 'insert', size: 'M3' }]);
  // Nearer to the side than the ring is wide, and still enough for the insert.
  await id(page, 'hole-right').fill('16'); await id(page, 'hole-right').press('Enter');
  await expect(id(page, 'hole-ring')).toContainText('Beside the hole there is 2 mm of plastic');
  await expect(id(page, 'hole-walls')).toHaveCount(0);
  await id(page, 'hole-middle').click();
  await expect(id(page, 'hole-ring')).toHaveCount(0);
  await id(page, 'hole-done').click();

  await page.evaluate(() => void (window.__charmStudio as unknown as { actions: { exportStl(only: boolean): Promise<void> } }).actions.exportStl(false));
  await expect(page.getByText('It cannot say that the plastic round the screw hole prints solid.')).toBeVisible({ timeout: 60_000 });

  // Taller afterwards: the hole goes up with its face, and so does the solid plastic.
  await page.evaluate(() => { const a = window.__charmStudio as unknown as { docStore: { project: { rootIds: string[] } }; commands: { setParams(s: unknown, id: string, p: object): void } }; a.commands.setParams(a.docStore, a.docStore.project.rootIds[0]!, { height: 35 }); });
  await toPrint(page);
  await expect(id(page, 'print-solid')).toContainText('Solid plastic round 1 screw hole.', { timeout: 90_000 });
  await sound(page, 'print page');
  await expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 });
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 90_000 }), id(page, 'print-save').click()]), parts = strFromU8(unzipSync(readFileSync((await d.path())!))['Metadata/model_settings.config']!);
  expect(parts.match(/solid round the thread/g)).toHaveLength(1);
  expect(parts).toMatch(/subtype="modifier_part"/);
});
