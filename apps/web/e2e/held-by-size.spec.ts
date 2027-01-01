/**
 * Flat or a connector goes by the real size of a part (owner, 2026-12-27): a file of 2 m tall is asked about first; a small flower on a ball is
 * then glued on flat, says why, and gets a connector when the parts are made again for a figure nine times as tall. SHOTS=<folder> saves pictures.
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
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/held-${name}.png` }); };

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
/** A ball of 100 mm with a red flower of 9 mm on its front that stands a little off it, written 20 times as large: 2 m. */
const flowered = () => {
  const { sphere } = engine.Manifold, petals = Array.from({ length: 5 }, (_, i) => sphere(1.7, 24).translate([2.8 * Math.cos((2 * Math.PI * i) / 5), -51.4, 2.8 * Math.sin((2 * Math.PI * i) / 5)]));
  return objOf(engine.Manifold.union([sphere(50, 96), sphere(1.9, 24).translate([0, -51.4, 0]), ...petals]).scale(20), 24, (c) => (Math.hypot(...c) > 1001 ? RED : BLUE));
};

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

test('the height is asked for, and decides between flat and a connector', async ({ page }) => {
  await start(page);
  await page.getByTestId('model-input').setInputFiles({ name: 'flowered.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(flowered()) });
  const ask = page.getByTestId('height-ask'), busy = page.getByTestId('model-busy'), problem = page.getByTestId('model-problem'), parts = page.getByTestId('model-part');
  await expect(ask).toBeVisible();
  await expect(busy).toHaveCount(0);
  await fits(page);
  // Nothing is planned before it is answered.
  await side(page, 'cut');
  await page.getByTestId('tool-split').click();
  await expect(problem).toContainText('First say how tall it will be printed.');
  await shot(page, 'ask');
  await page.getByTestId('height-ask-mm').fill('100');
  await page.getByTestId('height-ask-mm').press('Enter');
  await page.getByTestId('height-ask-ok').click();
  await expect(ask).toHaveCount(0);
  await expect(problem).toHaveCount(0);
  await expect(busy).toHaveCount(0);
  await side(page, 'cut', 'model-object');
  await page.getByTestId('model-choose').click();
  await clickOn(page, red);
  await page.getByTestId('split-off').click();
  await expect(parts).toHaveCount(2, { timeout: 120_000 });
  await expect(page.getByTestId('part-connector')).toHaveText(/^Flat back in a shallow seat/);
  await side(page, 'join', 'model-pegs');
  await page.getByTestId('join-all-peg').click();
  const joint = page.getByTestId('peg-joint');
  await expect(page.getByTestId('pegs-found')).toHaveText('Small parts: flat and glued, no connector needed. ?', { timeout: 60_000 });
  await expect(joint).toHaveText(/Flat back in a shallow seat, prints without support/);
  await joint.click();
  await page.getByTestId('joint-why').click();
  await expect(page.getByText(/^\d+ mm wide, light: flat and glued\.$/)).toBeVisible();
  await shot(page, 'why');
  await fits(page);
  await page.keyboard.press('Escape');
  // Nine times as tall it is no small part.
  await side(page, 'ready', 'model-size');
  await page.getByTestId('model-height').fill('900');
  await page.getByTestId('model-height').press('Enter');
  await expect(page.getByTestId('other-height')).toContainText('With a connector then:');
  await shot(page, 'other-height');
  await fits(page);
  await page.getByTestId('size-go').click();
  await expect(busy).toHaveCount(0, { timeout: 120_000 });
  await expect(problem).toHaveCount(0);
  await expect(parts).toHaveCount(2);
  await expect(page.getByTestId('model-height')).toHaveValue('900');
  await expect(page.getByTestId('part-connector')).not.toHaveText(/Flat back/);
});

/** A ball of 100 mm with a red eye of 9 mm on its front that stands out a little, as an oval button does. */
const eyed = () => {
  const { sphere } = engine.Manifold;
  return objOf(sphere(50, 96).add(sphere(4.5, 48).scale([1, 0.3, 1]).translate([0, -49.9, 0])), 1.2, (c) => (Math.hypot(...c) > 50.05 ? RED : BLUE));
};
for (const theme of ['light', 'dark'] as const) test(`an eye lies on a flat back, and on one that leans only when that is asked for (${theme})`, async ({ page }) => {
  if (theme === 'dark') await page.setViewportSize({ width: 768, height: 900 });
  await page.addInitScript((t) => localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })), theme);
  await start(page);
  await page.getByTestId('model-input').setInputFiles({ name: 'eyed.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(eyed()) });
  const parts = page.getByTestId('model-part'), slant = page.getByTestId('clean-slant');
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
  await side(page, 'cut', 'model-object');
  await page.getByTestId('model-choose').click();
  await clickOn(page, red);
  await expect(slant).toBeHidden();
  if (theme === 'dark') {
    await page.getByTestId('clean-more').focus();
    await page.keyboard.press('Enter');
    await expect(slant).not.toBeChecked();
    await slant.focus();
    await page.keyboard.press('Space');
    await expect(slant).toBeChecked();
    await slant.scrollIntoViewIfNeeded();
    await shot(page, 'slant');
    await fits(page);
  }
  await page.getByTestId('split-off').click();
  await expect(parts).toHaveCount(2, { timeout: 120_000 });
  await expect(page.getByTestId('part-connector')).toHaveText(theme === 'dark' ? /^Slanted back · stands on it with no support/ : /^Deep flat back · stands on it with no support/);
  await shot(page, `eye-${theme}`);
});
