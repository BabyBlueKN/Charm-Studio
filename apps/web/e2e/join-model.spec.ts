/** Add and take away shapes on an opened 3D model: joined, cut out, the overlap kept; colours stay and one undo brings the parts back. */
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder, { settle } from './axe';

interface Hook {
  docStore: { project: { rootIds: string[]; nodes: Record<string, { kind: string; transform: { position: number[] }; paint?: { of: string; colours: unknown[] } }> }; undo(): void };
  commands: { addPrimitive(s: unknown, kind: string): string; setTransform(s: unknown, id: string, t: object): void; setParams(s: unknown, id: string, p: object): void };
  kernel: { whenIdle(): Promise<void>; exportMeshes(p: unknown, only?: string[]): Promise<{ positions: Float32Array; indices: Uint32Array }[]> };
  useApp: { setState(s: object): void };
}
declare const window: { __charmStudio: Hook };

const errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('ready', { timeout: 60_000 });
});
test.afterEach(() => expect(errors).toEqual([]));

/** A box in two colours, as a GLB (metres, y up). */
function glb([x, y, z]: number[]): Buffer {
  const p = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i & 1 ? x! : 0, i & 2 ? y! : 0, i & 4 ? z! : 0]);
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
const parts = (page: Page) => page.evaluate(() => { const p = window.__charmStudio.docStore.project; return p.rootIds.map((id) => ({ kind: p.nodes[id]!.kind, colours: p.nodes[id]!.paint?.colours.length ?? 0, triangles: p.nodes[id]!.paint?.of.length ?? 0 })); });
/** What the model holds now, mm3, from the triangles that would be saved. */
const volume = (page: Page) => page.evaluate(async () => {
  const cs = window.__charmStudio, [m] = await cs.kernel.exportMeshes(cs.docStore.project);
  let v = 0;
  for (let t = 0; t < m!.indices.length; t += 3) { const [a, b, c] = [0, 1, 2].map((k) => [...m!.positions.subarray(3 * m!.indices[t + k]!, 3 * m!.indices[t + k]! + 3)]) as [number[], number[], number[]]; v += (a[0]! * (b[1]! * c[2]! - b[2]! * c[1]!) - a[1]! * (b[0]! * c[2]! - b[2]! * c[0]!) + a[2]! * (b[0]! * c[1]! - b[1]! * c[0]!)) / 6; }
  return v;
});
/** The model of 100 mm, and a box of 20 mm that stands out of its top by half; both chosen. */
async function both(page: Page): Promise<void> {
  await page.getByTestId('open-input').setInputFiles({ name: 'two.glb', mimeType: 'model/gltf-binary', buffer: glb([0.1, 0.1, 0.1]) });
  await page.getByTestId('open-shapes').click();
  await expect.poll(async () => (await parts(page)).length).toBe(1);
  // The app puts a new part in free space by itself first; only what is moved after that stays where it was put.
  const at = () => page.evaluate(() => { const p = window.__charmStudio.docStore.project; return p.nodes[p.rootIds[1]!]!.transform.position.join(); });
  // Where it starts is read in the same go, before the app can have moved it.
  const first = await page.evaluate(() => { const cs = window.__charmStudio, id = cs.commands.addPrimitive(cs.docStore, 'box'); return cs.docStore.project.nodes[id]!.transform.position.join(); });
  await expect.poll(at).not.toBe(first);
  await page.evaluate(async () => {
    const cs = window.__charmStudio, [model, id] = cs.docStore.project.rootIds as [string, string];
    cs.commands.setParams(cs.docStore, id, { width: 20, depth: 20, height: 20 });
    // Over the middle of the model, wherever that was put.
    const [m] = await cs.kernel.exportMeshes(cs.docStore.project, [model]), mid = [0, 1].map((k) => { let lo = Infinity, hi = -Infinity; for (let i = k; i < m!.positions.length; i += 3) { lo = Math.min(lo, m!.positions[i]!); hi = Math.max(hi, m!.positions[i]!); } return (lo + hi) / 2; });
    cs.commands.setTransform(cs.docStore, id, { position: [mid[0]!, mid[1]!, 90], rotation: [0, 0, 0], mirror: [false, false, false] });
    await cs.kernel.whenIdle();
    cs.useApp.setState({ selection: [model, id] });
  });
  await expect(page.getByTestId('join-model-join')).toBeEnabled();
}

for (const theme of ['light', 'dark'] as const) test(`joins, cuts out and keeps the overlap, with colours and one step back, ${theme}`, async ({ page }) => {
  await page.emulateMedia({ colorScheme: theme });
  await both(page);
  await expect(page.getByTestId('join-model-keep')).toBeInViewport({ ratio: 1 });
  await settle(page);
  expect((await new AxeBuilder({ page }).include('.join-model').analyze()).violations).toEqual([]);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/join-${theme}.png` });
  for (const [way, mm3] of [['join', 1_004_000], ['cut', 996_000], ['keep', 4000]] as const) {
    await page.getByTestId(`join-model-${way}`).click();
    await expect.poll(async () => (await parts(page)).length, { timeout: 30_000 }).toBe(1);
    expect(Math.abs((await volume(page)) - mm3)).toBeLessThan(1);
    expect((await parts(page))[0]).toMatchObject({ kind: 'mesh' });
    // Both colours of the model and that of the box, as far as they are still there.
    if (way !== 'keep') expect((await parts(page))[0]!.colours).toBe(3);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/join-${theme}-${way}.png` });
    await page.getByTestId('undo').click();
    await expect.poll(async () => (await parts(page)).map((p) => p.kind)).toEqual(['mesh', 'primitive']);
    await page.evaluate(async () => { const cs = window.__charmStudio; await cs.kernel.whenIdle(); cs.useApp.setState({ selection: [...cs.docStore.project.rootIds] }); });
  }
});

test('says why parts that stand apart cannot be joined, and changes nothing', async ({ page }) => {
  await both(page);
  await page.evaluate(async () => { const cs = window.__charmStudio, id = cs.docStore.project.rootIds[1]!; cs.commands.setTransform(cs.docStore, id, { position: [400, 0, 0], rotation: [0, 0, 0], mirror: [false, false, false] }); await cs.kernel.whenIdle(); });
  await page.getByTestId('join-model-join').click();
  await expect(page.getByText('These parts do not touch. Move them together first.')).toBeVisible({ timeout: 30_000 });
  expect((await parts(page)).map((p) => p.kind)).toEqual(['mesh', 'primitive']);
  await expect(page.getByTestId('join-model-join')).toBeEnabled();
});

test('can be stopped, and changes nothing then', async ({ page }) => {
  await both(page);
  // The worker is held up, so that it is still at it when Stop is pressed.
  await page.evaluate(() => { const post = Worker.prototype.postMessage; Worker.prototype.postMessage = function (this: Worker, ...a: unknown[]) { if (JSON.stringify(a[0], (k, v: unknown) => (typeof v === 'string' && v.length > 99 ? '' : v))?.includes('"join"')) return; (post as (...b: unknown[]) => void).apply(this, a); } as never; });
  await page.getByTestId('join-model-join').click();
  await expect(page.getByTestId('join-model-stop')).toBeFocused();
  await settle(page);
  expect((await new AxeBuilder({ page }).include('.join-model').analyze()).violations).toEqual([]);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/join-stop.png` });
  await page.keyboard.press('Enter');
  await expect(page.getByText('Stopped. Nothing was changed.')).toBeVisible();
  expect((await parts(page)).map((p) => p.kind)).toEqual(['mesh', 'primitive']);
  await expect(page.getByTestId('join-model-join')).toBeEnabled();
});
