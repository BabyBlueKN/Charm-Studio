/** Part two hands (docs/design/PART_HANDS.md): three clicks part the grown-together hands of a figure made up for the tests; the other hand, the brush, Undo, and Pose after it. */
import { mkdirSync } from 'node:fs';
import Module from 'manifold-3d';
import AxeBuilder from './axe';
import { expect, test, type Page } from '@playwright/test';
import { claspedFigure } from '../../../packages/mesh/test/claspedFigure';
import { toEdit } from './places';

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
const snap = async (page: Page, name: string) => { if (process.env.POSE_PICS) { mkdirSync(process.env.POSE_PICS, { recursive: true }); await page.screenshot({ path: `${process.env.POSE_PICS}/${name}.png` }); } };
/** The figure as a file: sleeves blue, all below them the color of skin. The lowest place of it is put on the plate. */
async function clasped(): Promise<{ file: string; low: number }> {
  const wasm = await Module();
  wasm.setup();
  const { positions: p, indices: x } = claspedFigure(wasm, false, 1), v: string[] = [], f: string[] = [];
  let low = Infinity;
  for (let i = 2; i < p.length; i += 3) low = Math.min(low, p[i]!);
  for (let t = 0; t < x.length; t += 3) {
    const k = v.length, c = (p[3 * x[t]! + 2]! + p[3 * x[t + 1]! + 2]! + p[3 * x[t + 2]! + 2]!) / 3 < 36 ? '0.95 0.75 0.62' : '0.15 0.3 0.75';
    for (let i = 0; i < 3; i++) { const a = 3 * x[t + i]!; v.push(`v ${p[a]!.toFixed(4)} ${p[a + 2]!.toFixed(4)} ${(-p[a + 1]!).toFixed(4)} ${c}`); }
    f.push(`f ${k + 1} ${k + 2} ${k + 3}`);
  }
  return { file: [...v, ...f].join('\n'), low };
}
const shape = (page: Page) => page.evaluate(() => { const s = window.__charmStudio!.docStore as unknown as { project: { nodes: Record<string, { positions: string; indices: string; paint?: { of: string } }> } }, n = Object.values(s.project.nodes)[0]!; return { positions: n.positions, triangles: Math.floor((n.indices.replace(/=+$/, '').length * 3) / 4 / 12), of: n.paint?.of ?? '' }; });
const seen = (page: Page, at: P) => page.evaluate((at) => {
  const vp = window.__charmStudio!.viewport as unknown as { screenPoint(p: number[]): [number, number]; renderer: { domElement: HTMLElement } }, r = vp.renderer.domElement.getBoundingClientRect(), [x, y] = vp.screenPoint(at);
  return [r.left + x, r.top + y] as [number, number];
}, at);
/** What color the middle of the picture has at a place. */
const look = (page: Page, from: number[]) => page.evaluate((from) => { const vp = window.__charmStudio!.viewport as unknown as { fit(b: unknown, d: number[]): void }; vp.fit({ min: [-14, -24, 0], max: [14, 0, 26] }, from); }, from).then(() => page.waitForTimeout(700));

test('three clicks part two hands, Undo joins them again, and the arms can be posed after it', async ({ page }) => {
  test.setTimeout(240_000);
  const { file, low } = await clasped(), back: P = [-1.5, -20 + 4.6, 26 - low];
  await id(page, 'open-input').setInputFiles({ name: 'Figure.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(file) });
  await id(page, 'open-shapes').click();
  await expect.poll(async () => { try { return (await shape(page)).triangles; } catch { return 0; } }, { timeout: 60_000 }).toBeGreaterThan(5000);
  await expect(id(page, 'tool-pose')).toBeEnabled({ timeout: 60_000 });
  await look(page, [0, -1, 0]);
  const before = await shape(page);
  await id(page, 'tool-pose').click();
  await snap(page, '1-pose');
  await id(page, 'pose-hands').click();
  await expect(id(page, 'hands-says')).toContainText('Click the hand');
  await page.mouse.click(...await seen(page, back));
  await expect(id(page, 'hands-part')).toBeVisible({ timeout: 90_000 });
  await snap(page, '2-colors');
  expect((await new AxeBuilder({ page }).include('[data-testid=hands-panel]').analyze()).violations).toEqual([]);
  // The other hand, and back.
  await id(page, 'hands-other').click();
  await page.waitForTimeout(400);
  await snap(page, '3-other');
  await id(page, 'hands-other').click();
  // The brush, and as it was found.
  await id(page, 'hands-more').click();
  await id(page, 'hands-brush-made').click();
  await page.mouse.click(...await seen(page, back));
  await expect(id(page, 'hands-clear')).toBeVisible();
  await page.waitForTimeout(500);
  await snap(page, '4-brush');
  await page.keyboard.press('Escape');
  await expect(id(page, 'hands-brush-made')).toHaveAttribute('aria-pressed', 'false');
  await id(page, 'hands-clear').click();
  await id(page, 'hands-part').click();
  await expect(id(page, 'hands-stop')).toBeVisible();
  await expect(id(page, 'pose-panel')).toBeVisible({ timeout: 180_000 });
  const parted = await shape(page);
  expect(parted.positions).not.toBe(before.positions);
  expect(parted.of).toHaveLength(parted.triangles);
  await expect(id(page, 'pose-says')).toContainText('Click where the movement starts');
  await look(page, [0, -1, 0]);
  await snap(page, '5-front');
  await look(page, [0, 1, 0]);
  await snap(page, '6-palms');
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await shape(page)).positions === before.positions).toBe(true);
  expect((await shape(page)).of).toBe(before.of);
  await page.keyboard.press('Control+y');
  await expect.poll(async () => (await shape(page)).positions === parted.positions).toBe(true);
});
