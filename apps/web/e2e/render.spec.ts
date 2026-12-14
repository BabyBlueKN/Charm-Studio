/** Phase 9: render modes, photorealistic progressive rendering and image export. */
import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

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
    viewport: { photoreal: { samples: number; done: boolean; settings: { samples: number } } };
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
    await page.getByTestId('render-mode').click();
    await page.getByTestId(`render-${mode}`).click();
    await page.evaluate(() => (window as unknown as W).__charmStudio.kernel.whenIdle());
  }
  await expect(page.getByTestId('photoreal-panel')).toHaveCount(0);

  await page.getByTestId('render-mode').click();
  await page.getByTestId('render-photoreal').click();
  await expect(page.getByTestId('photoreal-panel')).toBeVisible();
  await page.getByTestId('photoreal-samples').selectOption('64');
  await expect(page.getByTestId('photoreal-progress')).toContainText('Render complete', { timeout: 60_000 });
  await expect(page.getByTestId('photoreal-progress')).toContainText('64 / 64');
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

  // Moving the camera restarts the render.
  await page.evaluate(() => (window as unknown as W).__charmStudio.actions.viewFrom([-1, -1, 0.6]));
  await expect.poll(async () => (await photo(page)).done).toBe(false);
  await expect(page.getByTestId('photoreal-progress')).toContainText('Render complete', { timeout: 60_000 });

  // Dark studio background.
  await page.getByTestId('photoreal-bg').selectOption('studio-dark');
  await expect(page.getByTestId('photoreal-progress')).toContainText('Render complete', { timeout: 60_000 });
  const [d2] = await Promise.all([page.waitForEvent('download'), page.getByTestId('photoreal-save').click()]);
  const dark = await analyse(page, await readFile((await d2.path())!));
  for (const [v, want] of dark.corner.map((v, i) => [v, [0x2b, 0x2f, 0x37][i]!])) expect(Math.abs(v! - want!)).toBeLessThanOrEqual(2);

  // Back to the CAD view: panel gone, edits still work.
  await page.getByTestId('render-mode').click();
  await page.getByTestId('render-quality').click();
  await expect(page.getByTestId('photoreal-panel')).toHaveCount(0);
});
