/** Print order of painted parts in the 3D Editor (CX-52b): all together, one on each plate, or one after another with a purge piece. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { loadEngine } from '@charm-studio/mesh';
import { exportAs, toEdit } from './places';
import { openCard } from './open';

type W = { __charmStudio: { docStore: { project: { rootIds: string[]; nodes: Record<string, { name: string }> } }; commands: Record<string, (...a: unknown[]) => unknown>; kernel: { whenIdle: () => Promise<boolean> } } };
/** A figure with two legs and two arms held up, in three colours, as a GLB file. */
async function figure(): Promise<Buffer> {
  const { Manifold: M } = await loadEngine(), ball = (r: number, z: number) => M.sphere(r, 40).translate([0, 0, z]);
  const g = M.cylinder(16, 5, 5, 32).translate([-9, 0, 0]).add(M.cylinder(16, 5, 5, 32).translate([9, 0, 0])).add(ball(15, 26)).add(ball(11, 46))
    .add(M.cylinder(22, 3, 3, 24).rotate([0, 35, 0]).translate([12, 0, 28])).add(M.cylinder(22, 3, 3, 24).rotate([0, -35, 0]).translate([-12, 0, 28])).refineToLength(2).getMesh();
  const p = g.vertProperties, t = g.triVerts, of: number[][] = [[], [], []];
  for (let q = 0; q < t.length; q += 3) {
    const v = [0, 1, 2].map((k) => 3 * t[q + k]!), mid = (a: number) => v.reduce((n, i) => n + p[i + a]!, 0) / 3;
    // Up is y in a GLB file, and its unit is the metre.
    of[mid(2) < 6 ? 1 : mid(1) < -4 && Math.abs(mid(0)) < 9 ? 2 : Math.abs(mid(0)) > 20 ? 1 : 0]!.push(...v.flatMap((i) => [p[i]! / 1000, p[i + 2]! / 1000, -p[i + 1]! / 1000]));
  }
  const data = Buffer.from(new Float32Array(of.flat()).buffer);
  let at = 0;
  const json = Buffer.from(JSON.stringify({
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: 'Figure' }], buffers: [{ byteLength: data.length }], bufferViews: [{ buffer: 0, byteLength: data.length }],
    accessors: of.map((l) => { const byteOffset = at; at += l.length * 4; return { bufferView: 0, byteOffset, componentType: 5126, count: l.length / 3, type: 'VEC3' }; }),
    materials: [[1, 1, 1, 1], [0, 0, 0, 1], [1, 0, 0, 1]].map((baseColorFactor) => ({ pbrMetallicRoughness: { baseColorFactor } })),
    meshes: [{ primitives: of.map((_, i) => ({ attributes: { POSITION: i }, material: i })) }],
  }));
  const text = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, ' ')]), words = (...n: number[]) => Buffer.from(new Uint32Array(n).buffer);
  return Buffer.concat([words(0x46546c67, 2, 28 + text.length + data.length, text.length, 0x4e4f534a), text, words(data.length, 0x004e4942), data]);
}
const out = fileURLToPath(new URL('../../../tools/bambu/out/', import.meta.url));
/** Saves, keeps the file for slicing (tools/bambu/purge-check.ts), and tells what it holds. */
async function save(page: Page, name: string) {
  await expect(page.getByTestId('export-3mf')).toBeEnabled({ timeout: 60_000 });
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-3mf').click()]), bytes = readFileSync((await d.path())!);
  mkdirSync(out, { recursive: true });
  writeFileSync(`${out}${name}.3mf`, bytes);
  const cfg = strFromU8(unzipSync(new Uint8Array(bytes))['Metadata/model_settings.config']!), plates = [...cfg.matchAll(/<plate>[\s\S]*?<\/plate>/g)].map((m) => m[0]);
  return { orders: plates.map((p) => /key="print_sequence" value="([^"]+)"/.exec(p)?.[1]), objects: plates.map((p) => p.split('<model_instance>').length - 1), pieces: [...cfg.matchAll(/<object id[\s\S]*?<\/object>/g)].filter((m) => m[0].includes('"Purge piece"')).length };
}

test('painted parts are saved together, on a plate each, or one after another with a purge piece', async ({ page }, info) => {
  test.setTimeout(240_000);
  await page.addInitScript(() => localStorage.setItem('charm-studio:my-filaments', JSON.stringify(['Black', 'Jade White', 'Red'].map((colour) => ({ productId: 'GFA00', colour, rolls: 1 })))));
  await page.goto('/');
  await page.getByTestId('open-input').setInputFiles({ name: 'figure.glb', mimeType: 'model/gltf-binary', buffer: await figure() });
  await page.getByTestId('open-shapes').click();
  await openCard(page, 'Colours in this file');
  await expect(page.getByTestId('mesh-colour')).toHaveCount(3);
  const openSave = async () => { await page.getByTestId('export-menu').click(); await page.getByTestId('export-bambu').click(); await expect(page.getByTestId('export-dialog')).toBeVisible(); };
  // One part alone has no order.
  await openSave();
  await expect(page.getByTestId('editor-order')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.evaluate(async () => {
    const { docStore, commands, kernel } = (window as unknown as W).__charmStudio, first = docStore.project.rootIds[0]!;
    commands.duplicate!(docStore, [first]);
    commands.addPrimitive!(docStore, 'box');
    await kernel.whenIdle();
  });
  // The choice is with the plates, and again where the file is saved.
  await exportAs(page, 'open-printing');
  await page.getByTestId('printing-tab-plates').click();
  await page.getByTestId('plate-arrange').click();
  await expect(page.getByTestId('placement-ok')).toBeVisible();
  await expect(page.getByTestId('editor-order')).toHaveValue('layers');
  await page.getByTestId('editor-order').selectOption({ label: 'One part after another' });
  await expect(page.getByTestId('editor-order-hint')).toContainText('makes no prime tower');
  await info.attach('plates', { body: await page.screenshot({ path: info.outputPath('plates.png') }), contentType: 'image/png' });
  await page.keyboard.press('Escape');
  await openSave();
  await expect(page.getByTestId('editor-purge')).toHaveValue('normal');
  expect(await save(page, 'editor-turns')).toEqual({ orders: expect.arrayContaining(['by object', 'by layer']), objects: [2, 1], pieces: 2 });
  await expect(page.getByTestId('editor-order-said')).toContainText(/Saved on 2 plates\. One plate prints its parts one after another, with 2 purge pieces of about \d+ g in all to throw away/);
  await page.screenshot({ path: info.outputPath('save.png') });
  await page.getByTestId('editor-purge').selectOption('small');
  await expect(page.getByTestId('editor-order-said')).toHaveText('');
  expect((await save(page, 'editor-turns-small')).pieces).toBe(2);
  await page.getByTestId('editor-order').selectOption({ label: 'One part on each plate' });
  expect(await save(page, 'editor-plates')).toEqual({ orders: [undefined, undefined, undefined], objects: [1, 1, 1], pieces: 0 });
  // The Print page has the same choice, and says what each takes.
  await page.getByTestId('to-print').last().click();
  await expect(page.getByTestId('print-order-choice')).toHaveAttribute('data-known', 'true', { timeout: 90_000 });
  await expect(page.getByTestId('print-order-plates')).toHaveAttribute('aria-checked', 'true');
  for (const o of ['layers', 'normal', 'plates']) await expect(page.getByTestId(`print-order-${o}`)).toHaveAttribute('aria-label', /: \d+ changes of filament, about .+, about \d+ g$/);
  await page.getByTestId('print-order-normal').click();
  await expect(page.getByTestId('purge-card')).toBeVisible({ timeout: 60_000 });
  await page.getByTestId('purge-off').click();
  await expect(page.getByTestId('print-purge-none')).toBeVisible();
  await expect(page.getByTestId('purge-card')).toHaveCount(0);
  await toEdit(page);
  await openSave();
  await expect(page.getByTestId('editor-purge')).toHaveValue('bare');
  await page.getByTestId('editor-order').selectOption({ label: 'All parts together' });
  expect(await save(page, 'editor-layers')).toEqual({ orders: [undefined], objects: [3], pieces: 0 });
  await page.getByTestId('editor-order').selectOption({ label: 'One part after another' });
  // The choice is kept in this browser, and a cookie set never has it.
  await page.reload();
  expect(await page.evaluate(() => localStorage.getItem('charm-studio:editor-order'))).toBe('normal');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
  await page.evaluate(async () => {
    const { docStore, commands, kernel } = (window as unknown as W).__charmStudio;
    commands.addCookieSet!(docStore, { name: 'Bar', artwork: { detail: [{ outer: [[-8, -2], [8, -2], [8, 2], [-8, 2]], holes: [] }], silhouette: [{ outer: [[-20, -15], [20, -15], [20, 15], [-20, 15]], holes: [] }], source: null } });
    await kernel.whenIdle();
  });
  await openSave();
  await expect(page.getByTestId('export-quality')).toBeVisible();
  await expect(page.getByTestId('editor-order')).toHaveCount(0);
});
