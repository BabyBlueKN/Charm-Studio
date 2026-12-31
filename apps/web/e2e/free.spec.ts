/** Free what touches in the 3D Splitter, on two bars lying on a plate. SHOTS=<folder> saves pictures. */
import AxeBuilder from './axe';
import { expect, test, type Page } from '@playwright/test';
import { bare } from './bare';
import { side } from './side';
import { reloadForLibrary, toSplit } from './places';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1024, height: 768 } });
test.setTimeout(240_000);
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });
const shot = async (page: Page, name: string): Promise<void> => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/free-${name}.png` }); };

/** A plate lying flat, 18 x 22, with two bars in colours of their own on it: one closed surface in squares of a third of a mm. */
function bars(): Buffer {
  const N = 3, names = new Map<string, number>(), v: string[] = [], f: string[] = [];
  const solid = (x: number, y: number, z: number): 0 | 1 | 2 | 3 => (x < 0 || x >= 18 * N || z < 0 || z >= 22 * N || y >= 5 * N || y < -5 * N ? 0 : y >= 0 ? 1 : x >= 3 * N && x < 15 * N && z >= 4 * N && z < 9 * N ? 2 : x >= 3 * N && x < 15 * N && z >= 14 * N && z < 19 * N ? 3 : 0);
  const PAINT = ['', '0.6 0.6 0.6', '0.85 0.15 0.15', '0.15 0.3 0.85'];
  const at = (q: number[], c: number): number => { const k = `${q},${c}`; let n = names.get(k); if (!n) names.set(k, (n = v.push(`v ${q[0]! / N} ${-q[1]! / N} ${-q[2]! / N} ${PAINT[c]}`))); return n; };
  for (let x = 0; x < 18 * N; x++) for (let y = -5 * N; y < 5 * N; y++) for (let z = 0; z < 22 * N; z++) {
    const c = solid(x, y, z);
    if (c) for (let k = 0; k < 3; k++) for (const s of [0, 1]) {
      const n = [x, y, z]; n[k]! += s ? 1 : -1;
      if (solid(n[0]!, n[1]!, n[2]!)) continue;
      const o = [x, y, z], a = (k + 1) % 3, b = (k + 2) % 3; o[k]! += s;
      const q = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([i, j]) => { const r = [...o]; r[a]! += i!; r[b]! += j!; return at(r, c); });
      if (!s) q.reverse();
      if ((x + y + z) % 2) q.push(q.shift()!);
      f.push(`f ${q.join(' ')}`);
    }
  }
  return Buffer.from([...v, ...f].join('\n'));
}
async function open(page: Page, theme: 'light' | 'dark'): Promise<void> {
  await page.addInitScript((t) => { if (!localStorage.getItem('charm-studio:workspace')) localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })); }, theme);
  await page.goto('/');
  await toSplit(page);
  await page.getByTestId('model-input').setInputFiles({ name: 'bars.obj', mimeType: 'application/octet-stream', buffer: bars() });
  await side(page, 'ready', 'model-ready');
  await expect(page.getByTestId('free-start')).toBeEnabled({ timeout: 60_000 });
  for (const x of (await page.getByLabel('Close this message').all()).reverse()) await x.click();
  await page.getByTestId('view-top').click();
  await page.waitForTimeout(600);
}
/** The middle of what is painted in one colour in the 3D view, and how much of it there is. */
async function painted(page: Page, which: 'red' | 'blue'): Promise<{ x: number; y: number; left: number; n: number }> {
  const box = (await page.getByTestId('parts-view').boundingBox())!, url = `data:image/png;base64,${(await page.getByTestId('parts-view').screenshot(bare)).toString('base64')}`;
  const at = await page.evaluate(async ([u, red]) => {
    const i = new Image(); i.src = u as string; await i.decode();
    const c = new OffscreenCanvas(i.width, i.height).getContext('2d')!; c.drawImage(i, 0, 0);
    const d = c.getImageData(0, 0, i.width, i.height).data; let x = 0, y = 0, n = 0, left = Infinity;
    for (let k = 0; k < d.length; k += 4) {
      const px = (k / 4) % i.width, py = Math.floor(k / 4 / i.width), [r, b] = red ? [d[k]!, d[k + 2]!] : [d[k + 2]!, d[k]!];
      if (px < 0.2 * i.width || px > 0.8 * i.width || py < 0.1 * i.height || py > 0.85 * i.height || r < 110 || b > 0.6 * r || d[k + 1]! > 0.6 * r) continue;
      x += px; y += py; n++; left = Math.min(left, px);
    }
    return { x: x / n / i.width, y: y / n / i.height, left: left / i.width, n };
  }, [url, which === 'red'] as const);
  return { x: box.x + at.x * box.width, y: box.y + at.y * box.height, left: box.x + at.left * box.width, n: at.n };
}
async function fits(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
  // No words are cut off or stand out of their button.
  expect(await page.getByRole('group', { name: 'Free what touches' }).evaluate((s) => [...s.querySelectorAll<HTMLElement>('button, li, p, label')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent!))).toEqual([]);
}
/** A picture of the model that stands still. */
async function still(page: Page): Promise<Buffer> {
  const view = page.getByTestId('parts-view');
  await page.mouse.move(5, 5);
  let now = await view.screenshot(bare);
  await expect.poll(async () => { const was = now; now = await view.screenshot(bare); return now.equals(was); }, { intervals: [500] }).toBe(true);
  return now;
}

/** The shape and colours of the model to the last bit, as one number and its volume. */
const shapeOf = (page: Page): Promise<string> => page.evaluate(async () => {
  const { useModel } = (await import('/src/split/model.ts' as string)) as { useModel: { getState(): { now: { parts: { volumeMm3: number; shape: { positions: Float32Array; indices: Uint32Array; colours?: Uint8Array } }[] } } } };
  const [p] = useModel.getState().now.parts, parts = [p!.shape.positions, p!.shape.indices, p!.shape.colours ?? new Uint8Array()].map((a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
  return `${parts.map((b) => { let h = 2166136261; for (const v of b) h = Math.imul(h ^ v, 16777619); return `${b.length}:${h}`; }).join(' ')} ${p!.volumeMm3}`;
});

for (const theme of ['light', 'dark'] as const) test(`a thing is chosen, freed, compared, put back, kept, undone in one step, saved and opened again (${theme})`, async ({ page }) => {
  await open(page, theme);
  const undo = page.getByTestId('undo'), says = page.getByTestId('free-says'), items = page.getByTestId('free-item'), go = page.getByTestId('free-go'), busy = page.getByTestId('model-busy');
  const red = await painted(page, 'red'), whole = await still(page);
  await page.getByTestId('free-start').click();
  await expect(go).toBeDisabled();
  await expect(page.getByTestId('free-gap')).toHaveValue(/^0\.4/);
  // The other one is found too; neither says by itself where it hangs on, so nothing is ticked.
  await page.getByTestId('free-find').click();
  await expect(items).toHaveCount(2, { timeout: 60_000 });
  await expect(page.getByTestId('free-tick').first()).not.toBeChecked();
  // One is chosen by a click on the model.
  await page.mouse.click(red.x, red.y);
  await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(1);
  await expect(go).toHaveText(/Free it/);
  // Where it stays joined is only a guess: shown, asked, and never used by itself.
  await expect(go).toBeDisabled();
  await expect(says).toContainText('joined where the model lights up');
  await expect(page.getByTestId('free-yes')).toBeVisible();
  await shot(page, `asked-${theme}`);
  await fits(page);
  const mine = items.filter({ has: page.getByRole('checkbox', { checked: true }) });
  await mine.getByTestId('free-join').click();
  await expect(says).toContainText('stays joined');
  await page.mouse.click(red.left + 4, red.y);
  await expect(mine.getByTestId('free-join')).toHaveText(/Joined there/);
  await shot(page, `chosen-${theme}`);
  await fits(page);
  // Stopped at once, and nothing changed.
  await go.click();
  await expect(busy).toContainText('Freeing');
  await page.getByTestId('step-stop').click();
  await expect(busy).toHaveCount(0, { timeout: 3_000 });
  await expect(undo).toBeDisabled();
  await expect(page.getByTestId('model-problem')).toHaveCount(0);
  // Freed and looked at, before anything is kept.
  await go.click();
  await expect(page.getByTestId('free-keep').or(page.getByTestId('free-why')).first()).toBeVisible({ timeout: 90_000 });
  expect(await page.getByTestId('free-why').allInnerTexts()).toEqual([]);
  await expect(page.getByTestId('free-keep')).toBeEnabled();
  await expect(says).toContainText('free');
  await expect(undo).toBeDisabled();
  const after = await still(page);
  await page.getByTestId('free-before').click();
  await expect.poll(async () => (await still(page)).equals(after)).toBe(false);
  await page.getByTestId('free-after').click();
  await expect.poll(async () => (await still(page)).equals(after)).toBe(true);
  await shot(page, `looked-at-${theme}`);
  await fits(page);
  // Put back: what was chosen stays chosen. Then kept.
  await page.getByTestId('free-back').click();
  await expect(mine).toHaveCount(1);
  await expect(undo).toBeDisabled();
  await go.click();
  await page.getByTestId('free-keep').click({ timeout: 90_000 });
  await expect(page.getByTestId('free-start')).toBeVisible();
  await expect(undo).toBeEnabled();
  const kept = await still(page), shape = await shapeOf(page);
  expect(kept.equals(whole)).toBe(false);
  // One step back, one step forth.
  await undo.click();
  await expect(undo).toBeDisabled();
  expect(await shapeOf(page)).not.toBe(shape);
  await expect.poll(async () => (await still(page)).equals(whole)).toBe(true);
  await page.getByTestId('redo').click();
  await expect.poll(async () => (await still(page)).equals(kept)).toBe(true);
  // Opened again it is as it was kept.
  await page.waitForTimeout(1500);
  await reloadForLibrary(page);
  await toSplit(page);
  await page.getByTestId('kept-model').click();
  await expect(page.getByTestId('free-start')).toBeEnabled({ timeout: 90_000 });
  await expect(undo).toBeEnabled();
  expect(await shapeOf(page)).toBe(shape);
  // The tool fits a narrow and a wide window as well.
  await page.getByTestId('free-start').click();
  await page.getByTestId('free-find').click();
  await expect(items.first()).toBeVisible({ timeout: 60_000 });
  for (const width of [768, 1440]) {
    await page.setViewportSize({ width, height: 768 });
    await expect(go).toBeVisible();
    await shot(page, `wide-${width}-${theme}`);
    await fits(page);
  }
});

test('by keyboard: opened, left with Escape, and the focus comes back', async ({ page }) => {
  await open(page, 'light');
  await page.getByTestId('free-start').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('free-find')).toBeVisible();
  await page.getByTestId('free-find').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('free-item')).toHaveCount(2, { timeout: 60_000 });
  await page.getByTestId('free-tick').first().focus();
  await page.keyboard.press('Space');
  await page.getByTestId('free-yes').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('free-go')).toBeEnabled();
  await expect(page.getByTestId('free-says')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('free-start')).toBeFocused();
});
