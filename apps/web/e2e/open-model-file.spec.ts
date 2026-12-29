/** A 3D model opens at Prepare by each way that offers a file there, not only by the button in the middle (owner, 2026-12-24). */
import { expect, test } from '@playwright/test';
import { toSplit } from './places';

const points = [[0, 0, 0], [20, 0, 0], [0, 20, 0], [0, 0, 20]], faces = [[0, 2, 1], [0, 1, 3], [0, 3, 2], [1, 2, 3]];
/** A small GLB: one tetrahedron. */
function glb(): Buffer {
  const at = Buffer.alloc(48), index = Buffer.alloc(24);
  points.flat().forEach((v, i) => at.writeFloatLE(v, i * 4));
  faces.flat().forEach((v, i) => index.writeUInt16LE(v, i * 2));
  let json = JSON.stringify({
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    buffers: [{ byteLength: 72 }], bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 48 }, { buffer: 0, byteOffset: 48, byteLength: 24 }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 4, type: 'VEC3', min: [0, 0, 0], max: [20, 20, 20] }, { bufferView: 1, componentType: 5123, count: 12, type: 'SCALAR' }],
  });
  while (json.length % 4) json += ' ';
  const u32 = (...n: number[]) => { const b = Buffer.alloc(n.length * 4); n.forEach((v, i) => b.writeUInt32LE(v, i * 4)); return b; };
  return Buffer.concat([u32(0x46546c67, 2, 12 + 8 + json.length + 8 + 72, json.length, 0x4e4f534a), Buffer.from(json), u32(72, 0x004e4942), at, index]);
}
const file = { name: 'Little figure.glb', mimeType: 'model/gltf-binary', buffer: glb() };

for (const way of ['My designs, Open a file', 'Open a 3D file'] as const) test(`a GLB opens at Prepare by “${way}”`, async ({ page }) => {
  await page.goto('/');
  await toSplit(page);
  const mine = way.startsWith('My designs');
  if (mine) await page.getByTestId('open').click();
  const input = page.getByTestId(mine ? 'designs-open-input' : 'model-input');
  await expect(input).toHaveAttribute('accept', /\.glb/);
  await input.setInputFiles(file);
  await expect(page.getByTestId('model-height')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('tile-prepare')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: 'My designs' })).toHaveCount(0);
  await expect(page.getByText('Little figure').first()).toBeVisible();
});
