/** Give each area its own color: a plain figure is painted by its grooves in one click, one with colors only after a yes. SHOTS=<folder> saves pictures. */
import { expect, test, type Page } from '@playwright/test';
import { groovedFigure } from '../../../packages/mesh/test/groovedFigure';
import { toSplit } from './places';
import { look, openObj, openToy, spot } from './toy';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1280, height: 860 } });
test.setTimeout(240_000);
const id = (page: Page, name: string) => page.getByTestId(name);
const shot = async (page: Page, name: string): Promise<void> => { if (process.env.SHOTS) { await page.waitForTimeout(700); await page.screenshot({ path: `${process.env.SHOTS}/grooves-${name}.png` }); } };
const rows = (page: Page) => id(page, 'paint-row');
function plain(): string {
  const { mesh: { positions: p, indices: x } } = groovedFigure(), out: string[] = [];
  // The file has its height along y.
  for (let i = 0; i < p.length; i += 3) out.push(`v ${p[i]!.toFixed(4)} ${p[i + 2]!.toFixed(4)} ${(-p[i + 1]!).toFixed(4)}`);
  for (let t = 0; t < x.length; t += 3) out.push(`f ${x[t]! + 1} ${x[t + 1]! + 1} ${x[t + 2]! + 1}`);
  return out.join('\n');
}

test('a plain figure gets a filament for each area, more or fewer of them, and a click changes a whole area', async ({ page }) => {
  await openObj(page, plain());
  await id(page, 'tile-paint').click();
  await expect(id(page, 'paint-why')).toBeVisible({ timeout: 60_000 });
  await look(page, 'front');
  await shot(page, '1-gray');
  await id(page, 'groove-go').click();
  await expect(rows(page).nth(6)).toBeVisible({ timeout: 120_000 });
  await expect(id(page, 'paint-is')).toBeVisible();
  await expect(id(page, 'paint-making')).toHaveCount(0, { timeout: 60_000 });
  await shot(page, '2-areas');
  const count = id(page, 'groove-count');
  await expect(count).toBeVisible();
  await count.fill('4');
  await count.press('Enter');
  await expect(rows(page)).toHaveCount(4, { timeout: 60_000 });
  // One step back each time.
  await page.keyboard.press('Escape');
  await id(page, 'undo').first().click();
  await expect(rows(page).nth(6)).toBeVisible({ timeout: 60_000 });
  await id(page, 'hand-chip').nth(1).click();
  const at = await spot(page, 0.5, 0.62);
  await page.mouse.click(at.x, at.y);
  await expect(id(page, 'paint-making')).toHaveCount(0, { timeout: 60_000 });
  // It was painted over since: the sliders would take that away again.
  await expect(count).toHaveCount(0);
  await shot(page, '3-bucket');
  // Without anything painted it is a plain figure again.
  await id(page, 'paint-again').click();
  await expect(id(page, 'paint-why')).toBeVisible();
  await expect(rows(page)).toHaveCount(0);
});

test('colors that are there are covered only after a yes', async ({ page }) => {
  await openToy(page, 3);
  await id(page, 'tile-paint').click();
  await expect(rows(page)).toHaveCount(3, { timeout: 90_000 });
  await id(page, 'groove-go').click();
  await expect(id(page, 'groove-ask')).toBeVisible();
  await shot(page, '4-ask');
  await id(page, 'groove-no').click();
  await expect(id(page, 'groove-ask')).toHaveCount(0);
  await expect(rows(page)).toHaveCount(3);
  await expect(id(page, 'paint-is')).toHaveCount(0);
  await id(page, 'groove-go').click();
  await id(page, 'groove-yes').click();
  await expect(id(page, 'paint-is')).toBeVisible({ timeout: 120_000 });
  await expect(id(page, 'groove-count')).toBeVisible();
});

/** A model whose colors are in a picture that cannot be read. */
function lostPicture(): Buffer {
  const { mesh: { positions: p, indices } } = groovedFigure(), points = p.length / 3, at = new Float32Array(p.length), low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  // The file is in meters and has its height along y.
  for (let i = 0; i < p.length; i += 3) { at[i] = p[i]! / 1000; at[i + 1] = p[i + 2]! / 1000; at[i + 2] = -p[i + 1]! / 1000; }
  for (let i = 0; i < at.length; i++) { low[i % 3] = Math.min(low[i % 3]!, at[i]!); high[i % 3] = Math.max(high[i % 3]!, at[i]!); }
  const bytes = [Buffer.from(at.buffer), Buffer.alloc(points * 8), Buffer.from(Uint32Array.from(indices).buffer), Buffer.from('not a picture at all')], padded = (b: Buffer, fill: number): Buffer => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, fill)]);
  let offset = 0;
  const bufferViews = bytes.map((b) => { const v = { buffer: 0, byteOffset: offset, byteLength: b.length }; offset += b.length; return v; }), bin = padded(Buffer.concat(bytes), 0);
  const json = padded(Buffer.from(JSON.stringify({
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, indices: 2, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }], textures: [{ source: 0 }], images: [{ bufferView: 3, mimeType: 'image/png' }],
    accessors: [{ bufferView: 0, componentType: 5126, count: points, type: 'VEC3', min: low, max: high }, { bufferView: 1, componentType: 5126, count: points, type: 'VEC2' }, { bufferView: 2, componentType: 5125, count: indices.length, type: 'SCALAR' }],
    bufferViews, buffers: [{ byteLength: bin.length }],
  })), 0x20);
  const head = (length: number, kind: string): Buffer => { const b = Buffer.alloc(8); b.writeUInt32LE(length, 0); b.write(kind, 4, 'latin1'); return b; }, top = Buffer.alloc(12);
  top.write('glTF', 0, 'latin1'); top.writeUInt32LE(2, 4); top.writeUInt32LE(28 + json.length + bin.length, 8);
  return Buffer.concat([top, head(json.length, 'JSON'), json, head(bin.length, 'BIN\0'), bin]);
}

test('a model whose color picture is missing says so, and what helps', async ({ page }) => {
  await page.goto('/');
  await toSplit(page);
  await id(page, 'model-input').setInputFiles({ name: 'Toy.glb', mimeType: 'model/gltf-binary', buffer: lostPicture() });
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 60_000 });
  await expect(id(page, 'model-busy')).toHaveCount(0);
  await id(page, 'tile-paint').click();
  // It is gray, and Paint says why.
  await expect(id(page, 'paint-lost')).toHaveText('The colors of this model are missing. Open it again together with its picture files.', { timeout: 60_000 });
  await expect(rows(page)).toHaveCount(1);
});
