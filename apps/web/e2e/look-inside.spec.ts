import { split } from './balls';
import { expect, test, type Page } from '@playwright/test';
import { toPrint } from './places';
import { openToy } from './toy';
import { setTheme } from './theme';

test.setTimeout(240_000);
const undo = (page: Page) => page.evaluate(async () => (await import('/src/split/model.ts' as string)).useModel.getState().past.length);

async function fixture(page: Page, kind: 'wall' | 'gap' | 'large') {
  return page.evaluate(async (kind) => {
    const { viewOfModel } = await import('/src/split/model.ts' as string);
    const v = viewOfModel.view;
    // Each face is a grid of n by n squares, with two triangles per square.
    const part = (id: string, tint: string, boxes: number[][], n = 1) => {
      const p: number[] = [], normals: number[] = [], f: number[] = [];
      for (const box of boxes) for (let k = 0; k < 3; k++) for (const sign of [-1, 1]) {
        const start = p.length / 3;
        for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
          for (let a = 0; a < 3; a++) {
            const q = a === k ? sign : a === (k + 1) % 3 ? sign * (2 * i / n - 1) : 2 * j / n - 1;
            p.push(box[a]! + q * box[a + 3]! / 2);
            normals.push(a === k ? sign : 0);
          }
          const u = start + i * (n + 1) + j, w = u + n + 1;
          if (i < n && j < n) f.push(u, w, w + 1, u, w + 1, u + 1);
        }
      }
      return { id, tint, way: [0, 0, 0], visible: true, shape: { positions: new Float32Array(p), normals: new Float32Array(normals), indices: new Uint32Array(f), cut: { positions: new Float32Array(), indices: new Uint32Array() } } };
    };
    const items = kind === 'wall' ? [part('wall', '#ff0000', [[-4, 0, 5, 2, 4, 10], [4, 0, 5, 2, 4, 10], [0, 0, 1, 6, 4, 2], [0, 0, 9, 6, 4, 2]])]
      : kind === 'gap' ? [part('red', '#ff0000', [[-2.125, 0, 5, 4, 4, 10]]), part('blue', '#0000ff', [[2.125, 0, 5, 4, 4, 10]])]
      : Array.from({ length: 40 }, (_, i) => part(String(i), '#ffa040', [[i % 8 * 12 - 42, 0, Math.floor(i / 8) * 12 + 5, 10, 10, 10]], 50));
    v.setParts(items);
    v.select(null);
    v.setCameraView({ target: kind === 'large' ? [0, 0, 29] : [0, 0, 5], direction: [0, -1, 0], half: kind === 'large' ? 36 : 6 });
    return items.reduce((n, p) => n + p.shape.indices.length / 3, 0);
  }, kind);
}

// Read the main framebuffer while it is still valid, before the browser composites it.
const pixels = (page: Page) => page.evaluate(async () => {
  const v = (await import('/src/split/model.ts' as string)).viewOfModel.view;
  v.render();
  const gl: WebGL2RenderingContext = v.renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
  return [-4, -1, 0, 1, 4, 6].map((x) => {
    const pixel = new Uint8Array(4);
    gl.readPixels(Math.floor(w / 2 + x * h / 12), Math.floor(h / 2), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    return [...pixel.slice(0, 3)];
  });
});
async function open(page: Page, above = false) {
  await page.getByTestId('rb-fold-view').click();
  await page.getByTestId('look-inside').click();
  const panel = page.locator('.inside-panel');
  if (above) await panel.getByText('Above', { exact: true }).click();
  await expect(panel.locator('output')).toHaveText(above ? /mm/ : '0.00 mm');
  expect(await panel.locator('.segmented button').evaluateAll((buttons) => buttons.every((b) => b.scrollWidth <= b.clientWidth))).toBe(true);
}

test('solid walls, empty hollow, quarter millimetre gap and no edit', async ({ page }) => {
  await openToy(page, 4);
  const before = await undo(page);
  await fixture(page, 'wall');
  await open(page);
  const [wall, , centre, , opposite, outside] = await pixels(page);
  expect(wall![0]).toBeCloseTo(215, -1);
  expect(wall!.slice(1)).toEqual([0, 0]);
  expect(opposite).toEqual(wall);
  expect(centre).toEqual(outside);
  expect(centre).not.toEqual(wall);
  await page.locator('.inside-panel input').fill('7500');
  await expect(page.locator('.inside-panel output')).toHaveText('1.00 mm');
  await page.getByRole('button', { name: 'Turn round', exact: true }).click();
  expect((await pixels(page))[0]).toEqual(wall);
  await page.keyboard.press('Escape');
  await expect(page.locator('.inside-panel')).toHaveCount(0);
  await setTheme(page, 'dark');
  await fixture(page, 'gap');
  await open(page);
  const [, red, gap, blue, , background] = await pixels(page);
  expect(red).toEqual(wall);
  expect(blue).toEqual([0, 0, wall![0]]);
  expect(gap).toEqual(background);
  expect(gap).not.toEqual(red);
  await page.keyboard.press('Escape');
  expect(await undo(page)).toBe(before);
});

test('40 parts, 1.2 million triangles', async ({ page }) => {
  await openToy(page, 4);
  expect(await fixture(page, 'large')).toBe(1_200_000);
  const measure = () => page.evaluate(async () => {
    const v = (await import('/src/split/model.ts' as string)).viewOfModel.view;
    const times = [];
    let then = performance.now();
    for (let i = 0; i < 70; i++) {
      v.orbitBy(i % 2 ? 1 : -1, 0);
      const now = await new Promise<number>((resolve) => requestAnimationFrame(resolve));
      if (i >= 10) times.push(now - then);
      then = now;
    }
    times.sort((a, b) => a - b);
    const gl = v.renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
    return { median: times[30], p95: times[56], mean: times.reduce((a, b) => a + b) / times.length, size: [gl.drawingBufferWidth, gl.drawingBufferHeight], gpu: info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL) };
  });
  console.log('Off', await measure());
  await open(page);
  console.log('On', await measure());
});

test('painted split model keeps all six pictures', async ({ page }) => {
  await page.goto('/');
  await split(page);
  const before = await undo(page);
  const small = () => page.evaluate(async () => {
    const v = (await import('/src/split/model.ts' as string)).viewOfModel.view;
    return [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map((way) => v.look({ way, apart: 0 }, 64));
  });
  const six = await small();
  await open(page, true);
  expect(await small()).toEqual(six);
  await page.keyboard.press('Escape');
  expect(await undo(page)).toBe(before);
});

test('Edit and Print keep the plate picture', async ({ page }) => {
  await page.goto('/');
  if (!await page.getByTestId('add-panel').isVisible()) await page.getByTestId('add-panel-open').click();
  await page.getByTestId('add-box').press('Enter');
  await expect(page.getByTestId('measured-size')).toContainText('20');
  await open(page, true);
  const panel = page.locator('.inside-panel');
  await expect(panel.locator('output')).toHaveText('10.00 mm');
  await page.keyboard.press('Escape');
  await toPrint(page);
  await expect(page.getByTestId('print-stage-note')).toBeHidden({ timeout: 90_000 });
  const picture = () => page.locator('.plate-picture').first().evaluate((canvas: HTMLCanvasElement) => canvas.width === 112 ? canvas.toDataURL() : '');
  await expect.poll(picture).toMatch(/^data:image/);
  const plate = await picture();
  await open(page, true);
  await panel.getByText('Side', { exact: true }).click();
  await panel.locator('input').fill('3500');
  expect(await picture()).toBe(plate);
  await panel.getByTitle('Close').click();
  await expect(panel).toHaveCount(0);
});
