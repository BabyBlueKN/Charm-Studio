import { expect, test, type Locator, type Page } from '@playwright/test';

interface Contour { segments: { start: number[] }[] }
interface Hook {
  docStore: { project: { nodes: Record<string, {
    transform: { position: number[] };
    settings: { backingMm: number; mirror: boolean };
    artwork: { design: { entities: { treatmentId: string; outer: Contour; holes: Contour[] }[]; treatments: { id: string; heightMm: number }[] } };
  }> } };
  commands: { addCookieSet(store: unknown, options: unknown): { stampId: string } };
  actions: { fitAll(): void };
  kernel: { whenIdle(): Promise<void> };
  useApp: { getState(): { resultsProject: unknown; results: Map<string, { error?: string; volume?: number | null }> } };
  viewport: { scene: { getObjectByName(n: string): unknown }; hoverObj: { name: string } | null; screenPoint(point: number[]): number[] };
}

async function setup(page: Page) {
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60000 });
  const id = await page.evaluate(async () => {
    const cs = (window as unknown as { __charmStudio: Hook }).__charmStudio;
    const box = (x: number, r: number) => ({ outer: [[x-r,-r],[x+r,-r],[x+r,r],[x-r,r]], holes: [] });
    // Two lines 1 mm thick with a wavy upper edge, and a filled dot.
    const wavy = (x: number) => ({ outer: [[x-6,-0.5],[x+6,-0.5],...Array.from({ length: 61 }, (_, i) => [x+6-i/5, 0.5+0.07*Math.sin(i*1.1)])], holes: [] });
    const dot = { outer: Array.from({ length: 48 }, (_, i) => [3*Math.cos(i*Math.PI/24), 14+3*Math.sin(i*Math.PI/24)]), holes: [] };
    const { stampId } = cs.commands.addCookieSet(cs.docStore, {
      name: 'Squares', mode: 'deboss', cutter: false, handle: false,
      artwork: { detail: [wavy(-12), wavy(12), dot], silhouette: [box(0,25)], source: null },
    });
    await cs.kernel.whenIdle();
    cs.actions.fitAll();
    return stampId;
  });
  await page.getByTestId('view-split').click();
  await page.getByTestId('artwork-make-pieces').click();
  await expect(page.getByTestId('artwork-piece-0')).toBeVisible();
  return id;
}

type Shot = { design: string; shapes: string; heights: number[] };
const shot = (page: Page, id: string): Promise<Shot> => page.evaluate(key => {
  const cs = (window as unknown as { __charmStudio: Hook }).__charmStudio;
  const d = cs.docStore.project.nodes[key]!.artwork.design;
  return {
    design: JSON.stringify(d),
    // Only the points: their names are new each time.
    shapes: JSON.stringify(d.entities.map(e => [e.outer, ...e.holes].map(c => c.segments.map(q => q.start)))),
    heights: d.entities.map(e => d.treatments.find(t => t.id === e.treatmentId)!.heightMm),
  };
}, id);

/** The volume of the finished stamp (mm³), once it is built from the design as it is now. */
async function built(page: Page, id: string): Promise<number> {
  const read = () => page.evaluate((key) => {
    const cs = (window as unknown as { __charmStudio: Hook }).__charmStudio, a = cs.useApp.getState(), r = a.results.get(key);
    return a.resultsProject === cs.docStore.project && r && !r.error ? r.volume ?? null : null;
  }, id);
  let v: number | null = null;
  await expect.poll(async () => (v = await read()), { timeout: 30_000 }).not.toBeNull();
  return v!;
}

/** Drag a slider to a place between its ends (0 to 1), looking at the drawing on the way. */
async function drag(page: Page, slider: Locator, to: number, onTheWay?: () => Promise<void>) {
  const b = (await slider.boundingBox())!;
  const now = await slider.evaluate((e: HTMLInputElement) => (e.valueAsNumber - +e.min) / (+e.max - +e.min));
  const x = (share: number) => b.x + 8 + (b.width - 16) * share;
  await page.mouse.move(x(now), b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(x(to), b.y + b.height / 2, { steps: 6 });
  await onTheWay?.();
  await page.mouse.up();
}

/** Each slider: the change shows while it moves, stays where it is put, is one undo step, and undo gives the old lines. */
async function sliders(page: Page, view: Locator, id: string) {
  const bar = view.getByTestId('piece-sliders');
  await expect(bar).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  for (const name of [/Raised height/, /Line thickness/, /Smooth lines/]) {
    const before = await shot(page, id), solid = await built(page, id), slider = bar.getByRole('slider', { name }), was = await slider.inputValue();
    await expect(slider).toBeEnabled();
    const height = name.test('Raised height');
    await drag(page, slider, 0.7, async () => {
      if (height) return;
      await expect.poll(() => page.evaluate(() => !!document.querySelector('[data-testid="line-ghost"]') || !!(window as unknown as { __charmStudio: Hook }).__charmStudio.viewport.scene.getObjectByName('line-ghost'))).toBe(true);
      expect((await shot(page, id)).design).toBe(before.design);
    });
    const put = await slider.inputValue();
    expect(put).not.toBe(was);
    await expect.poll(async () => (await shot(page, id)).design !== before.design).toBe(true);
    const after = await shot(page, id);
    if (height) expect(after.heights.filter((h,i) => h !== before.heights[i])).toHaveLength(Number(await bar.getAttribute('data-count')));
    else expect(after.heights).toEqual(before.heights);
    await expect(slider).toHaveValue(put);
    // The finished stamp follows, not only the outline drawn while dragging.
    expect(Math.abs((await built(page, id)) - solid)).toBeGreaterThan(0.01);
    await page.getByTestId('undo').click();
    await expect.poll(async () => (await shot(page, id)).design).toBe(before.design);
    await expect(slider).toHaveValue(was);
    expect(await built(page, id)).toBeCloseTo(solid, 3);
  }
}

test('2D captures pinch, highlights Select and Cut, and commits once per drag', async ({ page }) => {
  const id = await setup(page);
  const canvas = page.getByTestId('artwork-canvas');
  const scale = async () => Number((await canvas.getAttribute('data-view'))!.split(' ')[2]);
  const before = await scale();
  expect(await canvas.evaluate(el => {
    const r = el.getBoundingClientRect();
    return !el.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, ctrlKey: true, deltaY: -60, clientX: r.x+r.width/2, clientY: r.y+r.height/2 }));
  })).toBe(true);
  await expect.poll(scale).toBeGreaterThan(before);
  const piece = page.getByTestId('artwork-piece-0');
  for (const tool of ['cut','select']) {
    await page.getByTestId('artwork-tool-' + tool).click();
    const fill = () => piece.evaluate(el => getComputedStyle(el).fill);
    const plain = await fill();
    await piece.hover();
    await expect.poll(fill).not.toBe(plain);
  }
  await piece.click();
  await sliders(page, page.getByTestId('artwork-view'), id);
});

test('3D highlights and edits two pieces together, one undo per drag', async ({ page }) => {
  const id = await setup(page);
  await page.getByTestId('view-3d').click();
  const view = page.getByTestId('viewport');
  const click = async (x: number) => {
    const b = (await view.boundingBox())!;
    const xy = await page.evaluate(async ({ id, x }) => {
      const cs = (window as unknown as { __charmStudio: Hook }).__charmStudio;
      await cs.kernel.whenIdle();
      const n = cs.docStore.project.nodes[id]!;
      const p = n.transform.position;
      return cs.viewport.screenPoint([p[0]! + (n.settings.mirror ? -x : x), p[1]!, p[2]! + n.settings.backingMm + 3]);
    }, { id, x });
    await page.mouse.move(b.x + xy[0]!, b.y + xy[1]!);
    await expect.poll(() => page.evaluate(() =>
      (window as unknown as { __charmStudio: Hook }).__charmStudio.viewport.hoverObj?.name)).toBe('piece-hover');
    await page.mouse.down();
    await page.mouse.up();
  };
  await click(-12);
  await page.keyboard.down('Shift');
  await click(12);
  await page.keyboard.up('Shift');
  await expect(view.getByTestId('piece-sliders')).toHaveAttribute('data-count', '2');
  await sliders(page, view, id);
});

test('back to the old thickness gives the old lines, the arrow keys count as one change, and a dot can be hollow', async ({ page }) => {
  const id = await setup(page);
  const view = page.getByTestId('artwork-view'), bar = view.getByTestId('piece-sliders');
  await page.getByTestId('artwork-piece-0').click();
  await expect(bar).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  const start = await shot(page, id), thick = bar.getByRole('slider', { name: /Line thickness/ }), smooth = bar.getByRole('slider', { name: /Smooth lines/ });
  await expect(thick).toHaveValue('1');
  await expect(thick).toHaveAttribute('aria-valuetext', /^(about )?1 mm$/);
  // Three presses one after the other are one step to undo.
  await thick.focus();
  for (let k = 0; k < 3; k++) await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await shot(page, id)).design !== start.design).toBe(true);
  await expect(thick).toHaveValue('1.3');
  await expect(thick).toBeFocused();
  const thicker = await shot(page, id);
  await smooth.focus();
  await page.keyboard.press('End');
  await expect.poll(async () => (await shot(page, id)).design !== thicker.design).toBe(true);
  await smooth.focus();
  await page.keyboard.press('Home');
  await expect.poll(async () => (await shot(page, id)).shapes).toBe(thicker.shapes);
  await thick.focus();
  for (let k = 0; k < 3; k++) await page.keyboard.press('ArrowLeft');
  await expect.poll(async () => (await shot(page, id)).shapes).toBe(start.shapes);
  for (let k = 0; k < 4; k++) await page.getByTestId('undo').click();
  await expect.poll(async () => (await shot(page, id)).design).toBe(start.design);

  // A line is too thin to be hollow; a dot is not a line until it is.
  await expect(bar.getByTestId('box-inside-hollow')).toBeDisabled();
  await expect(bar).toContainText('Too small to be hollow');
  await page.getByTestId('artwork-piece-2').click();
  await expect(bar.getByTestId('box-inside-hollow')).toBeEnabled({ timeout: 30_000 });
  await expect(thick).toBeDisabled();
  const holes = async () => (JSON.parse((await shot(page, id)).shapes) as unknown[][])[2]!.length - 1;
  const full = await built(page, id);
  await bar.getByTestId('box-inside-hollow').click();
  await expect.poll(holes).toBe(1);
  // Raised lines on the stamp: a hollow dot has less in it.
  expect(await built(page, id)).toBeLessThan(full - 5);
  await expect(bar.getByTestId('box-inside-hollow')).toHaveAttribute('aria-pressed', 'true');
  await expect(thick).toBeEnabled();
  const ring = (await shot(page, id)).design;
  await drag(page, thick, 0.5);
  await expect.poll(async () => (await shot(page, id)).design !== ring).toBe(true);
  expect(await holes()).toBe(1);
  await bar.getByTestId('box-inside-filled').click();
  await expect.poll(async () => (await shot(page, id)).shapes).toBe(start.shapes);
});
