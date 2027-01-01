/**
 * Records the clip of every tool in the real app, on a figure of our own, light and dark, into src/clips/files.
 *
 *     npm run clips                    all of them
 *     CLIPS=click,draw npm run clips   only these
 *     THEMES=dark npm run clips        only in dark
 *     SHEETS=<folder> npm run clips    with a row of pictures of each, taken from the finished file, to look them over
 *
 * Run it again when the screen has changed. A clip is found by the name of its tool (src/clips/catalogue.ts).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { toSplit } from '../e2e/places';
import { setTheme } from '../e2e/theme';
import { bear, type Fault } from './figure';
import { Film, SIZE } from './film';
import { SCENES } from './scenes';

const files = join(dirname(fileURLToPath(import.meta.url)), '../src/clips/files'), only = process.env.CLIPS?.split(','), themes = (process.env.THEMES?.split(',') ?? ['light', 'dark']) as ('light' | 'dark')[];
// Small, so that the figure is large in the picture.
test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1140, height: 500 }, deviceScaleFactor: 2 });

/** What lies over the model in the app and not in a clip. */
const BARE = '.model-foot, .viewport-hint, .view-cube-corner, .chat-area, .tool-rail-3d, .model-note, .quick-note, .toasts, .clip-pop { visibility: hidden !important; } *, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; }';

async function open(page: Page, theme: 'light' | 'dark', fault: Fault | undefined): Promise<void> {
  await page.clock.install();
  await page.goto('/');
  await setTheme(page, theme);
  await toSplit(page);
  await page.getByTestId('model-input').setInputFiles({ name: 'Bear.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(await bear({ fault })) });
  await expect(page.getByTestId('model-height')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
  await page.getByTestId('tile-split').click();
  await expect(page.getByTestId('tool-click')).toBeEnabled({ timeout: 60_000 });
  // It is looked over once, so that a click answers at once.
  await page.getByTestId('tool-click').hover();
  await page.waitForTimeout(4000);
  await page.addStyleTag({ content: BARE });
  // The small pictures from six sides are drawn on the same canvas. In the app that is put right before anybody sees it; a picture taken in between would show it.
  await page.evaluate(async () => {
    const at = '/src/split/model.ts', { viewOfModel } = (await import(at)) as { viewOfModel: { view: object } };
    (Object.getPrototypeOf(viewOfModel.view) as { look: () => string }).look = () => 'data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=';
  });
}

for (const [name, scene] of Object.entries(SCENES)) for (const theme of themes) {
  if (only && !only.includes(name)) continue;
  test(`${name}, ${theme}`, async ({ page }) => {
    await open(page, theme, scene.fault);
    await scene.before?.(page);
    // The middle of the view, as high as it is, in the shape of a clip: the figure is as large in it whatever stands beside the view.
    const view = (await page.locator('[data-testid="parts-view"], [data-testid="viewport"]').filter({ visible: true }).first().boundingBox())!, whole = (view.height * SIZE[0]) / SIZE[1], near = scene.near ?? 1, [mx, my] = scene.middle ?? [0.5, 0.5];
    expect(view.width, 'the view is wide enough for a clip').toBeGreaterThanOrEqual(whole);
    const film = await Film.start(page, { x: view.x + view.width / 2 + (mx - near / 2 - 0.5) * whole, y: view.y + (my - near / 2) * view.height, width: near * whole, height: near * view.height });
    await scene.film(film, page);
    const { clip, still, seconds } = await film.develop();
    mkdirSync(files, { recursive: true });
    writeFileSync(join(files, `${name}-${theme}.mp4`), clip);
    writeFileSync(join(files, `${name}-${theme}.webp`), still);
    console.log(`${name}-${theme}: ${seconds.toFixed(1)} s, ${Math.round(clip.length / 1024)} KB, still ${Math.round(still.length / 1024)} KB`);
    if (process.env.SHEETS) await sheet(page, `${name}-${theme}`, clip, process.env.SHEETS);
  });
}

/** Twelve pictures out of the finished file, played by a browser as the app plays it. */
async function sheet(page: Page, name: string, clip: Uint8Array, folder: string): Promise<void> {
  const own = await page.context().newPage();
  await own.route('**/clip-sheet', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await own.goto('/clip-sheet');
  const made = await own.evaluate(async ({ clip, name }) => {
    const v = document.createElement('video'), c = document.createElement('canvas'), g = c.getContext('2d')!, n = 12;
    v.muted = true;
    v.src = `data:video/mp4;base64,${clip}`;
    await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error(v.error?.message)); });
    const [w, h] = [v.videoWidth, v.videoHeight];
    c.width = 4 * w; c.height = 3 * h;
    g.font = '600 18px sans-serif';
    for (let i = 0; i < n; i++) {
      const at = Math.min(v.duration - 0.03, (i * v.duration) / (n - 1)), [x, y] = [(i % 4) * w, Math.floor(i / 4) * h];
      await new Promise((ok) => { v.onseeked = ok; v.currentTime = at + 0.001; });
      g.drawImage(v, x, y);
      g.strokeRect(x, y, w, h);
      g.fillStyle = '#d02050';
      g.fillText(`${name}  ${at.toFixed(1)} s`, x + 10, y + 24);
    }
    return c.toDataURL('image/png').split(',')[1]!;
  }, { clip: Buffer.from(clip).toString('base64'), name });
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, `${name}.png`), Buffer.from(made, 'base64'));
  await own.close();
}
