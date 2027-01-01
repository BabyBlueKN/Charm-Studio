/**
 * The eye of a figure as a ball that is pressed into its socket, and the rounded edge of a flat eye: chosen under More options of its joint, taken
 * back, refused where the eye is not round, saved, and there again when the model is opened again. SHOTS=<folder> saves pictures.
 */
import { readFileSync } from 'node:fs';
import AxeBuilder from './axe';
import { expect, test, type Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import Module, { type ManifoldToplevel } from 'manifold-3d';
import { bare } from './bare';
import { reloadForLibrary, exportAs, toSplit } from './places';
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
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ball-eyes-${name}.png` }); };

let engine: ManifoldToplevel;
test.beforeAll(async () => { engine = await Module(); engine.setup(); });
const id = (page: Page, name: string) => page.getByTestId(name);
/** A round orange head, 50 mm across, with dark eyes in front, at these places from the middle, that are `wide` by `high`, the half of each. */
function headOf(wide: number, high: number, eyes: readonly number[]): string {
  const m = engine.Manifold.sphere(25, 128).refineToLength(0.8).getMesh(), v: string[] = [], f: string[] = [], p = m.vertProperties;
  for (let i = 0; i < p.length; i += m.numProp) { const [x, y, z] = [p[i]!, p[i + 1]!, p[i + 2]!]; v.push(`v ${x} ${z} ${-y} ${eyes.some((e) => Math.hypot((x - e) / wide, z / high) < 1) && y < 0 ? '0.1 0.1 0.1' : '0.9 0.6 0.3'}`); }
  for (let t = 0; t < m.triVerts.length; t += 3) f.push(`f ${m.triVerts[t]! + 1} ${m.triVerts[t + 1]! + 1} ${m.triVerts[t + 2]! + 1}`);
  return [...v, ...f].join('\n');
}
/** The head with its eyes cut out, and the first joint open. */
async function cutEye(page: Page, wide: number, high: number, theme: 'light' | 'dark' = 'light', eyes: readonly number[] = [0]) {
  await page.addInitScript((t) => { if (!localStorage.getItem('charm-studio:workspace')) localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })); }, theme);
  await page.goto('/');
  await toSplit(page);
  await id(page, 'model-input').setInputFiles({ name: 'head.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(headOf(wide, high, eyes)) });
  await side(page, 'ready', 'model-size');
  await expect(id(page, 'model-height')).toBeVisible();
  await expect(id(page, 'model-busy')).toHaveCount(0);
  await side(page, 'cut', 'model-object');
  await id(page, 'model-choose').click();
  // The dark spots in the picture, those of one eye together.
  const box = (await id(page, 'parts-view').boundingBox())!, png = await page.screenshot({ ...bare, clip: box }), at = await page.evaluate(async (src) => {
    const i = new Image();
    i.src = src;
    await i.decode();
    const c = Object.assign(document.createElement('canvas'), { width: i.width, height: i.height }).getContext('2d')!;
    c.drawImage(i, 0, 0);
    const { data } = c.getImageData(0, 0, i.width, i.height), hits: [number, number][] = [];
    for (let y = 70; y < i.height - 90; y += 3) for (let x = 0; x < i.width; x += 3) { const k = 4 * (y * i.width + x), [r, g, b] = [data[k]!, data[k + 1]!, data[k + 2]!]; if (r < 70 && g < 70 && b < 70 && Math.abs(r - b) < 25) hits.push([x, y]); }
    const spots: [number, number][][] = [];
    for (const h of hits) { const spot = spots.find((q) => q.some(([x, y]) => Math.hypot(x - h[0], y - h[1]) < 8)); if (spot) spot.push(h); else spots.push([h]); }
    return spots.filter((q) => q.length > 20).map((q) => [0, 1].map((k) => q.reduce((s, h) => s + h[k as 0 | 1], 0) / q.length));
  }, `data:image/png;base64,${png.toString('base64')}`);
  expect(at).toHaveLength(eyes.length);
  for (const [i, [x, y]] of at.entries()) { await page.mouse.click(box.x + x!, box.y + y!); await expect(id(page, 'choice')).toHaveCount(i + 1); }
  await id(page, 'split-off').click();
  await expect(id(page, 'model-part')).toHaveCount(1 + eyes.length, { timeout: 90_000 });
  await expect(id(page, 'model-busy')).toHaveCount(0);
  await openJoint(page);
}
async function openJoint(page: Page) {
  await side(page, 'join', 'model-pegs');
  // With nothing chosen yet, one button leads to the joints.
  if (await id(page, 'joints-eyes').count()) await id(page, 'joints-eyes').click();
  await ready(page);
  if (!(await id(page, 'peg-panel').count())) await id(page, 'peg-joint').first().click();
  await id(page, 'joint-more').click();
  await expect(id(page, 'eye-choice')).toBeVisible();
}
const ready = (page: Page) => expect(id(page, 'peg-joints')).toHaveAttribute('aria-busy', 'false', { timeout: 60_000 });
async function fits(page: Page) {
  await page.evaluate(() => Promise.race([Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))), new Promise((r) => setTimeout(r, 1500))]));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
}
/** The parts as they are saved: their volumes, mm3, the eye first; each a closed solid. */
async function saved(page: Page): Promise<number[]> {
  const [file] = await Promise.all([page.waitForEvent('download'), exportAs(page)]);
  return Object.values(unzipSync(readFileSync(await file.path()))).map((b) => {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength), edges = new Map<string, number>();
    let sum = 0;
    for (let t = 0; t < v.getUint32(80, true); t++) {
      const [a, d, e] = [0, 1, 2].map((c) => [0, 1, 2].map((k) => v.getFloat32(96 + 50 * t + 12 * c + 4 * k, true))) as [number[], number[], number[]];
      sum += (a[0]! * (d[1]! * e[2]! - d[2]! * e[1]!) + a[1]! * (d[2]! * e[0]! - d[0]! * e[2]!) + a[2]! * (d[0]! * e[1]! - d[1]! * e[0]!)) / 6;
      for (const [p, q] of [[a, d], [d, e], [e, a]]) edges.set(`${p}/${q}`, (edges.get(`${p}/${q}`) ?? 0) + 1);
    }
    expect([...edges].every(([edge, n]) => n === 1 && edges.get(edge.split('/').reverse().join('/')) === 1)).toBe(true);
    return sum;
  }).sort((a, b) => a - b);
}

/** The line of a single large eye as it was cut: it has a flat back of its own. */
const CUT = 'Deep flat back, prints without support';

test('a round eye becomes a ball that is fixed', async ({ page }) => {
  await cutEye(page, 5, 5);
  const line = id(page, 'peg-joint'), words = id(page, 'own-seat');
  // As it was cut, until something else is chosen.
  await expect(id(page, 'eye-flat')).toHaveAttribute('aria-checked', 'true');
  await expect(line).toContainText(CUT);
  await expect(id(page, 'eye-test')).toHaveCount(0);
  const flat = await saved(page);

  await id(page, 'eye-fixed').click();
  await ready(page);
  await expect(line).toContainText(/Ball, fixed, 1\d\.\d mm · set for this joint/);
  await expect(words).toContainText('Its flat side goes down, so it goes in one way only.');
  await expect(id(page, 'eye-choice')).toContainText('Not tried in print yet.');
  await expect(id(page, 'pegs-found')).toContainText('1 eye is a ball.');
  await fits(page);
  await shot(page, 'fixed');
  const fixed = await saved(page);
  // The ball is more than the eye with its deep flat back was, and what the head lost is a little more than that: its room.
  expect(fixed[0]!).toBeGreaterThan(1.1 * flat[0]!);
  expect(fixed[1]!).toBeLessThan(flat[1]!);
});

test('a round eye becomes a ball that can be turned, tighter by its number, with a test plate, and is there again when opened again', async ({ page }) => {
  await cutEye(page, 5, 5);
  const line = id(page, 'peg-joint'), words = id(page, 'own-seat');
  await id(page, 'eye-turn').click();
  await ready(page);
  await expect(line).toContainText(/Ball, can be turned, 1\d\.\d mm/);
  await expect(words).toContainText(/It can be turned by up to \d\d° to every side/);
  await shot(page, 'turn');
  // Tighter, by the number on the plate.
  await expect(id(page, 'eye-tight-2')).toHaveAttribute('aria-pressed', 'true');
  await id(page, 'eye-tight-3').click();
  await ready(page);
  await expect(id(page, 'eye-tight-3')).toHaveAttribute('aria-pressed', 'true');
  const turn = await saved(page);
  const [plate] = await Promise.all([page.waitForEvent('download'), id(page, 'eye-test').click()]);
  expect(plate.suggestedFilename()).toMatch(/^Eye test plate 1\d\.\d mm can be turned\.stl$/);

  // Another day.
  await expect(id(page, 'model-kept')).toBeVisible();
  await reloadForLibrary(page);
  await toSplit(page);
  await id(page, 'kept-model').click();
  await expect(id(page, 'model-part')).toHaveCount(2);
  await expect(id(page, 'model-busy')).toHaveCount(0);
  await openJoint(page);
  await expect(id(page, 'eye-turn')).toHaveAttribute('aria-checked', 'true');
  await expect(id(page, 'eye-tight-3')).toHaveAttribute('aria-pressed', 'true');
  expect(await saved(page)).toEqual(turn);
});

test('a ball made flat again is as it was, the edge alone can be rounded, and Undo takes that back', async ({ page }) => {
  await cutEye(page, 5, 5);
  const line = id(page, 'peg-joint'), flat = await saved(page);
  await id(page, 'eye-turn').click();
  await ready(page);
  await expect(line).toContainText(/Ball, can be turned, 1\d\.\d mm/);
  await id(page, 'eye-flat').click();
  await ready(page);
  await expect(line).toContainText(CUT);
  expect(await saved(page)).toEqual(flat);
  await id(page, 'eye-rim').check();
  await ready(page);
  await expect(line).toContainText('Flat, with a rounded edge');
  await shot(page, 'rim');
  const rounded = await saved(page);
  expect(rounded[1]!).toBeLessThan(flat[1]! - 0.5);
  expect(rounded[0]!).toBeGreaterThan(flat[0]!);
  await page.keyboard.press('Control+z');
  await ready(page);
  await expect(line).toContainText(CUT);
});

test('one button gives the other eye the same, and Undo takes it back', async ({ page }) => {
  // Narrower across, as the face slants there: so they are round on it.
  await cutEye(page, 3.9, 4.1, 'light', [-8, 8]);
  const lines = id(page, 'peg-joint'), both = id(page, 'eye-other');
  await expect(lines).toHaveCount(2);
  // Alike as they are: nothing to do.
  await expect(both).toHaveCount(0);
  await id(page, 'eye-turn').click();
  await ready(page);
  await expect(lines.first()).toContainText('Ball, can be turned');
  await expect(lines.last()).toContainText('Slides in, made with the cut');
  await both.click();
  await ready(page);
  await expect(lines.last()).toContainText('Ball, can be turned');
  await expect(both).toHaveCount(0);
  await shot(page, 'both');
  await page.keyboard.press('Control+z');
  await ready(page);
  await expect(lines.first()).toContainText('Ball, can be turned');
  await expect(lines.last()).toContainText('Slides in, made with the cut');
});

test('an eye that is not round stays flat and says why', async ({ page }) => {
  await cutEye(page, 3.4, 5.6, 'dark');
  await id(page, 'eye-turn').click();
  await ready(page);
  await expect(id(page, 'own-seat')).toContainText(/This eye is not round \(.*\).*It stays flat\./);
  await expect(id(page, 'peg-joint')).toContainText('Flat, as it was cut');
  await expect(id(page, 'eye-test')).toHaveCount(0);
  await fits(page);
  await shot(page, 'not-round');
  await page.setViewportSize({ width: 768, height: 900 });
  await fits(page);
});
