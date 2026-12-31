/** The size of an opened 3D file (W-73): asked when it cannot be right, and changed afterwards with numbers and with the handles. */
import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { strToU8, zipSync } from 'fflate';

type V3 = [number, number, number];
interface Hook {
  docStore: { project: { rootIds: string[]; nodes: Record<string, { paint?: { of: string } }> } };
  commands: { addPrimitive(s: unknown, kind: string): string; setParams(s: unknown, id: string, p: object): void; delete(s: unknown, ids: string[]): unknown };
  kernel: { whenIdle(): Promise<void>; exportMeshes(p: unknown): Promise<{ positions: Float32Array }[]> };
  useApp: { getState(): { project: unknown; results: Map<string, { bounds: { min: V3; max: V3 } }> } };
  viewport: { screenPoint(p: V3): [number, number]; setCameraView(v: object): void; camera: { fov: number; position: { toArray(): V3 } }; gizmo: { size: number; axis: string | null; object: { position: { toArray(): V3 } } } };
}
declare const window: { __charmStudio: Hook };

const errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => { delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker; });
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('ready', { timeout: 60_000 });
});
test.afterEach(() => expect(errors).toEqual([]));

/** A box in two colours, standing up as a GLB does (y), of these sides in metres. */
function glb([x, y, z]: V3): Buffer {
  const p = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i & 1 ? x : 0, i & 2 ? y : 0, i & 4 ? z : 0]);
  const faces = [[0, 2, 3], [0, 3, 1], [4, 5, 7], [4, 7, 6], [0, 1, 5], [0, 5, 4], [2, 6, 7], [2, 7, 3], [0, 4, 6], [0, 6, 2], [1, 3, 7], [1, 7, 5]];
  const data = Buffer.from(new Float32Array(faces.flat().flatMap((i) => p[i]!)).buffer), half = data.length / 2;
  const json = JSON.stringify({
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], buffers: [{ byteLength: data.length }], bufferViews: [{ buffer: 0, byteLength: data.length }],
    accessors: [0, half].map((byteOffset) => ({ bufferView: 0, byteOffset, componentType: 5126, count: 18, type: 'VEC3' })),
    materials: [[1, 1, 1, 1], [0, 0, 0, 1]].map((baseColorFactor) => ({ pbrMetallicRoughness: { baseColorFactor } })),
    meshes: [{ primitives: [0, 1].map((material) => ({ attributes: { POSITION: material }, material })) }],
  });
  const head = Buffer.from(json.padEnd(Math.ceil(json.length / 4) * 4)), words = (...n: number[]) => Buffer.from(new Uint32Array(n).buffer);
  return Buffer.concat([words(0x46546c67, 2, 28 + head.length + data.length, head.length, 0x4e4f534a), head, words(data.length, 0x004e4942), data]);
}
const pick = (page: Page, name: string, buffer: Buffer) => page.getByTestId('open-input').setInputFiles({ name, mimeType: 'application/octet-stream', buffer });
/** Its sides as the kernel has them, to 0.001 mm. */
const sides = (page: Page) => page.evaluate(async () => {
  const cs = window.__charmStudio;
  await cs.kernel.whenIdle();
  const b = cs.useApp.getState().results.get(cs.docStore.project.rootIds[0]!)?.bounds;
  return b && b.max.map((v, i) => +(v - b.min[i]!).toFixed(3));
});
const paint = (page: Page) => page.evaluate(() => { const p = window.__charmStudio.docStore.project; return p.nodes[p.rootIds[0]!]?.paint?.of; });

test('a number typed in a box never shows the old one again when the box is left, so the next digits typed do not join it', async ({ page }) => {
  await pick(page, 'figure.glb', glb([1.2, 2, 1.6]));
  const height = page.getByTestId('shape-height');
  await expect(height).toHaveValue('150');
  await height.evaluate((el: HTMLInputElement) => el.addEventListener('blur', () => {
    let left = 4;
    const look = () => { el.dataset.seen = `${el.dataset.seen ?? ''} ${el.value}`; if (--left) requestAnimationFrame(look); };
    requestAnimationFrame(look);
  }));
  for (const typed of ['300', '100', '240']) {
    await height.fill(typed);
    await height.press('Tab');
    await expect.poll(() => height.getAttribute('data-seen')).toBe(` ${typed}`.repeat(4));
    await height.evaluate((el: HTMLInputElement) => { delete el.dataset.seen; });
  }
});

test('a figure of 1.9 m gets the usual height, or the one that is typed; its size changes in one step back, and colours, saving and export follow', async ({ page }, info) => {
  const long = 'A figure with a very long name that does not fit in the heading.glb';
  await pick(page, long, glb([1.2, 2, 1.6]));
  const height = page.getByTestId('shape-height');
  await expect(height).toHaveValue('150');
  await expect(page.getByTestId('shape-in-file')).toHaveText('We chose this size. Change it here.');
  await expect(page.getByTestId('shape-size')).toHaveText('1 part · 90 × 120 × 150 mm');
  await expect(page.getByTestId('shape-too-large')).toHaveCount(0);
  await height.fill('300');
  await height.press('Tab');
  await expect(page.getByTestId('shape-too-large')).toBeVisible();
  // Typed, and Open pressed at once. The buttons stay under the pointer, though the warning goes.
  await height.fill('100');
  await page.getByTestId('open-shapes').click();
  await expect.poll(() => sides(page)).toEqual([60, 80, 100]);
  const colours = await paint(page);
  expect(new Set(colours)).toEqual(new Set('01'));

  // The heading: the whole name, over as many lines as it needs, and in its tip too.
  const name = page.getByTestId('part-name');
  await expect(name).toHaveValue(/very long name that does not fit in the heading/);
  expect(await name.evaluate((e) => Math.max(e.scrollWidth - e.clientWidth, e.scrollHeight - e.clientHeight))).toBeLessThanOrEqual(1);
  await expect(name).toHaveAttribute('title', /very long name that does not fit in the heading/);

  const field = (axis: string) => page.getByTestId('mesh-' + axis);
  await expect(field('z')).toHaveValue('100');
  const clipped = () => page.locator('[data-testid^=mesh-][inputmode]').evaluateAll((all) => all.filter((e) => e.scrollWidth > e.clientWidth).length);
  await field('z').fill('73.37');
  await field('z').press('Enter');
  await expect.poll(() => sides(page)).toEqual([44.022, 58.696, 73.37]);
  expect(await clipped()).toBe(0);
  await page.getByTestId('undo').click();
  await expect.poll(() => sides(page)).toEqual([60, 80, 100]);
  await page.getByTestId('redo').click();
  await expect.poll(() => sides(page)).toEqual([44.022, 58.696, 73.37]);
  await page.getByTestId('mesh-linked').uncheck();
  await field('x').fill('50.01');
  await field('x').press('Enter');
  await expect.poll(() => sides(page)).toEqual([50.01, 58.696, 73.37]);
  expect(await paint(page)).toBe(colours);
  await field('x').fill('0');
  await field('x').press('Enter');
  expect(await sides(page)).toEqual([50.01, 58.696, 73.37]);
  await field('x').press('Escape');

  // The file that is saved for printing has that size.
  const made = await page.evaluate(async () => {
    const cs = window.__charmStudio, [m] = await cs.kernel.exportMeshes(cs.useApp.getState().project), q = Array.from(m!.positions);
    return [0, 1, 2].map((d) => { const v = q.filter((_, i) => i % 3 === d); return +(Math.max(...v) - Math.min(...v)).toFixed(3); });
  });
  expect(made).toEqual([50.01, 58.696, 73.37]);
  // Saved and opened again.
  const [saved] = await Promise.all([page.waitForEvent('download'), page.getByTestId('save').click()]);
  const path = info.outputPath('figure.wcad');
  await saved.saveAs(path);
  await page.reload();
  await page.getByTestId('open-input').setInputFiles(path);
  await expect.poll(() => sides(page)).toEqual([50.01, 58.696, 73.37]);
  expect(await paint(page)).toBe(colours);
});

test('the Resize handles: proportions kept, or one side alone, each one step back', async ({ page }) => {
  await pick(page, 'box.glb', glb([0.02, 0.02, 0.02]));
  // A size that can be right is not asked about.
  await expect(page.getByTestId('shape-size')).toHaveText('1 part · 20 × 20 × 20 mm');
  await expect(page.getByTestId('shape-height')).toHaveCount(0);
  await page.getByTestId('open-shapes').click();
  await expect.poll(() => sides(page)).toEqual([20, 20, 20]);
  await page.getByTestId('tool-resize').click();
  const drag = async () => {
    await page.evaluate(() => window.__charmStudio.viewport.setCameraView({ target: [0, 0, 8], direction: [0.3, -0.85, 0.43], half: 60 }));
    await page.waitForTimeout(200);
    const box = (await page.getByTestId('viewport').boundingBox())!;
    const [a, b] = await page.evaluate(() => {
      const v = window.__charmStudio.viewport, at = v.gizmo.object.position.toArray(), eye = v.camera.position.toArray();
      const tip = (0.5 * Math.hypot(...at.map((q, i) => q - eye[i]!)) * 1.9 * Math.tan((Math.PI * v.camera.fov) / 360) * v.gizmo.size) / 4;
      return [v.screenPoint([at[0] + tip, at[1], at[2]]), v.screenPoint([at[0] + tip * 1.5, at[1], at[2]])];
    });
    await page.mouse.move(box.x + a[0] - 2, box.y + a[1] - 2);
    await page.mouse.move(box.x + a[0], box.y + a[1]);
    await expect.poll(() => page.evaluate(() => window.__charmStudio.viewport.gizmo.axis)).toBe('X');
    await page.mouse.down();
    await page.mouse.move(box.x + b[0], box.y + b[1], { steps: 8 });
    await page.mouse.up();
  };
  await drag();
  await expect.poll(async () => (await sides(page))![0]).toBeGreaterThan(24);
  const [x, y, z] = (await sides(page))!;
  expect([y, z]).toEqual([x, x]);
  expect(Number.isInteger(x)).toBe(true);
  await page.getByTestId('undo').click();
  await expect.poll(() => sides(page)).toEqual([20, 20, 20]);
  await page.getByTestId('mesh-linked').uncheck();
  await drag();
  await expect.poll(() => sides(page)).toEqual([x, 20, 20]);
});

test('files with true sizes keep them, and are said to be too large for the plate', async ({ page }) => {
  const at = [[0, 0, 0], [400, 0, 0], [0, 300, 0], [0, 0, 50]], faces = [[0, 2, 1], [0, 1, 3], [0, 3, 2], [1, 2, 3]];
  const model = '<model unit="millimeter"><resources><object id="1"><mesh><vertices>' + at.map(([x, y, z]) => `<vertex x="${x}" y="${y}" z="${z}"/>`).join('') + '</vertices><triangles>'
    + faces.map(([a, b, c]) => `<triangle v1="${a}" v2="${b}" v3="${c}"/>`).join('') + '</triangles></mesh></object></resources><build><item objectid="1"/></build></model>';
  await pick(page, 'large.3mf', Buffer.from(zipSync({ '3D/3dmodel.model': strToU8(model) })));
  await expect(page.getByTestId('shape-too-large')).toContainText('Larger than the plate');
  await expect(page.getByTestId('shape-height')).toHaveCount(0);
  await page.getByTestId('open-shapes').click();
  await expect.poll(() => sides(page)).toEqual([400, 300, 50]);

  // STEP: a box of our own, made longer than the plate.
  await page.evaluate(() => {
    const cs = window.__charmStudio, [old] = cs.docStore.project.rootIds, id = cs.commands.addPrimitive(cs.docStore, 'box');
    cs.commands.setParams(cs.docStore, id, { width: 300 });
    cs.commands.delete(cs.docStore, [old!]);
  });
  await expect.poll(async () => (await sides(page))?.[0]).toBe(300);
  await page.getByTestId('export-menu').click();
  const [step] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-step').click()]);
  await pick(page, 'long.step', await readFile((await step.path())!));
  await expect(page.getByTestId('shape-too-large')).toContainText('Larger than the plate');
  await expect(page.getByTestId('shape-height')).toHaveCount(0);
  await page.getByTestId('open-shapes').click();
  await expect.poll(async () => (await sides(page))?.[0]).toBe(300);
});
