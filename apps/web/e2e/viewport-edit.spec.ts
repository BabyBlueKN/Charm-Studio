import { expect, test, type Locator, type Page } from '@playwright/test';

interface Hook {
  docStore: { project: { nodes: Record<string, {
    transform: { position: number[] };
    settings: { backingMm: number; mirror: boolean };
    artwork: { design: { entities: { treatmentId: string }[]; treatments: { id: string; heightMm: number }[] } };
  }> } };
  commands: { addCookieSet(store: unknown, options: unknown): { stampId: string } };
  actions: { fitAll(): void };
  kernel: { whenIdle(): Promise<void> };
  viewport: { hoverObj: { name: string } | null; screenPoint(point: number[]): number[] };
}

async function setup(page: Page) {
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60000 });
  const id = await page.evaluate(async () => {
    const cs = (window as unknown as { __charmStudio: Hook }).__charmStudio;
    const box = (x: number, r: number) => ({ outer: [[x-r,-r],[x+r,-r],[x+r,r],[x-r,r]], holes: [] });
    const { stampId } = cs.commands.addCookieSet(cs.docStore, {
      name: 'Squares', mode: 'deboss', cutter: false, handle: false,
      artwork: { detail: [box(-12,5), box(12,5)], silhouette: [box(0,25)], source: null },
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

async function sliders(page: Page, view: Locator, id: string) {
  const snapshot = () => page.evaluate(key => {
    const cs = (window as unknown as { __charmStudio: Hook }).__charmStudio;
    const d = cs.docStore.project.nodes[key]!.artwork.design;
    return { design: JSON.stringify(d), heights: d.entities.map(e => d.treatments.find(t => t.id === e.treatmentId)!.heightMm) };
  }, id);
  const bar = view.getByTestId('piece-sliders');
  for (const name of [/Raised height/, /Line thickness/]) {
    const before = await snapshot();
    const slider = bar.getByRole('slider', { name });
    await expect(slider).toBeEnabled();
    await expect(slider).toHaveAttribute('step', '0.1');
    const b = (await slider.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width * 0.7, b.y + b.height / 2, { steps: 6 });
    await page.mouse.up();
    await expect.poll(async () => (await snapshot()).design !== before.design).toBe(true);
    const after = await snapshot();
    if (name.test('Raised height')) {
      expect(after.heights.filter((h,i) => h !== before.heights[i])).toHaveLength(Number(await bar.getAttribute('data-count')));
    } else expect(after.heights).toEqual(before.heights);
    await page.getByTestId('undo').click();
    await expect.poll(snapshot).toEqual(before);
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
