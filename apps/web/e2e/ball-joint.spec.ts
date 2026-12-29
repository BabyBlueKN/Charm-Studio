/**
 * A ball joint between two parts: chosen under More options of their joint, its size and how tight it is, refused with the size that would fit,
 * saved with its loose piece, and there again when the model is opened again. SHOTS=<folder> saves pictures.
 */
import { readFileSync } from 'node:fs';
import AxeBuilder from './axe';
import { expect, test, type Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import Module, { type ManifoldToplevel } from 'manifold-3d';
import { exportAs, toSplit } from './places';
import { side } from './side';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 } });
test.setTimeout(240_000);
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ball-joint-${name}.png` }); };

let engine: ManifoldToplevel;
test.beforeAll(async () => { engine = await Module(); engine.setup(); });
const id = (page: Page, name: string) => page.getByTestId(name);
/** A round post this thick on a block, 60 mm high in all: a cut half way up goes through the post. */
function post(mm: number): string {
  const m = engine.Manifold.cube([40, 40, 20], true).translate([0, 0, 10]).add(engine.Manifold.cylinder(41, mm / 2, mm / 2, 64).translate([0, 0, 19])).getMesh(), p = m.vertProperties, v: string[] = [], f: string[] = [];
  for (let i = 0; i < p.length; i += m.numProp) v.push(`v ${p[i]} ${p[i + 2]} ${-p[i + 1]!} 0.9 0.6 0.3`);
  for (let t = 0; t < m.triVerts.length; t += 3) f.push(`f ${m.triVerts[t]! + 1} ${m.triVerts[t + 1]! + 1} ${m.triVerts[t + 2]! + 1}`);
  return [...v, ...f].join('\n');
}
async function cutPost(page: Page, mm: number, theme: 'light' | 'dark' = 'light') {
  await page.addInitScript((t) => { if (!localStorage.getItem('charm-studio:workspace')) localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })); }, theme);
  await page.goto('/');
  await toSplit(page);
  await id(page, 'model-input').setInputFiles({ name: 'post.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(post(mm)) });
  await side(page, 'ready', 'model-size');
  await id(page, 'model-height').fill('60');
  await id(page, 'model-height').press('Enter');
  await expect(id(page, 'model-busy')).toHaveCount(0);
  await side(page, 'cut', 'model-cut');
  await id(page, 'model-cut-flat').click();
  await id(page, 'model-cut-go').click();
  await expect(id(page, 'model-part')).toHaveCount(2, { timeout: 90_000 });
  await expect(id(page, 'model-busy')).toHaveCount(0);
  await openJoint(page);
}
async function openJoint(page: Page) {
  await side(page, 'join', 'model-pegs');
  if (!(await id(page, 'peg-joint').count())) await id(page, 'join-all-peg').click();
  await ready(page);
  if (!(await id(page, 'peg-panel').count())) await id(page, 'peg-joint').first().click();
}
const ready = (page: Page) => expect(id(page, 'peg-joints')).toHaveAttribute('aria-busy', 'false', { timeout: 60_000 });
async function fits(page: Page) {
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
}
/** The files that are saved, by name: the volume of each, mm3, and each a closed solid. */
async function saved(page: Page): Promise<Record<string, number>> {
  const [file] = await Promise.all([page.waitForEvent('download'), exportAs(page)]);
  return Object.fromEntries(Object.entries(unzipSync(readFileSync(await file.path()))).map(([name, b]) => {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength), edges = new Map<string, number>();
    let sum = 0;
    for (let t = 0; t < v.getUint32(80, true); t++) {
      const [a, d, e] = [0, 1, 2].map((c) => [0, 1, 2].map((k) => v.getFloat32(96 + 50 * t + 12 * c + 4 * k, true))) as [number[], number[], number[]];
      sum += (a[0]! * (d[1]! * e[2]! - d[2]! * e[1]!) + a[1]! * (d[2]! * e[0]! - d[0]! * e[2]!) + a[2]! * (d[0]! * e[1]! - d[1]! * e[0]!)) / 6;
      for (const [p, q] of [[a, d], [d, e], [e, a]]) edges.set(`${p}/${q}`, (edges.get(`${p}/${q}`) ?? 0) + 1);
    }
    expect([...edges].every(([edge, n]) => n === 1 && edges.get(edge.split('/').reverse().join('/')) === 1), name).toBe(true);
    return [name, sum];
  }));
}

/** The names stay the same; the loose piece is the smallest. */
const volumes = (o: Record<string, number>) => Object.values(o).sort((a, b) => a - b);

test('a ball joint is made, tips once its seam may open, gets another size, and is saved with its loose piece', async ({ page }) => {
  await cutPost(page, 16);
  const line = id(page, 'peg-joint'), found = id(page, 'ball-found');
  // Not among the simple choices.
  await expect(id(page, 'joint-ball')).toBeHidden();
  await id(page, 'joint-more').click();
  await id(page, 'joint-ball').click();
  await ready(page);
  await expect(line).toContainText(/Ball joint, \d+ mm\. Not proven yet/);
  await expect(id(page, 'ball-choice')).toContainText('Try it: not proven yet');
  await expect(found).toContainText('It does not tip to the side, and turns all the way round.');
  await expect(id(page, 'pegs-found')).toContainText('1 ball joint, with a loose piece.');
  await expect(found).not.toContainText('The ring');
  // Arm and body are as thick as each other here: it tips when the seam may open.
  await id(page, 'ball-tips').check();
  await ready(page);
  await expect(found).toContainText(/It tips \d+° to the side, and turns all the way round\..*The ring shows how far .* reaches\./);
  await fits(page);
  await shot(page, 'made');
  const large = await saved(page);

  await id(page, 'ball-size').fill('6');
  await id(page, 'ball-size').press('Enter');
  await ready(page);
  await expect(line).toContainText('Ball joint, 6 mm. Not proven yet');
  const small = await saved(page), names = Object.keys(small);
  expect(names).toEqual(Object.keys(large));
  expect(names).toHaveLength(3);
  // The loose piece is far smaller, and the two parts together keep more: which of them gives the room to tip depends on the size.
  expect(volumes(small)[0]!).toBeLessThan(0.7 * volumes(large)[0]!);
  const both = (o: Record<string, number>) => volumes(o)[1]! + volumes(o)[2]!;
  expect(both(small)).toBeGreaterThan(both(large) + 500);
});

test('a ball joint gets a tighter piece, has a test plate, is there again when opened again, and is taken back', async ({ page }) => {
  await cutPost(page, 16);
  const line = id(page, 'peg-joint');
  await id(page, 'joint-more').click();
  await id(page, 'joint-ball').click();
  await ready(page);
  await id(page, 'ball-tips').check();
  await ready(page);
  await id(page, 'ball-size').fill('6');
  await id(page, 'ball-size').press('Enter');
  await ready(page);
  await expect(line).toContainText('Ball joint, 6 mm. Not proven yet');
  const small = await saved(page);
  await expect(id(page, 'ball-tight-2')).toHaveAttribute('aria-pressed', 'true');
  await id(page, 'ball-tight-3').click();
  await ready(page);
  await expect(id(page, 'ball-tight-3')).toHaveAttribute('aria-pressed', 'true');
  const tight = await saved(page);
  // Only the loose piece is wider: the same parts take a tighter one later.
  expect(volumes(tight)[0]!).toBeGreaterThan(volumes(small)[0]!);
  expect(volumes(tight).slice(1)).toEqual(volumes(small).slice(1));
  const [plate] = await Promise.all([page.waitForEvent('download'), id(page, 'ball-test').click()]);
  expect(plate.suggestedFilename()).toBe('Ball joint test plate.stl');

  // Another day.
  await expect(id(page, 'model-kept')).toBeVisible();
  await page.reload();
  await toSplit(page);
  await id(page, 'kept-model').click();
  await expect(id(page, 'model-part')).toHaveCount(2);
  await expect(id(page, 'model-busy')).toHaveCount(0);
  await openJoint(page);
  await expect(line).toContainText('Ball joint, 6 mm. Not proven yet');
  await expect(id(page, 'ball-tight-3')).toHaveAttribute('aria-pressed', 'true');
  await expect(id(page, 'ball-tips')).toBeChecked();
  expect(await saved(page)).toEqual(tight);

  // Back to what the app picks.
  await id(page, 'joint-more').click();
  await id(page, 'peg-auto').click();
  await ready(page);
  await expect(line).not.toContainText('Ball joint');
  await page.keyboard.press('Control+z');
  await ready(page);
  await expect(line).toContainText('Ball joint, 6 mm');
});

test('a size that is too large is refused with the one that fits, and a thin post gets a pin that turns (dark, 768 px)', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 900 });
  await cutPost(page, 10, 'dark');
  await id(page, 'joint-more').click();
  await id(page, 'joint-ball').click();
  await ready(page);
  await id(page, 'ball-size').fill('12');
  await id(page, 'ball-size').press('Enter');
  await ready(page);
  await expect(id(page, 'peg-joint')).toContainText('No ball joint: it does not fit here');
  await expect(id(page, 'ball-found')).toContainText(/The largest common size that fits is \d+ mm\./);
  await fits(page);
  await shot(page, 'too-large');
  await id(page, 'ball-smaller').click();
  await ready(page);
  await expect(id(page, 'peg-joint')).toContainText(/Ball joint, \d+ mm\. Not proven yet/);
});

test('where no ball fits, one round pin is offered', async ({ page }) => {
  await cutPost(page, 5);
  await id(page, 'joint-more').click();
  await id(page, 'joint-ball').click();
  await ready(page);
  await expect(id(page, 'ball-choice')).toContainText('With one round pin that is not glued, the part turns on the spot, held by friction.');
  await expect(id(page, 'ball-size')).toHaveCount(0);
  await id(page, 'ball-pin').click();
  await ready(page);
  await expect(id(page, 'peg-joint')).not.toContainText(/ball/i);
});
