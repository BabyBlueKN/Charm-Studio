/**
 * "Check before printing" in the 3D Splitter (CX-49): a figure made here is cut, all its parts are checked, a finding is marked, chosen and
 * turned to, and what was found goes when the parts change. SHOTS=<folder> saves pictures.
 */
import AxeBuilder from './axe';
import { expect, test, type Page } from '@playwright/test';
import { side } from './side';
import Module, { type Manifold, type ManifoldToplevel } from 'manifold-3d';
import { bare } from './bare';
import { toSplit } from './places';

test.use({ storageState: { cookies: [], origins: [] } });
test.setTimeout(150_000);
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/parts-check-${name}.png` }); };

let engine: ManifoldToplevel;
test.beforeAll(async () => {
  engine = await Module();
  engine.setup();
});
/** OBJ has y up: z of the figure goes to y. */
function objOf(solid: Manifold): string {
  const m = solid.getMesh(), v: string[] = [], f: string[] = [], p = m.vertProperties;
  for (let i = 0; i < p.length; i += m.numProp) v.push(`v ${p[i]} ${p[i + 2]} ${-p[i + 1]!}`);
  for (let t = 0; t < m.triVerts.length; t += 3) f.push(`f ${m.triVerts[t]! + 1} ${m.triVerts[t + 1]! + 1} ${m.triVerts[t + 2]! + 1}`);
  return [...v, ...f].join('\n');
}
/** A block 40 mm high with two sails 0.3 mm thin: one on its top, and one on its back, low down, which is not seen from the front. */
const sails = () => objOf(engine.Manifold.cube([30, 30, 40]).add(engine.Manifold.cube([12, 0.3, 11]).translate([9, 15, 39])).add(engine.Manifold.cube([0.3, 11, 10]).translate([15, 29, 4])));

async function start(page: Page, theme: 'light' | 'dark') {
  await page.addInitScript((t) => { if (!localStorage.getItem('charm-studio:workspace')) localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })); }, theme);
  await page.goto('/');
  await toSplit(page);
}
async function open(page: Page, name: string, text: string) {
  await page.getByTestId('model-input').setInputFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(text) });
  await side(page, 'ready', 'model-size');
  await expect(page.getByTestId('model-height')).toBeVisible();
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
}
async function cutFlat(page: Page) {
  await side(page, 'cut', 'model-cut');
  await page.getByTestId('model-cut-flat').click();
  await page.getByTestId('model-cut-go').click();
  await expect(page.getByTestId('model-part')).toHaveCount(2);
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
}
async function fits(page: Page) {
  await page.evaluate(() => Promise.race([Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))), new Promise((r) => setTimeout(r, 1500))]));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
}
/** How much of the 3D view is the red of a finding, as a share of it. */
async function red(page: Page): Promise<number> {
  const png = await page.getByTestId('parts-view').screenshot(bare);
  return page.evaluate(async (src) => {
    const i = new Image();
    i.src = src;
    await i.decode();
    const c = document.createElement('canvas');
    [c.width, c.height] = [i.width, i.height];
    const g = c.getContext('2d')!;
    g.drawImage(i, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let k = 0; k < d.length; k += 4) if (d[k]! > 150 && d[k + 1]! < 100 && d[k + 2]! < 100) n++;
    return n / (c.width * c.height);
  }, `data:image/png;base64,${png.toString('base64')}`);
}

for (const [theme, width, height] of [['light', 1440, 900], ['dark', 1024, 768]] as const) {
  test(`checks all parts, marks what is wrong, and turns to it (${theme}, ${width} px)`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await start(page, theme);
    await open(page, 'sails.obj', sails());
    // Nothing to check before there are parts.
    await side(page, 'save', 'model-before-print');
    await expect(page.getByTestId('before-print-go')).toHaveCount(0);
    await cutFlat(page);
    expect(await red(page)).toBeLessThan(0.0002);
    await side(page, 'save', 'model-before-print');
    const go = page.getByTestId('before-print-go');
    await expect(go).toHaveText('Check the parts');
    expect((await go.boundingBox())!.height).toBeGreaterThanOrEqual(32);
    await go.click();
    await expect(page.getByTestId('before-print-verdict')).toHaveText('2 places to look at');
    const faults = page.getByTestId('before-print-fault');
    await expect(faults).toHaveCount(2);
    for (const i of [0, 1]) {
      await expect(faults.nth(i)).toContainText('Too thin to print');
      await expect(faults.nth(i)).toContainText('about 0.3 mm thick. A 0.4 mm nozzle may leave it out.');
    }
    // Said once, whatever was found, and never that it is ready.
    await side(page, 'save', 'model-before-print');
    await expect(page.getByTestId('before-print-estimate')).toHaveCount(1);
    await expect(page.getByTestId('before-print-estimate')).toContainText('These are estimates from the shape, not a test print.');
    await expect(page.getByTestId('model-split')).not.toContainText(/print-ready|ready to print/i);
    // Marked on the model at once, without a click.
    const all = await red(page);
    expect(all).toBeGreaterThan(0.001);
    // Each finding chooses its own part, and only that one is marked as shown.
    const part = async (i: number): Promise<string> => (await faults.nth(i).locator('strong').textContent())!;
    expect(new Set([await part(0), await part(1)]).size).toBe(2);
    for (const i of [0, 1]) {
      await side(page, 'save', 'model-before-print');
      await faults.nth(i).getByTestId('before-print-show').click();
      await expect(faults.nth(i).getByTestId('before-print-show')).toHaveAttribute('aria-pressed', 'true');
      await expect(faults.nth(1 - i).getByTestId('before-print-show')).toHaveAttribute('aria-pressed', 'false');
      await expect(page.locator('[data-testid="model-part"][aria-pressed="true"]')).toContainText(await part(i));
      await page.waitForTimeout(700); // the view turns
      expect(await red(page), `finding ${i} seen from its own side, near by`).toBeGreaterThan(0.01);
      await shot(page, `${theme}-${i}`);
    }
    await fits(page);
    // Off again; the list stays.
    await side(page, 'save', 'model-before-print');
    await faults.nth(1).getByTestId('before-print-show').click();
    await expect.poll(() => red(page)).toBeLessThan(0.0002);
    // The parts stand apart, and each mark goes with its own part, also when no part is chosen: it is where the part is, in the middle of
    // the view that went there. A click on it is as good as the button.
    for (const i of [0, 1]) {
      await side(page, 'save', 'model-before-print');
      const show = faults.nth(i).getByTestId('before-print-show'), b = (await page.getByTestId('parts-view').boundingBox())!, middle = [b.x + b.width / 2, b.y + b.height / 2] as const, chosen = page.locator('[data-testid="model-part"][aria-pressed="true"]');
      await show.click();
      await page.waitForTimeout(700);
      await show.click();
      await page.getByTestId('model-part').filter({ hasNotText: await part(i) }).click(); // the other part, then none
      // An empty place beside the tools: which one is empty depends on the part. A click on a part would choose that one, never none.
      for (const [x, y] of [[150, 20], [340, 60], [340, 250], [114, 4]] as const) if (await chosen.count()) { await page.mouse.click(b.x + x, b.y + y); await page.waitForTimeout(300); }
      await expect(chosen).toHaveCount(0);
      await page.getByTestId('before-print-go').click();
      await expect(show).toHaveAttribute('aria-pressed', 'false');
      await expect.poll(() => red(page)).toBeGreaterThan(0.001);
      await page.mouse.click(...middle);
      await expect(show).toHaveAttribute('aria-pressed', 'true');
      await expect(chosen).toContainText(await part(i));
      await show.click();
    }
    await expect(faults).toHaveCount(2);
    // Other parts: what was found is not about them.
    await page.getByTestId('undo').click();
    await expect(page.getByTestId('model-part')).toHaveCount(0); // one piece again
    await side(page, 'save', 'model-before-print');
    await expect(page.getByTestId('before-print-verdict')).toHaveCount(0);
    // The very same parts again: it still holds.
    await page.getByTestId('redo').click();
    await expect(page.getByTestId('model-part')).toHaveCount(2);
    await expect(page.getByTestId('before-print-verdict')).toHaveText('2 places to look at');
  });
}

test('shows the ragged stretch of a cut on its part', async ({ page }) => {
  await start(page, 'light');
  const solid = engine.Manifold.extrude([[-20, -10], [-1.2, -10], [-0.8, -10.4], [-0.64, -9.8], [-0.4, -10.36], [0, -9.68], [0.2, -10.16], [0.4, -10], [20, -10], [20, 10], [-20, 10]], 40);
  await open(page, 'edge.obj', objOf(solid));
  await cutFlat(page);
  await side(page, 'save', 'model-before-print');
  await page.getByTestId('before-print-go').click();
  const row = page.locator('[data-kind="ragged"]').first();
  await expect(row).toContainText('Ragged seam');
  // The cut was flat: a smoother line would not help.
  await row.getByRole('button', { name: 'What can I do?' }).click();
  await expect(page.getByText('move the plane a little, or draw a line along the edge')).toBeVisible();
  await page.keyboard.press('Escape');
  const show = row.getByTestId('before-print-show');
  await show.click();
  await expect(show).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-testid="model-part"][aria-pressed="true"]')).toContainText((await row.locator('strong').textContent())!);
});

test('says what was looked for when nothing was found, and looks again with pegs in the parts', async ({ page }) => {
  await start(page, 'light');
  await open(page, 'ball.obj', objOf(engine.Manifold.sphere(20, 96)));
  await cutFlat(page);
  await side(page, 'save', 'model-before-print');
  await page.getByTestId('before-print-go').click();
  await expect(page.getByTestId('before-print-verdict')).toHaveText('Nothing found in 2 parts');
  await expect(page.getByTestId('before-print-none')).toHaveText('Looked for walls thinner than a 0.4 mm nozzle, parts that run into each other, seams that stay open, ragged edges, and parts that cannot be pushed into place.');
  await expect(page.getByTestId('before-print-estimate')).toBeVisible();
  // With holes for pegs they are other parts: checked again, and the peg goes in.
  await side(page, 'join', 'model-pegs');
  await page.getByTestId('join-all-peg').click();
  await side(page, 'save', 'model-before-print');
  await expect(page.getByTestId('before-print-verdict')).toHaveCount(0);
  await page.getByTestId('before-print-go').click();
  await expect(page.getByTestId('before-print-verdict')).toHaveText('Nothing found in 2 parts', { timeout: 60_000 });
});

for (const [theme, width, height] of [['light', 1440, 900], ['dark', 768, 1024]] as const) {
  test(`says how the parts close, with a small drawing (${theme}, ${width} px)`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await start(page, theme);
    await open(page, 'ball.obj', objOf(engine.Manifold.sphere(20, 96)));
    await cutFlat(page);
    await side(page, 'join', 'model-pegs');
    await page.getByTestId('join-all-peg').click();
    await page.getByTestId('joint-room-help').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('help-text')).toContainText('The seam you see closes first. There is a little room behind it, also for glue.');
    await shot(page, `joint-room-${theme}`);
    await fits(page);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('help-text')).toHaveCount(0);
  });
}
