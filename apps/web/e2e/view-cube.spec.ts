import { expect, test, type Page } from '@playwright/test';

/** Direction from what is looked at to the camera, and the distance. */
const view = (page: Page) => page.evaluate(() => {
  type V = { x: number; y: number; z: number };
  const vp = (window as unknown as { __charmStudio: { viewport: { camera: { position: V }; controls: { target: V } } } }).__charmStudio.viewport;
  const p = vp.camera.position, t = vp.controls.target;
  const d = [p.x - t.x, p.y - t.y, p.z - t.z], n = Math.hypot(...d);
  return { dir: d.map((x) => Math.round((x / n) * 100) / 100 + 0), dist: n };
});

test('view cube: sides, edges, dragging and home turn the view; the design and the selection stay', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
  await page.getByTestId('add-panel-open').click();
  await page.getByTestId('add-box').press('Enter');
  await expect(page.getByTestId('view-cube')).toBeVisible();
  const start = await view(page);

  // The middle of the side that faces the viewer most.
  await page.getByTestId('cube-front').click();
  await expect.poll(async () => (await view(page)).dir).toEqual([0, -1, 0]);
  expect((await view(page)).dist).toBeCloseTo(start.dist, 3);

  // From the front only that side shows; its upper edge looks from between front and top.
  const f = (await page.getByTestId('cube-front').boundingBox())!;
  await page.mouse.click(f.x + f.width / 2, f.y + 4);
  await expect.poll(async () => (await view(page)).dir).toEqual([0, -0.71, 0.71]);
  await page.getByTestId('cube-top').click();
  await expect.poll(async () => (await view(page)).dir).toEqual([0, 0, 1]);

  // A drag turns the view and does not also click the side it ends on.
  const c = (await page.getByTestId('cube-top').boundingBox())!;
  await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2);
  await page.mouse.down();
  await page.mouse.move(c.x + c.width / 2 + 12, c.y + c.height / 2 - 20, { steps: 5 });
  await page.mouse.up();
  const dragged = await view(page);
  expect(dragged.dir[2]).toBeLessThan(0.9);
  await page.waitForTimeout(500);
  expect((await view(page)).dir).toEqual(dragged.dir);

  await page.getByTestId('cube-home').click();
  expect((await view(page)).dir).toEqual([0.5, -0.7, 0.5]);
  const doc = await page.evaluate(() => {
    const s = (window as unknown as { __charmStudio: { useApp: { getState: () => { selection: string[]; project: { rootIds: string[] } } } } }).__charmStudio.useApp.getState();
    return { selected: s.selection.length, parts: s.project.rootIds.length };
  });
  expect(doc).toEqual({ selected: 1, parts: 1 });
});
