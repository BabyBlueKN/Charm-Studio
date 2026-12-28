/**
 * Pegs that are printed by themselves (owner, 2026-12-27: small ones that are part of a part get messed up): a cap split off a ball gets a hole in
 * both and a loose peg by itself, and one that is part of it when that is chosen. SHOTS=<folder> saves pictures.
 */
import AxeBuilder from './axe';
import { expect, test, type Page } from '@playwright/test';
import { side } from './side';
import Module, { type Manifold, type ManifoldToplevel } from 'manifold-3d';
import { bare } from './bare';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 } });
test.setTimeout(240_000);
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/loose-${name}.png` }); };

let engine: ManifoldToplevel;
test.beforeAll(async () => {
  engine = await Module();
  engine.setup();
});
type Colour = (p: [number, number, number]) => string;
/** A solid as an OBJ with a colour on every vertex. OBJ has y up: z of the figure goes to y. */
function objOf(solid: Manifold, edge: number, colour: Colour): string {
  const m = solid.refineToLength(edge).getMesh(), v: string[] = [], f: string[] = [], p = m.vertProperties;
  for (let i = 0; i < p.length; i += m.numProp) v.push(`v ${p[i]} ${p[i + 2]} ${-p[i + 1]!} ${colour([p[i]!, p[i + 1]!, p[i + 2]!])}`);
  for (let t = 0; t < m.triVerts.length; t += 3) f.push(`f ${m.triVerts[t]! + 1} ${m.triVerts[t + 1]! + 1} ${m.triVerts[t + 2]! + 1}`);
  return [...v, ...f].join('\n');
}
const BLUE = '0.2 0.3 0.8', RED = '0.9 0.1 0.1';
/** A ball of 100 mm with a red cap on its front, a third of it deep: too large to be glued on flat. */
const capped = () => objOf(engine.Manifold.sphere(50, 96), 2.5, ([, y]) => (y < -28 ? RED : BLUE));

async function start(page: Page) {
  await page.addInitScript(() => { if (!localStorage.getItem('charm-studio:workspace')) localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: 'light' })); });
  await page.goto('/');
  await page.getByTestId('tab-splitter').click();
}
async function fits(page: Page) {
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
}
/** Looks for a spot of one colour in the 3D view, and clicks its middle. */
async function clickOn(page: Page, is: (c: [number, number, number]) => boolean) {
  const box = (await page.getByTestId('parts-view').boundingBox())!;
  const spots = await page.screenshot({ ...bare, clip: box }).then((png) => page.evaluate(async (src) => {
    const i = new Image();
    i.src = src;
    await i.decode();
    const c = Object.assign(document.createElement('canvas'), { width: i.width, height: i.height }).getContext('2d')!, out: number[][] = [];
    c.drawImage(i, 0, 0);
    const { data } = c.getImageData(0, 0, i.width, i.height);
    for (let y = 70; y < i.height - 90; y += 3) for (let x = 0; x < i.width; x += 3) out.push([x, y, ...data.subarray(4 * (y * i.width + x), 4 * (y * i.width + x) + 3)]);
    return out;
  }, `data:image/png;base64,${png.toString('base64')}`));
  const all = spots.filter(([, , r, g, b]) => is([r!, g!, b!])), hits = all.filter(([x, y]) => Math.hypot(x! - all[0]![0]!, y! - all[0]![1]!) < 90), mid = [0, 1].map((k) => hits.reduce((s, h) => s + h[k]!, 0) / hits.length);
  expect(hits.length).toBeGreaterThan(5);
  await page.mouse.click(box.x + mid[0]!, box.y + mid[1]!);
}
const red = ([r, g, b]: [number, number, number]) => r > 1.6 * g && r > 1.6 * b && r > 90;

for (const theme of ['light', 'dark'] as const) test(`a part that lies flat gets a hole and a loose peg, unless a peg that is part of it is chosen (${theme})`, async ({ page }) => {
  if (theme === 'dark') await page.setViewportSize({ width: 768, height: 900 });
  await page.addInitScript((t) => localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })), theme);
  await start(page);
  await page.getByTestId('model-input').setInputFiles({ name: 'capped.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(capped()) });
  const parts = page.getByTestId('model-part'), busy = page.getByTestId('model-busy'), found = page.getByTestId('pegs-found'), joint = page.getByTestId('peg-joint'), loose = page.getByTestId('peg-way-loose'), built = page.getByTestId('peg-way-built');
  await expect(busy).toHaveCount(0);
  await side(page, 'cut', 'model-object');
  await page.getByTestId('model-choose').click();
  await clickOn(page, red);
  await page.getByTestId('clean-connector-peg').click();
  await page.getByTestId('split-off').click();
  await expect(parts).toHaveCount(2, { timeout: 120_000 });
  // By itself, without a click under Connectors.
  await side(page, 'join', 'model-pegs');
  await expect(found).toHaveText(/^\d loose pegs?, saved with the parts as one file, with a spare of each size\.$/, { timeout: 60_000 });
  await expect(joint).toHaveText(/loose square pegs?, (10|6|4|3)(\.0)? mm wide, so both parts lie flat/);
  await joint.click();
  await expect(loose).toHaveAttribute('aria-checked', 'true');
  await loose.scrollIntoViewIfNeeded();
  await shot(page, `peg-${theme}`);
  await fits(page);
  await built.focus();
  await page.keyboard.press('Enter');
  await expect(built).toHaveAttribute('aria-checked', 'true');
  await expect(found).toHaveText('Pegs, pins or a taper in 1 joint.', { timeout: 60_000 });
  await expect(joint).toHaveText(/On .*square peg/);
  await shot(page, `built-${theme}`);
  await loose.click();
  await expect(found).toHaveText(/loose peg.*spare/, { timeout: 60_000 });
});
