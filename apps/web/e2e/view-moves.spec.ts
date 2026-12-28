/** Zooming and moving the view stay as quick from close by as from far off, beside the middle of the model too. On a made-up ball. */
import { expect, test, type Page } from '@playwright/test';
import { pictureBall } from './pictureBall';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1200, height: 760 } });
test.setTimeout(150_000);

interface Standing { eye: number[]; fov: number; far: number }
/** Where the eye is, and how far the skin under a point of the page is from it, mm. */
const look = (page: Page, x: number, y: number): Promise<Standing> => page.evaluate(([px, py]) => {
  const r = document.querySelector('[data-testid=parts-view] canvas')!.getBoundingClientRect();
  return (window as unknown as { __charmStudio: { splitter: { standing(x: number, y: number): Standing } } }).__charmStudio.splitter.standing(px! - r.left, py! - r.top);
}, [x, y]);

test('the wheel comes close to a place beside the middle, and a drag then moves it with the pointer', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('tab-splitter').click();
  await page.getByTestId('model-input').setInputFiles({ name: 'ball.glb', mimeType: 'application/octet-stream', buffer: pictureBall(() => [70, 120, 200]) });
  await expect(page.getByTestId('tool-draw')).toBeEnabled({ timeout: 90_000 });
  await page.getByTestId('view-front').click();
  await page.waitForTimeout(700);
  const box = (await page.getByTestId('parts-view').boundingBox())!, mid = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  // Near the edge of the ball, where its skin lies deep: past the point the view turned round at first.
  let out = 0;
  while ((await look(page, mid.x + out + 8, mid.y)).far < 1e6 && out < box.width / 2) out += 8;
  const at = { x: Math.round(mid.x + out - 16), y: Math.round(mid.y) }, first = (await look(page, at.x, at.y)).far;
  await page.mouse.move(at.x, at.y);
  const shares: number[] = [];
  for (let k = 0, was = first; k < 40; k++) {
    await page.mouse.wheel(0, -100);
    await page.waitForTimeout(60);
    const { far } = await look(page, at.x, at.y);
    shares.push(1 - far / was);
    was = far;
  }
  // Each step takes about the same share of the way that is left, the last ones too.
  const late = shares.slice(-8), mean = late.reduce((s, q) => s + q, 0) / late.length;
  expect(mean, shares.map((q) => q.toFixed(3)).join(' ')).toBeGreaterThan(0.03);
  // The middle button moves the model, as in the 3D Editor, as far as the pointer goes: from this close a step sideways is that much smaller.
  const near = await look(page, at.x, at.y), height = box.height;
  await page.mouse.down({ button: 'middle' });
  await page.mouse.move(at.x - 60, at.y, { steps: 6 });
  await page.mouse.up({ button: 'middle' });
  const after = await look(page, at.x - 60, at.y), moved = Math.hypot(...after.eye.map((v, k) => v - near.eye[k]!));
  const wanted = (60 * 2 * near.far * Math.tan((near.fov * Math.PI) / 360)) / height;
  expect(moved / wanted).toBeGreaterThan(0.8);
  expect(moved / wanted).toBeLessThan(1.25);
});

test('without depth each step of the wheel is as even', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('tab-splitter').click();
  await page.getByTestId('model-input').setInputFiles({ name: 'ball.glb', mimeType: 'application/octet-stream', buffer: pictureBall(() => [70, 120, 200]) });
  await expect(page.getByTestId('tool-draw')).toBeEnabled({ timeout: 90_000 });
  await page.locator('.cube-flat').click();
  await page.waitForTimeout(700);
  const far = (): Promise<number> => page.evaluate(() => (window as unknown as { __charmStudio: { splitter: { lookingFrom(): { mm: number } } } }).__charmStudio.splitter.lookingFrom().mm);
  const box = (await page.getByTestId('parts-view').boundingBox())!, steps: number[] = [];
  await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2);
  for (let k = 0, was = await far(); k < 12; k++) {
    await page.mouse.wheel(0, -100);
    await page.waitForTimeout(60);
    const now = await far();
    steps.push(now / was);
    was = now;
  }
  for (const s of steps) expect(Math.abs(s - steps[0]!), steps.map((q) => q.toFixed(3)).join(' ')).toBeLessThan(0.02);
  expect(steps[0]).toBeLessThan(0.98);
});
