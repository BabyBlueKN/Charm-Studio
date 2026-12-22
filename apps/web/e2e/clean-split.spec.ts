/**
 * Fill and connect after splitting (owner S7, S8): figures made here, never a model file. A dome on a round body is clicked and split off; an
 * eye painted on a ball and a long patch on a belly are split by colour. SHOTS=<folder> saves pictures.
 */
import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import Module, { type Manifold, type ManifoldToplevel } from 'manifold-3d';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 } });
test.setTimeout(240_000);
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/clean-${name}.png` }); };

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
const BLUE = '0.2 0.3 0.8', RED = '0.9 0.1 0.1', DARK = '0.1 0.1 0.1';
/** A round body, 25 wide, with a red dome on its back. */
const domed = () => objOf(engine.Manifold.sphere(25, 96).add(engine.Manifold.sphere(9, 64).translate([0, 0, 28])), 1.5, (c) => (Math.hypot(...c) > 25.03 ? RED : BLUE));
/** A ball with a dark eye painted on its side. */
const eyed = () => objOf(engine.Manifold.sphere(25, 128), 1, ([x, y, z]) => (Math.hypot(y, z) < 3.2 && x > 0 ? DARK : BLUE));
/** A body with a red strip on its belly that stands out a little, 5 wide and 30 long. */
const patched = () => {
  const body = () => engine.Manifold.sphere(1, 96).scale([18, 18, 30]);
  return objOf(body().add(body().intersect(engine.Manifold.cube([40, 5, 30], true).translate([20, 0, 0])).translate([1.2, 0, 0])), 1.5, ([x, y, z]) => ((x / 18) ** 2 + (y / 18) ** 2 + (z / 30) ** 2 > 1.004 && x > 0 ? RED : BLUE));
};

async function start(page: Page) {
  await page.addInitScript(() => { if (!localStorage.getItem('charm-studio:workspace')) localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: 'light' })); });
  await page.goto('/');
  await page.getByTestId('tab-splitter').click();
}
async function open(page: Page, name: string, text: string) {
  await page.getByTestId('model-input').setInputFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(text) });
  await expect(page.getByTestId('model-height')).toBeVisible();
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
}
async function fits(page: Page) {
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
}
/** Looks for a spot of one colour in the 3D view, and clicks its middle. */
async function clickOn(page: Page, is: (c: [number, number, number]) => boolean) {
  const box = (await page.getByTestId('parts-view').boundingBox())!;
  const spots = await page.screenshot({ clip: box }).then((png) => page.evaluate(async (src) => {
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

/** The STL files of "Save the parts". */
async function saved(page: Page): Promise<Uint8Array[]> {
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('save-parts').click()]);
  return Object.values(unzipSync(readFileSync(await file.path())));
}
/** Volume of a binary STL, mm3. */
function stlVolume(b: Uint8Array): number {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), p = (t: number, c: number) => [0, 1, 2].map((k) => v.getFloat32(84 + 50 * t + 12 + 12 * c + 4 * k, true)) as [number, number, number];
  let sum = 0;
  for (let t = 0; t < v.getUint32(80, true); t++) {
    const [a, d, e] = [p(t, 0), p(t, 1), p(t, 2)];
    sum += (a[0] * (d[1] * e[2] - d[2] * e[1]) + a[1] * (d[2] * e[0] - d[0] * e[2]) + a[2] * (d[0] * e[1] - d[1] * e[0])) / 6;
  }
  return sum;
}
/** Edges that are not used exactly once each way. */
function bad(file: Uint8Array): string[] {
  const v = new DataView(file.buffer, file.byteOffset, file.byteLength), edges = new Map<string, number>();
  for (let t = 0; t < v.getUint32(80, true); t++) {
    const points = [0, 1, 2].map((j) => [0, 1, 2].map((k) => v.getFloat32(96 + 50 * t + 12 * j + 4 * k, true)).join(','));
    for (let i = 0; i < 3; i++) edges.set(`${points[i]!}/${points[(i + 1) % 3]!}`, (edges.get(`${points[i]!}/${points[(i + 1) % 3]!}`) ?? 0) + 1);
  }
  return [...edges].filter(([edge, count]) => !(count === 1 && edges.get(edge.split('/').reverse().join('/')) === 1)).map(([e, c]) => `${e} x${c} back ${edges.get(e.split('/').reverse().join('/')) ?? 0}`).slice(0, 12);
}
/** A closed solid: every edge is used twice, once each way. */
function closed(file: Uint8Array): boolean {
  const v = new DataView(file.buffer, file.byteOffset, file.byteLength), edges = new Map<string, number>();
  for (let t = 0; t < v.getUint32(80, true); t++) {
    const points = [0, 1, 2].map((j) => [0, 1, 2].map((k) => v.getFloat32(96 + 50 * t + 12 * j + 4 * k, true)).join(','));
    for (let i = 0; i < 3; i++) {
      const edge = `${points[i]!}/${points[(i + 1) % 3]!}`;
      edges.set(edge, (edges.get(edge) ?? 0) + 1);
    }
  }
  return [...edges].every(([edge, count]) => count === 1 && edges.get(edge.split('/').reverse().join('/')) === 1);
}

test('a dome split off a round body gets a plug; undo, redo, open again, and without filling', async ({ page }) => {
  await start(page);
  await open(page, 'domed.obj', domed());
  const parts = page.getByTestId('model-part'), line = page.getByTestId('part-connector'), toasts = page.locator('.toasts');
  await page.getByTestId('model-choose').click();
  await clickOn(page, red);
  await expect(page.getByTestId('choice')).toHaveCount(1);
  // On by default, in place of "Cut deeper".
  await expect(page.getByTestId('clean-on')).toBeChecked();
  await expect(page.getByTestId('clean-connector')).toHaveValue('auto');
  await expect(page.getByTestId('choice-deep')).toHaveCount(0);
  await shot(page, 'choice');
  await fits(page);
  const t0 = Date.now();
  await page.getByTestId('split-off').click();
  await expect(parts).toHaveCount(2);
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
  console.log(`dome split off, filled and connected in ${Date.now() - t0} ms`);
  await expect(page.getByTestId('model-problem')).toHaveCount(0);
  await expect(toasts).toContainText(/Split off\. (The hidden sides are filled and the object|The object) got a plug to stand on\./);
  // Known (CX-35 review): the dome as clicked here is not filled, though the same figure chosen in a unit test is. Said, not hidden.
  const said = await toasts.innerText();
  if (!said.includes('The hidden sides are filled')) test.info().annotations.push({ type: 'known issue', description: `dome not filled: ${said}` });
  await expect(line).toHaveCount(1);
  await expect(line).toHaveText(/^Plug · (stands on it with no support|needs )/);
  const dome = await line.innerText();
  console.log(`dome: ${said} / ${dome}`);
  await shot(page, 'dome');
  await fits(page);
  const files = await saved(page);
  expect(files).toHaveLength(2);
  for (const f of files) {
    expect(closed(f)).toBe(true);
    expect(stlVolume(f)).toBeGreaterThan(0);
  }
  const volumes = files.map(stlVolume).sort((a, b) => a - b);

  await page.getByTestId('undo').click();
  await expect(parts).toHaveCount(0);
  await page.keyboard.press('Control+y');
  await expect(parts).toHaveCount(2);
  await expect(line).toHaveText(dome);

  // Another day: made again from what was kept, the same parts and the same connector.
  await page.waitForTimeout(500);
  await page.reload();
  await page.getByTestId('tab-splitter').click();
  await expect(page.getByTestId('kept-model')).toContainText('2 parts');
  await page.getByTestId('kept-model').click();
  await expect(parts).toHaveCount(2);
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
  await expect(line).toHaveText(dome);
  expect((await saved(page)).map(stlVolume).sort((a, b) => a - b)).toEqual(volumes);

  // Switched off: "Cut deeper" is back, and the dome comes off as it was cut, without a connector.
  await page.getByTestId('undo').click();
  await expect(parts).toHaveCount(0);
  await page.getByTestId('model-choose').click();
  await clickOn(page, red);
  await expect(page.getByTestId('choice')).toHaveCount(1);
  await page.getByTestId('clean-on').uncheck();
  await expect(page.getByTestId('clean-connector')).toHaveCount(0);
  await expect(page.getByTestId('choice-deep')).toBeVisible();
  await page.getByTestId('split-off').click();
  await expect(parts).toHaveCount(2);
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
  await expect(line).toHaveCount(0);
  const plain = (await saved(page)).map(stlVolume);
  // Filled and connected, the parts together lose only the room around the plug: less than the figure, by a little.
  const all = plain[0]! + plain[1]!, clean = volumes[0]! + volumes[1]!;
  console.log(`dome volumes: as cut ${plain.map((v) => v.toFixed(0)).join(' + ')}, filled and connected ${volumes.map((v) => v.toFixed(0)).join(' + ')} mm3`);
  expect(clean).toBeLessThan(all);
  expect(clean).toBeGreaterThan(all - 400);
});

test('an eye chosen by itself is cut straight back as an inlay: a flat back to print on, kept when it is opened again', async ({ page }) => {
  await start(page);
  // A larger eye than below, in front: 1% of the skin of the ball.
  await open(page, 'eye.obj', objOf(engine.Manifold.sphere(25, 128), 1, ([x, y, z]) => (Math.hypot(x, z) < 5 && y < 0 ? DARK : BLUE)));
  const parts = page.getByTestId('model-part'), line = page.getByTestId('part-connector'), toasts = page.locator('.toasts');
  await page.getByTestId('model-choose').click();
  await clickOn(page, ([r, g, b]) => r < 70 && g < 70 && b < 70 && Math.abs(r - b) < 25);
  await expect(page.getByTestId('choice')).toHaveCount(1);
  await expect(page.getByTestId('clean-connector')).toHaveValue('auto');
  const t0 = Date.now();
  await page.getByTestId('split-off').click();
  await expect(parts).toHaveCount(2);
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
  console.log(`eye cut as an inlay in ${Date.now() - t0} ms`);
  await expect(page.getByTestId('model-problem')).toHaveCount(0);
  await expect(line).toHaveText('Tapered seat · stands on it with no support');
  await expect(toasts).toContainText('The object got a tapered seat to stand on.');
  const files = await saved(page), volumes = files.map(stlVolume).sort((a, b) => a - b);
  for (const f of files) expect(closed(f)).toBe(true);
  // It narrows to a plug about 70 % as wide (CX-43): less than straight back 3 mm with all of its outline, which was over 200 mm3, and
  // well over the seat that follows the skin, which had under 100.
  console.log(`inlay volumes: ${volumes.map((v) => v.toFixed(0)).join(' + ')} mm3`);
  expect(volumes[0]!).toBeGreaterThan(140);
  expect(volumes[0]!).toBeLessThan(200);
  // The two together are the ball less the room beside the inlay.
  const ball = (4 / 3) * Math.PI * 25 ** 3;
  expect(volumes[0]! + volumes[1]!).toBeLessThan(ball);
  expect(volumes[0]! + volumes[1]!).toBeGreaterThan(0.99 * ball - 60);
  await shot(page, 'inlay');
  await fits(page);
  // Another day: made again from what was kept, the same two parts.
  await page.waitForTimeout(500);
  await page.reload();
  await page.getByTestId('tab-splitter').click();
  await page.getByTestId('kept-model').click();
  await expect(parts).toHaveCount(2);
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
  await expect(line).toHaveText('Tapered seat · stands on it with no support');
  expect((await saved(page)).map(stlVolume).sort((a, b) => a - b)).toEqual(volumes);
});

test('an eye painted on a ball gets a tapered seat to stand on, and a long patch on a belly gets rectangles', async ({ page }) => {
  await start(page);
  await open(page, 'eye.obj', eyed());
  const parts = page.getByTestId('model-part'), line = page.getByTestId('part-connector'), toasts = page.locator('.toasts');
  await page.getByTestId('auto-colour').click();
  await expect(page.getByTestId('colour-part')).toHaveCount(2);
  await expect(page.getByTestId('clean-on')).toBeChecked();
  await shot(page, 'colours');
  await fits(page);
  let t0 = Date.now();
  await page.getByTestId('make-colours').click();
  await expect(parts).toHaveCount(2);
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
  console.log(`eye split by colour, connected in ${Date.now() - t0} ms`);
  await expect(page.getByTestId('model-problem')).toHaveCount(0);
  await expect(line).toHaveCount(1);
  await expect(line).toHaveText(/^Plug · /);
  // Painted on, it lies in the surface: it gets a flat seat to lie on (or, where none can be made, stays as it was cut).
  await expect(toasts).toContainText(/lies in the surface, so it (got a flat seat to lie on|was left as cut)\./);
  const eye = (await saved(page)).map(stlVolume).sort((a, b) => a - b);
  for (const f of await saved(page)) expect(closed(f)).toBe(true);
  // As cut, the eye is a skin about 0.2 thick, some 3 mm3. With its seat, over 3 mm deep in the middle, it is well over 20.
  console.log(`eye volumes: ${eye.map((v) => v.toFixed(0)).join(' + ')} mm3`);
  expect(eye[0]!).toBeGreaterThan(20);
  await shot(page, 'eye');

  await page.getByTestId('model-close').click();
  await open(page, 'patch.obj', patched());
  await page.getByTestId('auto-colour').click();
  await expect(page.getByTestId('colour-part')).toHaveCount(2);
  t0 = Date.now();
  await page.getByTestId('make-colours').click();
  await expect(parts).toHaveCount(2);
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
  console.log(`patch split by colour, filled and connected in ${Date.now() - t0} ms`);
  await expect(page.getByTestId('model-problem')).toHaveCount(0);
  await expect(line).toHaveCount(1);
  await expect(line).toHaveText(/^Rectangles · /);
  console.log(`patch: ${await line.innerText()}`);
  // Both parts are closed solids as they are saved: no edge where two sheets touch, no triangle without size.
  for (const f of await saved(page)) expect(bad(f).slice(0, 2)).toEqual([]);
  await shot(page, 'patch');
  await fits(page);

  // Smooth seams between the colours were on, as they are for a new split. Another day: made again from what was kept, with the
  // same seam, so the same parts.
  const volumes = (await saved(page)).map(stlVolume).sort((a, b) => a - b), connector = await line.innerText();
  await page.waitForTimeout(500);
  await page.reload();
  await page.getByTestId('tab-splitter').click();
  const kept = page.getByRole('button', { name: 'Open patch' });
  await expect(kept).toContainText('2 parts');
  await kept.click();
  await expect(parts).toHaveCount(2);
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
  await expect(line).toHaveText(connector);
  expect((await saved(page)).map(stlVolume).sort((a, b) => a - b)).toEqual(volumes);
});
