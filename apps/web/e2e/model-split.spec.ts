/** 3D models in the 3D Splitter: open, cut, Together-Apart, save, and go on later. The models are made here. SHOTS=<folder> saves pictures. */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import AxeBuilder, { settle } from './axe';
import { expect, test, type Page } from '@playwright/test';
import { checkColours, side } from './side';
import { strFromU8, unzipSync } from 'fflate';
import { loadEngine } from '@charm-studio/mesh';
import { paintedFigure } from '../../../packages/mesh/test/figure';
import { ring, sphere } from '../../../packages/mesh/test/shapes';
import { bare } from './bare';
import { startFresh, reloadForLibrary, exportAs, toEdit, toSplit } from './places';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 } });
test.setTimeout(150_000);
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/model-${name}.png` }); };

/** Two pixels: red on the left, blue on the right. */
const PNG = (() => {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const size = Buffer.from([0, 0, 0, 2, 0, 0, 0, 1, 8, 2, 0, 0, 0]);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', size), chunk('IDAT', deflateSync(Buffer.from([0, 220, 20, 20, 20, 40, 220]))), chunk('IEND', Buffer.alloc(0))]);
})();
/** A standing ring, 50 units wide, with a picture on it. Lying on its side in the file when `tipped`. */
function ringGlb(m = ring()): Buffer {
  const n = m.positions.length / 3, pos = new Float32Array(m.positions.length), uv = new Float32Array(2 * n);
  // GLB has y up: the ring stands in the x-y plane.
  for (let v = 0; v < n; v++) {
    pos.set([m.positions[3 * v]!, m.positions[3 * v + 2]!, -m.positions[3 * v + 1]!], 3 * v);
    uv.set([m.positions[3 * v]! < 0 ? 0.25 : 0.75, 0.5], 2 * v);
  }
  const parts = [pos, uv, m.indices, PNG].map((a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength)), views: object[] = [], chunks: Buffer[] = [];
  let at = 0;
  for (const p of parts) {
    views.push({ buffer: 0, byteOffset: at, byteLength: p.length });
    const pad = Buffer.alloc((4 - (p.length % 4)) % 4);
    chunks.push(p, pad);
    at += p.length + pad.length;
  }
  const json = JSON.stringify({
    asset: { version: '2.0' }, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, indices: 2, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }], textures: [{ source: 0 }], images: [{ bufferView: 3, mimeType: 'image/png' }], buffers: [{ byteLength: at }], bufferViews: views,
    accessors: [{ bufferView: 0, componentType: 5126, count: n, type: 'VEC3' }, { bufferView: 1, componentType: 5126, count: n, type: 'VEC2' }, { bufferView: 2, componentType: 5125, count: m.indices.length, type: 'SCALAR' }],
  }), text = Buffer.from(json.padEnd(Math.ceil(json.length / 4) * 4)), bin = Buffer.concat(chunks), head = Buffer.alloc(20), mid = Buffer.alloc(8);
  [0x46546c67, 2, 28 + text.length + bin.length, text.length, 0x4e4f534a].forEach((x, i) => head.writeUInt32LE(x, 4 * i));
  mid.writeUInt32LE(bin.length, 0);
  mid.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([head, text, mid, bin]);
}
const boxObj = (open = false) => `${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => `v ${i & 1 ? 20 : 0} ${i & 4 ? 40 : 0} ${i & 2 ? 0 : 20} ${i & 4 ? '1 0.5 0' : '0 0.5 1'}`).join('\n')}\nf 1 3 4 2\n${open ? '' : 'f 5 6 8 7\n'}f 1 2 6 5\nf 3 7 8 4\nf 1 5 7 3\nf 2 4 8 6\n`;

type Look = { theme: 'light' | 'dark'; width: number; height: number };
const WIDE: Look = { theme: 'light', width: 1440, height: 900 }, SMALL: Look = { theme: 'dark', width: 1024, height: 768 };
async function look(page: Page, { theme, width, height }: Look) {
  await page.emulateMedia({ colorScheme: theme });
  await page.setViewportSize({ width, height });
}
/** `both`: the work is done in the small dark window, where things are the hardest to reach, and `looks` checks its screens in the wide light one as well. */
async function start(page: Page, theme: 'light' | 'dark' | 'both' = 'light', small = SMALL) {
  if (theme === 'both') await look(page, small);
  await page.addInitScript((t) => { if (!localStorage.getItem('charm-studio:workspace')) localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })); }, theme === 'both' ? 'system' : theme);
  await startFresh(page);
  await page.goto('/');
  await toSplit(page);
}
async function open(page: Page, name: string, buffer: Buffer) {
  await page.getByTestId('model-input').setInputFiles({ name, mimeType: 'application/octet-stream', buffer });
  await side(page, 'ready', 'model-size');
  await expect(page.getByTestId('model-height')).toBeVisible();
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
}
/** The tools under More in Get your model ready. */
const more = (page: Page) => page.getByTestId('ready-more').click();
async function fits(page: Page) {
  await page.evaluate(() => Promise.race([Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))), new Promise((r) => setTimeout(r, 1500))]));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
}
/** This screen in the wide light window and then in the small dark one, where the test goes on: a picture, and that it fits and can be read. `also`: what else has to hold in each. */
async function looks(page: Page, name: string | null, also?: (theme: Look['theme']) => Promise<void>, small = SMALL) {
  for (const l of [WIDE, small]) {
    await look(page, l);
    await settle(page);
    // The look that was asked for is the one that is checked.
    expect(await page.evaluate(() => [document.documentElement.dataset.theme, window.innerWidth, window.innerHeight])).toEqual([l.theme, l.width, l.height]);
    await also?.(l.theme);
    if (name) await shot(page, `${name}-${l.theme}`);
    await fits(page);
  }
}
/** The pixels of a picture, four numbers each. Sent as one text: a list of numbers for each pixel took seconds. */
async function pixels(page: Page, png: Buffer): Promise<{ width: number; height: number; data: Buffer }> {
  const [width, height, text] = await page.evaluate(async (src) => {
    const i = new Image();
    i.src = src;
    await i.decode();
    const c = Object.assign(document.createElement('canvas'), { width: i.width, height: i.height }).getContext('2d')!;
    c.drawImage(i, 0, 0);
    const read = new FileReader(), done = new Promise((r) => { read.onload = r; });
    read.readAsDataURL(new Blob([c.getImageData(0, 0, i.width, i.height).data]));
    await done;
    return [i.width, i.height, (read.result as string).split(',')[1]!] as const;
  }, `data:image/png;base64,${png.toString('base64')}`);
  return { width, height, data: Buffer.from(text, 'base64') };
}
/** The colour in the middle of a small square of the 3D view, at a share of its width and height. */
const colourAt = async (page: Page, x: number, y: number) => {
  const b = (await page.getByTestId('parts-view').boundingBox())!, png = await page.screenshot({ ...bare, clip: { x: b.x + x * b.width, y: b.y + y * b.height, width: 4, height: 4 } });
  return page.evaluate(async (src) => {
    const i = new Image();
    i.src = src;
    await i.decode();
    const c = document.createElement('canvas').getContext('2d')!;
    c.drawImage(i, 0, 0);
    return [...c.getImageData(1, 1, 1, 1).data].slice(0, 3);
  }, `data:image/png;base64,${png.toString('base64')}`);
};
/** What was taken for the room behind the seams in the files saved last, mm3, as the cut itself measured it. Two round flat joints of the ring, 20 mm across, 0.2 mm deep behind the rim: never more than that. */
const taken = async (page: Page): Promise<number> => {
  const mm3 = await page.evaluate(() => (window as unknown as { __charmStudio: { roomTakenMm3: number } }).__charmStudio.roomTakenMm3);
  expect(mm3).toBeGreaterThan(0.5 * 2 * Math.PI * 100 * 0.2);
  expect(mm3).toBeLessThan(2 * Math.PI * 100 * 0.2);
  return mm3;
};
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

// The tests under this name go through their work once and check every screen of it in the wide light window and in the small dark one (`looks`).
test.describe('in both looks', () => {
  test('open a colored GLB, cut it, move the parts apart, save them', async ({ page }) => {
    await start(page, 'both');
    await looks(page, 'start');
    await open(page, 'My ring.glb', ringGlb());
    // 50 units: metres by the book, which nothing is, so it is read as millimetres.
    await side(page, 'ready', 'model-size');
    await expect(page.getByTestId('model-height')).toHaveValue(/^49\.98/);
    await page.getByRole('button', { name: 'What is this size?' }).click();
    await expect(page.getByText('This is the size in the file.')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.getByTestId('model-height').fill('100');
    await page.getByTestId('model-height').press('Enter');
    await expect(page.getByTestId('model-size-note')).toContainText('100 × 20 × 100 mm');
    await expect(page.getByTestId('model-busy')).toHaveCount(0);
    await side(page, 'cut', 'model-cut');
    await page.getByTestId('model-cut-flat').click();
    await expect(page.getByTestId('cut-place')).toHaveCount(2);
    await looks(page, 'places');

    // One place of a ring cannot come apart: it says so, and nothing is cut.
    await page.getByTestId('cut-place').first().uncheck();
    await expect(page.getByTestId('model-cut-go')).toHaveText('Cut 1 of 2 places');
    await page.getByTestId('model-cut-go').click();
    await expect(page.getByTestId('model-problem')).toContainText('still joined');
    await page.getByTestId('cut-place').first().check();
    await page.getByTestId('model-cut-go').click();
    await expect(page.getByTestId('model-part')).toHaveCount(2);
    await side(page, 'ready', 'model-size');
    await expect(page.getByTestId('model-height')).toHaveValue('100'); // another size makes the split again (new-size.spec.ts)

    // The slider.
    const slider = page.getByTestId('apart');
    await expect(slider).toHaveValue('25');
    await slider.fill('100');
    await expect(slider).toHaveAttribute('aria-valuetext', 'Fully apart');
    await page.getByTestId('cube-fit').click();
    await page.getByTestId('by-part').click();
    await looks(page, 'apart');
    await page.getByTestId('by-part').click();
    await slider.fill('0');
    await expect(slider).toHaveAttribute('aria-valuetext', 'Together');

    // Undo, redo, names.
    await page.getByTestId('undo').click();
    await expect(page.getByTestId('model-height')).toHaveValue('100');
    await expect(slider).toHaveCount(0);
    await page.keyboard.press('Control+y');
    await expect(page.getByTestId('model-part')).toHaveCount(2);
    await page.getByRole('button', { name: 'Change the name of Part 1' }).click();
    await page.getByLabel('Name of the part').fill('Top: "half"');
    await page.keyboard.press('Enter');

    const [file] = await Promise.all([page.waitForEvent('download'), exportAs(page)]);
    expect(file.suggestedFilename()).toBe('My ring parts.zip');
    const files = unzipSync(readFileSync(await file.path()));
    expect(Object.keys(files)).toHaveLength(2);
    // Both halves together are the whole ring, at the height typed, less the room behind the seams.
    const whole = Object.values(files).reduce((s, f) => s + stlVolume(f), 0), m = ring(), z = [...m.positions].filter((_, i) => i % 3 === 2), scale = 100 / (Math.max(...z) - Math.min(...z));
    let asked = 0;
    for (let t = 0; t < m.indices.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((d) => m.positions[3 * m.indices[t + k]! + d]!)) as [number[], number[], number[]];
      asked += (a[0]! * (b[1]! * c[2]! - b[2]! * c[1]!) + a[1]! * (b[2]! * c[0]! - b[0]! * c[2]!) + a[2]! * (b[0]! * c[1]! - b[1]! * c[0]!)) / 6;
    }
    expect(Math.abs((whole + (await taken(page))) / (scale ** 3 * asked) - 1)).toBeLessThan(1e-4);

    // Another day: it is still there, with its cut and its names.
    await expect(page.getByTestId('model-kept')).toBeVisible();
    await reloadForLibrary(page);
    await toSplit(page);
    await expect(page.getByTestId('kept-model')).toContainText('2 parts');
    await looks(page, 'kept');
    await page.getByTestId('kept-model').click();
    await expect(page.getByTestId('model-part')).toHaveCount(2);
    await expect(page.getByTestId('model-parts')).toContainText('Top: "half"');
  });
});

test('the colors of the file, a drawn line, and a click in the picture', async ({ page }) => {
  await start(page);
  await open(page, 'ring.glb', ringGlb());
  await shot(page, 'opened');
  // Straight from the front the ring is red on its left and blue on its right.
  const red = await colourAt(page, 0.285, 0.5), blue = await colourAt(page, 0.715, 0.5);
  expect(red[0]).toBeGreaterThan(red[2]! + 60);
  expect(blue[2]).toBeGreaterThan(blue[0]! + 60);
  const box = (await page.getByTestId('parts-view').boundingBox())!, at = (x: number, y: number) => [box.x + x * box.width, box.y + y * box.height] as const;
  await side(page, 'cut', 'model-cut');
  await page.getByTestId('model-cut-draw').click();
  await page.mouse.move(...at(0.2, 0.52));
  await page.mouse.down();
  await page.mouse.move(...at(0.8, 0.48), { steps: 5 });
  await page.mouse.up();
  await expect(page.getByTestId('cut-place')).toHaveCount(2);
  await page.waitForTimeout(600); // the view tips a little, so that the places show
  await shot(page, 'drawn');
  // A click on a red spot leaves that place whole; another click takes it back.
  await page.mouse.click(...at(0.295, 0.488));
  await expect(page.locator('[data-testid="cut-place"]:checked')).toHaveCount(1);
  await page.mouse.click(...at(0.295, 0.488));
  await expect(page.locator('[data-testid="cut-place"]:checked')).toHaveCount(2);
  await page.getByTestId('model-cut-go').click();
  await expect(page.getByTestId('model-part')).toHaveCount(2);
  await page.getByTestId('apart').fill('0');
  await shot(page, 'cut');
  // A click on a part chooses it; beside the model chooses nothing.
  await page.mouse.click(...at(0.05, 0.8));
  await expect(page.getByTestId('model-parts').locator('.on')).toHaveCount(0);
  await page.mouse.click(...at(0.396, 0.295));
  await expect(page.getByTestId('model-parts').locator('.on')).toHaveCount(1);
  // Cutting a part again gives three, and Escape puts a cut away.
  await page.getByTestId('model-cut-side').click();
  await expect(page.getByTestId('model-cut-go')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('model-cut-go')).toHaveCount(0);
  await page.getByTestId('model-cut-side').click();
  await page.getByTestId('model-cut-go').click();
  await expect(page.getByTestId('model-part')).toHaveCount(3);
  await page.getByTestId('apart').fill('100');
  await page.getByTestId('cube-fit').click();
  await shot(page, 'three');
});

test('models that cannot be cut, files that are none, and the tab of a model', async ({ page }) => {
  await start(page);
  await page.getByTestId('model-input').setInputFiles({ name: 'notes.glb', mimeType: 'model/gltf-binary', buffer: Buffer.from('this is no model at all, only words') });
  await expect(page.getByText('This is not a GLB file.')).toBeVisible();
  await expect(page.getByTestId('split-start')).toBeVisible();
  await page.getByTestId('model-input').setInputFiles({ name: 'open box.obj', mimeType: 'model/obj', buffer: Buffer.from(boxObj(true)) });
  await expect(page.getByTestId('model-faults')).toContainText('holes');
  await side(page, 'cut', 'model-cut');
  await expect(page.getByTestId('model-cut-flat')).toHaveCount(0);
  // Checked as it opened: the hole is listed and shown on the model, and hidden again.
  await side(page, 'ready', 'model-ready');
  await expect(page.getByTestId('ready-smooth')).toContainText('1 hole');
  // All faulty edges at once, at the top: their number, where they are, and the repair.
  await expect(page.getByTestId('edges-count')).toHaveText(/^\d+ faulty edges$/);
  await page.getByTestId('edges-show').click();
  await expect(page.getByTestId('check-shown')).toHaveText('Shown in red on the model: 1 place, seen through it.');
  await shot(page, 'edges');
  await page.getByTestId('edges-mend').click();
  await expect(page.getByTestId('edges')).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByTestId('ready-report')).toContainText('Filled 1 hole');
  await page.getByTestId('undo').click();
  await expect(page.getByTestId('edges')).toBeVisible();
  await more(page);
  await expect(page.getByTestId('check-issue').first()).toContainText('Holes or gaps in the surface');
  await page.getByTestId('check-show').first().click();
  await expect(page.getByTestId('check-show').first()).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('check-shown')).toHaveText(/Shown in red on the model: \d+ places?, seen through it/);
  await shot(page, 'faults');
  await fits(page);
  await page.getByTestId('check-show').first().click();
  await expect(page.getByTestId('check-shown')).toHaveCount(0);
  await page.getByTestId('model-close').click();
  await open(page, 'box.obj', Buffer.from(boxObj()));
  await expect(page.getByTestId('check-fine')).toHaveText('This model needs nothing. You can split it.');
  await side(page, 'ready', 'model-size');
  await expect(page.getByTestId('model-height')).toHaveValue('40');
  // Turned on its side it keeps its size.
  await page.getByTestId('model-turn').click();
  await expect(page.getByTestId('model-height')).toHaveValue('20');
  await expect(page.getByTestId('model-size-note')).toContainText('20 × 40 × 20 mm');
  // Going to a design and back leaves the model as it is.
  await page.getByTestId('new-project').click();
  await toSplit(page);
  await expect(page.getByTestId('split-start')).toBeVisible();
  await toEdit(page);
  await toSplit(page);
  await page.getByTestId('model-tab').locator('.doc-name').click();
  await expect(page.getByTestId('model-height')).toHaveValue('20');
  await page.getByTestId('model-close').click();
  await expect(page.getByTestId('kept-model')).toHaveCount(2);
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Delete box' }).click();
  await expect(page.getByTestId('kept-model')).toHaveCount(1);
});

/** A box 40 high, with a cut-out for a post: a cup whose wall and post share their middle. */
function cupObj(sides = 32): string {
  const rings: [number, number][] = [[20, 0], [20, 40], [16, 40], [16, 10], [4, 10], [4, 40]], v: string[] = [], f: string[] = [];
  for (const [r, z] of rings) for (let i = 0; i < sides; i++) v.push(`v ${r * Math.cos((2 * Math.PI * i) / sides)} ${z} ${-r * Math.sin((2 * Math.PI * i) / sides)}`);
  for (let k = 0; k + 1 < rings.length; k++) for (let i = 0; i < sides; i++) f.push(`f ${[k * sides + i, k * sides + ((i + 1) % sides), (k + 1) * sides + ((i + 1) % sides), (k + 1) * sides + i].map((n) => n + 1).join(' ')}`);
  const cap = (k: number) => Array.from({ length: sides }, (_, i) => k * sides + i + 1);
  return [...v, ...f, `f ${cap(0).reverse().join(' ')}`, `f ${cap(5).join(' ')}`].join('\n');
}
/** Holds back one kind of question to the worker, or the end of writing to the store, for some time. */
const slow = (page: Page, what: 'places' | 'cut' | 'cutOut' | 'store', ms: number) => page.evaluate(([what, ms]) => {
  if (what === 'store') {
    const listen = IDBTransaction.prototype.addEventListener;
    IDBTransaction.prototype.addEventListener = function (this: IDBTransaction, type: string, f: never, o?: never) { return listen.call(this, type, type === 'complete' && this.db.name.includes('models') ? (e: Event) => setTimeout(f as TimerHandler, ms as number, e) : f, o); } as never;
    return;
  }
  const post = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function (this: Worker, m: { path?: string[] }, t: never) { if (m?.path?.[0] === what) setTimeout(() => post.call(this, m, t), ms as number); else post.call(this, m, t); } as never;
}, [what, ms] as const);
const cutFlat = async (page: Page, parts: number) => {
  await side(page, 'cut', 'model-cut');
  await page.getByTestId('model-cut-flat').click();
  await page.getByTestId('model-cut-go').click();
  await expect(page.getByTestId('model-part')).toHaveCount(parts);
};

test('cuts the place that was chosen when two have the same middle', async ({ page }) => {
  await start(page);
  await open(page, 'cup.obj', Buffer.from(cupObj()));
  await side(page, 'cut', 'model-cut');
  await page.getByTestId('model-cut-flat').click();
  await expect(page.getByTestId('cut-place')).toHaveCount(2);
  await page.getByTestId('cut-place').first().uncheck(); // the wall stays whole
  await page.getByTestId('model-cut-go').click();
  await expect(page.getByTestId('model-part')).toHaveCount(2);
  await expect(page.getByTestId('model-part').nth(0)).toContainText('40.0 × 40.0 × 40.0');
  await expect(page.getByTestId('model-part').nth(1)).toContainText('8.0 × 8.0 × 20.0');
});

test('closing a model while its cut is looked at does not stop the next one, and moving a cut while saving is looked at later', async ({ page }) => {
  await start(page);
  await open(page, 'box.obj', Buffer.from(boxObj()));
  await slow(page, 'places', 1500);
  await side(page, 'cut', 'model-cut');
  await page.getByTestId('model-cut-flat').click();
  await page.waitForTimeout(200);
  await page.getByTestId('model-close').click();
  await open(page, 'box 2.obj', Buffer.from(boxObj()));
  await side(page, 'cut', 'model-cut');
  await page.getByTestId('model-cut-flat').click();
  await expect(page.getByTestId('model-cut-go')).toBeVisible();
  // Escape while the parts are being made does not take the cut away.
  await slow(page, 'cut', 600);
  await page.getByTestId('model-cut-go').click();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('model-part')).toHaveCount(2);
});

test('a name given while the cuts are made again does not lose the others, and they can still be undone', async ({ page }) => {
  await start(page);
  await open(page, 'box.obj', Buffer.from(boxObj()));
  await cutFlat(page, 2);
  await cutFlat(page, 3);
  await cutFlat(page, 4);
  await expect(page.getByTestId('model-kept')).toBeVisible();
  await reloadForLibrary(page);
  await toSplit(page);
  await slow(page, 'cut', 1500);
  await page.getByTestId('kept-model').click();
  await expect(page.getByTestId('model-busy')).toContainText('Making cut 2 of 3 again');
  await page.getByRole('button', { name: /Change the name of/ }).last().click();
  await page.getByLabel('Name of the part').fill('Foot');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Change the name of Foot' })).toBeFocused();
  await expect(page.getByTestId('model-part')).toHaveCount(4);
  await expect(page.getByTestId('model-kept')).toBeVisible();
  await reloadForLibrary(page);
  await toSplit(page);
  await expect(page.getByTestId('kept-model')).toContainText('4 parts');
  await page.getByTestId('kept-model').click();
  await expect(page.getByTestId('model-part')).toHaveCount(4);
  await expect(page.getByTestId('model-parts')).toContainText('Foot');
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
  for (const n of [3, 2]) {
    await page.getByTestId('undo').click();
    await expect(page.getByTestId('model-part')).toHaveCount(n);
  }
  await page.getByTestId('undo').click();
  await side(page, 'ready', 'model-size');
  await expect(page.getByTestId('model-height')).toHaveValue('40');
});

test('work done while the file is still being written is kept, also when the model is closed', async ({ page }) => {
  await start(page);
  await slow(page, 'store', 2500);
  await open(page, 'box.obj', Buffer.from(boxObj()));
  await cutFlat(page, 2);
  await expect(page.getByTestId('model-kept')).toHaveCount(0);
  await expect(page.getByTestId('model-kept')).toBeVisible();
  await expect(page.getByTestId('undo')).toBeEnabled();
  await page.getByTestId('model-close').click();
  await open(page, 'box 2.obj', Buffer.from(boxObj()));
  await cutFlat(page, 2);
  await page.getByTestId('model-close').click();
  await expect(page.getByTestId('kept-model')).toHaveCount(2);
  await expect(page.getByTestId('kept-model').first()).toContainText('2 parts');
});

test('a file that cannot be opened leaves the open model as it is', async ({ page }) => {
  await start(page);
  await open(page, 'box.obj', Buffer.from(boxObj()));
  await cutFlat(page, 2);
  await page.getByTestId('new-project').click();
  await toSplit(page);
  await page.getByTestId('model-input').setInputFiles({ name: 'bad.glb', mimeType: 'model/gltf-binary', buffer: Buffer.from('this is no model at all, only words') });
  await expect(page.getByText('This is not a GLB file.')).toBeVisible();
  await expect(page.getByTestId('model-part')).toHaveCount(2);
  await cutFlat(page, 3); // its worker is still there
  await page.getByTestId('undo').click();
  await page.getByTestId('undo').click();
  await side(page, 'ready', 'model-size');
  await expect(page.getByTestId('model-height')).toHaveValue('40');
  // The keys turn the picture.
  const view = page.getByTestId('parts-view').locator('canvas'), was = await view.screenshot(bare);
  await view.focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(100);
  expect((await view.screenshot(bare)).equals(was)).toBe(false);
});

test('cuts that cannot be made again stay stored, until the size is changed', async ({ page }) => {
  await start(page);
  await open(page, 'box.obj', Buffer.from(boxObj()));
  await cutFlat(page, 2);
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
  // A cut far above the model, as if the cutting had changed since.
  const height = (z: number | null, at = false) => page.evaluate(([z, at]) => new Promise<number>((done, fail) => {
    const r = indexedDB.open('charm-studio-models');
    r.onerror = () => fail(r.error);
    r.onsuccess = () => {
      const tx = r.result.transaction('recipes', 'readwrite'), all = tx.objectStore('recipes').getAll();
      all.onsuccess = () => {
        const k = all.result[0] as { recipe: { cuts: { plane: { point: number[] } }[] } };
        if (z !== null) { k.recipe.cuts[0]!.plane.point[2] = z; tx.objectStore('recipes').put(k); }
        tx.oncomplete = () => { r.result.close(); done(at ? k.recipe.cuts[0]!.plane.point[2]! : k.recipe.cuts.length); };
      };
    };
  }), [z, at] as const);
  // The app may still keep its last change, as the places for pegs it worked out: it is done once the cut stays where it was put.
  await expect(async () => {
    await height(500);
    await page.waitForTimeout(1500);
    expect(await height(null, true)).toBe(500);
  }).toPass();
  await reloadForLibrary(page);
  await toSplit(page);
  await page.getByTestId('kept-model').click();
  await expect(page.getByTestId('model-problem')).toContainText('Cut 1 of 1 could not be made again');
  expect(await height(null)).toBe(1);
  await side(page, 'ready', 'model-size');
  await page.getByTestId('model-height').fill('80');
  await page.getByTestId('model-height').press('Enter');
  await expect(page.getByTestId('model-size-note')).toContainText('80 mm');
  await expect(page.getByTestId('model-problem')).toHaveCount(0);
  await expect.poll(() => height(null)).toBe(0);
});

// CX-35e review 2, finding 4: a kept cut that gives other parts than it was kept with (a newer version cuts more carefully) is made,
// and the cuts after it, which were made for the parts as they were, are not.
test('a kept cut that comes out differently holds back the cuts after it, and they stay stored', async ({ page }) => {
  await start(page);
  await open(page, 'box.obj', Buffer.from(boxObj()));
  await cutFlat(page, 2);
  await cutFlat(page, 3);
  await page.waitForTimeout(500);
  /** The kept cuts; `first`: other volumes for what the first one made, as if it had come out otherwise then. */
  const kept = (first: number[] | null) => page.evaluate((first) => new Promise<{ made?: number[] }[]>((done, fail) => {
    const r = indexedDB.open('charm-studio-models');
    r.onerror = () => fail(r.error);
    r.onsuccess = () => {
      const tx = r.result.transaction('recipes', 'readwrite'), all = tx.objectStore('recipes').getAll();
      all.onsuccess = () => {
        const k = all.result[0] as { recipe: { cuts: { made?: number[] }[] } };
        if (first) { k.recipe.cuts[0]!.made = first; tx.objectStore('recipes').put(k); }
        tx.oncomplete = () => { r.result.close(); done(k.recipe.cuts); };
      };
    };
  }), first);
  // Each cut is kept with the volumes of the parts it made.
  const cuts = await kept(null);
  expect(cuts).toHaveLength(2);
  expect(cuts.map((c) => c.made?.length)).toEqual([2, 2]);
  expect(cuts[0]!.made!.every((v) => v > 0)).toBe(true);
  const parts = page.getByTestId('model-part'), problem = page.getByTestId('model-problem');
  const again = async () => {
    await expect(page.getByTestId('model-kept')).toBeVisible();
    await reloadForLibrary(page);
    await toSplit(page);
    await page.getByTestId('kept-model').click();
  };
  // As they are, they are made again: three parts and nothing to say.
  await again();
  await expect(parts).toHaveCount(3);
  await expect(problem).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(await kept(null)).toEqual(cuts);
  // The first one kept with other parts than it gives now.
  const other = [cuts[0]!.made![0]! * 1.5, cuts[0]!.made![1]! * 0.5];
  await kept(other);
  await again();
  await expect(problem).toContainText('Cut 1 of 2 came out differently in this version. The 1 cut after it is kept for now; making a new cut removes it.');
  await expect(parts).toHaveCount(2);
  await page.waitForTimeout(500);
  const after = await kept(null);
  expect(after).toHaveLength(2);
  expect(after[0]!.made).toEqual(other);
  // The same the next time, as long as the cut after it waits.
  await again();
  await expect(problem).toContainText('Cut 1 of 2 came out differently');
  await expect(parts).toHaveCount(2);
  // CX-35e review 3, finding 1: a new cut takes the place of the one that waited. From then on the first cut is kept as it comes
  // out now: opened again there is nothing to say, and the new cut is there.
  await cutFlat(page, 3);
  await expect(problem).toHaveCount(0);
  await page.waitForTimeout(500);
  const fresh = await kept(null);
  expect(fresh).toHaveLength(2);
  expect(fresh[0]!.made).toEqual(cuts[0]!.made);
  await again();
  await expect(parts).toHaveCount(3);
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
  await expect(problem).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(await kept(null)).toEqual(fresh);
  // Held back once more, and undone this time: the cut that came out differently goes, and so does the one that waited.
  await kept(other);
  await again();
  await expect(problem).toContainText('Cut 1 of 2 came out differently');
  await expect(parts).toHaveCount(2);
  await page.getByTestId('undo').click();
  await expect(parts).toHaveCount(0);
  await expect(problem).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(await kept(null)).toEqual([]);
  await again();
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
  await expect(parts).toHaveCount(0);
  await expect(problem).toHaveCount(0);
  // And cut again after that, it is kept and opens as any other.
  await cutFlat(page, 2);
  await again();
  await expect(parts).toHaveCount(2);
  await expect(problem).toHaveCount(0);
  // A recipe from before, kept without what its cuts made: made again in full it is kept with that right away.
  await page.waitForTimeout(500);
  const whole = () => page.evaluate(() => new Promise<{ checked?: number; cuts: { made?: number[] }[] }>((done, fail) => {
    const r = indexedDB.open('charm-studio-models');
    r.onerror = () => fail(r.error);
    r.onsuccess = () => {
      const all = r.result.transaction('recipes').objectStore('recipes').getAll();
      all.onsuccess = () => { r.result.close(); done((all.result[0] as { recipe: { checked?: number; cuts: { made?: number[] }[] } }).recipe); };
    };
  }));
  const now = await whole();
  expect(now.checked).toBe(1);
  expect(now.cuts.map((c) => c.made?.length)).toEqual([2]);
  await page.evaluate(() => new Promise<void>((done, fail) => {
    const r = indexedDB.open('charm-studio-models');
    r.onerror = () => fail(r.error);
    r.onsuccess = () => {
      const tx = r.result.transaction('recipes', 'readwrite'), all = tx.objectStore('recipes').getAll();
      all.onsuccess = () => {
        const k = all.result[0] as { recipe: { checked?: number; cuts: { made?: number[] }[] } };
        delete k.recipe.checked;
        for (const c of k.recipe.cuts) delete c.made;
        tx.objectStore('recipes').put(k);
        tx.oncomplete = () => { r.result.close(); done(); };
      };
    };
  }));
  expect((await whole()).cuts[0]!.made).toBeUndefined();
  await again();
  await expect(parts).toHaveCount(2);
  await expect(problem).toHaveCount(0);
  await expect.poll(whole).toEqual(now);
});

/** A blue ball of radius 50 with a red one of 20 half sunk in its top and a green one in its right side, as one closed surface. */
/** `out`: how far the middle of each small ball is from the middle of the large one. At 45 each stands out a little less than half a ball. */
/** `size` and `fine`: half as large and with fewer triangles, where only the words and buttons around a split are looked at: it is made in half the time. */
function ballsObj(out = 45, { size = 1, fine = 80 } = {}): string {
  const m = sphere(1, fine), v: string[] = [], f: string[] = [], bumps = [{ at: [0, 0, 1], colour: '0.9 0.1 0.1' }, { at: [1, 0, 0], colour: '0.1 0.7 0.2' }];
  for (let i = 0; i < m.positions.length; i += 3) {
    const d = [...m.positions.subarray(i, i + 3)], r = { far: 50, colour: '0.2 0.3 0.8' };
    for (const b of bumps) {
      const to = d.reduce((s, x, k) => s + x * b.at[k]!, 0), inside = out * out * (to * to - 1) + 20 * 20, far = inside > 0 && to > 0 ? out * to + Math.sqrt(inside) : 0;
      if (far > r.far) Object.assign(r, { far, colour: b.colour });
    }
    // OBJ has y up.
    v.push(`v ${size * d[0]! * r.far} ${size * d[2]! * r.far} ${-size * d[1]! * r.far} ${r.colour}`);
  }
  for (let t = 0; t < m.indices.length; t += 3) f.push(`f ${m.indices[t]! + 1} ${m.indices[t + 1]! + 1} ${m.indices[t + 2]! + 1}`);
  return [...v, ...f].join('\n');
}
const SMALL_BALLS = { size: 0.5, fine: 24 };

test.describe('in both looks', () => {
  test('click objects, grow and shrink them, split them off, and find it all again', async ({ page }) => {
    await start(page, 'both');
    await open(page, 'balls.obj', Buffer.from(ballsObj(45, { size: 0.5 })));
    const choice = page.getByTestId('choice'), part = page.getByTestId('model-part');
    /** Looks for a spot of one colour in the view, and clicks its middle. */
    const clickOn = async (is: (c: [number, number, number]) => boolean) => {
      // Measured each time: with the first cut the list of parts comes beside the view, with dots in the same colors.
      const box = (await page.getByTestId('parts-view').boundingBox())!;
      const { width, height, data } = await pixels(page, await page.screenshot({ ...bare, clip: box })), all: number[][] = [];
      // With the colours a little to each side of it: what is thin, as the line round a chosen part, is no spot.
      const at = (x: number, y: number) => is([0, 1, 2].map((k) => data[4 * (y * width + x) + k]!) as [number, number, number]);
      for (let y = 70; y < height - 90; y += 3) for (let x = 6; x < width - 6; x += 3) if (at(x, y) && at(x - 6, y) && at(x + 6, y) && at(x, y - 6) && at(x, y + 6)) all.push([x, y]);
      const round = (p: number[]) => all.filter(([x, y]) => Math.hypot(x! - p[0]!, y! - p[1]!) < 90);
      // The first spot that is more than a bit.
      const hits = all.map(round).find((h) => h.length > 5) ?? [], mid = [0, 1].map((k) => hits.reduce((s, h) => s + h[k]!, 0) / hits.length);
      expect(hits.length).toBeGreaterThan(5);
      await page.mouse.click(box.x + mid[0]!, box.y + mid[1]!);
    };
    const red = ([r, g, b]: [number, number, number]) => r > 1.6 * g && r > 1.6 * b && r > 90, green = ([r, g, b]: [number, number, number]) => g > 1.35 * r && g > 1.35 * b && g > 70;
    const violet = ([r, g, b]: [number, number, number]) => r > 1.3 * g && b > 1.3 * g && r > 80;

    await side(page, 'cut', 'model-object');
    await page.getByTestId('model-choose').click();
    await expect(page.getByTestId('split-off')).toHaveCount(0);
    await clickOn(red);
    await expect(choice).toHaveCount(1);
    await expect(choice).toContainText(/Object 1\s*(19\.[5-9]|20(\.\d)?) mm/); // [39, 42) mm at full size, [19.5, 21) here
    await clickOn(green);
    await expect(choice).toHaveCount(2);
    await looks(page, 'chosen');
    // Clicked again it is not chosen any more.
    await clickOn(violet);
    await expect(choice).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(choice).toHaveCount(0);
    // With the keys: turn the red one to the middle, and take it with Enter. The big ball cannot be missed, so this only has to choose something.
    const canvas = page.getByTestId('parts-view').locator('canvas');
    await canvas.focus();
    await page.keyboard.press('Enter');
    await expect(choice).toHaveCount(1);
    await page.getByTestId('choice-drop').click();
    await expect(choice).toHaveCount(0);

    await clickOn(red);
    await expect(choice).toHaveCount(1);
    const wide = await choice.innerText();
    await page.getByTestId('choice-smaller').click();
    await expect(choice).not.toHaveText(wide, { useInnerText: true });
    await page.getByTestId('choice-larger').click();
    await expect.poll(() => choice.innerText()).toBe(wide);
    await page.getByTestId('split-off').click();
    await expect(part).toHaveCount(2);
    await expect(page.getByTestId('model-busy')).toHaveCount(0);
    await expect(page.getByTestId('model-problem')).toHaveCount(0);
    await expect(page.getByTestId('choose-stop')).toBeFocused(); // the button that was pressed is gone
    // It goes on with the rest: the green one, then undo and redo.
    await clickOn(green);
    await expect(choice).toHaveCount(1);
    // With more of the inside behind it; far too deep is refused in words and changes nothing. Filling and connecting are off for that.
    await expect(page.getByTestId('choice-deep')).toHaveCount(0);
    await page.getByTestId('clean-on').uncheck();
    await page.getByTestId('choice-deep').fill('99');
    await page.getByTestId('choice-deep').press('Enter');
    await page.getByTestId('split-off').click();
    await expect(page.getByTestId('model-problem')).toContainText(/Here it can be .* at most/);
    await expect(part).toHaveCount(2);
    await page.getByTestId('choice-deep').fill('4');
    await page.getByTestId('choice-deep').press('Enter');
    await shot(page, 'deeper');
    await page.getByTestId('split-off').click();
    await expect(part).toHaveCount(3);
    await expect(page.getByTestId('model-busy')).toHaveCount(0);
    await page.getByTestId('apart').fill('0');
    await expect(canvas).toHaveAttribute('data-lines', '0');
    await page.getByTestId('apart').fill('100');
    // A line from each object to the rest it came from.
    await expect(canvas).toHaveAttribute('data-lines', '2');
    await page.getByTestId('cube-fit').click();
    await looks(page, 'objects');
    await page.getByTestId('undo').click();
    await expect(part).toHaveCount(2);
    await page.keyboard.press('Control+y');
    await expect(part).toHaveCount(3);
    // A straight cut of what is left.
    await page.getByTestId('choose-stop').click();
    // The full-size range [90, 101) mm becomes [45, 50.5) mm.
    await part.filter({ hasText: /× 50\.0 × (4[5-9]\.\d|50\.[0-4])/ }).first().click();
    await side(page, 'cut', 'model-cut');
    await page.getByTestId('model-cut-side').click();
    await page.getByTestId('model-cut-go').click();
    await expect(part).toHaveCount(4);
    const save = async () => {
      const [file] = await Promise.all([page.waitForEvent('download'), exportAs(page)]);
      return Object.entries(unzipSync(readFileSync(await file.path()))).map(([name, b]) => [name, Buffer.from(b).toString('base64')] as const);
    };
    const was = await save();
    expect(was.reduce((s, [, b]) => s + stlVolume(Buffer.from(b, 'base64')), 0)).toBeGreaterThan(65_000);
    // Another day the same cuts give the same files, to the last byte.
    await expect(page.getByTestId('model-kept')).toBeVisible();
    await reloadForLibrary(page);
    await toSplit(page);
    await expect(page.getByTestId('kept-model')).toContainText('4 parts');
    await page.getByTestId('kept-model').click();
    await expect(part).toHaveCount(4);
    await expect(page.getByTestId('model-busy')).toHaveCount(0);
    expect(await save()).toEqual(was);
  });
});

/** A dress on one leg, turned on a lathe, in one piece: the hem 15 high and 40 wide, hollow below up to 25, 60 high. */
function dressObj(): string {
  const line = [[5, 0], [5, 25], [20, 15], [5, 60]], n = 64, v: string[] = [], f: string[] = [];
  // OBJ has y up.
  for (const [r, z] of line) for (let i = 0; i < n; i++) v.push(`v ${r! * Math.cos((2 * Math.PI * i) / n)} ${z} ${-r! * Math.sin((2 * Math.PI * i) / n)}`);
  v.push('v 0 0 0', 'v 0 60 0');
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    for (let k = 0; k < 3; k++) f.push(`f ${k * n + i + 1} ${k * n + j + 1} ${(k + 1) * n + j + 1}`, `f ${k * n + i + 1} ${(k + 1) * n + j + 1} ${(k + 1) * n + i + 1}`);
    f.push(`f ${4 * n + 1} ${j + 1} ${i + 1}`, `f ${4 * n + 2} ${3 * n + i + 1} ${3 * n + j + 1}`);
  }
  return [...v, ...f].join('\n');
}

test.describe('in both looks', () => {
  test('a flat, solid base under a dress: the foot goes, the hollow is filled, and it is kept', async ({ page }) => {
    await start(page, 'both');
    await open(page, 'dress.obj', Buffer.from(dressObj()));
    await side(page, 'ready', 'model-ready');
    await expect(page.getByTestId('ready-looking')).toHaveCount(0);
    if (!(await page.getByTestId('base-start').isVisible())) await more(page);
    await page.getByTestId('base-start').click();
    // It finds the hem by itself.
    await expect(page.getByTestId('base-at')).toHaveValue(/^15(\.\d+)?$/);
    await looks(page, 'base');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('base-at')).toHaveCount(0);
    await page.getByTestId('base-start').click();
    await page.getByTestId('base-go').click();
    await expect(page.getByTestId('model-busy')).toHaveCount(0);
    await expect(page.getByTestId('model-problem')).toHaveCount(0);
    await expect(page.getByTestId('base-start')).toBeFocused();
    await expect(page.getByText(/The base is made: [\d.]+ cm³ filled/)).toBeVisible();
    const saved = async () => {
      const [d] = await Promise.all([page.waitForEvent('download'), exportAs(page)]);
      return stlVolume(readFileSync(await d.path()));
    };
    const solid = (Math.PI * 45 * (20 * 20 + 20 * 5 + 5 * 5)) / 3;
    const made = await saved();
    expect(Math.abs(made / solid - 1)).toBeLessThan(0.02);
    await shot(page, 'based');
    // Undone, the foot is back; done again, and found again after the page was closed.
    await page.keyboard.press('Control+z');
    await page.getByTestId('export-menu').click();
    await expect(page.getByTestId('save-parts')).toBeDisabled(); // nothing was changed
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('save-parts')).toHaveCount(0);
    await page.keyboard.press('Control+y');
    expect(await saved()).toBeCloseTo(made, 0);
    await expect(page.getByText('With a solid base')).toHaveCount(0);
    await page.waitForTimeout(400);
    await page.reload();
    await toSplit(page);
    await expect(page.getByText('With a solid base')).toBeVisible();
  });
});

test.describe('in both looks', () => {
  test('a cut part made whole again, with and without room in the other one', async ({ page }) => {
    await start(page, 'both');
    await open(page, 'dress.obj', Buffer.from(dressObj()));
    await side(page, 'cut', 'model-repair');
    await expect(page.getByTestId('repair-start')).toHaveCount(0); // nothing was cut yet
    await side(page, 'cut', 'model-cut');
    await page.getByTestId('model-cut-flat').click();
    await page.getByTestId('model-cut-go').click();
    const part = page.getByTestId('model-part');
    await expect(part).toHaveCount(2);
    const save = async () => {
      const [file] = await Promise.all([page.waitForEvent('download'), exportAs(page)]);
      return Object.fromEntries(Object.entries(unzipSync(readFileSync(await file.path()))).map(([name, b]) => [name, stlVolume(b)]));
    };
    const was = await save(), [one, two] = Object.keys(was) as [string, string];
    await part.first().click();
    await page.getByRole('button', { name: /^Change the name of/ }).first().click();
    await page.getByLabel('Name of the part').fill('Skirt');
    await page.getByLabel('Name of the part').press('Enter');
    await side(page, 'cut', 'model-repair');
    await page.getByTestId('repair-start').click();
    const place = page.getByTestId('repair-place');
    await expect(place).toHaveCount(1);
    await looks(page, 'repair');
    await page.keyboard.press('Escape');
    await expect(place).toHaveCount(0);
    await page.getByTestId('repair-start').click();
    await place.uncheck();
    await expect(page.getByTestId('repair-go')).toBeDisabled();
    await place.check();
    await page.getByTestId('repair-go').click();
    await expect(page.getByText(/The part is whole again: [\d.]+ c?m+³ more than before\./)).toBeVisible();
    await expect(page.getByTestId('model-problem')).toHaveCount(0);
    await expect(page.getByTestId('repair-start')).toHaveCount(0); // no cut is left on it
    const alone = await save();
    expect(alone['Skirt.stl']).toBeGreaterThan(was[one]! + 10);
    expect(alone[two]).toBeCloseTo(was[two]!, 0);
    await looks(page, 'repaired');

    // Undone, and once more so that both still fit together.
    await page.keyboard.press('Control+z');
    await part.first().click();
    await page.getByTestId('repair-start').click();
    await page.getByTestId('repair-fit').check();
    await page.getByTestId('repair-go').click();
    await expect(page.getByText(/One other part made room for it/)).toBeVisible();
    const both = await save();
    expect(both['Skirt.stl']).toBeCloseTo(alone['Skirt.stl']!, 0);
    expect(both[two]).toBeLessThan(was[two]! - 10);
    await expect(page.getByTestId('model-kept')).toBeVisible();
    await reloadForLibrary(page);
    await toSplit(page);
    await page.getByTestId('kept-model').click();
    await expect(part).toHaveCount(2);
    await expect(page.getByTestId('model-busy')).toHaveCount(0);
    expect(await save()).toEqual(both);
  });
});

test.describe('in both looks', () => {
  test('pegs between the parts: on, saved, off, and kept', async ({ page }) => {
    await start(page, 'both');
    await open(page, 'My ring.glb', ringGlb());
    await side(page, 'ready', 'model-size');
    await page.getByTestId('model-height').fill('100');
    await page.getByTestId('model-height').press('Enter');
    await expect(page.getByTestId('model-busy')).toHaveCount(0);
    await side(page, 'join', 'model-pegs');
    await expect(page.getByTestId('join-all')).toHaveCount(0); // nothing to join yet
    await side(page, 'cut', 'model-cut');
    await page.getByTestId('model-cut-flat').click();
    await expect(page.getByTestId('cut-place')).toHaveCount(2);
    await page.getByTestId('model-cut-go').click();
    await expect(page.getByTestId('model-part')).toHaveCount(2);
    const save = async () => {
      const [file] = await Promise.all([page.waitForEvent('download'), exportAs(page)]);
      return unzipSync(readFileSync(await file.path()));
    };
    const total = (files: Record<string, Uint8Array>, pegs: boolean) => Object.entries(files).filter(([n]) => n.startsWith('Pegs') === pegs).reduce((s, [, f]) => s + stlVolume(f), 0);
    const plain = await save();
    expect(Object.keys(plain)).toHaveLength(2);

    // Saved right away: it waits for the pegs.
    await side(page, 'join', 'model-pegs');
    await page.getByTestId('join-all-peg').click();
    const joined = await save();
    await expect(page.getByTestId('pegs-found')).toContainText(/^[2-4] loose pegs/);
    // Both halves are printed on the side of the joint, so neither can have the pegs: loose ones, in a file.
    expect(Object.keys(joined)).toHaveLength(3);
    expect(Object.keys(joined).find((n) => n.startsWith('Pegs'))).toMatch(/^Pegs \([2-4] and 1 spare\)\.stl$/);
    // One size, with one spare among them.
    const count = Number(/\((\d)/.exec(Object.keys(joined).find((n) => n.startsWith('Pegs'))!)![1]), holes = total(plain, false) - total(joined, false), pegs = total(joined, true) * (count / (count + 1));
    expect(pegs).toBeGreaterThan(100);
    expect(holes).toBeGreaterThan(pegs);
    // A hole of 5.3 mm for a peg of 5 mm with bevelled ends, with the room behind both ends.
    expect(holes).toBeLessThan(1.6 * pegs);
    await page.getByTestId('apart').fill('100');
    await page.getByTestId('join-all').scrollIntoViewIfNeeded();
    await looks(page, 'pegs');

    await page.getByTestId('joins-more').click();
    // One test for all connectors (fit-test.spec.ts).
    await page.getByTestId('pegs-test').click();
    await expect(page.getByTestId('fit-test')).toBeVisible();
    await page.keyboard.press('Escape');

    // More room: thinner is not needed, only a larger hole.
    await page.getByTestId('pegs-gap').fill('0.3');
    await page.getByTestId('pegs-gap').press('Enter');
    const wide = await save();
    expect(total(wide, false)).toBeLessThan(total(joined, false));

    // Undone, first the room, then the pegs and then the cut, there is nothing to join; made again they are back, also another day.
    await page.keyboard.press('Control+z');
    await expect(page.getByTestId('pegs-gap')).not.toHaveValue('0.3');
    await expect(page.getByTestId('join-all-peg')).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Control+z');
    await expect(page.getByTestId('join-all-none')).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Control+z');
    await expect(page.getByTestId('join-all')).toHaveCount(0);
    await page.keyboard.press('Control+y');
    await expect(page.getByTestId('model-part')).toHaveCount(2);
    await page.keyboard.press('Control+y');
    await expect(page.getByTestId('pegs-found')).toContainText(/^[2-4] loose pegs/);
    await page.keyboard.press('Control+y');
    await expect(page.getByTestId('pegs-gap')).toHaveValue('0.3');
    await expect(page.getByTestId('model-kept')).toBeVisible();
    await page.reload();
    await toSplit(page);
    await page.getByRole('button', { name: /My ring/ }).first().click();
    await side(page, 'join', 'model-pegs');
    await expect(page.getByTestId('pegs-found')).toContainText(/^[2-4] loose pegs/);
    await expect(page.getByTestId('pegs-gap')).toHaveValue('0.3');
    // Off: the parts as they were.
    await page.getByTestId('join-all-none').click();
    expect(total(await save(), false)).toBeCloseTo(total(plain, false), 0);
  });
});

test.describe('in both looks', () => {
  test('one joint by hand: peg, round pin, taper with its sliders, none, back to automatic, undone and kept', async ({ page }) => {
    await start(page, 'both');
    await open(page, 'My ring.glb', ringGlb());
    await side(page, 'ready', 'model-size');
    await page.getByTestId('model-height').fill('100');
    await page.getByTestId('model-height').press('Enter');
    await expect(page.getByTestId('model-busy')).toHaveCount(0);
    await side(page, 'cut', 'model-cut');
    await page.getByTestId('model-cut-flat').click();
    await page.getByTestId('model-cut-go').click();
    await expect(page.getByTestId('model-part')).toHaveCount(2);
    const save = async () => {
      const [file] = await Promise.all([page.waitForEvent('download'), exportAs(page)]);
      return unzipSync(readFileSync(await file.path()));
    };
    const pegVolume = (files: Record<string, Uint8Array>) => Object.entries(files).reduce((s, [, f]) => s + stlVolume(f), 0);
    await side(page, 'join', 'model-pegs');
    await page.getByTestId('join-all-peg').click();
    await expect(page.getByTestId('pegs-found')).toContainText(/^[2-4] loose pegs/);
    const square = pegVolume(await save()), first = page.getByTestId('peg-joint').first(), on = (id: string) => expect(page.getByTestId(id)).toHaveAttribute('aria-checked', 'true');
    // One joint by hand: a narrower peg, by its own slider.
    await first.click();
    await on('join-one-peg');
    await on('peg-way-loose');
    await page.getByTestId('joint-peg-widthMm').fill('4');
    await page.getByTestId('joint-peg-widthMm').press('Enter');
    await expect(first).toContainText(/square peg.*4(\.0)? mm wide.*set for this joint/);
    // Too wide for the place: the widest that fits, and it says so.
    await page.getByTestId('joint-peg-widthMm').fill('20');
    await page.getByTestId('joint-peg-widthMm').press('Enter');
    await expect(page.getByTestId('peg-smaller')).toContainText(/20(\.0)? mm wide does not fit here/);
    // Round pins, part of one of the two; undone and made again.
    await page.getByTestId('join-one-dowel').click();
    await expect(first).toContainText(/round pins?, .* drill bit.* · set for this joint/);
    await page.getByTestId('join-one-pin').click();
    await expect(first).toContainText(/round pins?, .* wide.* · set for this joint/);
    for (const text of [/drill bit/, /square peg/]) {
      await page.getByTestId('undo').click();
      await expect(first).toContainText(text);
    }
    for (const text of [/drill bit/, /round pins?, .* wide/]) {
      await page.getByTestId('redo').click();
      await expect(first).toContainText(text);
    }
    await expect(first).toContainText(/round pins?/);
    // A taper: four sliders at once, shown through the model, and a reset for each.
    await page.getByTestId('join-one-taper').click();
    await expect(first).toContainText(/slides in, .* high/);
    for (const l of [WIDE, SMALL]) {
      await look(page, l);
      await page.getByTestId('joint-taper').scrollIntoViewIfNeeded();
      for (const n of ['heightMm', 'taperDeg', 'coverShare', 'gapMm']) await expect(page.getByTestId(`joint-taper-${n}`)).toBeInViewport();
    }
    await expect.poll(() => page.evaluate(() => (window as unknown as { __charmStudio?: { splitter?: { seeing(): { focus: { shapes: string[] } | null } } } }).__charmStudio?.splitter?.seeing().focus?.shapes.length ?? 2)).toBeGreaterThanOrEqual(2);
    const height0 = await page.getByTestId('joint-taper-heightMm').inputValue();
    await page.getByTestId('joint-taper-heightMm').fill('3');
    await page.getByTestId('joint-taper-heightMm').press('Enter');
    await expect(first).toContainText(/slides in, 3(\.0)? mm high/);
    await page.getByTestId('joint-taper-heightMm-reset').click();
    await expect(page.getByTestId('joint-taper-heightMm')).toHaveValue(height0);
    await page.getByTestId('apart').fill('100');
    await page.getByTestId('peg-panel').scrollIntoViewIfNeeded();
    await looks(page, 'joint-by-hand');
    // Kept with the model.
    await expect(page.getByTestId('model-kept')).toBeVisible();
    await page.reload();
    await toSplit(page);
    await page.getByRole('button', { name: /My ring/ }).first().click();
    await side(page, 'join', 'model-pegs');
    await expect(first).toContainText(/slides in, .*set for this joint/, { timeout: 60_000 });
    // None here, then back to what the Splitter chooses.
    await first.click();
    await page.getByTestId('join-one-none').click();
    await expect(first).toContainText(/None: you chose none/);
    await page.getByTestId('joint-more').click();
    await page.getByTestId('peg-auto').click();
    await expect(first).toContainText(/square peg/);
    await expect(first).not.toContainText(/set for this joint/);
    expect(pegVolume(await save())).toBeCloseTo(square, 0);
  });
});

test.describe('in both looks', () => {
  test('hollow inside, with a solid bottom: saved, kept for parts cut later, and off again', async ({ page }) => {
    await start(page, 'both');
    await open(page, 'My ring.glb', ringGlb());
    await side(page, 'ready', 'model-size');
    await page.getByTestId('model-height').fill('100');
    await page.getByTestId('model-height').press('Enter');
    await expect(page.getByTestId('model-busy')).toHaveCount(0);
    const save = async () => {
      const [file] = await Promise.all([page.waitForEvent('download'), exportAs(page)]), data = readFileSync(await file.path());
      return file.suggestedFilename().endsWith('.zip') ? Object.values(unzipSync(data)).reduce((s, f) => s + stlVolume(f), 0) : stlVolume(data);
    };
    await side(page, 'cut', 'model-hollow');
    await page.getByTestId('hollow-on').check();
    const room = await save(); // right away: it waits for the room
    await expect(page.getByTestId('hollow-found')).toContainText(/^\d+ % is hollow/);
    await page.getByTestId('hollow-on').scrollIntoViewIfNeeded();
    await looks(page, 'hollow');
    await page.getByTestId('hollow-solid').fill('30');
    await page.getByTestId('hollow-solid').press('Enter');
    const bottom = await save();
    expect(bottom).toBeGreaterThan(1.02 * room);
    // A wall too thick for any room says so.
    await page.getByTestId('hollow-wall').fill('20');
    await page.getByTestId('hollow-wall').press('Enter');
    await expect(page.getByTestId('hollow-found')).toContainText('there is no room left inside');
    const full = await save();
    expect(full).toBeGreaterThan(1.02 * bottom);
    await page.getByTestId('hollow-wall').fill('2');
    await page.getByTestId('hollow-wall').press('Enter');
    // Each change of the wall is one step, typed or by an arrow key, and Undo changes nothing else; Redo has them all.
    const wall = page.getByTestId('hollow-wall'), thick = [await wall.inputValue()];
    await wall.press('ArrowUp');
    await expect(wall).not.toHaveValue(thick[0]!);
    thick.push(await wall.inputValue());
    await wall.blur();
    const back = [thick[1]!, thick[0]!, '20'], bottomIs = await page.getByTestId('hollow-solid').inputValue();
    for (const v of back.slice(1)) { await page.getByTestId('undo').click(); await expect.poll(async () => Number(await wall.inputValue())).toBe(Number(v)); }
    await expect(page.getByTestId('hollow-on')).toBeChecked();
    await expect(page.getByTestId('hollow-solid')).toHaveValue(bottomIs);
    await expect(page.getByTestId('hollow-found')).toContainText('there is no room left inside');
    for (const v of [thick[0]!, thick[1]!]) { await page.getByTestId('redo').click(); await expect.poll(async () => Number(await wall.inputValue())).toBe(Number(v)); }
    await expect(page.getByTestId('redo')).toBeDisabled();
    await page.getByTestId('undo').click();
    await expect.poll(async () => Number(await wall.inputValue())).toBe(2);

    // Cut in two, both parts are hollow, also another day.
    await side(page, 'cut', 'model-cut');
    await page.getByTestId('model-cut-flat').click();
    await expect(page.getByTestId('cut-place')).toHaveCount(2);
    await page.getByTestId('model-cut-go').click();
    await expect(page.getByTestId('model-part')).toHaveCount(2);
    await side(page, 'cut', 'model-hollow');
    await expect(page.getByTestId('hollow-on')).toBeChecked();
    expect(await save()).toBeLessThan(0.98 * full);
    await expect(page.getByTestId('model-kept')).toBeVisible();
    await page.reload();
    await toSplit(page);
    await page.getByRole('button', { name: /My ring/ }).first().click();
    await expect(page.getByTestId('model-part')).toHaveCount(2);
    for (const part of await page.getByTestId('model-part').all()) {
      await part.click();
      await side(page, 'cut', 'model-hollow');
      await expect(page.getByTestId('hollow-on')).toBeChecked();
      await page.getByTestId('hollow-on').uncheck();
    }
    const solid = await save();
    expect(solid + (await taken(page))).toBeCloseTo(full, -1);
  });
});

test.describe('in both looks', () => {
  test('which filaments the colors need: none at hand, one added, and the buying list', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await start(page, 'both');
    await open(page, 'balls.obj', Buffer.from(ballsObj(45, { size: 0.5 })));
    await side(page, 'save', 'model-filaments');
    await checkColours(page);
    // Between the balls the colours of the points run into each other: those few are left out.
    await page.getByTestId('inks-most').fill('3');
    await page.getByTestId('inks-most').press('Enter');
    const verdict = page.getByTestId('inks-verdict'), ink = page.getByTestId('ink');
    await expect(verdict).toContainText('The model has 3 colors');
    await expect(ink).toHaveCount(3);
    await expect(ink.first()).toContainText('Missing');
    await expect(page.getByTestId('buy-list').locator('li')).toHaveCount(3);
    // The nearest to the large blue ball goes on the list of what is at hand.
    const name = (await page.getByTestId('buy-list').locator('li').first().innerText()).replace(/ \(\d+\)$/, '');
    await page.getByTestId('spools-open').click();
    await expect(page.getByTestId('stock-none')).toBeVisible();
    await page.getByTestId('add-hand').click();
    const product = /^Bambu PLA (Basic|Matte|Silk\+?|Lite|Tough\+?|Pure|Palette|Dynamic)/.exec(name)![0], colour = name.slice(product.length + 1);
    await page.getByTestId('filament-search').fill(product);
    await page.getByTestId('filament-row').filter({ hasText: new RegExp(`^${product.replace('+', '\\+')}PLA`) }).click();
    await page.getByTestId('filament-colours').getByRole('button', { name: `${product} ${colour}`, exact: true }).click();
    await expect(page.getByTestId('filament-added')).toContainText('to your filaments');
    await looks(page, 'spools');
    await page.getByTestId('stock-back').click();
    await expect(page.getByTestId('stock-row')).toHaveCount(1);
    await page.getByTestId('tab-editor').click();
    await expect(verdict).toContainText('2 of 3 colors are missing');
    await expect(ink.first()).toContainText(`You have ${name}`);
    await page.getByTestId('buy-copy').click();
    expect((await page.evaluate(() => navigator.clipboard.readText())).split('\n')).toHaveLength(2);
    await ink.first().scrollIntoViewIfNeeded();
    await looks(page, 'filaments');
    // A colour that is not needed does not count.
    await page.getByTestId('ink-on').nth(1).uncheck();
    await expect(ink.nth(1)).toContainText('Not needed');
    await expect(verdict).toContainText('1 of 2 colors is missing');
    await page.getByTestId('ink-on').nth(1).check();
    // All of it for Bambu Studio: one colour for the whole model, then painted.
    await expect(page.getByTestId('project-save')).toBeDisabled();
    await page.getByTestId('project-printer').selectOption('N2S');
    await expect(page.getByTestId('project-colours')).toHaveValue('painted');
    const project = async (): Promise<{ filaments: string[]; marks: Set<string | undefined> }> => {
      await side(page, 'save', 'model-filaments');
      const [d] = await Promise.all([page.waitForEvent('download'), page.getByTestId('project-save').click()]);
      expect(d.suggestedFilename()).toBe('balls.3mf');
      const z = unzipSync(new Uint8Array(readFileSync((await d.path())!))), cfg = JSON.parse(strFromU8(z['Metadata/project_settings.config']!)) as { filament_colour: string[]; printer_settings_id: string };
      expect(cfg.printer_settings_id).toBe('Bambu Lab A1 0.4 nozzle');
      return { filaments: cfg.filament_colour, marks: new Set([...strFromU8(z['3D/Objects/object_1.model']!).matchAll(/paint_color="([^"]+)"/g)].map((m) => m[1])) };
    };
    const paintedFile = await project();
    expect(paintedFile.filaments).toHaveLength(3);
    expect(paintedFile.marks.size).toBe(2);
    await side(page, 'save', 'model-filaments');
    await expect(page.getByTestId('project-said')).toContainText('1 plate for the Bambu Lab A1. It changes filament while printing');
    await page.getByTestId('project-save').scrollIntoViewIfNeeded();
    await looks(page, 'project');
    await page.getByTestId('project-colours').selectOption('plain');
    const plain = await project();
    expect([plain.filaments.length, plain.marks.size]).toEqual([1, 0]);
    await expect(page.getByTestId('project-said')).toContainText('No plate changes filament');
    // Fewer colours, then another kind of filament: what is at hand no longer counts.
    await page.getByTestId('inks-most').fill('1');
    await page.getByTestId('inks-most').press('Enter');
    await expect(ink).toHaveCount(1);
    await expect(verdict).toContainText('You have a filament for its one color');
    await page.getByTestId('inks-finish').selectOption(product.includes('Matte') ? 'Silk' : 'Matte');
    await expect(verdict).toContainText('Its one color is missing');
    // Kept for another day, and taken away again.
    await expect(page.getByTestId('model-kept')).toBeVisible();
    await page.reload();
    await toSplit(page);
    await page.getByRole('button', { name: /balls/ }).first().click();
    await side(page, 'save', 'model-filaments');
    await checkColours(page);
    // The kind of filament is kept with the design; any kind again.
    await expect(page.getByTestId('inks-finish')).toHaveValue(product.includes('Matte') ? 'Silk' : 'Matte');
    await page.getByTestId('inks-finish').selectOption('');
    await page.getByTestId('inks-most').fill('3');
    await page.getByTestId('inks-most').press('Enter');
    await expect(verdict).toContainText('2 of 3 colors are missing');
    await page.getByTestId('spools-open').click();
    // It is the same list as in the other workspaces.
    await page.getByTestId('stock-rolls').fill('3');
    await page.getByTestId('stock-rolls').press('Enter');
    await expect.poll(() => page.evaluate(() => (JSON.parse(localStorage.getItem('charm-studio:my-filaments')!) as { rolls: number }[]).map((o) => o.rolls))).toEqual([3]);
    await page.getByTestId('stock-open').click();
    await page.getByTestId('stock-remove').click();
    await expect(page.getByTestId('stock-none')).toBeVisible();
  });
});

test.describe('in both looks', () => {
  test('spots made smooth: chosen, taken away, a ball gone, undone and kept', async ({ page }) => {
    await start(page, 'both');
    await open(page, 'balls.obj', Buffer.from(ballsObj(45, { size: 0.5 })));
    const count = page.getByTestId('spot-count'), canvas = page.getByTestId('parts-view').locator('canvas');
    /** Height of the saved model, and its volume. */
    const save = async () => {
      const [file] = await Promise.all([page.waitForEvent('download'), exportAs(page)]);
      const b = readFileSync((await file.path())!), stl = b.readUInt32LE(0) === 0x04034b50 ? Object.entries(unzipSync(b)).find(([n]) => n.endsWith('.stl'))![1] : b, v = new DataView(stl.buffer, stl.byteOffset, stl.byteLength);
      let low = Infinity, high = -Infinity;
      for (let c = 0; c < 3 * v.getUint32(80, true); c++) { const z = v.getFloat32(84 + 50 * Math.floor(c / 3) + 12 + 12 * (c % 3) + 8, true); low = Math.min(low, z); high = Math.max(high, z); }
      return { tall: high - low, volume: stlVolume(stl) };
    };
    await more(page);
    await side(page, 'ready', 'model-ready');
    await page.getByTestId('spot-start').click();
    await expect(count).toHaveText('Nothing chosen');
    await expect(page.getByTestId('spot-go')).toBeDisabled();
    await page.getByTestId('spot-size').fill('5');
    await page.getByTestId('spot-size').press('Enter');
    // With the keys, and the same place again takes it away.
    await canvas.focus();
    await page.keyboard.press('Enter');
    await expect(count).toHaveText('1 spot chosen');
    await page.keyboard.press('Enter');
    await expect(count).toHaveText('Nothing chosen');
    // The red ball at the top, somewhere in the upper middle of the view.
    const box = (await page.getByTestId('parts-view').boundingBox())!, red = await page.screenshot({ ...bare, clip: box }).then((png) => page.evaluate(async (src) => {
      const i = new Image();
      i.src = src;
      await i.decode();
      const c = Object.assign(document.createElement('canvas'), { width: i.width, height: i.height }).getContext('2d')!, hits: number[][] = [];
      c.drawImage(i, 0, 0);
      const { data } = c.getImageData(0, 0, i.width, i.height);
      for (let y = 70; y < i.height - 90; y += 3) for (let x = 0; x < i.width; x += 3) { const [r, g, b] = data.subarray(4 * (y * i.width + x)); if (r! > 1.6 * g! && r! > 1.6 * b! && r! > 90) hits.push([x, y]); }
      return hits[Math.floor(hits.length / 3)]!;
    }, `data:image/png;base64,${png.toString('base64')}`));
    await page.mouse.click(box.x + red[0]!, box.y + red[1]!);
    await expect(count).toHaveText('1 spot chosen');
    await side(page, 'ready', 'model-ready');
    await page.getByTestId('spot-size').fill('21');
    await page.getByTestId('spot-size').press('Enter');
    await page.waitForTimeout(400);
    await looks(page, 'spot');
    await page.getByTestId('spot-go').click();
    await expect(page.getByText(/The spot is smooth now/)).toBeVisible();
    await expect(page.getByTestId('model-problem')).toHaveCount(0);
    const smooth = await save();
    expect(smooth.tall).toBeGreaterThan(47);
    expect(smooth.tall).toBeLessThan(53);
    await shot(page, 'spot-done');
    await page.getByTestId('undo').click();
    await expect(page.getByTestId('redo')).toBeEnabled();
    await page.keyboard.press('Control+y');
    await expect(page.getByTestId('redo')).toBeDisabled();
    expect(await save()).toEqual(smooth);
    await expect(page.getByTestId('model-kept')).toBeVisible();
    await page.reload();
    await toSplit(page);
    await page.getByRole('button', { name: /balls/ }).first().click();
    await expect(page.getByTestId('model-busy')).toHaveCount(0);
    await expect(page.getByTestId('undo')).toBeEnabled();
    expect((await save()).volume).toBeCloseTo(smooth.volume, 1);
    await more(page);
    await page.getByTestId('spot-start').click();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('spot-start')).toBeVisible();
  });
});

test('a place drawn around is made smooth: only what is seen inside the loop, and drawn again or given up', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await start(page, 'light');
  await open(page, 'balls.obj', Buffer.from(ballsObj(45, { size: 0.5 })));
  const count = page.getByTestId('spot-count'), view = page.getByTestId('parts-view');
  await more(page);
  await side(page, 'ready', 'model-ready');
  await page.getByTestId('spot-start').click();
  await page.getByTestId('spot-draw').click();
  await expect(page.getByTestId('spot-draw')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('spot-size')).toHaveCount(0);
  await expect(page.getByTestId('spot-go')).toBeDisabled();
  const box = (await view.boundingBox())!, red = await page.screenshot({ ...bare, clip: box }).then((png) => page.evaluate(async (src) => {
    const i = new Image();
    i.src = src;
    await i.decode();
    const c = Object.assign(document.createElement('canvas'), { width: i.width, height: i.height }).getContext('2d')!, hits: number[][] = [];
    c.drawImage(i, 0, 0);
    const { data } = c.getImageData(0, 0, i.width, i.height);
    for (let y = 70; y < i.height - 90; y += 3) for (let x = 0; x < i.width; x += 3) { const [r, g, b] = data.subarray(4 * (y * i.width + x)); if (r! > 1.6 * g! && r! > 1.6 * b! && r! > 90) hits.push([x, y]); }
    const mid = hits.reduce((a, q) => [a[0]! + q[0]! / hits.length, a[1]! + q[1]! / hits.length], [0, 0]);
    return mid;
  }, `data:image/png;base64,${png.toString('base64')}`));
  /** A loop of `r` px around the middle of the red ball, as a hand would draw it. */
  const loop = async (r: number, from: number[] = red) => {
    const at = (a: number) => [box.x + from[0]! + r * Math.cos(a), box.y + from[1]! + r * Math.sin(a)] as const;
    await page.mouse.move(...at(0));
    await page.mouse.down();
    for (let k = 1; k <= 40; k++) await page.mouse.move(...at((2 * Math.PI * k) / 40));
    await page.mouse.up();
  };
  // A loop around nothing of the model chooses nothing.
  const empty = [40, box.height - 130];
  await loop(25, empty);
  await expect(count).toHaveText('Nothing chosen');
  await loop(25);
  await expect(count).toHaveText(/A place about .* wide chosen/);
  // A loop drawn again around nothing takes the last one away: nothing is left to be made smooth.
  await loop(25, empty);
  await expect(count).toHaveText('Nothing chosen');
  await side(page, 'ready', 'model-ready');
  await expect(page.getByTestId('spot-go')).toBeDisabled();
  await loop(25);
  await expect(count).toHaveText(/A place about .* wide chosen/);
  const first = await count.textContent();
  // Drawn again, wider: it takes the place of the first.
  await loop(45);
  // Waits for the new place: "Finding the place" in between is another text too.
  await expect.poll(async () => { const now = await count.textContent(); return /A place about .* wide chosen/.test(now!) && now !== first; }).toBe(true);
  await expect(page.locator('.parts-loop')).toHaveCount(0);
  await shot(page, 'spot-drawn');
  await fits(page);
  // Back to clicking: what was drawn goes.
  await page.getByTestId('spot-click').click();
  await expect(count).toHaveText('Nothing chosen');
  await page.getByTestId('spot-draw').click();
  await loop(30);
  await expect(count).toHaveText(/A place about/);
  await page.getByTestId('spot-keep').check();
  await page.getByTestId('spot-go').click();
  await expect(page.getByText(/The place is smooth now/)).toBeVisible();
  await expect(page.getByTestId('model-problem')).toHaveCount(0);
  await expect(page.getByTestId('spot-start')).toBeVisible();
  // It is kept as a step, and comes back after a reload.
  await expect(page.getByTestId('model-kept')).toBeVisible();
  await page.reload();
  await toSplit(page);
  await page.getByRole('button', { name: /balls/ }).first().click();
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
  await expect(page.getByTestId('undo')).toBeEnabled();
});

/** A ball of 30 mm with a rough patch on its front: points pushed out and in by up to 0.4 mm, as an AI model can leave them. */
function roughBallObj(): string {
  const rows = 90, cols = 180, v: string[] = [], f: string[] = [];
  for (let i = 0; i <= rows; i++) for (let j = 0; j < cols; j++) {
    const a = (Math.PI * i) / rows, b = (2 * Math.PI * j) / cols, x = Math.sin(a) * Math.cos(b), y = Math.sin(a) * Math.sin(b), z = Math.cos(a);
    const near = Math.hypot(x, y + 1, z) * 30 < 9 && i > 0 && i < rows, r = 30 + (near ? 0.4 * Math.sin(12.9898 * i + 78.233 * j) * Math.cos(4.1 * i * j) : 0);
    v.push(`v ${(r * x).toFixed(4)} ${(r * y).toFixed(4)} ${(r * z).toFixed(4)}`);
  }
  const at = (i: number, j: number) => (i === 0 ? 1 : i === rows ? rows * cols + 1 : i * cols + (j % cols) + 1);
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1);
    if (i > 0) f.push(`f ${a} ${b} ${d}`);
    if (i < rows - 1) f.push(`f ${d} ${b} ${c}`);
  }
  // The poles are one point each: the others of their rows are not used.
  return `${v.join('\n')}\n${f.join('\n')}\n`;
}

test('rough surface is found as the model opens, shown, and made smooth in one go', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await start(page, 'light');
  await open(page, 'rough ball.obj', Buffer.from(roughBallObj()));
  const rough = page.getByTestId('ready-smooth');
  await expect(rough).toContainText('rough place');
  await side(page, 'ready', 'model-ready');
  await page.getByTestId('ready-smooth-show').click();
  await expect(page.getByTestId('check-shown')).toHaveText(/Shown in red on the model: \d+ places?/);
  await shot(page, 'check-rough');
  await fits(page);
  await page.getByTestId('ready-smooth-go').click();
  await expect(page.getByTestId('ready-report')).toContainText(/rough places? made smooth/);
  await expect(page.getByText(/Undo takes it back/)).toBeVisible();
  await expect(page.getByTestId('model-problem')).toHaveCount(0);
  await expect(page.getByTestId('ready-looking')).toHaveCount(0);
  await expect(rough).toHaveCount(0);
  // Undone, the rough places are there again.
  await page.getByTestId('undo').click();
  await expect(rough).toContainText('rough place');
});

/** Narrow below and wide above: 20 x 20 at the bottom, 60 x 60 at the top, 10 high. */
const FUNNEL = `${[[0, 10], [10, 30]].map(([y, r]) => [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([x, z]) => `v ${x! * r!} ${y} ${z! * r!}`).join('\n')).join('\n')}\nf 4 3 2 1\nf 5 6 7 8\nf 1 2 6 5\nf 2 3 7 6\nf 3 4 8 7\nf 4 1 5 8\n`;
test.describe('in both looks', () => {
  test('parts turned for least support, shown on the plate and saved like that', async ({ page }) => {
    await start(page, 'both');
    await open(page, 'funnel.obj', Buffer.from(FUNNEL));
    const verdict = page.getByTestId('lay-verdict'), part = page.getByTestId('lay-part'), canvas = page.getByTestId('parts-view').locator('canvas');
    /** How wide each saved part is on the plate, and its height. */
    const save = async () => {
      const [file] = await Promise.all([page.waitForEvent('download'), exportAs(page)]);
      const b = readFileSync((await file.path())!), files = b.readUInt32LE(0) === 0x04034b50 ? Object.values(unzipSync(b)) : [b];
      return files.map((f) => {
        const v = new DataView(f.buffer, f.byteOffset, f.byteLength), at = Array.from({ length: 3 * v.getUint32(80, true) }, (_, c) => [0, 1, 2].map((k) => v.getFloat32(84 + 50 * Math.floor(c / 3) + 12 + 12 * (c % 3) + 4 * k, true)));
        const low = Math.min(...at.map((q) => q[2]!)), on = at.filter((q) => q[2]! < low + 0.01).map((q) => q[0]!);
        return { low: Math.round(low * 100) / 100, high: Math.round(Math.max(...at.map((q) => q[2]!)) - low), wide: Math.round(Math.max(...on) - Math.min(...on)), volume: stlVolume(f) };
      });
    };
    await side(page, 'save', 'model-print');
    await page.getByTestId('lay-on').check();
    await expect(verdict).toHaveText(/Now hardly any support instead of 19 cm³/);
    await expect(part).toHaveCount(1);
    await expect(part).toContainText('Turned');
    const [turned] = await save();
    expect(turned).toMatchObject({ low: 0, high: 10, wide: 60 });
    expect(turned!.volume).toBeGreaterThan(17_000); // not mirrored, which would be less than nothing
    await page.getByTestId('lay-turn').click();
    await expect(part).toContainText('Stays as it stands');
    expect((await save())[0]).toMatchObject({ low: 0, high: 10, wide: 20 });
    await page.getByTestId('lay-turn').click();
    // Cut in two: the halves are looked at again, and both lie on the plate.
    await side(page, 'cut', 'model-cut');
    await page.getByTestId('model-cut-side').click();
    await page.getByTestId('model-cut-go').click();
    await expect(part).toHaveCount(2);
    await side(page, 'save', 'model-print');
    await page.getByTestId('lay-show').click();
    await expect(canvas).toHaveAttribute('data-plates', '1');
    await page.waitForTimeout(400);
    await looks(page, 'plate');
    // A part is still chosen with a click, and setting up a cut puts them together again.
    await page.getByTestId('model-part').first().click();
    await expect(canvas).toHaveAttribute('data-plates', '1');
    await side(page, 'cut', 'model-cut');
    await page.getByTestId('model-cut-flat').click();
    await expect(canvas).toHaveAttribute('data-plates', '0');
    await page.keyboard.press('Escape');
    for (const f of await save()) expect(f.low).toBe(0);
    // Too big for the printer.
    await side(page, 'save', 'model-print');
    await page.getByTestId('lay-printer').selectOption({ label: 'Bambu Lab A1 mini' });
    await expect(page.getByTestId('lay-big')).toHaveCount(0);
    await expect(page.getByTestId('model-kept')).toBeVisible();
    await page.reload();
    await toSplit(page);
    await page.getByRole('button', { name: /funnel/ }).first().click();
    await side(page, 'save', 'model-print');
    await expect(page.getByTestId('lay-on')).toBeChecked();
    await expect(part).toHaveCount(2);
    for (let i = 0; i < 2; i++) await page.getByTestId('undo').click({ timeout: 2000 }).catch(() => undefined);
    await expect(page.getByTestId('model-part')).toHaveCount(0);
    await side(page, 'ready', 'model-size');
    await page.getByTestId('model-height').fill('100');
    await page.getByTestId('model-height').press('Enter');
    await side(page, 'save', 'model-print');
    await expect(page.getByTestId('lay-big')).toContainText('too big for this printer');
    await page.getByTestId('lay-on').uncheck();
    await expect(page.getByTestId('lay-show')).toHaveCount(0);
  });
});

/** A long bar, 400 x 60 x 50. */
const BAR = `${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => `v ${i & 1 ? 400 : 0} ${i & 4 ? 50 : 0} ${i & 2 ? 0 : 60}`).join('\n')}\nf 1 3 4 2\nf 5 6 8 7\nf 1 2 6 5\nf 3 7 8 4\nf 1 5 7 3\nf 2 4 8 6\n`;
test.describe('in both looks', () => {
  test('split by itself until it fits the printer, undone, stopped, and nothing to do', async ({ page }) => {
    await start(page, 'both');
    await open(page, 'bar.obj', Buffer.from(BAR));
    const go = page.getByTestId('auto-go'), parts = page.getByTestId('model-part');
    await side(page, 'cut', 'model-auto');
    await go.click();
    await expect(page.getByText(/Made 1 cut\. Now there are 2 parts/)).toBeVisible();
    await expect(parts).toHaveCount(2);
    await expect(page.getByTestId('model-problem')).toHaveCount(0);
    // The parts are then turned for printing, and fit.
    await side(page, 'save', 'model-print');
    await expect(page.getByTestId('lay-on')).toBeChecked();
    await expect(page.getByTestId('lay-part')).toHaveCount(2);
    await expect(page.getByTestId('lay-big')).toHaveCount(0);
    await page.getByTestId('lay-show').click();
    await page.waitForTimeout(400);
    await side(page, 'cut', 'model-auto');
    await looks(page, 'auto');
    await side(page, 'save', 'model-print');
    await page.getByTestId('lay-show').click();
    // Again: nothing is left to do.
    await side(page, 'cut', 'model-auto');
    await go.click();
    await expect(page.getByText(/Nothing was cut/)).toBeVisible();
    await expect(parts).toHaveCount(2);
    await page.getByTestId('undo').click();
    await expect(parts).toHaveCount(0);
    // A small printer needs more parts than two, which is said.
    await side(page, 'cut', 'model-auto');
    await page.getByTestId('auto-printer').selectOption({ label: 'Bambu Lab A1 mini' });
    await page.getByTestId('auto-most').fill('2');
    await page.getByTestId('auto-most').press('Enter');
    await go.click();
    await expect(page.getByText(/allow more parts/)).toBeVisible();
    await expect(parts).toHaveCount(2);
    // "Parts, at most" counts the parts one split makes, not those there are already (CX-35g): Split it is not blocked.
    await expect(go).toBeEnabled();
    await page.getByTestId('auto-most').fill('6');
    await page.getByTestId('auto-most').press('Enter');
    await go.click();
    await expect(parts).toHaveCount(3);
    await side(page, 'save', 'model-print');
    await expect(page.getByTestId('lay-part')).toHaveCount(3);
    await expect(page.getByTestId('lay-big')).toHaveCount(0);
  });
});

test.describe('in both looks', () => {
  test('an assistant looks, points, splits off and advises, only as far as it may', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    // The companion, played by this test.
    let companion = false, asking: ((job: object) => void) | null = null, answered: ((a: { ok: boolean; text: string; pictures?: string[] }) => void) | null = null, n = 0;
    await page.route('**/__charm_status', (r) => r.fulfill({ json: { mcp: companion } }));
    await page.route('**/__charm_splitter', async (r) => {
      expect(r.request().headers()['authorization']).toBe(`Bearer ${'p'.repeat(40)}`);
      const body = r.request().postDataJSON() as { wait?: true; answer: { ok: boolean; text: string } };
      if (!body.wait) { answered!(body.answer); return r.fulfill({ json: {} }); }
      const job = await new Promise<object>((ok) => { asking = ok; });
      await r.fulfill({ json: job }).catch(() => undefined);
    });
    const ask = async (name: string, args: object = {}) => {
      await expect.poll(() => !!asking).toBe(true);
      const said = new Promise<{ ok: boolean; text: string; pictures?: string[] }>((ok) => { answered = ok; }), go = asking!;
      asking = null;
      go({ id: `${++n}`, name, args });
      const a = await said;
      return { ...a, json: () => JSON.parse(a.text) as Record<string, never> };
    };
    const step = (s: string, more: object = {}) => ask('splitter_step', { step: s, ...more });
    type State = { parts: { key: string; name: string; supportCm3?: object }[]; stepsToUndo: number; choice?: object };
    await page.addInitScript(() => localStorage.setItem('charm.mcp.pairing', 'p'.repeat(40)));
    await start(page, 'both');
    await open(page, 'Balls.obj', Buffer.from(ballsObj()));

    const on = page.getByTestId('link-on');
    await side(page, 'cut', 'model-assistant');
    await on.click();
    await expect(page.getByTestId('link-how')).toContainText('npm run mcp');
    await expect(on).not.toBeChecked();
    companion = true;
    await on.click();
    await expect(page.getByTestId('link-state')).toContainText('Connected');
    expect((await ask('splitter_state')).json() as unknown as State).toMatchObject({ model: 'Balls', canBeCut: true, hasColours: true, stepsToUndo: 0 });
    // CX-35e review 2, finding 1: while the user looks at a split by colour, nothing is split off from here: that kept a step with
    // a depth that could not be read back, and named the rest.
    await side(page, 'cut', 'model-object');
    await page.getByTestId('auto-colour').click();
    await expect(page.getByTestId('colour-part')).toHaveCount(3);
    expect(await step('split_off', { deeperMm: 5, name: 'Top' })).toMatchObject({ ok: false, text: expect.stringContaining('split by color') });
    expect(await step('split_off', { name: 'Top' })).toMatchObject({ ok: false, text: expect.stringContaining('split by color') });
    await expect(page.getByTestId('model-part')).toHaveCount(0);
    expect((await ask('splitter_state')).json() as unknown as State).toMatchObject({ stepsToUndo: 0 });
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(page.getByTestId('colour-part')).toHaveCount(0);
    // No picture before the user says so.
    expect(await ask('splitter_views')).toMatchObject({ ok: false, text: expect.stringContaining('has not allowed pictures') });
    expect(await ask('splitter_save')).toMatchObject({ ok: false });
    await side(page, 'cut', 'model-assistant');
    await page.getByTestId('link-pictures').check();
    const seen = await ask('splitter_views', { sides: ['front', 'left'] }), [front] = (seen.json() as unknown as { pictures: { picture: number }[] }).pictures;
    expect(seen.pictures).toHaveLength(2);
    /** The middle of what is red in a picture, from 0 to 1. */
    const redIn = (data: string) => page.evaluate(async (src) => {
      const i = new Image();
      i.src = src;
      await i.decode();
      const c = Object.assign(document.createElement('canvas'), { width: i.width, height: i.height }).getContext('2d')!;
      c.drawImage(i, 0, 0);
      const { data } = c.getImageData(0, 0, i.width, i.height);
      let x = 0, y = 0, k = 0;
      for (let p = 0; p < data.length; p += 4) if (data[p]! > 90 && data[p]! > 1.6 * data[p + 1]! && data[p]! > 1.6 * data[p + 2]!) { x += (p / 4) % i.width; y += Math.floor(p / 4 / i.width); k++; }
      return { x: x / k / i.width, y: y / k / i.height, share: k / i.width / i.height };
    }, `data:image/jpeg;base64,${data}`);
    const red = await redIn(seen.pictures![0]!), at = { picture: front!.picture, x: red.x, y: red.y };
    expect(red.share).toBeGreaterThan(0.005);
    // Closer: the same thing is larger there, and can be pointed at there too.
    const half = Math.min(0.15, red.y), box = [red.x - half, red.y - half, red.x + half, red.y + half].map((v) => Math.round(v * 1000) / 1000), near = await ask('splitter_views', { closer: { picture: front!.picture, box } });
    const there = await redIn(near.pictures![0]!);
    expect(there.share).toBeGreaterThan(3 * red.share);
    expect(await step('choose', { at: [{ picture: front!.picture, x: 0.001, y: 0.001 }] })).toMatchObject({ ok: false, text: expect.stringContaining('shows nothing') });
    const closer = (near.json() as unknown as { pictures: { picture: number }[] }).pictures[0]!.picture, choice = await step('choose', { at: [{ picture: closer, x: there.x, y: there.y }] });
    expect(choice).toMatchObject({ ok: true, text: expect.stringMatching(/"widthsMm":\[.*\b(39|4[01])/) });
    expect(choice.pictures).toHaveLength(3); // front, back, and where it was pointed at
    await side(page, 'cut', 'model-object');
    await expect(page.getByTestId('choice')).toHaveCount(1);
    await expect(page.getByTestId('choice')).toContainText(/(39|4[01])(\.\d)? mm/);
    // A speck is no object, and the choice stays as it was.
    const { size } = (choice.json() as unknown as { choice: { objects: { size: number }[] } }).choice.objects[0]!;
    expect(size).toBeGreaterThan(1);
    expect(await step('resize', { size: 1 })).toMatchObject({ ok: false, text: expect.stringContaining('too small to be split off') });
    expect((await step('resize', { size: size - 1 })).text).toContain(`"size":${size - 1}`);
    expect((await step('resize', { size })).text).toContain(`"size":${size}`);
    expect(await step('resize', { size: 99 })).toMatchObject({ ok: false });
    // Pointed at once more, it stays, unless it is to be let go.
    expect((await step('choose', { at: [at] })).text).toContain('"object":1');
    expect((await step('let_go', { at: [at] })).text).toContain('Nothing is chosen');
    await step('choose', { at: [at] });
    expect(((await step('split_off', { name: 'Nose' })).json() as unknown as State).parts.map((p) => p.name)).toEqual(['Nose', 'Part 2']);
    await side(page, 'cut', 'model-assistant');
    await expect(page.getByTestId('link-done')).toContainText('Split off “Nose”.');
    // Pictures of the model as it was no longer count.
    expect(await step('choose', { at: [at] })).toMatchObject({ ok: false, text: expect.stringContaining('out of date') });
    expect(await step('hollow', { part: '0.1', wallMm: 0.01 })).toMatchObject({ ok: false, text: expect.stringContaining('wallMm must be from') });
    expect(await step('cut', { part: '7', direction: 'side' })).toMatchObject({ ok: false, text: expect.stringContaining('0.1, 0.2') });
    const turned = (await step('turn_for_printing')).json() as unknown as State;
    expect(turned.parts[0]!.supportCm3).toBeTruthy();
    expect(((await step('cut', { part: '0.2', direction: 'flat', share: 0.5 })).json() as unknown as State).parts).toHaveLength(3);
    // One Undo takes back the cut alone. Before it are what was split off, and that the parts were turned for printing.
    const undone = (await step('undo')).json() as unknown as State;
    expect(undone.parts.map((p) => p.name)).toEqual(['Nose', 'Part 2']);
    expect(undone.stepsToUndo).toBe(2);

    const inks = (await ask('splitter_colours')).json() as unknown as { colours: { toBuy: unknown[] }[]; userOwns: unknown[] };
    expect(inks.colours.length).toBeGreaterThan(1);
    expect(inks.userOwns).toEqual([]);
    expect(await ask('splitter_advice', { filaments: [{ colour: '#ff0000', name: 'Red', have: false, shop: 'http://shop.example' }] })).toMatchObject({ ok: false });
    await ask('splitter_advice', { filaments: [{ colour: '#c03020', name: 'PLA Matte Red', have: false, shop: 'https://shop.example/red', price: '20 a roll', note: '<b>In stock</b>' }, { colour: '#208040', name: 'PLA Green', have: true }], notes: ['Look at the seam.'] });
    // A cut moves on to its joint; the folded card says that a list has come.
    await expect(page.getByTestId('section-model-assistant')).toContainText('Filament list');
    await side(page, 'cut', 'model-assistant');
    const advice = page.getByTestId('link-advice');
    await expect(advice).toContainText('To buy: PLA Matte Red');
    await expect(advice).toContainText('<b>In stock</b>'); // words, never markup
    await expect(advice.getByRole('link')).toHaveAttribute('href', 'https://shop.example/red');
    await page.getByTestId('link-copy').click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('PLA Matte Red https://shop.example/red');
    await advice.scrollIntoViewIfNeeded();
    await looks(page, 'assistant');
    await on.click();
    await expect(on).not.toBeChecked();
  });
});

test('review joints and colors before splitting the balls, undo each batch once', async ({ page }) => {
  // Two batches of cuts, each filled, connected and pegged across the deeper recesses: about 45 s alone, more under load (lead, PR 177).
  test.setTimeout(240_000);
  await start(page, 'light');
  // The small balls stand out more than half of each (out 50): a piece wider than it is long is no joint (CX-35g).
  await open(page, 'balls.obj', Buffer.from(ballsObj(50, { size: 0.5 })));
  const parts = page.getByTestId('model-part');
  await side(page, 'cut', 'model-object');
  await page.getByTestId('auto-joints').click();
  await expect(page.getByTestId('choice')).toHaveCount(2);
  await expect(parts).toHaveCount(0);
  const first = page.getByTestId('choice').first(), size = await first.innerText();
  // The rim can shrink before the widest point of the ball does.
  let steps = 0;
  while (await first.innerText() === size && steps < 6) {
    await side(page, 'cut', 'model-object');
    await page.getByTestId('choice-smaller').first().click();
    await expect(page.getByTestId('model-finding')).toHaveCount(0);
    steps++;
  }
  expect(await first.innerText()).not.toBe(size);
  await side(page, 'cut', 'model-object');
  for (let i = 0; i < steps; i++) await page.getByTestId('choice-larger').first().click();
  await expect.poll(() => first.innerText()).toBe(size);
  await page.getByTestId('split-off').click();
  await expect(parts).toHaveCount(3, { timeout: 90_000 });
  await page.getByTestId('undo').click();
  await expect(parts).toHaveCount(0);
  await page.getByTestId('auto-colour').click();
  await expect(page.getByTestId('colour-part')).toHaveCount(3);
  await expect(parts).toHaveCount(0);
  // Filling and connecting stay on, as they are for everyone: the parts still have to be closed. So do smooth seams between the colours,
  // and the split keeps that it was made with them.
  await expect(page.getByTestId('smooth-seams')).toBeChecked();
  await expect(page.getByLabel('Smooth seams between colors')).toBeVisible();
  await page.getByTestId('make-colours').click();
  await expect(parts).toHaveCount(3, { timeout: 90_000 });
  // The message says what was done to the seams; the undo further down takes it back together with the cut.
  await expect(page.getByText(/Seams made smooth/).first()).toBeVisible();
  const keptSteps = (): Promise<{ smoothSeam?: boolean; object?: unknown }[]> => page.evaluate(() => new Promise((done) => {
    const r = indexedDB.open('charm-studio-models');
    r.onsuccess = () => {
      const all = r.result.transaction('recipes').objectStore('recipes').getAll();
      all.onsuccess = () => { r.result.close(); done((all.result as { recipe: { cuts: { smoothSeam?: boolean; object?: unknown }[] } }[])[0]!.recipe.cuts); };
    };
  }));
  await expect.poll(async () => (await keptSteps()).at(-1)?.smoothSeam).toBe(true);
  const [download] = await Promise.all([page.waitForEvent('download'), exportAs(page)]);
  const files = Object.entries(unzipSync(readFileSync(await download.path()))).filter(([n]) => !n.startsWith('Pegs')).map(([, f]) => f);
  expect(files).toHaveLength(3);
  for (const file of files) {
    expect(stlVolume(file)).toBeGreaterThan(0);
    const v = new DataView(file.buffer, file.byteOffset, file.byteLength), edges = new Map<string, number>();
    for (let t = 0; t < v.getUint32(80, true); t++) {
      const points = [0, 1, 2].map((j) => [0, 1, 2].map((k) => v.getFloat32(96 + 50 * t + 12 * j + 4 * k, true)).join(','));
      for (let i = 0; i < 3; i++) {
        const edge = points[i]! + '/' + points[(i + 1) % 3]!;
        edges.set(edge, (edges.get(edge) ?? 0) + 1);
      }
    }
    expect([...edges].every(([edge, count]) => count === 1 && edges.get(edge.split('/').reverse().join('/')) === 1)).toBe(true);
  }
  await page.getByTestId('undo').click();
  await expect(parts).toHaveCount(0);
  await side(page, 'cut', 'model-auto');
  await page.getByTestId('auto-most').fill('2');
  await page.getByTestId('auto-most').press('Enter');
  await side(page, 'cut', 'model-object');
  await page.getByTestId('auto-joints').click();
  await expect(page.getByTestId('choice')).toHaveCount(1);
  await page.getByTestId('choose-stop').click();
  await page.getByTestId('auto-colour').click();
  await expect(page.getByTestId('colour-part')).toHaveCount(2);
  // Switched off: the seams follow the triangles, as before, and that is kept too.
  await page.getByTestId('smooth-seams').uncheck();
  await page.getByTestId('make-colours').click();
  await expect(parts).toHaveCount(2, { timeout: 90_000 });
  await expect.poll(async () => (await keptSteps()).at(-1)?.smoothSeam).toBe(false);
  // The model now has as many parts as "Parts, at most", which counts only the parts each split makes (CX-35g): both stay on.
  await expect(page.getByTestId('auto-joints')).toBeEnabled();
  await expect(page.getByTestId('auto-colour')).toBeEnabled();
  await expect(page.getByTestId('auto-why')).toHaveCount(0);
});

/** A blue ball with a red cap on top and five smaller balls on short necks around it, all blue: five limbs and two colours on the body. */
function limbsObj(size = 0.5): string {
  const m = sphere(1, 64), v: string[] = [], f: string[] = [], limbs = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, -1]];
  for (let i = 0; i < m.positions.length; i += 3) {
    const d = [...m.positions.subarray(i, i + 3)];
    let far = 50;
    for (const b of limbs) {
      const to = d.reduce((s, x, k) => s + x * b[k]!, 0), inside = 16 * 16 - 55 * 55 * (1 - to * to);
      if (inside > 0 && to > 0) far = Math.max(far, 55 * to + Math.sqrt(inside));
    }
    // OBJ has y up: the cap is on top.
    v.push(`v ${d[0]! * far * size} ${d[2]! * far * size} ${-d[1]! * far * size} ${d[2]! > 0.8 ? '0.9 0.1 0.1' : '0.2 0.3 0.8'}`);
  }
  for (let t = 0; t < m.indices.length; t += 3) f.push(`f ${m.indices[t]! + 1} ${m.indices[t + 1]! + 1} ${m.indices[t + 2]! + 1}`);
  return [...v, ...f].join('\n');
}

test('a split by color still works once the model has as many parts as "Parts, at most", and a blocked split says why (CX-35g)', async ({ page }) => {
  await start(page, 'light');
  await open(page, 'limbs.obj', Buffer.from(limbsObj()));
  const parts = page.getByTestId('model-part');
  // Six at most, whatever the default is: the five joints make the model as many parts as that.
  await side(page, 'cut', 'model-auto');
  await page.getByTestId('auto-most').fill('6');
  await page.getByTestId('auto-most').press('Enter');
  await expect(page.getByTestId('auto-most')).toHaveValue('6');
  await side(page, 'cut', 'model-object');
  await page.getByTestId('auto-joints').click();
  await expect(page.getByTestId('choice')).toHaveCount(5);
  // Without filling and connecting, which this is not about, the five cuts take seconds, not a minute.
  await page.getByTestId('clean-on').uncheck();
  await page.getByTestId('split-off').click();
  await expect(parts).toHaveCount(6, { timeout: 60_000 });
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
  // Six parts, as many as allowed in all before: the body can still be split by its colours.
  // The body is by far the largest, about 49 mm wide where its limbs came off flat; a limb is about 17 mm.
  const body = parts.filter({ hasText: /(4[5-9]|5\d)\.\d × (4[5-9]|5\d)\.\d ×/ });
  await expect(body).toHaveCount(1);
  await body.click();
  await expect(body).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('auto-why')).toHaveCount(0);
  await expect(page.getByTestId('auto-colour')).toBeEnabled();
  await page.getByTestId('auto-colour').click();
  await expect(page.getByTestId('colour-part')).toHaveCount(2);
  await page.getByTestId('make-colours').click();
  await expect(parts).toHaveCount(7, { timeout: 60_000 });
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
  // A hidden part cannot be split, and that is said next to the buttons.
  const chosen = page.locator('[data-testid="model-part"][aria-pressed="true"]');
  await expect(chosen).toHaveCount(1);
  const name = (await chosen.innerText()).split('\n')[0]!.trim();
  await page.getByRole('button', { name: `Hide ${name}`, exact: true }).click();
  await expect(page.getByTestId('auto-colour')).toBeDisabled();
  await expect(page.getByTestId('auto-joints')).toBeDisabled();
  await expect(page.getByTestId('auto-why')).toContainText(/is hidden\. Show it in the list to split it\./);
  await shot(page, 'blocked-why');
  await fits(page);
  await page.getByRole('button', { name: `Show ${name}`, exact: true }).click();
  await expect(page.getByTestId('auto-why')).toHaveCount(0);
  await expect(page.getByTestId('auto-colour')).toBeEnabled();
});

test('a model worker the browser stops ends in words, and a page it closes while a step is made says so when opened again (CX-35g)', async ({ page }) => {
  await start(page, 'light');
  await open(page, 'balls.obj', Buffer.from(ballsObj(45, SMALL_BALLS)));
  // The worker stops as the split is asked for, as when the browser stops it for want of memory.
  await page.evaluate(() => {
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (this: Worker, m: { path?: string[] }, t: never) {
      if (m?.path?.[0] !== 'cutOut') return post.call(this, m, t);
      this.terminate();
      this.dispatchEvent(new Event('error'));
    } as never;
  });
  await side(page, 'cut', 'model-object');
  await page.getByTestId('auto-colour').click();
  await expect(page.getByTestId('colour-part')).toHaveCount(3);
  await page.getByTestId('make-colours').click();
  // A cut made by hand has a worker of its own: only that one is gone, and the model is as it was.
  await expect(page.getByTestId('model-problem')).toContainText('The cut could not be finished, perhaps for want of memory. Your model is as it was.');
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
  // While a split is being made, this tab notes it; the note goes when it ends.
  await page.goto('/');
  await toSplit(page);
  await open(page, 'balls.obj', Buffer.from(ballsObj(45, SMALL_BALLS)));
  await slow(page, 'cutOut', 3000);
  await side(page, 'cut', 'model-object');
  await page.getByTestId('auto-colour').click();
  await expect(page.getByTestId('colour-part')).toHaveCount(3);
  const note = () => page.evaluate(() => sessionStorage.getItem('charm-studio:splitter-working'));
  await page.getByTestId('make-colours').click();
  await expect.poll(note).toBe('balls');
  await expect(page.getByTestId('model-part')).toHaveCount(3, { timeout: 60_000 });
  expect(await note()).toBeNull();
  // A page the browser closed during a split leaves the note behind (Chrome cannot be made to run out of memory here): opened again in
  // the same tab, it says what happened, once.
  await page.evaluate(() => sessionStorage.setItem('charm-studio:splitter-working', 'balls'));
  await page.goto('/');
  await toSplit(page);
  await expect(page.getByText('The page was closed or reloaded while the app was working on “balls”. If the browser ran out of memory, try cutting it straight into smaller parts first, or use a simpler copy of the model with less detail. Everything before that step is kept.')).toBeVisible();
  await page.goto('/');
  await toSplit(page);
  await expect(page.getByTestId('model-open')).toBeVisible();
  await expect(page.getByText(/The page was closed or reloaded while/)).toHaveCount(0);
});

test('a kept split that is now too large for the browser is refused in words, and the cuts before it are made again (CX-35g)', async ({ page }) => {
  await start(page, 'light');
  await open(page, 'balls.obj', Buffer.from(ballsObj(45, SMALL_BALLS)));
  const parts = page.getByTestId('model-part');
  await cutFlat(page, 2);
  await side(page, 'cut', 'model-object');
  await page.getByTestId('auto-colour').click();
  await expect(page.getByTestId('colour-part').first()).toBeVisible();
  await page.getByTestId('make-colours').click();
  await expect(parts).toHaveCount(3, { timeout: 60_000 });
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
  await page.waitForTimeout(500);
  // Opened again, the worker refuses the split as the cutting library does for a part too large for the browser (worker.test.ts tests
  // the library's side): its answer is given here in its place, as the worker sends it.
  await page.addInitScript(() => {
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (this: Worker, m: { id?: string; path?: string[] }, t: never) {
      if (m?.path?.[0] !== 'cutOut') return post.call(this, m, t);
      const message = 'This model is too large to split by color in the browser. Try cutting it straight into smaller parts first, or use a simpler copy of the model with less detail.';
      setTimeout(() => this.dispatchEvent(new MessageEvent('message', { data: { id: m.id, type: 'HANDLER', name: 'throw', value: { isError: true, value: { message, name: 'Error', stack: '' } } } })), 50);
    } as never;
  });
  await reloadForLibrary(page);
  await toSplit(page);
  await page.getByTestId('kept-model').click();
  await expect(page.getByTestId('model-problem')).toContainText('Cut 2 of 2 was not made again: This model is too large to split by color in the browser. Try cutting it straight into smaller parts first, or use a simpler copy of the model with less detail. The cuts before it are here');
  await expect(parts).toHaveCount(2);
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
});

test('Enhance makes a faceted ball finer, and it is one step to undo (CX-36)', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await start(page, 'light');
  const m = sphere(1, 10), v: string[] = [], f: string[] = [];
  for (let i = 0; i < m.positions.length; i += 3) v.push(`v ${30 * m.positions[i]!} ${30 * m.positions[i + 2]!} ${-30 * m.positions[i + 1]!}`);
  for (let t = 0; t < m.indices.length; t += 3) f.push(`f ${m.indices[t]! + 1} ${m.indices[t + 1]! + 1} ${m.indices[t + 2]! + 1}`);
  await open(page, 'facets.obj', Buffer.from([...v, ...f].join('\n')));
  await more(page);
  const section = page.getByRole('group', { name: 'Enhance' }), before = m.indices.length / 3;
  // How many triangles it has stands behind the "?" beside the button.
  const says = async (now: boolean) => {
    await section.getByRole('button', { name: 'What is Enhance?' }).click();
    const text = page.getByTestId('help-text');
    await (now ? expect(text) : expect(text).not).toContainText(`has ${before.toLocaleString('en')} triangles now`);
    await expect(text).toContainText('triangles now');
    await page.keyboard.press('Escape');
  };
  await says(true);
  await side(page, 'ready', 'model-ready');
  await page.getByTestId('enhance-go').click();
  await expect(page.getByText(/Enhanced: .* triangles became/)).toBeVisible({ timeout: 30_000 });
  await says(false);
  await expect(page.getByTestId('model-part')).toHaveCount(0);
  await fits(page);
  await page.getByTestId('undo').click();
  await says(true);
});

test('Simplify: fewer triangles before a cut, its picture kept, the same again when opened again, and gone once cut (CX-45d, CX-62)', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await start(page, 'light');
  const m = ring(20, 5, 300, 150), n = (v: number): string => v.toLocaleString('en'), before = m.indices.length / 3;
  await open(page, 'dense.glb', ringGlb(m));
  const row = page.getByTestId('ready-simplify'), go = page.getByTestId('ready-simplify-go'), done = page.getByTestId('ready-report');
  await expect(row).toContainText(`${n(before)} triangles`);
  const colours = (): Promise<number[][]> => Promise.all([colourAt(page, 0.285, 0.5), colourAt(page, 0.715, 0.5)]);
  // Stopped: the model stays as it was, without a problem, and it can be done again.
  const busy = page.getByTestId('model-busy'), stop = page.getByTestId('step-stop');
  await go.click();
  await expect(busy).toContainText(/Getting the model ready|Simplifying/);
  await stop.click();
  await expect(busy).toHaveCount(0, { timeout: 15_000 });
  await expect(stop).toHaveCount(0);
  await expect(done).toHaveCount(0);
  await expect(page.getByTestId('model-problem')).toHaveCount(0);
  await expect(page.getByTestId('undo')).toBeDisabled();
  await go.click();
  await expect(done).toContainText(/(Half as many|\d+ % fewer) triangles, nothing moved more than 0\.0[123] mm/, { timeout: 60_000 });
  const said = (await done.textContent())!;
  await shot(page, 'simplified');
  await fits(page);
  // Red on one side and blue on the other, as its picture says.
  const both = await colours(), red = both.filter(([r, , b]) => r! > b! + 40), blue = both.filter(([r, , b]) => b! > r! + 40);
  expect([red.length, blue.length], JSON.stringify(both)).toEqual([1, 1]);
  // Opened again it is made again exactly so, or it would be refused with a problem.
  await page.waitForTimeout(1500);
  await reloadForLibrary(page);
  await toSplit(page);
  await page.getByTestId('kept-model').click();
  await expect(done).toHaveText(said, { timeout: 60_000 });
  await expect(page.getByTestId('model-problem')).toHaveCount(0);
  // Only once, as the surface would move further each time.
  await side(page, 'ready', 'model-ready');
  await expect(page.getByTestId('ready-looking')).toHaveCount(0);
  if (!(await go.isVisible())) await more(page);
  await expect(go).toBeDisabled();
  await expect(row).toContainText('Done');
  await page.getByTestId('undo').click();
  await expect(done).toHaveCount(0);
  await expect(go).toBeEnabled();
  // Cut, it is gone, with the reason; undone, it is there again.
  await side(page, 'cut', 'model-cut');
  await page.getByTestId('model-cut-side').click();
  await page.getByTestId('model-cut-go').click();
  await expect(page.getByTestId('model-part')).toHaveCount(2);
  await expect(go).toHaveCount(0);
  await side(page, 'ready', 'model-ready');
  await expect(page.getByTestId('ready-late')).toContainText('cut already');
  await page.getByTestId('undo').click();
  await expect(go).toBeEnabled();
});

test('Divide in two: a line drawn across a part cuts it there, and it is one step to undo (CX-36)', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await start(page, 'light');
  await open(page, 'box.obj', Buffer.from(boxObj()));
  await side(page, 'cut', 'model-cut');
  await page.getByTestId('model-divide').click();
  await expect(page.getByTestId('divide-hint')).toBeVisible();
  await page.getByTestId('divide-connector-none').click();
  await expect(page.getByTestId('divide-connector-none')).toHaveAttribute('aria-checked', 'true');
  const box = (await page.getByTestId('parts-view').boundingBox())!, y = box.y + box.height / 2;
  // A line beside the part, not across it: said, and nothing is cut.
  await page.mouse.move(box.x + 40, box.y + 90);
  await page.mouse.down();
  await page.mouse.move(box.x + 140, box.y + 90, { steps: 10 });
  await page.mouse.up();
  await expect(page.getByTestId('divide-missed')).toBeVisible();
  await expect(page.getByTestId('model-part')).toHaveCount(0);
  await page.mouse.move(box.x + 60, y);
  await page.mouse.down();
  for (let k = 1; k <= 30; k++) await page.mouse.move(box.x + 60 + ((box.width - 120) * k) / 30, y);
  await page.mouse.up();
  await expect(page.getByTestId('model-part')).toHaveCount(2, { timeout: 30_000 });
  await expect(page.locator('.parts-stroke')).toHaveCount(0);
  await fits(page);
  await page.getByTestId('undo').click();
  await expect(page.getByTestId('model-part')).toHaveCount(0);
  // A quick line, one move from one side to the other (two points), crosses the part as well.
  await page.getByTestId('model-divide').click();
  await page.mouse.move(box.x + 60, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 60, y);
  await page.mouse.up();
  await expect(page.getByTestId('model-part')).toHaveCount(2, { timeout: 30_000 });
});

test('Cut into a grid: shown first, a cut dragged in the picture with the sizes beside it, then cut in one step to undo', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await start(page, 'light');
  await open(page, 'box.obj', Buffer.from(boxObj()));
  await side(page, 'cut', 'model-cut');
  await page.getByTestId('model-grid').click();
  await expect(page.getByTestId('grid-fit')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('grid-size')).toContainText('fits this printer in one piece');
  await expect(page.getByTestId('grid-go')).toBeDisabled();
  await page.getByTestId('grid-x').fill('2');
  await page.getByTestId('grid-x').press('Enter');
  await expect(page.getByTestId('grid-size')).toContainText('Up to 2 pieces');
  await expect(page.getByTestId('grid-fit')).toHaveAttribute('aria-pressed', 'false');
  // The cut lies in the middle of the view: it is taken hold of there, and goes along the part.
  const view = (await page.getByTestId('parts-view').boundingBox())!, at = [view.x + view.width / 2, view.y + view.height / 2] as const, canvas = page.getByTestId('parts-view').locator('canvas');
  await expect(page.getByTestId('grid-drag')).toBeVisible();
  await expect(page.getByTestId('grid-beside')).toHaveCount(0);
  await expect(page.getByTestId('grid-go')).toBeEnabled();
  // The red face stands in the middle, turned a little to the side.
  await page.mouse.click(...at);
  await expect(page.getByTestId('grid-beside')).toHaveText(/^Left \d+ mm · Right \d+ mm$/);
  const was = Number(await page.getByTestId('grid-at').inputValue());
  await page.mouse.move(...at);
  await page.mouse.down();
  await page.mouse.move(at[0] + 40, at[1], { steps: 5 });
  await expect(canvas).toHaveAttribute('data-notes', /^\d+ mm \| \d+ mm$/);
  await page.mouse.up();
  await expect.poll(async () => Math.abs(Number(await page.getByTestId('grid-at').inputValue()) - was)).toBeGreaterThan(1);
  await shot(page, 'grid');
  await fits(page);
  // Back to where it shows least.
  await page.getByTestId('grid-again').click();
  await expect(page.getByTestId('grid-again')).toHaveCount(0);
  await expect(page.getByTestId('grid-go')).toBeEnabled();
  await page.getByTestId('grid-go').click();
  await expect(page.getByTestId('model-part')).toHaveCount(2, { timeout: 30_000 });
  await expect(page.getByTestId('grid-go')).toHaveCount(0);
  await shot(page, 'grid-cut');
  await page.getByTestId('undo').click();
  await expect(page.getByTestId('model-part')).toHaveCount(0);
});

test('a split by color is reviewed before it is made: a color left on the body, two colors joined as one part', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await start(page, 'light');
  await open(page, 'balls.obj', Buffer.from(ballsObj(45, SMALL_BALLS)));
  const parts = page.getByTestId('model-part'), rows = page.getByTestId('colour-part');
  await side(page, 'cut', 'model-object');
  await page.getByTestId('auto-colour').click();
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText('the body');
  // Left on the body: only the other colour is cut off. The button says what a press does, with the colour in words, and never
  // claims a pressed state that says the opposite.
  const leave = page.getByTestId('colour-leave').nth(1);
  await expect(leave).toHaveAccessibleName(/^Leave Part 3, (red|green), on the body$/);
  await expect(leave).toHaveText('Leave on body');
  await expect(leave).not.toHaveAttribute('aria-pressed', /.*/);
  await leave.click();
  await expect(rows.nth(2)).toContainText('stays on the body');
  await expect(leave).toHaveAccessibleName(/^Cut off Part 3, (red|green), after all$/);
  await expect(leave).toHaveText('Cut off');
  await expect(leave).not.toHaveAttribute('aria-pressed', /.*/);
  await expect(page.getByTestId('colour-pick').nth(0)).toHaveAccessibleName(/^Choose Part 2, (red|green), to join$/);
  await expect(page.getByTestId('colour-pick').nth(1)).toBeDisabled();
  await fits(page);
  await page.getByTestId('make-colours').click();
  await expect(parts).toHaveCount(2, { timeout: 60_000 });
  await page.getByTestId('undo').click();
  await expect(parts).toHaveCount(0);
  // Joined: both colours come off as one part, and can be split apart again before anything is cut.
  await page.getByTestId('auto-colour').click();
  await expect(rows).toHaveCount(3);
  await expect(page.getByTestId('colour-join')).toBeDisabled();
  for (const i of [0, 1]) await page.getByTestId('colour-pick').nth(i).check();
  await page.getByTestId('colour-join').click();
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(1)).toContainText('Parts 2 and 3, as one');
  // The keyboard goes on at the part that was made, not at a button that is off now.
  await expect(page.getByTestId('colour-pick').nth(0)).toBeFocused();
  await page.getByTestId('colour-pick').nth(0).check();
  await page.getByTestId('colour-split').click();
  await expect(rows).toHaveCount(3);
  await expect(page.getByTestId('colour-pick').nth(0)).toBeFocused();
  // The tick of the joined part does not stay on one of its colours.
  for (const i of [0, 1]) await expect(page.getByTestId('colour-pick').nth(i)).not.toBeChecked();
  for (const i of [0, 1]) await page.getByTestId('colour-pick').nth(i).check();
  await page.getByTestId('colour-join').click();
  await fits(page);
  await page.getByTestId('make-colours').click();
  await expect(parts).toHaveCount(2, { timeout: 60_000 });
  // Every colour left on the body: there is nothing to make.
  await page.getByTestId('undo').click();
  await page.getByTestId('auto-colour').click();
  // Joined, left on the body, then split apart: both stay on the body. Their ticks are off, so the keyboard goes on at the first
  // one's button to cut it off after all, not at a tick that cannot be used.
  for (const i of [0, 1]) await page.getByTestId('colour-pick').nth(i).check();
  await page.getByTestId('colour-join').click();
  await page.getByTestId('colour-leave').click();
  await page.getByTestId('colour-split').click();
  await expect(rows).toHaveCount(3);
  for (const i of [1, 2]) await expect(rows.nth(i)).toContainText('stays on the body');
  for (const i of [0, 1]) await expect(page.getByTestId('colour-pick').nth(i)).toBeDisabled();
  await expect(page.getByTestId('colour-leave').nth(0)).toBeFocused();
  await expect(page.getByTestId('colour-leave').nth(0)).toBeEnabled();
  await expect(page.getByTestId('colour-leave').nth(0)).toHaveAccessibleName(/^Cut off Part 2, (red|green), after all$/);
  await expect(page.getByTestId('make-colours')).toBeDisabled();
});

test.describe('in both looks', () => {
  test('See through: the model faded, a planned cut in orange and the pegs in cyan over it, then off again (CX-44)', async ({ page, baseURL }) => {
    await start(page, 'both');
    await open(page, 'My ring.glb', ringGlb());
    await side(page, 'ready', 'model-size');
    await page.getByTestId('model-height').fill('100');
    await page.getByTestId('model-height').press('Enter');
    await expect(page.getByTestId('model-busy')).toHaveCount(0);
    type Seeing = { on: boolean; model: number; cuts: number; connectors: number; depthTest: boolean } | null;
    // What is drawn can be read on the dev server only; the production build (127.0.0.1) is checked by its controls.
    const dev = baseURL!.startsWith('http://localhost:');
    const seeing = () => page.evaluate(() => (window as unknown as { __charmStudio: { splitter: { seeing(): Seeing } } }).__charmStudio.splitter.seeing());
    const button = page.getByTestId('see-inside');
    // Off to begin with, also with one part, and in plain words.
    await expect(button).toHaveAttribute('aria-pressed', 'false');
    await expect(button).toHaveAccessibleName('See through');
    if (dev) expect(await seeing()).toMatchObject({ on: false, model: 1, cuts: 0, connectors: 0 });

    // A planned straight cut: its two places are drawn over the faded model.
    await side(page, 'cut', 'model-cut');
    await page.getByTestId('model-cut-flat').click();
    await expect(page.getByTestId('cut-place')).toHaveCount(2);
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    if (dev) await expect.poll(seeing).toMatchObject({ on: true, model: 0.25, cuts: 2 });
    await looks(page, null);

    // Cut, with round pins: they are part of one half and drawn in cyan, and the next planned cut in orange, both on top.
    await page.getByTestId('model-cut-go').click();
    await expect(page.getByTestId('model-part')).toHaveCount(2);
    await side(page, 'join', 'model-pegs');
    await page.getByTestId('join-all-dowel').click();
    await page.getByTestId('join-all-pin').click();
    await expect(page.getByTestId('pegs-found')).toContainText(/^Pegs, pins or a side that slides in at 1 joint/);
    if (dev) await expect.poll(async () => (await seeing())?.connectors ?? 0).toBeGreaterThanOrEqual(2);
    await page.getByTestId('model-part').first().click();
    await side(page, 'cut', 'model-cut');
    await page.getByTestId('model-cut-flat').click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    if (dev) {
      await expect.poll(async () => (await seeing())?.cuts ?? 0).toBeGreaterThanOrEqual(1);
      expect(await seeing()).toMatchObject({ on: true, model: 0.25, depthTest: false });
    }
    await page.getByTestId('apart').fill('40');
    await page.waitForTimeout(300);
    // All three controls of the bar (Together–Apart, See through, Colour by part) fit inside the view, also at 1024 px.
    await looks(page, 'see-inside', async (theme) => {
      await expect(page.locator('.model-bar .btn')).toHaveCount(2);
      const [bar, view] = [(await page.locator('.model-bar').boundingBox())!, (await page.getByTestId('parts-view').boundingBox())!];
      expect(bar.x).toBeGreaterThanOrEqual(view.x);
      expect(bar.x + bar.width).toBeLessThanOrEqual(view.x + view.width);
      expect(await page.locator('.model-bar').evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
      if (process.env.SHOTS) await page.getByTestId('parts-view').screenshot({ path: `${process.env.SHOTS}/see-inside-${theme}.png` });
    });

    // Off: the model as it was, and nothing more drawn or held for it.
    const held = () => page.evaluate(() => (window as unknown as { __charmStudio: { splitter: { held(): { geometries: number } | null } } }).__charmStudio.splitter.held()!.geometries);
    const withOverlays = dev ? await held() : 0;
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'false');
    if (!dev) return;
    await expect.poll(seeing).toMatchObject({ on: false, model: 1, cuts: 0, connectors: 0 });
    await page.waitForTimeout(200);
    expect(await held()).toBeLessThan(withOverlays);
  });
});

/** A ball 40 units across, as an OBJ file. */
function ballObj(): string {
  const m = sphere(20, 40), lines: string[] = [];
  for (let v = 0; v < m.positions.length; v += 3) lines.push(`v ${m.positions[v]!.toFixed(4)} ${m.positions[v + 1]!.toFixed(4)} ${m.positions[v + 2]!.toFixed(4)}`);
  for (let t = 0; t < m.indices.length; t += 3) lines.push(`f ${m.indices[t]! + 1} ${m.indices[t + 1]! + 1} ${m.indices[t + 2]! + 1}`);
  return `${lines.join('\n')}\n`;
}

test('Draw dots: drag a dot, add one on the line, take one away, undo and redo each, edit the closed loop, then cut (CX-45a)', async ({ page, baseURL }) => {
  type P = [number, number, number];
  type Dots = { points: P[]; closed: boolean; line: number[] | null; lineClosed: boolean | null } | null;
  // Where the dots and the line really are can be read on the dev server only; the production build (127.0.0.1) is checked by what is shown.
  const dev = baseURL!.startsWith('http://localhost:');
  const dots = () => page.evaluate(() => (window as unknown as { __charmStudio: { splitter: { dots(): Dots } } }).__charmStudio.splitter.dots());
  await start(page);
  await open(page, 'ball.obj', Buffer.from(ballObj()));
  const box = (await page.getByTestId('parts-view').boundingBox())!, cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  type At = readonly [number, number];
  const list = page.getByTestId('dots-list').getByRole('button'), hint = page.getByTestId('dots-hint');
  const far = (line: number[], i: number, p: P) => Math.hypot(line[3 * i]! - p[0], line[3 * i + 1]! - p[1], line[3 * i + 2]! - p[2]);
  const nearest = (line: number[], p: P) => Array.from({ length: line.length / 3 }, (_, i) => i).reduce((b, i) => (far(line, i, p) < far(line, b, p) ? i : b));
  /** `n` dots, closed or not. On the dev server also the line for them, which goes through every dot: smoothing never moves one. */
  const settled = async (n: number, closed = false): Promise<P[]> => {
    await expect(list).toHaveCount(n);
    await expect(hint).toContainText(closed ? 'The loop is closed. You can still change it' : `${n} dots.`);
    if (!dev) return [];
    await expect.poll(async () => { const d = await dots(); return !!d?.line && d.points.length === n && d.closed === closed && d.lineClosed === closed && d.points.every((p) => far(d.line!, nearest(d.line!, p), p) < 0.01); }).toBe(true);
    return (await dots())!.points;
  };
  /** A click on dot `i` where it should be on the screen chooses it: it is there, and the view has not turned. */
  const isAt = async (i: number, at: At) => {
    await page.mouse.click(...at);
    await side(page, 'cut');
    await expect(page.getByTestId(`dots-dot-${i}`)).toHaveAttribute('aria-pressed', 'true');
  };
  const drag = async (from: At, to: At) => {
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 4 });
    await page.mouse.move(...to, { steps: 4 });
    await page.mouse.up();
  };
  /** The place of the pink line nearest to a point of the screen, seen in a picture of it. */
  const lineNear = async ([x, y]: At): Promise<At> => {
    const half = 60, png = await page.screenshot({ ...bare, clip: { x: x - half, y: y - half, width: 2 * half, height: 2 * half } });
    const at = await page.evaluate(async ({ src, half: h }) => {
      const i = new Image();
      i.src = src;
      await i.decode();
      const c = document.createElement('canvas'), g = c.getContext('2d')!;
      [c.width, c.height] = [i.width, i.height];
      g.drawImage(i, 0, 0);
      const px = g.getImageData(0, 0, c.width, c.height).data;
      let best: [number, number] | null = null, least = Infinity;
      for (let v = 0; v < c.height; v++) for (let u = 0; u < c.width; u++) {
        const k = 4 * (v * c.width + u), d = Math.hypot(u - h, v - h);
        if (px[k]! > 220 && px[k + 1]! < 110 && px[k + 2]! > 80 && d < least) [best, least] = [[u - h, v - h], d];
      }
      return best;
    }, { src: `data:image/png;base64,${png.toString('base64')}`, half });
    expect(at, 'the line is in sight').not.toBeNull();
    return [x + at![0], y + at![1]];
  };

  await side(page, 'cut', 'model-cut');
  await page.getByTestId('model-cut-dots').click();
  await expect(hint).toContainText('Click on the model');
  // As drawn, dot by dot: with Snap to edges a closed loop gets dots of its own (cut-tools.spec.ts).
  await page.getByTestId('dots-snap').uncheck();
  // Three dots around the front of the ball.
  const a: At = [cx - 90, cy - 60], b: At = [cx + 90, cy - 60], c: At = [cx, cy + 90], b2: At = [cx + 110, cy - 110];
  for (const [i, at] of [a, b, c].entries()) {
    await page.mouse.click(...at);
    await expect(list).toHaveCount(i + 1);
  }
  const first = await settled(3);
  await hint.getByRole('button').click();
  await expect(page.getByTestId('help-text')).toContainText('Drag a dot to move it');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('help-text')).toHaveCount(0);

  // Drag dot 2: it goes to the pointer, on the skin, and the view does not turn: dot 1 is where it was.
  await drag(b, b2);
  await isAt(1, b2);
  await isAt(0, a);
  const dragged = await settled(3);
  if (dev) {
    // On the skin of the ball, which stands on the ground: 20 from its middle.
    expect(Math.hypot(dragged[1]![0], dragged[1]![1], dragged[1]![2] - 20)).toBeCloseTo(20, 0);
    expect(dragged[1]).not.toEqual(first[1]);
    expect([dragged[0], dragged[2]]).toEqual([first[0], first[2]]);
  }
  await side(page, 'cut');
  await shot(page, 'dots-dragged');

  // A click on the line between dots 1 and 2 puts a dot there, in between; it is dot 2 now.
  const put = await lineNear([(a[0] + b2[0]) / 2, (a[1] + b2[1]) / 2]);
  await page.mouse.click(...put);
  const four = await settled(4);
  await isAt(1, put);
  await isAt(2, b2);
  if (dev) expect([four[0], four[2], four[3]]).toEqual(dragged);

  // A right-click on dot 1 takes that one away, not the last.
  await page.mouse.click(...a, { button: 'right' });
  const three = await settled(3);
  await isAt(0, put);
  await isAt(1, b2);
  if (dev) expect(three).toEqual(four.slice(1));

  // Each step back, one at a time: the right-click, the new dot, the drag, the last dot; then all of them again.
  const back = page.getByTestId('dots-back'), forth = page.getByTestId('dots-forth'), canvas = page.getByTestId('parts-view').locator('canvas');
  const same = (now: P[], was: P[]) => { if (dev) expect(now).toEqual(was); };
  await back.click();
  same(await settled(4), four);
  await isAt(0, a);
  await canvas.focus();
  await page.keyboard.press('Control+z');
  same(await settled(3), dragged);
  await isAt(1, b2);
  await back.click();
  await isAt(1, b);
  same(await settled(3), first);
  await back.click();
  await settled(2);
  await forth.click();
  same(await settled(3), first);
  await forth.click();
  await isAt(1, b2);
  same(await settled(3), dragged);
  await canvas.focus();
  await page.keyboard.press('Control+y');
  same(await settled(4), four);
  await forth.click();
  same(await settled(3), three);
  await isAt(0, put);
  await expect(forth).toBeDisabled();
  // Back to the wide loop of dots 1, 2 and 3 for the rest.
  await back.click();
  await settled(4);
  await back.click();
  await settled(3);

  // Close the loop, take that back and make it again, then go on changing it.
  await page.getByTestId('dots-close').click();
  await settled(3, true);
  await back.click();
  await settled(3);
  await forth.click();
  const loop = await settled(3, true);
  // At the dots of this wide loop the line turns more than 55° within two points of it.
  if (dev) {
    const line = (await dots())!.line!, m = line.length / 3, pt = (i: number): P => [0, 1, 2].map((k) => line[3 * ((i + m) % m) + k]!) as P;
    for (const [k, p] of loop.entries()) {
      const at = nearest(line, p), u = pt(at).map((v, j) => v - pt(at - 2)[j]!), w = pt(at + 2).map((v, j) => v - pt(at)[j]!);
      expect((Math.acos(u.reduce((t, v, j) => t + v * w[j]!, 0) / Math.hypot(...u) / Math.hypot(...w)) * 180) / Math.PI, `turn at dot ${k + 1}`).toBeGreaterThan(55);
    }
  }
  // A dot on the line that closes the loop: it comes after the last one. Then it is dragged.
  const shut = await lineNear([(a[0] + c[0]) / 2, (a[1] + c[1]) / 2]), moved: At = [shut[0] - 25, shut[1] + 10];
  await page.mouse.click(...shut);
  await settled(4, true);
  await isAt(3, shut);
  await drag(shut, moved);
  await isAt(3, moved);
  const wide = await settled(4, true);
  if (dev) expect(wide.slice(0, 3)).toEqual(loop);
  await side(page, 'cut');
  await shot(page, 'dots-closed-edit');
  // By keyboard: dot 4 chosen in the list, Delete takes it away; the loop of three stays closed. Then back and forth.
  await page.getByTestId('dots-dot-3').focus();
  await expect(page.getByTestId('dots-remove')).toHaveText('Take dot 4 away');
  await page.keyboard.press('Delete');
  same(await settled(3, true), loop);
  await back.click();
  same(await settled(4, true), wide);
  // Chosen by a click in the view, Backspace takes away that dot, not the last.
  await isAt(1, b2);
  await page.keyboard.press('Backspace');
  same(await settled(3, true), [wide[0]!, wide[2]!, wide[3]!]);
  await back.click();
  same(await settled(4, true), wide);
  await fits(page);

  // Cut along the loop: one that lies flat is set up as a straight cut, made with Cut here; one that bends is cut along itself at once.
  await page.getByTestId('dots-use').click();
  await side(page, 'cut', 'model-cut');
  await expect(page.getByTestId('model-cut-go').or(page.getByTestId('model-part').nth(1))).toBeVisible({ timeout: 60_000 });
  if (await page.getByTestId('model-cut-go').isVisible()) await page.getByTestId('model-cut-go').click();
  await expect(page.getByTestId('model-part')).toHaveCount(2, { timeout: 60_000 });
  await side(page, 'cut');
  await expect(page.getByTestId('dots-panel')).toHaveCount(0);
  await shot(page, 'dots-cut');
  await fits(page);
});

test('Draw dots: Escape, drags broken off, right-clicks that are none, the focus after Delete, and dots behind or hidden (CX-45a)', async ({ page }) => {
  await start(page);
  await open(page, 'ball.obj', Buffer.from(ballObj()));
  const box = (await page.getByTestId('parts-view').boundingBox())!, cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  type At = readonly [number, number];
  const list = page.getByTestId('dots-list').getByRole('button'), chosen = page.locator('[data-testid="dots-list"] [aria-pressed="true"]'), dot = (i: number) => page.getByTestId(`dots-dot-${i}`);
  const canvas = page.getByTestId('parts-view').locator('canvas'), back = page.getByTestId('dots-back');
  /** Nothing chosen, then a click there: whether it chose dot `i`. */
  const isAt = async (i: number, at: At) => {
    // A drag just let go chooses its dot when it has found its last place, which may be a moment after Escape: then once more.
    await expect(async () => {
      if (await chosen.count()) await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
      expect(await chosen.count()).toBe(0);
    }).toPass();
    await page.mouse.click(...at);
    await expect(dot(i)).toHaveAttribute('aria-pressed', 'true');
  };
  const a: At = [cx - 90, cy - 60], b: At = [cx + 90, cy - 60], c: At = [cx, cy + 90], b2: At = [cx + 110, cy - 110], c2: At = [cx + 40, cy + 110];
  const three = async () => {
    await side(page, 'cut', 'model-cut');
    await page.getByTestId('model-cut-dots').click();
    for (const [i, at] of [a, b, c].entries()) {
      await page.mouse.click(...at);
      await expect(list).toHaveCount(i + 1);
    }
  };
  await three();

  // Escape lets go of the chosen dot and keeps the dots, from the view and from the list.
  await isAt(0, a);
  await page.keyboard.press('Escape');
  await expect(chosen).toHaveCount(0);
  await expect(list).toHaveCount(3);
  await dot(1).focus();
  await page.keyboard.press('Escape');
  await expect(chosen).toHaveCount(0);
  await expect(list).toHaveCount(3);

  // The right button pressed on one dot and let go on another, and a menu asked for over a dot after a press elsewhere, take nothing away.
  // Windows asks for the menu when the button is let go, macOS and Linux when it is pressed: here both, so that each system tests both.
  const menu = (at: At) => canvas.evaluate((e, [x, y]) => e.dispatchEvent(new MouseEvent('contextmenu', { clientX: x, clientY: y, button: 2, bubbles: true, cancelable: true })), [at[0], at[1]]);
  await page.mouse.move(...a);
  await page.mouse.down({ button: 'right' });
  await menu(a);
  await page.mouse.move(...b, { steps: 5 });
  await page.mouse.up({ button: 'right' });
  await menu(a);
  await expect(list).toHaveCount(3);
  await isAt(1, b);
  await isAt(0, a);
  await expect(list).toHaveCount(3);

  // A drag the page loses hold of ends where it was, and does not stand in the way of the next. Each is one step.
  await page.evaluate(() => window.addEventListener('pointerdown', (e) => { (window as unknown as { pointer: number }).pointer = e.pointerId; }, true));
  await page.mouse.move(...b);
  await page.mouse.down();
  await page.mouse.move(...b2, { steps: 6 });
  await page.waitForTimeout(100);
  await canvas.evaluate((e) => e.releasePointerCapture((window as unknown as { pointer: number }).pointer));
  await page.mouse.move(cx, cy - 20, { steps: 4 });
  await page.mouse.up();
  await isAt(1, b2);
  await page.mouse.move(...c);
  await page.mouse.down();
  await page.mouse.move(...c2, { steps: 6 });
  await page.mouse.up();
  await isAt(2, c2);
  await back.click();
  await isAt(2, c);
  await isAt(1, b2);
  await back.click();
  await isAt(1, b);

  // Taken away from the list, the focus goes to the dot with that number now, then to the one before, then to the model.
  await dot(1).focus();
  await page.keyboard.press('Delete');
  await expect(list).toHaveCount(2);
  await expect(dot(1)).toBeFocused();
  await page.keyboard.press('Backspace');
  await expect(list).toHaveCount(1);
  await expect(dot(0)).toBeFocused();
  await side(page, 'cut');
  await page.getByTestId('dots-remove').click();
  await expect(list).toHaveCount(0);
  await expect(canvas).toBeFocused();
  // The top bar goes through the steps of the dots too, though no cut was made.
  await expect(page.getByTestId('undo')).toHaveAccessibleName(/^Undo the last change to the dots/);
  for (const n of [1, 2, 3]) {
    await page.getByTestId('undo').click();
    await expect(list).toHaveCount(n);
  }
  await page.getByTestId('redo').click();
  await expect(list).toHaveCount(2);
  await page.getByTestId('undo').click();
  await expect(list).toHaveCount(3);

  // From the back: with See through a dot is seen through the ball, and a click there takes hold of it.
  await dot(1).click();
  await canvas.focus();
  for (let i = 0; i < 26; i++) await page.keyboard.press('ArrowLeft');
  await page.getByTestId('see-inside').click();
  await expect(page.getByTestId('see-inside')).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(400);
  await side(page, 'cut');
  await shot(page, 'dots-see-inside');
  const png = (await page.screenshot({ ...bare, clip: { x: cx - 180, y: cy - 180, width: 360, height: 360 } })).toString('base64');
  const blue = await page.evaluate(async (src) => {
    const i = new Image();
    i.src = src;
    await i.decode();
    const k = document.createElement('canvas'), g = k.getContext('2d')!;
    [k.width, k.height] = [i.width, i.height];
    g.drawImage(i, 0, 0);
    const px = g.getImageData(0, 0, k.width, k.height).data, at: number[][] = [];
    for (let n = 0; n < px.length; n += 4) if (px[n]! < 90 && px[n + 1]! > 80 && px[n + 1]! < 140 && px[n + 2]! > 225) at.push([(n / 4) % k.width, Math.floor(n / 4 / k.width)]);
    return at.length ? [0, 1].map((d) => at.reduce((t, q) => t + q[d]!, 0) / at.length) : null;
  }, `data:image/png;base64,${png}`);
  expect(blue, 'the chosen dot is seen through the ball').not.toBeNull();
  const behind: At = [cx - 180 + blue![0]!, cy - 180 + blue![1]!];
  await isAt(1, behind);
  await expect(list).toHaveCount(3);
  // Without it the dot is behind the ball: the same click puts a new dot on this side.
  await page.getByTestId('see-inside').click();
  await page.waitForTimeout(400);
  // Held down, Escape repeats: it lets go of the dot, and does not go on to throw the dots away.
  await expect(chosen).toHaveCount(1);
  for (let i = 0; i < 4; i++) await page.keyboard.down('Escape');
  await page.keyboard.up('Escape');
  await expect(chosen).toHaveCount(0);
  await expect(list).toHaveCount(3);
  await page.mouse.click(...behind);
  await expect(list).toHaveCount(4);
  await expect(chosen).toHaveCount(0);

  // Escape with none chosen stops drawing.
  await page.keyboard.press('Escape');
  await side(page, 'cut');
  await expect(page.getByTestId('dots-panel')).toHaveCount(0);

  // The dots of a hidden part cannot be clicked.
  await side(page, 'cut', 'model-cut');
  await page.getByTestId('model-cut-flat').click();
  await page.getByTestId('model-cut-go').click();
  await expect(page.getByTestId('model-part')).toHaveCount(2);
  await page.getByTestId('cube-fit').click();
  await page.getByTestId('model-cut-dots').click();
  const top: At = [cx, cy - 110];
  await page.mouse.click(...top);
  await expect(list).toHaveCount(1);
  const hide = page.locator('.model-parts li.on').getByRole('button', { name: /^Hide/ });
  await hide.click();
  await page.mouse.click(...top);
  await page.waitForTimeout(200);
  await expect(chosen).toHaveCount(0);
  await page.locator('.model-parts li').getByRole('button', { name: /^Show/ }).click();
  await isAt(0, top);
});

// Until 2026-12-22 Split it for me kept its cuts without a cleanup, and the app then refused them beside its own pegs: the model opened with
// none of its parts. The recipe is what main (14d69bf4) kept for this figure.
test('a model that Split it for me kept without a cleanup opens with all its parts, as they were kept', async ({ page }) => {
  test.setTimeout(400_000);
  const old = JSON.parse(readFileSync(new URL('../src/split/fixtures/planned-no-cleanup.json', import.meta.url), 'utf8')) as { cuts: { made: number[] }[]; names: Record<string, string> };
  await start(page);
  await open(page, 'figure.obj', Buffer.from(paintedFigure(await loadEngine(), 2, 'limbs')));
  await page.waitForTimeout(500);
  const recipe = (put: object | null) => page.evaluate((put) => new Promise<typeof old>((done, fail) => {
    const r = indexedDB.open('charm-studio-models');
    r.onerror = () => fail(r.error);
    r.onsuccess = () => {
      const tx = r.result.transaction('recipes', 'readwrite'), all = tx.objectStore('recipes').getAll();
      all.onsuccess = () => {
        const k = all.result[0] as { recipe: typeof old };
        if (put) { k.recipe = put as typeof old; tx.objectStore('recipes').put(k); }
        tx.oncomplete = () => { r.result.close(); done(k.recipe); };
      };
    };
  }), put);
  await recipe(old);
  await reloadForLibrary(page);
  await toSplit(page);
  await page.getByTestId('kept-model').click();
  await expect(page.getByTestId('model-part')).toHaveCount(12, { timeout: 300_000 });
  await expect(page.getByTestId('model-busy')).toHaveCount(0, { timeout: 120_000 });
  await expect(page.getByTestId('model-problem')).toHaveCount(0);
  await expect(page.getByText('The cuts of this model cannot be read')).toHaveCount(0);
  for (const name of Object.values(old.names)) await expect(page.getByTestId('model-parts')).toContainText(name);
  // Kept again after it was opened: the same cuts, giving the same volumes, still without a cleanup.
  await page.waitForTimeout(500);
  expect((await recipe(null)).cuts).toEqual(old.cuts);
});

test('Split it for me gives the eyes their tapered back, and the model opens again as it was cut', async ({ page }) => {
  test.setTimeout(400_000);
  await start(page);
  await open(page, 'figure.obj', Buffer.from(paintedFigure(await loadEngine(), 2, 'limbs')));
  await side(page, 'cut', 'model-auto');
  await page.getByTestId('tool-split').click();
  await expect(page.getByTestId('plan-list')).toBeVisible({ timeout: 120_000 });
  // Only the eyes, to keep it short.
  let eyes = 0;
  for (const item of await page.getByTestId('plan-item').all()) {
    const eye = /^(Area [67]|(Right|Left) eye)$/.test(await item.locator('.plan-name').first().evaluate((e) => (e as HTMLInputElement).value ?? e.textContent));
    await item.getByRole('checkbox').first().setChecked(eye);
    eyes += Number(eye);
  }
  expect(eyes).toBe(2);
  // The plugs behind them, by hand: kept with the model, so that it opens again the same.
  const width = page.getByTestId('plan-plug-width'), depth = page.getByTestId('plan-plug-depth');
  await side(page, 'cut', 'model-auto');
  await page.getByTestId('plan-plug-more').click();
  await expect(width).toHaveValue('70');
  await width.fill('60');
  await width.press('Enter');
  await depth.fill('2');
  await depth.press('Enter');
  await expect(width).toHaveValue('60');
  await page.getByTestId('plan-cut').click();
  await expect(page.getByTestId('plan-list')).toHaveCount(0, { timeout: 200_000 });
  await expect(page.getByTestId('model-busy')).toHaveCount(0, { timeout: 120_000 });
  await expect(page.getByTestId('model-part')).toHaveCount(3);
  await expect(page.getByTestId('model-parts').getByText(/Slides in/)).toHaveCount(2);
  const parts = await page.getByTestId('model-part').allInnerTexts();
  await expect(page.getByTestId('model-kept')).toBeVisible();
  await reloadForLibrary(page);
  await toSplit(page);
  await page.getByTestId('kept-model').click();
  await expect(page.getByTestId('model-part')).toHaveCount(3, { timeout: 120_000 });
  await expect(page.getByTestId('model-busy')).toHaveCount(0, { timeout: 120_000 });
  await expect(page.getByTestId('model-problem')).toHaveCount(0);
  expect(await page.getByTestId('model-part').allInnerTexts()).toEqual(parts);
});

test('The line of a planned cut opens as dots, is changed, goes back into the plan and is cut along (CX-45b)', async ({ page, baseURL }) => {
  test.setTimeout(400_000);
  await start(page);
  await open(page, 'figure.obj', Buffer.from(paintedFigure(await loadEngine(), 2, 'limbs')));
  await side(page, 'cut', 'model-auto');
  await page.getByTestId('tool-split').click();
  const list = page.getByTestId('plan-list'), items = page.getByTestId('plan-item'), dots = page.getByTestId('dots-list').getByRole('button');
  await expect(list).toBeVisible({ timeout: 120_000 });
  // One limb only, to keep it short.
  let arm = -1;
  for (const [i, item] of (await items.all()).entries()) {
    const name = await item.locator('.plan-name').first().evaluate((e) => (e as HTMLInputElement).value ?? e.textContent);
    if (arm < 0 && /arm/i.test(name)) arm = i;
    await item.getByRole('checkbox').first().setChecked(arm === i);
  }
  expect(arm).toBeGreaterThanOrEqual(0);
  const row = items.nth(arm), adjust = row.getByTestId('plan-adjust');
  // Opened and left as it is: nothing changes.
  await adjust.click();
  await side(page, 'cut');
  await expect(page.getByTestId('dots-keep')).toBeEnabled({ timeout: 30_000 });
  const n = await dots.count();
  expect(n).toBeGreaterThanOrEqual(3);
  await page.getByTestId('dots-cancel').click();
  await expect(list).toBeVisible();
  await expect(row).not.toContainText('the line you changed');
  // A dot taken away, back, and away again.
  await adjust.click();
  await expect(dots).toHaveCount(n);
  await dots.first().click();
  await page.getByTestId('dots-remove').click();
  await expect(dots).toHaveCount(n - 1);
  await page.getByTestId('dots-back').click();
  await expect(dots).toHaveCount(n);
  await page.getByTestId('dots-forth').click();
  await expect(dots).toHaveCount(n - 1);
  await page.getByTestId('dots-keep').click();
  await expect(row).toContainText('Along the line you changed');
  // The dots are there again as they were left.
  await adjust.click();
  await expect(dots).toHaveCount(n - 1);
  await page.getByTestId('dots-cancel').click();
  await expect(row).toContainText('Along the line you changed');
  // The tail is behind the figure: the view turns, so that some of its dots are seen and can be chosen there.
  const names = await items.locator('.plan-name').evaluateAll((e) => e.map((x) => (x as HTMLInputElement).value ?? x.textContent)), tail = items.nth(names.indexOf('Tail'));
  await tail.getByRole('checkbox').first().check();
  await side(page, 'cut', 'model-auto');
  await tail.getByTestId('plan-adjust').click();
  await side(page, 'cut');
  await expect(page.getByTestId('dots-keep')).toBeEnabled({ timeout: 30_000 });
  await expect(page.getByTestId('dots-keep')).toBeInViewport();
  await page.waitForTimeout(600);
  // Where the dots are on the screen can be read on the dev server only.
  if (baseURL!.startsWith('http://localhost:')) {
    const canvas = (await page.locator('.parts-canvas').boundingBox())!, shown = await page.evaluate(() => (window as never as { __charmStudio: { splitter: { dotsShown(): { dots: ([number, number] | null)[] } } } }).__charmStudio.splitter.dotsShown().dots);
    let seen = 0;
    for (const [i, at] of shown.entries()) {
      if (!at) continue;
      await page.mouse.click(canvas.x + at[0], canvas.y + at[1]);
      if ((await dots.nth(i).getAttribute('aria-pressed')) === 'true') seen++;
    }
    expect(seen).toBeGreaterThan(1);
  }
  await side(page, 'cut');
  await page.getByTestId('dots-cancel').click();
  await tail.getByRole('checkbox').first().uncheck();
  await side(page, 'cut', 'model-auto');
  await page.getByTestId('plan-cut').click();
  await expect(page.getByTestId('model-part')).toHaveCount(2, { timeout: 200_000 });
  await expect(page.getByTestId('model-busy')).toHaveCount(0, { timeout: 120_000 });
  await expect(page.getByTestId('model-problem')).toHaveCount(0);
  await expect(page.getByTestId('model-parts')).toContainText(/arm/i);
});

test('painted parts are saved together, on a plate each, or one after another with a purge piece (CX-52)', async ({ page }) => {
  await start(page);
  await open(page, 'balls.obj', Buffer.from(ballsObj()));
  // Small enough for both halves on one plate with room for the print head.
  await side(page, 'ready', 'model-size');
  await page.getByTestId('model-height').fill('40');
  await page.getByTestId('model-height').press('Enter');
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
  await side(page, 'cut', 'model-cut');
  await page.getByTestId('model-cut-flat').click();
  await page.getByTestId('model-cut-go').click();
  await expect(page.getByTestId('model-part')).toHaveCount(2);
  await side(page, 'save', 'model-filaments');
  await checkColours(page);
  await page.getByTestId('project-printer').selectOption('N2S');
  // One colour for each part needs no choice.
  await expect(page.getByTestId('project-order')).toHaveCount(0);
  await page.getByTestId('project-colours').selectOption('painted');
  await expect(page.getByTestId('project-order')).toHaveValue('layers');
  const saved = async (): Promise<{ orders: (string | undefined)[]; pieces: number }> => {
    await side(page, 'save', 'model-filaments');
    const [d] = await Promise.all([page.waitForEvent('download'), page.getByTestId('project-save').click()]);
    const cfg = strFromU8(unzipSync(new Uint8Array(readFileSync((await d.path())!)))['Metadata/model_settings.config']!), plates = [...cfg.matchAll(/<plate>[\s\S]*?<\/plate>/g)].map((m) => m[0]);
    return { orders: plates.map((p) => /key="print_sequence" value="([^"]+)"/.exec(p)?.[1]), pieces: [...cfg.matchAll(/<object id[\s\S]*?<\/object>/g)].filter((m) => m[0].includes('"Purge piece"')).length };
  };
  const together = await saved();
  expect(together).toEqual({ orders: [undefined], pieces: 0 });
  await side(page, 'save', 'model-filaments');
  await page.getByTestId('project-order').selectOption({ label: 'One part on each plate' });
  expect(await saved()).toEqual({ orders: [undefined, undefined], pieces: 0 });
  await page.getByTestId('project-order').selectOption({ label: 'One part after another' });
  await expect(page.getByTestId('project-order-hint')).toContainText('makes no prime tower');
  await page.getByTestId('project-purge').selectOption('small');
  const turns = await saved();
  expect(turns.pieces).toBe(2);
  expect(new Set(turns.orders)).toEqual(new Set(['by object']));
  await expect(page.getByTestId('project-said')).toContainText(/One plate prints its parts one after another, with 2 purge pieces of about \d+ g in all to throw away/);
  await page.getByTestId('project-save').scrollIntoViewIfNeeded();
  await shot(page, 'project-turns');
  await fits(page);
  // The choice is kept in this browser.
  await page.reload();
  await page.getByRole('button', { name: /balls/ }).first().click();
  await side(page, 'save', 'model-filaments');
  await checkColours(page);
  await page.getByTestId('project-colours').selectOption('painted');
  await expect(page.getByTestId('project-purge')).toHaveValue('small');
});

test.describe('in both looks', () => {
  test('the assembly sheet: one page with every part, that opens on a phone, prints, and loads nothing (CX-50)', async ({ page, context }, info) => {
    await start(page, 'both');
    await open(page, 'balls.obj', Buffer.from(ballsObj(45, { size: 0.5 })));
    // One part has nothing to be put together.
    await side(page, 'save');
    await expect(page.getByTestId('save-sheet')).toHaveCount(0);
    for (const [way, parts] of [['flat', 2], ['side', 3]] as const) {
      await side(page, 'cut', 'model-cut');
      await page.getByTestId(`model-cut-${way}`).click();
      await page.getByTestId('model-cut-go').click();
      await expect(page.getByTestId('model-part')).toHaveCount(parts);
    }
    await side(page, 'join', 'model-pegs');
    await page.getByTestId('join-all-peg').click();
    // One joint with a peg that is part of a part, the others with loose ones: the sheet has words for both.
    await expect(page.getByTestId('pegs-found')).toContainText(/loose peg/, { timeout: 60_000 });
    await page.getByTestId('peg-joint').first().click();
    await page.getByTestId('peg-way-built').click();
    await expect(page.getByTestId('pegs-found')).toContainText(/^\d loose pegs?, saved .* Pegs, pins or a side that slides in at \d joints?/, { timeout: 60_000 });
    const evil = 'Top <b onclick="x()">& "half"</b>';
    await page.getByRole('button', { name: /^Change the name of/ }).first().click();
    await page.getByLabel('Name of the part').fill(evil);
    await page.getByLabel('Name of the part').press('Enter');
    const names = await page.getByTestId('model-part').locator('span').allInnerTexts(), pegs = Number(/\d+/.exec(await page.getByTestId('pegs-found').innerText())![0]);
    expect(names).toContain(evil);
    for (const x of await page.locator('.toasts button').all()) await x.click({ timeout: 2000 }).catch(() => undefined);
    await expect(page.locator('.toasts button')).toHaveCount(0);

    // Nothing of the view, the choice or the undo steps changes with it.
    const canvas = page.locator('.parts-canvas'), look = async () => ({ picked: await page.getByTestId('model-part').evaluateAll((e) => e.map((x) => x.getAttribute('aria-pressed'))), undo: await page.getByTestId('undo').getAttribute('title'), redo: await page.getByTestId('redo').isDisabled() });
    await side(page, 'save');
    await page.getByTestId('save-sheet').scrollIntoViewIfNeeded();
    await looks(page, 'sheet-button');
    const before = await look(), seen = await canvas.screenshot(bare);
    const [file] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), page.getByTestId('save-sheet').click()]);
    expect(file.suggestedFilename()).toBe('balls assembly sheet.html');
    await expect(page.getByTestId('model-busy')).toHaveCount(0);
    for (const x of await page.locator('.toasts button').all()) await x.click({ timeout: 2000 }).catch(() => undefined);
    await expect(page.locator('.toasts button')).toHaveCount(0);
    expect(await look()).toEqual(before);
    expect((await canvas.screenshot(bare)).equals(seen)).toBe(true);

    const path = info.outputPath('sheet.html');
    await file.saveAs(path);
    expect(readFileSync(path).length).toBeLessThan(5e6);
    const sheet = await context.newPage(), asked: string[] = [], url = pathToFileURL(path).href;
    sheet.on('request', (r) => { if (r.url() !== url && !r.url().startsWith('data:')) asked.push(r.url()); });
    await sheet.setViewportSize({ width: 390, height: 844 });
    await sheet.goto(url);
    // Every part, by its name and once, in the list, in the steps and in the picture; and all pegs.
    await expect(sheet.locator('[data-part] h3')).toHaveCount(3);
    const listed = (await sheet.locator('[data-part] h3').allInnerTexts()).map((t) => t.replace(/^\d+\s+/, ''));
    expect([...listed].sort()).toEqual([...names].sort());
    expect((await sheet.locator('[data-part] .n').allInnerTexts()).length).toBe(new Set(await sheet.locator('[data-part] .n').allInnerTexts()).size);
    expect((await sheet.locator('[data-peg] p').allInnerTexts()).flatMap((t) => (/^How many: (\d+)/.exec(t) ? [Number(RegExp.$1)] : [])).reduce((a, b) => a + b, 0)).toBe(pegs);
    const steps = await sheet.locator('[data-step]').allInnerTexts();
    expect(steps[0]).toContain('Start with');
    for (const name of names) expect(steps.join(' ')).toContain(name);
    expect(steps.slice(1).join(' ')).toMatch(/loose square pegs?, [\d.]+ mm wide and [\d.]+ mm long/);
    expect(await sheet.locator('b[onclick], script').count()).toBe(0);
    // No picture is blank: each has white around something of many shades.
    const shades = await sheet.evaluate(() => Promise.all([...document.images].map(async (i) => {
      await i.decode();
      const c = Object.assign(document.createElement('canvas'), { width: 60, height: 60 }).getContext('2d')!;
      c.drawImage(i, 0, 0, 60, 60);
      const { data } = c.getImageData(0, 0, 60, 60), all = new Set<number>();
      for (let k = 0; k < data.length; k += 4) all.add((data[k]! >> 4) * 256 + (data[k + 1]! >> 4) * 16 + (data[k + 2]! >> 4));
      return all.size;
    })));
    expect(shades.length).toBeGreaterThanOrEqual(2 + 3 + 3);
    expect(Math.min(...shades)).toBeGreaterThan(8);
    const over = () => sheet.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(await over()).toBeLessThanOrEqual(0);
    if (process.env.SHOTS) await sheet.screenshot({ path: `${process.env.SHOTS}/model-sheet-phone.png`, fullPage: true });
    // On paper: A4 and US Letter without their margins, at 96 px an inch.
    await sheet.emulateMedia({ media: 'print' });
    for (const paper of [703, 725]) {
      await sheet.setViewportSize({ width: paper, height: 1000 });
      expect(await over()).toBeLessThanOrEqual(0);
      const boxes = await sheet.locator('[data-step], [data-part]').evaluateAll((e) => e.map((x) => x.getBoundingClientRect().height));
      expect(Math.max(...boxes)).toBeLessThan(940); // each fits on one page, so none is cut in two
    }
    expect((await new AxeBuilder({ page: sheet }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations.map((v) => v.id)).toEqual([]);
    expect(asked).toEqual([]);
    await sheet.close();
  });
});

test.describe('in both looks', () => {
  test('a cut where the surface goes through itself says so, and its button repairs the model: then the same cut is made', async ({ page }) => {
    // A box with one of its upper corners pushed down through its floor, so little that it can be repaired.
    const v = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => (i === 4 ? [0, 5, -1] : [i & 1 ? 40 : 0, i & 2 ? 30 : 0, i & 4 ? 60 : 0])), faces = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]];
    await start(page, 'both', { theme: 'dark', width: 768, height: 640 });
    await open(page, 'dented box.obj', Buffer.from([...v.map(([a, b, c]) => `v ${a} ${c} ${-b!}`), ...faces.map((f) => `f ${f.map((i) => i + 1).join(' ')}`)].join('\n')));
    await side(page, 'cut', 'model-cut');
    await page.getByTestId('model-cut-flat').click();
    await page.getByTestId('model-cut-go').click();
    const problem = page.getByTestId('model-problem');
    await expect(problem).toContainText('The surface of this model passes through itself, so this cut cannot be made.');
    const repair = page.getByTestId('problem-repair');
    await expect(repair).toBeEnabled({ timeout: 60_000 });
    await looks(page, 'through', undefined, { theme: 'dark', width: 768, height: 640 });
    await repair.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('undo')).toBeEnabled({ timeout: 60_000 });
    await expect(page.getByTestId('model-busy')).toHaveCount(0);
    await expect(problem).toHaveCount(0);
    await side(page, 'cut', 'model-cut');
    await page.getByTestId('model-cut-flat').click();
    await page.getByTestId('model-cut-go').click();
    await expect(page.getByTestId('model-part')).not.toHaveCount(1, { timeout: 30_000 });
    await expect(problem).toHaveCount(0);
  });
});
