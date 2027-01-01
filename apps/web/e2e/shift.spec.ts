/** Move a part in the 3D Splitter, on a post that stands on a plate. SHOTS=<folder> saves pictures. */
import AxeBuilder from './axe';
import { expect, test, type Page } from '@playwright/test';
import { bare } from './bare';
import { side } from './side';
import { reloadForLibrary, toSplit } from './places';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1024, height: 768 } });
test.setTimeout(180_000);
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });
const shot = async (page: Page, name: string): Promise<void> => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/shift-${name}.png` }); };

/** A grey plate, 24 wide and 14 deep, with a red post of 4 x 4 x 20 that stands up from it: one closed surface in squares of half a mm. */
function post(): Buffer {
  const N = 2, names = new Map<string, number>(), v: string[] = [], f: string[] = [];
  const solid = (x: number, y: number, z: number): 0 | 1 | 2 => (y >= 0 && y < 3 * N && x >= 0 && x < 24 * N && z >= 0 && z < 14 * N ? 1 : y >= 3 * N && y < 23 * N && x >= 10 * N && x < 14 * N && z >= 5 * N && z < 9 * N ? 2 : 0);
  const PAINT = ['', '0.6 0.6 0.6', '0.85 0.15 0.15'];
  const at = (q: number[], c: number): number => { const k = `${q},${c}`; let n = names.get(k); if (!n) names.set(k, (n = v.push(`v ${q[0]! / N} ${q[1]! / N} ${q[2]! / N} ${PAINT[c]}`))); return n; };
  for (let x = 0; x < 24 * N; x++) for (let y = 0; y < 23 * N; y++) for (let z = 0; z < 14 * N; z++) {
    const c = solid(x, y, z);
    if (c) for (let k = 0; k < 3; k++) for (const s of [0, 1]) {
      const n = [x, y, z]; n[k]! += s ? 1 : -1;
      if (solid(n[0]!, n[1]!, n[2]!)) continue;
      const o = [x, y, z], a = (k + 1) % 3, b = (k + 2) % 3; o[k]! += s;
      const q = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([i, j]) => { const r = [...o]; r[a]! += i!; r[b]! += j!; return at(r, c); });
      if (!s) q.reverse();
      f.push(`f ${q.join(' ')}`);
    }
  }
  return Buffer.from([...v, ...f].join('\n'));
}
async function open(page: Page, theme: 'light' | 'dark'): Promise<void> {
  await page.addInitScript((t) => { if (!localStorage.getItem('charm-studio:workspace')) localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })); }, theme);
  await page.goto('/');
  await toSplit(page);
  await page.getByTestId('model-input').setInputFiles({ name: 'post.obj', mimeType: 'application/octet-stream', buffer: post() });
  await side(page, 'ready', 'model-ready');
  await expect(page.getByTestId('shift-start')).toBeEnabled({ timeout: 60_000 });
  for (const x of (await page.getByLabel('Close this message').all()).reverse()) await x.click();
  await page.getByTestId('view-front').click();
  await page.waitForTimeout(600);
}
/** Where the red of the post is in the 3D view: its middle, and the middle of its highest tenth. */
async function red(page: Page): Promise<{ x: number; y: number; topX: number; topY: number; n: number }> {
  const box = (await page.getByTestId('parts-view').boundingBox())!, url = `data:image/png;base64,${(await page.getByTestId('parts-view').screenshot(bare)).toString('base64')}`;
  const at = await page.evaluate(async (u) => {
    const i = new Image(); i.src = u; await i.decode();
    const c = new OffscreenCanvas(i.width, i.height).getContext('2d')!; c.drawImage(i, 0, 0);
    const d = c.getImageData(0, 0, i.width, i.height).data, list: [number, number][] = [];
    for (let k = 0; k < d.length; k += 4) {
      const px = (k / 4) % i.width, py = Math.floor(k / 4 / i.width);
      if (px > 0.12 * i.width && px < 0.85 * i.width && d[k]! > 100 && d[k + 1]! < 0.6 * d[k]! && d[k + 2]! < 0.6 * d[k]!) list.push([px, py]);
    }
    const mean = (l: [number, number][]): number[] => [0, 1].map((a) => l.reduce((s, q) => s + q[a]!, 0) / l.length / [i.width, i.height][a]!), [x, y] = mean(list), [topX, topY] = mean(list.slice(0, Math.ceil(list.length / 10)));
    return { x: x!, y: y!, topX: topX!, topY: topY!, n: list.length };
  }, url);
  return { x: box.x + at.x * box.width, y: box.y + at.y * box.height, topX: box.x + at.topX * box.width, topY: box.y + at.topY * box.height, n: at.n };
}
async function fits(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
  expect(await page.getByRole('group', { name: 'Move a part' }).evaluate((s) => [...s.querySelectorAll<HTMLElement>('button, p, label')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent!))).toEqual([]);
}
/** The points of the model as it is kept: how far to the side the highest and the lowest lie. */
const lies = (page: Page): Promise<{ top: number; plate: number; n: number }> => page.evaluate(async () => {
  const { useModel } = (await import('/src/split/model.ts' as string)) as { useModel: { getState(): { now: { parts: { shape: { positions: Float32Array } }[] } } } };
  const p = useModel.getState().now.parts[0]!.shape.positions, zs = Array.from({ length: p.length / 3 }, (_, i) => p[3 * i + 2]!), high = Math.max(...zs), low = Math.min(...zs);
  const mean = (at: number): number => { const l = zs.flatMap((z, i) => (Math.abs(z - at) < 1e-3 ? [p[3 * i]!] : [])); return (Math.max(...l) + Math.min(...l)) / 2; };
  return { top: mean(high), plate: mean(low), n: p.length };
});

for (const theme of ['light', 'dark'] as const) test(`a post is chosen, dragged to the side, compared, undone, kept, and opened again (${theme})`, async ({ page }) => {
  await open(page, theme);
  const says = page.getByTestId('shift-says'), go = page.getByTestId('shift-go'), keep = page.getByTestId('shift-keep'), undo = page.getByTestId('undo'), before = await red(page), whole = await lies(page);
  await page.getByTestId('shift-start').click();
  await expect(go).toBeDisabled();
  await page.mouse.click(before.x, before.y);
  await expect(go).toBeEnabled({ timeout: 60_000 });
  await shot(page, `chosen-${theme}`);
  await fits(page);
  // Undo takes back what was chosen, not a step of the model.
  await undo.click();
  await expect(go).toBeDisabled();
  await page.mouse.click(before.x, before.y);
  await go.click();
  await expect(says).toContainText('Drag it');
  await expect(keep).toBeDisabled();
  // It follows the pointer, and the post bends: its foot stays.
  const held = await red(page);
  await page.mouse.move(held.topX, held.topY);
  await page.mouse.down();
  await page.mouse.move(held.topX + 30, held.topY, { steps: 4 });
  await page.mouse.move(held.topX + 60, held.topY, { steps: 4 });
  await page.mouse.up();
  await expect(keep).toBeEnabled();
  await expect.poll(async () => (await red(page)).topX - held.topX).toBeGreaterThan(45);
  expect(Math.abs((await red(page)).topX - held.topX - 60)).toBeLessThan(12);
  expect(Number.parseFloat(await page.getByTestId('shift-x').inputValue())).toBeGreaterThan(1);
  await page.mouse.move(5, 5);
  await shot(page, `moved-${theme}`);
  await fits(page);
  await page.getByTestId('shift-before').click();
  await expect.poll(async () => Math.abs((await red(page)).topX - held.topX)).toBeLessThan(3);
  await page.getByTestId('shift-after').click();
  await expect.poll(async () => (await red(page)).topX - held.topX).toBeGreaterThan(45);
  // The whole drag is one step back; an exact number does it too.
  await undo.click();
  await expect.poll(async () => Math.abs((await red(page)).topX - held.topX)).toBeLessThan(3);
  await expect(keep).toBeDisabled();
  await page.getByTestId('shift-x').fill('4');
  await page.getByTestId('shift-x').press('Enter');
  await page.getByTestId('shift-soft').fill('6');
  await page.getByTestId('shift-soft').press('Enter');
  await keep.click();
  await expect(page.getByTestId('shift-start')).toBeVisible({ timeout: 60_000 });
  const kept = await lies(page);
  expect(kept.top - whole.top).toBeCloseTo(4, 1);
  expect(kept.plate).toBeCloseTo(whole.plate, 3);
  await undo.click();
  await expect.poll(async () => (await lies(page)).top).toBeCloseTo(whole.top, 3);
  await page.getByTestId('redo').click();
  await expect.poll(async () => (await lies(page)).top).toBeCloseTo(kept.top, 3);
  await page.waitForTimeout(1500);
  await reloadForLibrary(page);
  await toSplit(page);
  await page.getByTestId('kept-model').click();
  await expect(page.getByTestId('shift-start')).toBeEnabled({ timeout: 90_000 });
  expect(await lies(page)).toEqual(kept);
  // The tool fits a narrow and a wide window as well.
  await page.getByTestId('shift-start').click();
  for (const width of [768, 1440]) {
    await page.setViewportSize({ width, height: 768 });
    await expect(go).toBeVisible();
    await shot(page, `wide-${width}-${theme}`);
    await fits(page);
  }
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('shift-start')).toBeVisible();
});

test('a brushed place is moved with a finger, and what would run into the model is refused', async ({ page }) => {
  await open(page, 'light');
  await page.getByTestId('shift-start').click();
  await page.getByTestId('shift-way-brush').click();
  await page.getByTestId('shift-size').fill('10');
  await page.getByTestId('shift-size').press('Enter');
  const at = await red(page), finger = await page.context().newCDPSession(page);
  const touch = async (points: [number, number][]): Promise<void> => {
    const of = ([x, y]: [number, number]) => [{ x, y, id: 1 }];
    await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: of(points[0]!) });
    for (const q of points.slice(1)) { await finger.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: of(q) }); await page.waitForTimeout(60); }
    await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  await touch([[at.topX, at.topY], [at.topX, at.topY + 10], [at.topX, at.topY + 20]]);
  const go = page.getByTestId('shift-go');
  await expect(go).toBeEnabled({ timeout: 30_000 });
  await shot(page, 'brushed');
  await go.click();
  await expect(page.getByTestId('shift-says')).toContainText('Drag it');
  await touch([[at.topX, at.topY], [at.topX + 20, at.topY], [at.topX + 40, at.topY]]);
  await expect(page.getByTestId('shift-keep')).toBeEnabled();
  await expect.poll(async () => (await red(page)).topX - at.topX).toBeGreaterThan(10);
  // Pushed down through the post it is refused, and stays to be put right.
  await page.getByTestId('shift-z').fill('-19');
  await page.getByTestId('shift-z').press('Enter');
  await page.getByTestId('shift-keep').click();
  await expect(page.getByTestId('model-problem')).toContainText('run into', { timeout: 60_000 });
  await expect(page.getByTestId('shift-keep')).toBeEnabled();
  await page.getByTestId('shift-close').click();
  await expect(page.getByTestId('shift-start')).toBeVisible();
  await expect(page.getByTestId('undo')).toBeDisabled();
});
