/** Files from other programs: what is missing in one is said, names and colors arrive as they were (brief 73, C). All made here. */
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { strToU8, zipSync } from 'fflate';
import { toSplit } from './places';

const NAME = 'Café/😀 <Tom & "Jo">', P = [[0, 0, 0], [30, 0, 0], [0, 30, 0], [0, 0, 30]] as const, F = [[0, 2, 1], [0, 1, 3], [0, 3, 2], [1, 2, 3]] as const;
const mesh = `<mesh><vertices>${P.map(([x, y, z]) => `<vertex x="${x}" y="${y}" z="${z}"/>`).join('')}</vertices><triangles>${F.map(([a, b, c]) => `<triangle v1="${a}" v2="${b}" v3="${c}"/>`).join('')}</triangles></mesh>`;
const parts = Buffer.from(zipSync({ '3D/3dmodel.model': strToU8(`<model><resources><object id="1" name="Caf&#233;/&#x1F600; &lt;Tom &amp; &quot;Jo&quot;&gt;">${mesh}</object><object id="2" name="Arm"><mesh/></object></resources><build><item objectid="1"/><item objectid="2"/></build></model>`) }));
const facets = F.map((f) => `facet normal 0 0 0\nouter loop\n${f.map((i) => `vertex ${P[i]!.join(' ')}`).join('\n')}\nendloop\nendfacet\n`);
const LEFT = '1 part of this file has no shape in it and is left out: Arm.', EARLY = 'This file stops too early, so some of its shape may be missing.';

/** The same shape with a picture of one dot written into the file as text, which goes on past its edges. */
function painted(): Buffer {
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', n = 12;
  const at = Buffer.from(Float32Array.from(F.flat().flatMap((i) => [P[i]![0] / 1000, P[i]![2] / 1000, -P[i]![1] / 1000])).buffer), uv = Buffer.from(Float32Array.from({ length: 2 * n }, (_, i) => i % 2).buffer), bin = Buffer.concat([at, uv]);
  let text = JSON.stringify({
    asset: { version: '2.0' }, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }], textures: [{ source: 0, sampler: 0 }], samplers: [{ wrapS: 33071, wrapT: 33071 }], images: [{ uri: `data:image/png;base64,${png}` }], buffers: [{ byteLength: bin.length }],
    bufferViews: [{ buffer: 0, byteLength: at.length }, { buffer: 0, byteOffset: at.length, byteLength: uv.length }],
    accessors: [{ bufferView: 0, componentType: 5126, count: n, type: 'VEC3' }, { bufferView: 1, componentType: 5126, count: n, type: 'VEC2' }],
  });
  text = text.padEnd(4 * Math.ceil(text.length / 4));
  const head = Buffer.alloc(20), mid = Buffer.alloc(8);
  [0x46546c67, 2, 28 + text.length + bin.length, text.length, 0x4e4f534a].forEach((v, i) => head.writeUInt32LE(v, 4 * i));
  mid.writeUInt32LE(bin.length, 0);
  mid.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([head, Buffer.from(text), mid, bin]);
}
const names = (page: Page): Promise<string[]> => page.evaluate(() => {
  const { project } = (window as unknown as { __charmStudio: { useApp: { getState(): { project: { nodes: Record<string, { kind: string; name: string }> } } } } }).__charmStudio.useApp.getState();
  return Object.values(project.nodes).filter((n) => n.kind === 'mesh').map((n) => n.name);
});

test('3D Editor: a part without a shape is named, and names stay the same after saving and opening again', async ({ page }) => {
  await page.addInitScript(() => Object.assign(window, { showSaveFilePicker: undefined })); // a download instead of the window of the computer
  await page.goto('/');
  const input = page.getByTestId('open-input'), open = page.getByTestId('open-shapes');
  await input.waitFor({ state: 'attached' });
  await input.setInputFiles({ name: 'parts.3mf', mimeType: 'application/octet-stream', buffer: parts });
  await expect(page.getByTestId('shape-left-out')).toHaveText(LEFT);
  await open.click();
  await expect.poll(() => names(page)).toEqual([NAME]);
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('save').click()]), buffer = await readFile(await file.path());
  await page.reload();
  await input.waitFor({ state: 'attached' });
  await input.setInputFiles({ name: 'again.wcad', mimeType: 'application/json', buffer });
  await expect.poll(() => names(page)).toEqual([NAME]);
  // An STL that was cut off, and a GLB with all of its colors in it.
  await input.setInputFiles({ name: 'cut.stl', mimeType: 'application/octet-stream', buffer: Buffer.from(`solid a\n${facets.join('')}`) });
  await expect(page.getByTestId('shape-left-out')).toHaveText(EARLY);
  await open.click();
  await expect(open).toHaveCount(0);
  await input.setInputFiles({ name: 'painted.glb', mimeType: 'model/gltf-binary', buffer: painted() });
  await expect(page.getByTestId('shape-size')).toBeVisible();
  await expect(page.getByText(/may be left out/)).toHaveCount(0);
  await expect(page.getByTestId('shape-left-out')).toHaveCount(0);
});

test('3D Splitter: it says that a file stops too early, and shows the colors of a picture inside the file', async ({ page }) => {
  await page.goto('/');
  await toSplit(page);
  const input = page.getByTestId('model-input');
  await input.setInputFiles({ name: 'painted.glb', mimeType: 'model/gltf-binary', buffer: painted() });
  await expect(page.getByTestId('model-height')).toBeVisible();
  await expect(page.getByText(/picture that could not be read/)).toHaveCount(0);
  await page.getByTestId('model-close').click();
  await input.setInputFiles({ name: 'cut.stl', mimeType: 'application/octet-stream', buffer: Buffer.from(`solid a\n${facets.join('')}`) });
  await expect(page.getByText(EARLY)).toBeVisible();
});
