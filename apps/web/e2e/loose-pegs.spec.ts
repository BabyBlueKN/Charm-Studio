/**
 * Pegs that are printed by themselves (owner, 2026-12-27: small ones that are part of a part get messed up): a ball cut straight through gets a hole in
 * both halves and a loose peg by itself, and one that is part of it when that is chosen. A cap that came off with a flat face has holes only. SHOTS=<folder> saves pictures.
 */
import AxeBuilder from './axe';
import { expect, test, type Page } from '@playwright/test';
import { toSplit } from './places';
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
  await toSplit(page);
}
async function fits(page: Page) {
  await page.evaluate(() => Promise.race([Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))), new Promise((r) => setTimeout(r, 1500))]));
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
  await side(page, 'cut', 'model-cut');
  await page.getByTestId('model-cut-side').click();
  await page.getByTestId('model-cut-go').click();
  await expect(parts).toHaveCount(2, { timeout: 120_000 });
  await side(page, 'join', 'model-pegs');
  await page.getByTestId('join-all-peg').click();
  await expect(found).toHaveText(/^\d loose pegs?, saved too, with spares\. \?$/, { timeout: 60_000 });
  await expect(joint).toHaveText(/loose square pegs?, (5|3)(\.0)? mm wide, parts lie flat/);
  await joint.click();
  await expect(loose).toHaveAttribute('aria-checked', 'true');
  await loose.scrollIntoViewIfNeeded();
  await shot(page, `peg-${theme}`);
  await fits(page);
  await built.focus();
  await page.keyboard.press('Enter');
  await expect(built).toHaveAttribute('aria-checked', 'true');
  await expect(found).toHaveText('Pegs, pins or a side that slides in at 1 joint. ?', { timeout: 60_000 });
  await expect(joint).toHaveText(/On .*square peg/);
  await shot(page, `built-${theme}`);
  await loose.click();
  await expect(found).toHaveText(/loose peg.*spare/, { timeout: 60_000 });
  // Two shapes to choose from, and no other: half round by keyboard, and Undo takes it back.
  const shapes = page.getByRole('group', { name: 'Shape of the loose peg' }), panel = page.getByTestId('peg-panel'), half = page.getByTestId('peg-shape-half');
  await expect(panel.locator(shapes).getByRole('button')).toHaveText(['Square', 'Half round']);
  await expect(page.getByTestId('peg-shape-square')).toHaveAttribute('aria-pressed', 'true');
  await half.focus();
  await page.keyboard.press('Enter');
  await expect(joint).toHaveText(/loose half round pegs?, (5|3)(\.0)? mm wide/, { timeout: 60_000 });
  await expect(half).toHaveAttribute('aria-pressed', 'true');
  await half.scrollIntoViewIfNeeded();
  // No word is cut off.
  for (const b of await panel.locator('.peg-choice button').all()) expect(await b.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  await shot(page, `half-${theme}`);
  await fits(page);
  await page.getByTestId('undo').click();
  await expect(joint).toHaveText(/loose square pegs?/, { timeout: 60_000 });
});

test('a cap that came off flat has one, two or three holes for loose pegs of either shape, and nothing built in', async ({ page }) => {
  await start(page);
  await page.getByTestId('model-input').setInputFiles({ name: 'capped.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(capped()) });
  const joint = page.getByTestId('peg-joint');
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
  await side(page, 'cut', 'model-object');
  await page.getByTestId('model-choose').click();
  await clickOn(page, red);
  await page.getByTestId('clean-connector-peg').click();
  await page.getByTestId('split-off').click();
  await expect(page.getByTestId('model-part')).toHaveCount(2, { timeout: 120_000 });
  await side(page, 'join', 'model-pegs');
  await expect(joint).toHaveText(/One loose square peg, (5|3)(\.0)? mm wide, parts lie flat/, { timeout: 60_000 });
  await joint.click();
  await expect(page.getByTestId('peg-holes-1')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('peg-way-loose')).toHaveCount(0);
  await page.getByTestId('peg-holes-2').click();
  await expect(joint).toHaveText(/2 loose square pegs/, { timeout: 60_000 });
  await page.getByTestId('peg-shape-half').click();
  await expect(joint).toHaveText(/2 loose half round pegs/, { timeout: 60_000 });
  await expect(page.getByTestId('peg-holes-2')).toHaveAttribute('aria-pressed', 'true');
  for (const b of await page.locator('.peg-choice button').all()) expect(await b.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  await shot(page, 'cap');
  await fits(page);
});
