/** 3D models in the 3D Splitter: open, cut, Together-Apart, save, and go on later. The models are made here. SHOTS=<folder> saves pictures. */
import { readFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import { ring } from '../../../packages/mesh/test/shapes';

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
function ringGlb(): Buffer {
  const m = ring(), n = m.positions.length / 3, pos = new Float32Array(m.positions.length), uv = new Float32Array(2 * n);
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

async function start(page: Page, theme: 'light' | 'dark' = 'light') {
  await page.addInitScript((t) => { if (!localStorage.getItem('charm-studio:workspace')) localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })); }, theme);
  await page.goto('/');
  await page.getByTestId('tab-splitter').click();
}
async function open(page: Page, name: string, buffer: Buffer) {
  await page.getByTestId('model-input').setInputFiles({ name, mimeType: 'application/octet-stream', buffer });
  await expect(page.getByTestId('model-height')).toBeVisible();
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
}
async function fits(page: Page) {
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
}
/** The colour in the middle of a small square of the 3D view, at a share of its width and height. */
const colourAt = async (page: Page, x: number, y: number) => {
  const b = (await page.getByTestId('parts-view').boundingBox())!, png = await page.screenshot({ clip: { x: b.x + x * b.width, y: b.y + y * b.height, width: 4, height: 4 } });
  return page.evaluate(async (src) => {
    const i = new Image();
    i.src = src;
    await i.decode();
    const c = document.createElement('canvas').getContext('2d')!;
    c.drawImage(i, 0, 0);
    return [...c.getImageData(1, 1, 1, 1).data].slice(0, 3);
  }, `data:image/png;base64,${png.toString('base64')}`);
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

for (const [theme, width, height] of [['light', 1440, 900], ['dark', 1024, 768]] as const) {
  test(`open a coloured GLB, cut it, move the parts apart, save them (${theme}, ${width} px)`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await start(page, theme);
    await shot(page, `start-${theme}`);
    await fits(page);
    await open(page, 'My ring.glb', ringGlb());
    // 50 units: metres by the book, which nothing is, so it is read as millimetres.
    await expect(page.getByTestId('model-height')).toHaveValue(/^49\.98/);
    await expect(page.getByTestId('model-size-note')).toContainText('This is the size in the file');
    await page.getByTestId('model-height').fill('100');
    await page.getByTestId('model-height').press('Enter');
    await expect(page.getByTestId('model-size-note')).toContainText('100 × 20 × 100 mm');
    await expect(page.getByTestId('model-busy')).toHaveCount(0);
    await page.getByTestId('model-cut-flat').click();
    await expect(page.getByTestId('cut-place')).toHaveCount(2);
    await shot(page, `places-${theme}`);
    await fits(page);

    // One place of a ring cannot come apart: it says so, and nothing is cut.
    await page.getByTestId('cut-place').first().uncheck();
    await expect(page.getByTestId('model-cut-go')).toHaveText('Cut 1 of 2 places');
    await page.getByTestId('model-cut-go').click();
    await expect(page.getByTestId('model-problem')).toContainText('still joined');
    await page.getByTestId('cut-place').first().check();
    await page.getByTestId('model-cut-go').click();
    await expect(page.getByTestId('model-part')).toHaveCount(2);
    await expect(page.getByTestId('model-height')).toHaveCount(0); // its size belongs to the cuts now

    // The slider.
    const slider = page.getByTestId('apart');
    await expect(slider).toHaveValue('25');
    await slider.fill('100');
    await expect(slider).toHaveAttribute('aria-valuetext', 'Fully apart');
    await page.getByTestId('model-fit').click();
    await page.getByTestId('by-part').click();
    await shot(page, `apart-${theme}`);
    await fits(page);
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

    const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('save-parts').click()]);
    expect(file.suggestedFilename()).toBe('My ring parts.zip');
    const files = unzipSync(readFileSync(await file.path()));
    expect(Object.keys(files)).toHaveLength(2);
    // Both halves together are the whole ring, at the height typed.
    const whole = Object.values(files).reduce((s, f) => s + stlVolume(f), 0), m = ring(), z = [...m.positions].filter((_, i) => i % 3 === 2), scale = 100 / (Math.max(...z) - Math.min(...z));
    let asked = 0;
    for (let t = 0; t < m.indices.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((d) => m.positions[3 * m.indices[t + k]! + d]!)) as [number[], number[], number[]];
      asked += (a[0]! * (b[1]! * c[2]! - b[2]! * c[1]!) + a[1]! * (b[2]! * c[0]! - b[0]! * c[2]!) + a[2]! * (b[0]! * c[1]! - b[1]! * c[0]!)) / 6;
    }
    expect(Math.abs(whole / (scale ** 3 * asked) - 1)).toBeLessThan(1e-4);

    // Another day: it is still there, with its cut and its names.
    await page.waitForTimeout(500);
    await page.reload();
    await page.getByTestId('tab-splitter').click();
    await expect(page.getByTestId('kept-model')).toContainText('2 parts');
    await shot(page, `kept-${theme}`);
    await fits(page);
    await page.getByTestId('kept-model').click();
    await expect(page.getByTestId('model-part')).toHaveCount(2);
    await expect(page.getByTestId('model-parts')).toContainText('Top: "half"');
  });
}

test('the colours of the file, a drawn line, and a click in the picture', async ({ page }) => {
  await start(page);
  await open(page, 'ring.glb', ringGlb());
  await shot(page, 'opened');
  // Straight from the front the ring is red on its left and blue on its right.
  const red = await colourAt(page, 0.335, 0.5), blue = await colourAt(page, 0.665, 0.5);
  expect(red[0]).toBeGreaterThan(red[2]! + 60);
  expect(blue[2]).toBeGreaterThan(blue[0]! + 60);
  const box = (await page.getByTestId('parts-view').boundingBox())!, at = (x: number, y: number) => [box.x + x * box.width, box.y + y * box.height] as const;
  await page.getByTestId('model-cut-draw').click();
  await page.mouse.move(...at(0.2, 0.52));
  await page.mouse.down();
  await page.mouse.move(...at(0.8, 0.48), { steps: 5 });
  await page.mouse.up();
  await expect(page.getByTestId('cut-place')).toHaveCount(2);
  await page.waitForTimeout(600); // the view tips a little, so that the places show
  await shot(page, 'drawn');
  // A click on a red spot leaves that place whole; another click takes it back.
  await page.mouse.click(...at(0.343, 0.487));
  await expect(page.locator('[data-testid="cut-place"]:checked')).toHaveCount(1);
  await page.mouse.click(...at(0.343, 0.487));
  await expect(page.locator('[data-testid="cut-place"]:checked')).toHaveCount(2);
  await page.getByTestId('model-cut-go').click();
  await expect(page.getByTestId('model-part')).toHaveCount(2);
  await page.getByTestId('apart').fill('0');
  await shot(page, 'cut');
  // A click on a part chooses it; beside the model chooses nothing.
  await page.mouse.click(...at(0.05, 0.1));
  await expect(page.getByTestId('model-parts').locator('.on')).toHaveCount(0);
  await page.mouse.click(...at(0.42, 0.28));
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
  await page.getByTestId('model-fit').click();
  await shot(page, 'three');
});

test('models that cannot be cut, files that are none, and the tab of a model', async ({ page }) => {
  await start(page);
  await page.getByTestId('model-input').setInputFiles({ name: 'notes.glb', mimeType: 'model/gltf-binary', buffer: Buffer.from('this is no model at all, only words') });
  await expect(page.getByText('This is not a GLB file.')).toBeVisible();
  await expect(page.getByTestId('split-start')).toBeVisible();
  await page.getByTestId('model-input').setInputFiles({ name: 'open box.obj', mimeType: 'model/obj', buffer: Buffer.from(boxObj(true)) });
  await expect(page.getByTestId('model-faults')).toContainText('holes');
  await expect(page.getByTestId('model-cut-flat')).toHaveCount(0);
  await shot(page, 'faults');
  await page.getByTestId('model-close').click();
  await open(page, 'box.obj', Buffer.from(boxObj()));
  await expect(page.getByTestId('model-height')).toHaveValue('40');
  // Turned on its side it keeps its size.
  await page.getByTestId('model-turn').click();
  await expect(page.getByTestId('model-height')).toHaveValue('20');
  await expect(page.getByTestId('model-size-note')).toContainText('20 × 40 × 20 mm');
  // Going to a design and back leaves the model as it is.
  await page.getByTestId('model-back').click();
  await expect(page.getByTestId('split-start')).toBeVisible();
  await page.getByTestId('tab-editor').click();
  await page.getByTestId('tab-splitter').click();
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
const slow = (page: Page, what: 'places' | 'cut' | 'store', ms: number) => page.evaluate(([what, ms]) => {
  if (what === 'store') {
    const listen = IDBTransaction.prototype.addEventListener;
    IDBTransaction.prototype.addEventListener = function (this: IDBTransaction, type: string, f: never, o?: never) { return listen.call(this, type, type === 'complete' && this.db.name.includes('models') ? (e: Event) => setTimeout(f as TimerHandler, ms as number, e) : f, o); } as never;
    return;
  }
  const post = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function (this: Worker, m: { path?: string[] }, t: never) { if (m?.path?.[0] === what) setTimeout(() => post.call(this, m, t), ms as number); else post.call(this, m, t); } as never;
}, [what, ms] as const);
const cutFlat = async (page: Page, parts: number) => {
  await page.getByTestId('model-cut-flat').click();
  await page.getByTestId('model-cut-go').click();
  await expect(page.getByTestId('model-part')).toHaveCount(parts);
};

test('cuts the place that was chosen when two have the same middle', async ({ page }) => {
  await start(page);
  await open(page, 'cup.obj', Buffer.from(cupObj()));
  await page.getByTestId('model-cut-flat').click();
  await expect(page.getByTestId('cut-place')).toHaveCount(2);
  await page.getByTestId('cut-place').first().uncheck(); // the wall stays whole
  await page.getByTestId('model-cut-go').click();
  await expect(page.getByTestId('model-part')).toHaveCount(2);
  await expect(page.getByTestId('model-part').nth(0)).toContainText('40 × 40 × 40');
  await expect(page.getByTestId('model-part').nth(1)).toContainText('8 × 8 × 20');
});

test('closing a model while its cut is looked at does not stop the next one, and moving a cut while saving is looked at later', async ({ page }) => {
  await start(page);
  await open(page, 'box.obj', Buffer.from(boxObj()));
  await slow(page, 'places', 1500);
  await page.getByTestId('model-cut-flat').click();
  await page.waitForTimeout(200);
  await page.getByTestId('model-close').click();
  await open(page, 'box 2.obj', Buffer.from(boxObj()));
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
  await page.waitForTimeout(500);
  await page.reload();
  await page.getByTestId('tab-splitter').click();
  await slow(page, 'cut', 1500);
  await page.getByTestId('kept-model').click();
  await expect(page.getByTestId('model-busy')).toContainText('Making cut 2 of 3 again');
  await page.getByRole('button', { name: /Change the name of/ }).last().click();
  await page.getByLabel('Name of the part').fill('Foot');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Change the name of Foot' })).toBeFocused();
  await expect(page.getByTestId('model-part')).toHaveCount(4);
  await page.waitForTimeout(500);
  await page.reload();
  await page.getByTestId('tab-splitter').click();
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
  await page.getByTestId('model-back').click();
  await page.getByTestId('model-input').setInputFiles({ name: 'bad.glb', mimeType: 'model/gltf-binary', buffer: Buffer.from('this is no model at all, only words') });
  await expect(page.getByText('This is not a GLB file.')).toBeVisible();
  await expect(page.getByTestId('model-part')).toHaveCount(2);
  await cutFlat(page, 3); // its worker is still there
  await page.getByTestId('undo').click();
  await page.getByTestId('undo').click();
  await expect(page.getByTestId('model-height')).toHaveValue('40');
  // The keys turn the picture.
  const view = page.getByTestId('parts-view').locator('canvas'), was = await view.screenshot();
  await view.focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(100);
  expect((await view.screenshot()).equals(was)).toBe(false);
});

test('cuts that cannot be made again stay stored, until the size is changed', async ({ page }) => {
  await start(page);
  await open(page, 'box.obj', Buffer.from(boxObj()));
  await cutFlat(page, 2);
  await page.waitForTimeout(500);
  // A cut far above the model, as if the cutting had changed since.
  const height = (z: number | null) => page.evaluate((z) => new Promise<number>((done, fail) => {
    const r = indexedDB.open('charm-studio-models');
    r.onerror = () => fail(r.error);
    r.onsuccess = () => {
      const tx = r.result.transaction('recipes', 'readwrite'), all = tx.objectStore('recipes').getAll();
      all.onsuccess = () => {
        const k = all.result[0] as { recipe: { cuts: { plane: { point: number[] } }[] } };
        if (z !== null) { k.recipe.cuts[0]!.plane.point[2] = z; tx.objectStore('recipes').put(k); }
        tx.oncomplete = () => { r.result.close(); done(k.recipe.cuts.length); };
      };
    };
  }), z);
  await height(500);
  await page.reload();
  await page.getByTestId('tab-splitter').click();
  await page.getByTestId('kept-model').click();
  await expect(page.getByTestId('model-problem')).toContainText('Cut 1 of 1 could not be made again');
  expect(await height(null)).toBe(1);
  await page.getByTestId('model-height').fill('80');
  await page.getByTestId('model-height').press('Enter');
  await expect(page.getByTestId('model-size-note')).toContainText('80 mm');
  await expect(page.getByTestId('model-problem')).toHaveCount(0);
  await expect.poll(() => height(null)).toBe(0);
});
