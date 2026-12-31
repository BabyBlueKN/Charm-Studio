import { split } from './balls';
import { expect, test, type Page } from '@playwright/test';
import { toPrint } from './places';
import { openToy } from './toy';
import { setTheme } from './theme';

test.setTimeout(240_000);
const undo = (page: Page) => page.evaluate(async () => (await import('/src/split/model.ts' as string)).useModel.getState().past.length);

async function fixture(page: Page, kind: 'wall' | 'gap' | 'stack' | 'many' | 'large') {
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
      : kind === 'stack' ? [part('lower', '#ff0000', [[0, 0, 2, 8, 8, 4]]), part('upper', '#0000ff', [[0, 0, 7.5, 8, 8, 5]])]
      : Array.from({ length: 40 }, (_, i) => part(String(i), '#ffa040', [[i % 8 * 12 - 42, 0, Math.floor(i / 8) * 12 + 5, 10, 10, 10]], kind === 'large' ? 50 : 3));
    v.setParts(items);
    v.select(null);
    v.setCameraView({ target: kind === 'large' || kind === 'many' ? [0, 0, 29] : [0, 0, 5], direction: kind === 'stack' ? [0, -0.001, 1] : [0, -1, 0], half: kind === 'large' || kind === 'many' ? 36 : 6 });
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

test('solid walls, empty hollow, quarter millimeter gap and no edit', async ({ page }) => {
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

test('what is cut away is not clicked or brushed: what is seen is', async ({ page }) => {
  await openToy(page, 4);
  await fixture(page, 'stack');
  // What the view tells of a click, a brush and a pointer at one place, first whole, then cut open.
  const at = (x: number) => page.evaluate(async (x) => {
    const v = (await import('/src/split/model.ts' as string)).viewOfModel.view, rect = v.renderer.domElement.getBoundingClientRect(), e = v.events, was = { ...e }, told: Record<string, unknown> = {};
    v.render();
    const xy = [rect.width / 2 + x * rect.height / 12, rect.height / 2], ev = (type: string) => new PointerEvent(type, { clientX: rect.left + xy[0]!, clientY: rect.top + xy[1]!, button: 0, buttons: type === 'pointerdown' ? 1 : 0, pointerId: 1, bubbles: true });
    // A synthetic pointer cannot be captured.
    const { setPointerCapture } = v.renderer.domElement;
    v.renderer.domElement.setPointerCapture = () => {};
    Object.assign(e, { onPart: (id: string | null) => { told.part = id; }, onSpot: (id: string, from: number[]) => { told.spot = [id, from[2]]; }, onBrush: (id: string, _: unknown, ways: unknown[], cut?: number[]) => { told.brush = [id, ways.length > 0, cut?.map((q) => Math.round(q * 100) / 100 + 0)]; } });
    try {
      const press = () => { v.renderer.domElement.dispatchEvent(ev('pointerdown')); v.renderer.domElement.dispatchEvent(ev('pointerup')); };
      press();
      v.setChoosing(true); press(); v.setChoosing(false);
      v.setBrush(1); press(); v.endBrush(); v.setBrush(null);
    } finally { Object.assign(e, was); v.renderer.domElement.setPointerCapture = setPointerCapture; }
    return told;
  }, x);
  expect(await at(0)).toMatchObject({ part: 'upper', spot: ['upper', expect.any(Number)], brush: ['upper', true, undefined] });
  await open(page, true);
  // Between the two parts: the lower one ends at 4 mm, the upper one begins at 5.
  await page.locator('.inside-panel input').fill('4500');
  await expect(page.locator('.inside-panel output')).toHaveText('4.50 mm');
  const seen = await at(0);
  expect(seen).toMatchObject({ part: 'lower', spot: ['lower', expect.any(Number)], brush: ['lower', true, [0, 0, -1, 4.5]] });
  expect((seen.spot as [string, number])[1]).toBeCloseTo(4.5, 2);
  // Through the lower part itself: a click on the cut chooses it, but there is no skin there to take or to brush.
  await page.locator('.inside-panel input').fill('2000');
  await expect(page.locator('.inside-panel output')).toHaveText('2.00 mm');
  expect(await at(0)).toEqual({ part: 'lower' });
  await expect(page.getByText('Look inside', { exact: true })).toBeVisible();
});

test('the size in inches, no minus before nothing, and Above the way the Top button shows it', async ({ page }) => {
  await openToy(page, 4);
  await fixture(page, 'wall');
  await open(page);
  await page.evaluate(async () => (await import('/src/state/workspace.ts' as string)).useWorkspace.setState({ units: 'in' }));
  await expect(page.locator('.inside-panel output')).toHaveText('0.000 in');
  await page.evaluate(async () => (await import('/src/state/workspace.ts' as string)).useWorkspace.setState({ units: 'mm' }));
  await page.locator('.inside-panel input').fill('5004');
  await expect(page.locator('.inside-panel output')).toHaveText(/^0\.00 mm$/);
  await page.locator('.inside-panel input').fill('4996');
  await expect(page.locator('.inside-panel output')).toHaveText(/^0\.00 mm$/);
  await page.locator('.inside-panel').getByText('Above', { exact: true }).click();
  // Right on the screen is right on the model, as from the front.
  const right = () => page.evaluate(async () => { const v = (await import('/src/split/model.ts' as string)).viewOfModel.view; v.camera.updateMatrixWorld(); return Math.round(v.camera.matrixWorld.elements[0] * 100) / 100; });
  expect(await right()).toBe(1);
});

test('forty parts at once', async ({ page }) => {
  // 4,320 triangles: GitHub has no graphics card. 1.2 million are measured by hand, see docs/changes.
  await openToy(page, 4);
  expect(await fixture(page, 'many')).toBe(4_320);
  await open(page);
  const seen = await pixels(page);
  expect(seen.some((q) => q[0]! > 150 && q[2]! < 80)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.locator('.inside-panel')).toHaveCount(0);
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
  // A click on the cut chooses the box; to put something there it is no surface.
  const picked = () => page.evaluate(async () => {
    const vp = (await import('/src/state/app.ts' as string)).viewportRef.current, r = vp.renderer.domElement.getBoundingClientRect(), at = { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    const hit = vp.pick(at);
    return { z: hit && Math.round(hit.point[2] * 100) / 100, inner: hit?.inner, surface: vp.pick(at, false)?.point[2] ?? null, all: vp.pickAll(at).map((h: { point: number[] }) => Math.round(h.point[2]!) + 0) };
  });
  expect(await picked()).toEqual({ z: 10, inner: true, surface: null, all: [0] });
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
