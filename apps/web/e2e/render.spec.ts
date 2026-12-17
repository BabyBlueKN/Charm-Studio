/** Phase 9: render modes, photorealistic progressive rendering and image export. */
import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { openView } from './ribbon';

const errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
});

test.afterEach(() => {
  expect(errors, 'console errors').toEqual([]);
});

type W = {
  __charmStudio: {
    docStore: unknown;
    commands: Record<string, (...a: unknown[]) => unknown>;
    kernel: { whenIdle: () => Promise<void> };
    actions: { viewFrom: (d: number[]) => void };
    viewport: { photoreal: { on: boolean; samples: number; done: boolean; settings: { samples: number } } };
  };
};

async function scene(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const w = (window as unknown as W).__charmStudio;
    ['torus', 'sphere', 'roundedBox', 'cylinder'].forEach((k, i) => w.commands.addPrimitive!(w.docStore, k, { offset: [i * 30 - 45, 0, 0] }));
    await w.kernel.whenIdle();
    w.actions.viewFrom([1, -1.4, 0.8]);
  });
}

const photo = (page: Page) => page.evaluate(() => (window as unknown as W).__charmStudio.viewport.photoreal);

/** Decode a PNG in the page: size, a corner pixel and the number of distinct grey levels. */
async function analyse(page: Page, png: Buffer) {
  return page.evaluate(async (b64) => {
    const img = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))], { type: 'image/png' }));
    const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
    const g = c.getContext('2d')!;
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, img.width, img.height).data;
    const levels = new Set<number>();
    for (let i = 0; i < d.length; i += 4) levels.add(Math.round((d[i]! + d[i + 1]! + d[i + 2]!) / 3));
    const at = (x: number, y: number) => Array.from(d.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 3));
    return { width: img.width, height: img.height, corner: at(3, 3), levels: levels.size };
  }, png.toString('base64'));
}

test('render modes switch, and the photorealistic image refines, stops and saves', async ({ page }) => {
  test.setTimeout(120_000);
  await scene(page);
  // Performance and back to high quality: the kernel re-tessellates without errors.
  for (const mode of ['performance', 'quality']) {
    await openView(page);
    await page.getByTestId('render-mode').click();
    await page.getByTestId(`render-${mode}`).click();
    await page.evaluate(() => (window as unknown as W).__charmStudio.kernel.whenIdle());
  }
  await expect(page.getByTestId('photoreal-panel')).toHaveCount(0);

  await openView(page);
  await page.getByTestId('render-mode').click();
  await page.getByTestId('render-photoreal').click();
  await expect(page.getByTestId('photoreal-panel')).toBeVisible();
  // Nothing is made until it is asked for.
  await page.getByTestId('photoreal-samples').selectOption('64');
  await page.waitForTimeout(600);
  expect(await photo(page)).toMatchObject({ on: false, samples: 0 });
  await expect(page.getByTestId('photoreal-save')).toBeDisabled();
  await page.getByTestId('photoreal-make').click();
  await expect(page.getByTestId('photoreal-progress')).toContainText('Picture ready', { timeout: 60_000 });
  // Finished: nothing more is drawn until something changes.
  const done = await photo(page);
  expect(done).toMatchObject({ samples: 64, done: true });
  await page.waitForTimeout(500);
  expect((await photo(page)).samples).toBe(64);

  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('photoreal-save').click()]);
  expect(download.suggestedFilename()).toMatch(/\.png$/);
  const png = await readFile((await download.path())!);
  expect([...png.subarray(1, 4)].map((c) => String.fromCharCode(c)).join('')).toBe('PNG');
  const light = await analyse(page, png);
  const canvas = await page.getByTestId('viewport').locator('canvas').evaluate((c: HTMLCanvasElement) => [c.width, c.height]);
  expect([light.width, light.height]).toEqual(canvas);
  // Light studio background (#e8ebf0) in the corner, and a shaded image (many grey levels).
  for (const [v, want] of light.corner.map((v, i) => [v, [0xe8, 0xeb, 0xf0][i]!])) expect(Math.abs(v! - want!)).toBeLessThanOrEqual(2);
  expect(light.levels).toBeGreaterThan(60);

  // Moving the camera puts the picture away, and no new one starts by itself.
  await page.evaluate(() => (window as unknown as W).__charmStudio.actions.viewFrom([-1, -1, 0.6]));
  await expect.poll(async () => (await photo(page)).on).toBe(false);
  await page.waitForTimeout(600);
  expect((await photo(page)).on).toBe(false);
  await page.getByTestId('photoreal-make').click();
  await expect(page.getByTestId('photoreal-progress')).toContainText('Picture ready', { timeout: 60_000 });

  // Dark studio background.
  await page.getByTestId('photoreal-bg').selectOption('studio-dark');
  await expect.poll(async () => (await photo(page)).on).toBe(false);
  await page.getByTestId('photoreal-make').click();
  await expect(page.getByTestId('photoreal-progress')).toContainText('Picture ready', { timeout: 60_000 });
  const [d2] = await Promise.all([page.waitForEvent('download'), page.getByTestId('photoreal-save').click()]);
  const dark = await analyse(page, await readFile((await d2.path())!));
  for (const [v, want] of dark.corner.map((v, i) => [v, [0x2b, 0x2f, 0x37][i]!])) expect(Math.abs(v! - want!)).toBeLessThanOrEqual(2);

  // Back to the CAD view: panel gone, edits still work.
  await openView(page);
  await page.getByTestId('render-mode').click();
  await page.getByTestId('render-quality').click();
  await expect(page.getByTestId('photoreal-panel')).toHaveCount(0);
});

test('true colour: a surface facing up shows the colour that was chosen, also while selected', async ({ page }) => {
  const id = await page.evaluate(async () => {
    const w = (window as unknown as W).__charmStudio;
    const made = w.commands.addPrimitive!(w.docStore, 'box', {}) as string;
    await w.kernel.whenIdle();
    (w.actions as unknown as { setSelection: (ids: string[]) => void }).setSelection([made]);
    w.actions.viewFrom([0.5, -1, 1.2]);
    return made;
  });
  const worst: Record<string, number> = {};
  for (const mode of ['quality', 'performance']) {
    await openView(page);
    await page.getByTestId('render-mode').click();
    await page.getByTestId(`render-${mode}`).click();
    for (const hex of ['#FF6250', '#7DEFFF', '#3157E0', '#F2C94C', '#27AE60', '#8E44AD', '#FFFFFF', '#808080', '#202020']) {
      const at = await page.evaluate(async ([node, colour]) => {
        const w = (window as unknown as W).__charmStudio;
        w.commands.setColor!(w.docStore, [node], colour);
        await w.kernel.whenIdle();
        // A point of the top face that no handle covers: a quarter of the way from a corner.
        const vp = (w.viewport as unknown as { camera: { matrixWorldInverse: unknown }; renderer: { domElement: HTMLCanvasElement }; entries: Map<string, { mesh: { geometry: { computeBoundingBox: () => void; boundingBox: { min: { x: number; y: number }; max: { x: number; y: number; z: number; clone: () => { set: (x: number, y: number, z: number) => { applyMatrix4: (m: unknown) => { project: (c: unknown) => { x: number; y: number } } } } } } }; matrixWorld: unknown } }> });
        const mesh = vp.entries.get(node!)!.mesh;
        mesh.geometry.computeBoundingBox();
        const b = mesh.geometry.boundingBox;
        const v = b.max.clone().set(b.min.x * 0.8 + b.max.x * 0.2, b.min.y * 0.8 + b.max.y * 0.2, b.max.z).applyMatrix4(mesh.matrixWorld).project(vp.camera);
        const r = vp.renderer.domElement.getBoundingClientRect();
        return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
      }, [id, hex] as const);
      await page.waitForTimeout(150);
      const png = await page.screenshot({ clip: { x: Math.round(at.x) - 2, y: Math.round(at.y) - 2, width: 4, height: 4 } });
      const rgb = await page.evaluate(async (b64) => {
        const img = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))], { type: 'image/png' }));
        const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
        c.getContext('2d')!.drawImage(img, 0, 0);
        return Array.from(c.getContext('2d')!.getImageData(1, 1, 1, 1).data.slice(0, 3));
      }, png.toString('base64'));
      const want = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
      const off = Math.max(...want.map((c, i) => Math.abs(c - rgb[i]!)));
      if (process.env.COLOUR_LOG) console.log(mode, hex, rgb.join(','), 'off', off);
      worst[mode] = Math.max(worst[mode] ?? 0, off);
    }
  }
  expect(worst.quality).toBeLessThanOrEqual(8);
  expect(worst.performance).toBeLessThanOrEqual(8);
});
