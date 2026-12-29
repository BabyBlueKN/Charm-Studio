/**
 * The print check in Get ready to print (W-62b): a T needs support under its arms, the colour map and "Show me" point there, and
 * turned the way that needs least support it prints without support. Also for a 3D model opened from a file, and how long it takes.
 */
import AxeBuilder from './axe';
import { expect, test, type Page } from '@playwright/test';
import { openTools } from './ribbon';

type Drawn = { id: string; triangles: number[]; focus: number; hidden: boolean } | null;
type Studio = {
  docStore: unknown;
  commands: Record<string, (...args: unknown[]) => string>;
  actions: { setSelection(ids: string[]): void };
  kernel: { whenIdle(): Promise<boolean> };
  useApp: { getState(): { project: { rootIds: string[] } } };
  viewport: { classMapDrawn(): Drawn; cameraView(): { target: number[]; direction: number[]; half: number } };
};

const T = [[0, 0], [6, 0], [6, 20], [18, 20], [18, 26], [-12, 26], [-12, 20], [0, 20]];
const mirror = [false, false, false];

const drawn = (page: Page) => page.evaluate(() => (window as unknown as { __charmStudio: Studio }).__charmStudio.viewport.classMapDrawn());
const view = (page: Page) => page.evaluate(() => (window as unknown as { __charmStudio: Studio }).__charmStudio.viewport.cameraView());

async function ready(page: Page) {
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
}

/** Open Get ready to print and wait for the verdict and the map; logs how long that took. */
async function openCheck(page: Page, label: string, verdict: string | RegExp) {
  await openTools(page, 'arrange', 'rb-way-up');
  await expect(page.getByTestId('rb-way-up')).toBeEnabled();
  const start = Date.now();
  await page.getByTestId('rb-way-up').click();
  const panel = page.getByRole('dialog', { name: 'Get ready to print' });
  await expect(panel.getByTestId('check-verdict')).toHaveText(verdict, { timeout: 90_000 });
  await expect.poll(() => drawn(page), { timeout: 30_000 }).not.toBeNull();
  const section = panel.getByTestId('print-check');
  console.log(`PRINT CHECK ${label}: ${Date.now() - start} ms from opening the dialog to the map; ${await section.getAttribute('data-ms')} ms in the worker for ${await section.getAttribute('data-triangles')} triangles`);
  return panel;
}

test('a T needs support under its arms; Show me points there, and turned the least-support way it prints without support', async ({ page }) => {
  test.setTimeout(240_000);
  await ready(page);
  const id = await page.evaluate(async ({ outer, mirror }) => {
    const cs = (window as unknown as { __charmStudio: Studio }).__charmStudio;
    const id = cs.commands.addProfile!(cs.docStore, { name: 'Tee', regions: [{ outer, holes: [] }], height: 6, transform: { position: [0, 0, 0], rotation: [90, 0, 0], mirror } });
    cs.actions.setSelection([id]);
    await cs.kernel.whenIdle();
    return id;
  }, { outer: T, mirror });
  const panel = await openCheck(page, 'T', 'Needs support in 2 places');
  const map = await drawn(page);
  // Its own surface is hidden under the map; amber under the arms, nothing red.
  expect(map).toMatchObject({ id, hidden: true, focus: 0 });
  expect(map!.triangles[1]).toBeGreaterThan(0);
  expect(map!.triangles[3]).toBe(0);
  await expect(panel.getByRole('list', { name: 'Colours on the part' })).toHaveText(/Prints well.*Hangs over/);
  const first = panel.getByTestId('check-issue-0');
  await expect(first).toContainText('Hangs over');
  await expect(first).toContainText('Needs support');
  await expect(first).toContainText('Nearly flat with nothing under it');
  await expect(first).toContainText('72 mm² · 20 mm above the plate');
  await expect(panel.getByTestId('check-issue-1')).toContainText('Hangs over');
  // Made in Charm: the chamfer is offered in words.
  await expect(panel.getByTestId('check-chamfer')).toContainText('chamfer');

  // Show me: the place is drawn over the part, and the view looks up at it from below.
  const before = await view(page);
  await panel.getByTestId('check-show-0').click();
  await expect.poll(async () => (await drawn(page))?.focus).toBeGreaterThan(0);
  const after = await view(page);
  expect(after.direction[2]).toBeLessThan(0);
  expect(after.target).not.toEqual(before.target);
  await expect(first).toHaveClass(/\bon\b/);

  for (const theme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: theme });
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    const scan = await new AxeBuilder({ page }).include('dialog').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    console.log(`A11Y print check ${theme}:`, JSON.stringify(scan.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])));
    expect(scan.violations.map((v) => v.id)).toEqual([]);
    // The map follows the theme and stays.
    await expect.poll(() => drawn(page)).not.toBeNull();
  }
  await page.emulateMedia({ colorScheme: 'light' });

  // Turned the way that needs least support: checked again, and fine.
  await panel.getByTestId('check-turn').click();
  await expect(panel.getByTestId('check-verdict')).toHaveText('Prints without support', { timeout: 90_000 });
  await expect.poll(async () => (await drawn(page))?.triangles.slice(1)).toEqual([0, 0, 0]);
  await expect(panel.getByTestId('check-turn')).toHaveCount(0);
  await expect(panel.getByTestId('check-issue-0')).toHaveCount(0);
  // The Way up list, supports and extras are still there.
  await expect(panel.getByTestId('way-pick-0')).toBeVisible({ timeout: 60_000 });
  await expect(panel.getByLabel('Supports in the 3MF')).toBeVisible();

  // Closed: the map goes, and the part is drawn as before.
  await panel.getByRole('button', { name: 'Close', exact: true }).click();
  await expect.poll(() => drawn(page)).toBeNull();
});

test('a ball of export detail is checked in a worker: time from opening to the map', async ({ page }) => {
  test.setTimeout(240_000);
  await ready(page);
  await page.evaluate(async (mirror) => {
    const cs = (window as unknown as { __charmStudio: Studio }).__charmStudio;
    const id = cs.commands.addPrimitive!(cs.docStore, 'sphere', { params: { width: 40, depth: 40, height: 40 }, transform: { position: [0, 0, 20], rotation: [0, 0, 0], mirror } });
    cs.actions.setSelection([id]);
    await cs.kernel.whenIdle();
  }, mirror);
  const panel = await openCheck(page, 'ball 40 mm', /^Needs support in \d+ places?$/);
  await expect(panel.getByTestId('check-issue-0')).toContainText('Hangs over');
  const map = await drawn(page);
  expect(map!.triangles.reduce((s, n) => s + n, 0)).toBeGreaterThan(1000);
});

test('a 3D model opened from a file is checked too, without the chamfer', async ({ page }) => {
  test.setTimeout(240_000);
  await ready(page);
  // The T as an STL: its triangles, every one with corners of its own.
  const corners = (y: number) => T.map(([x, z]) => [x!, y, z!]);
  const front = corners(0), back = corners(6), caps = [0, 1, 2, 0, 2, 7, 5, 6, 7, 5, 7, 2, 5, 2, 3, 5, 3, 4], tris: number[][][] = [];
  for (let t = 0; t < caps.length; t += 3) {
    tris.push([front[caps[t]!]!, front[caps[t + 1]!]!, front[caps[t + 2]!]!], [back[caps[t]!]!, back[caps[t + 2]!]!, back[caps[t + 1]!]!]);
  }
  for (let i = 0; i < T.length; i++) {
    const j = (i + 1) % T.length;
    tris.push([front[i]!, back[j]!, front[j]!], [front[i]!, back[i]!, back[j]!]);
  }
  const stl = ['solid tee', ...tris.map((t) => ['facet normal 0 0 0', 'outer loop', ...t.map((p) => 'vertex ' + p.join(' ')), 'endloop', 'endfacet'].join('\n')), 'endsolid tee'].join('\n');
  // Into the open design, with its size asked; from My designs one model opens at Prepare.
  await page.getByTestId('open-input').setInputFiles({ name: 'tee.stl', mimeType: 'model/stl', buffer: Buffer.from(stl) });
  await expect(page.getByTestId('shape-height')).toBeVisible();
  await page.getByTestId('open-shapes').click();
  // The shapes arrive from their worker a moment later, as a design of their own, with nothing chosen.
  const roots = () => page.evaluate(() => {
    const p = (window as unknown as { __charmStudio: { useApp: { getState(): { project: { rootIds: string[]; nodes: Record<string, { kind: string }> } } } } }).__charmStudio.useApp.getState().project;
    return p.rootIds.map((id) => p.nodes[id]!.kind);
  });
  await expect.poll(roots, { timeout: 60_000 }).toEqual(['mesh']);
  await page.evaluate(async () => {
    const cs = (window as unknown as { __charmStudio: Studio }).__charmStudio;
    cs.actions.setSelection([cs.useApp.getState().project.rootIds[0]!]);
    await cs.kernel.whenIdle();
  });
  const panel = await openCheck(page, 'T from an STL', 'Needs support in 2 places');
  await expect(panel.getByTestId('check-issue-0')).toContainText('72 mm² · 20 mm above the plate');
  await expect(panel.getByTestId('check-turn')).toBeVisible();
  await expect(panel.getByTestId('check-chamfer')).toHaveCount(0);
});
