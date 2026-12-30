/**
 * Draw around it with Snap to edges where two edges are as good: the line follows the pointer, the stretch that is not sure is told, and a
 * click takes the other edge. By real clicks on a made-up post with a dark band round it. SHOTS=<folder> saves a picture of each step.
 */
import AxeBuilder from './axe';
import { expect, test, type Page } from '@playwright/test';
import { look, openObj, spot } from './toy';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 } });
test.setTimeout(240_000);
const id = (page: Page, name: string) => page.getByTestId(name);
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) { await page.waitForTimeout(600); await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); } };
type Px = [number, number] | null;
const hook = <T>(page: Page, what: string) => page.evaluate((w) => (window as unknown as { __charmStudio: { splitter: Record<string, () => unknown> } }).__charmStudio.splitter[w]!(), what) as Promise<T>;
const points = async (page: Page) => (await hook<{ points: number[][] }>(page, 'dots')).points;

const TALL = 100, WIDE = 40, BAND = [49, 52] as const;
/** A round post, `TALL` mm high, pale but for a dark band of 3 mm: its two borders are as good as each other. */
function post(): string {
  const v: string[] = [], f: string[] = [], N = 120, M = 100, r = WIDE / 2, ring = (j: number, i: number): string => { const a = (2 * Math.PI * i) / N; return `${(r * Math.cos(a)).toFixed(4)} ${((j * TALL) / M).toFixed(4)} ${(-r * Math.sin(a)).toFixed(4)}`; };
  const face = (c: string, ...q: string[]): void => { const k = v.length; for (const p of q) v.push(`v ${p} ${c}`); f.push(`f ${q.map((_, i) => k + i + 1).join(' ')}`); };
  const pale = '0.96 0.86 0.76', dark = '0.12 0.1 0.12';
  for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
    const c = j >= BAND[0] && j < BAND[1] ? dark : pale, [a, b, d, e] = [ring(j, i), ring(j, i + 1), ring(j + 1, i + 1), ring(j + 1, i)];
    face(c, a, b, d);
    face(c, a, d, e);
  }
  for (let i = 0; i < N; i++) { face(pale, '0 0 0', ring(0, i + 1), ring(0, i)); face(pale, `0 ${TALL} 0`, ring(M, i), ring(M, i + 1)); }
  return [...v, ...f].join('\n');
}

for (const theme of ['light', 'dark'] as const) test(`two edges as good: the line follows the pointer, and a click takes the other one (${theme})`, async ({ page }) => {
  await page.emulateMedia({ colorScheme: theme });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openObj(page, post());
  await id(page, 'tool-draw').click();
  await look(page, 'front');
  const canvas = page.locator('.parts-canvas'), click = async (x: number, y: number) => { const at = await spot(page, x, y); await page.mouse.click(at.x, at.y); };
  const other0 = id(page, 'tool-panel').getByTestId('dots-other-0');
  await click(0.42, 0.512);
  const to = await spot(page, 0.5, 0.515);
  await page.mouse.move(to.x, to.y, { steps: 4 });
  // The line to the pointer, before there is a dot.
  await expect(canvas).toHaveAttribute('data-aim', 'on');
  expect(await points(page)).toHaveLength(1);
  await shot(page, `aim-${theme}`);
  await click(0.5, 0.515);
  await click(0.58, 0.512);
  await expect(id(page, 'tool-dots')).toHaveText('3 dots');
  await expect(id(page, 'tool-panel').getByTestId('seam-doubts')).toContainText('another edge');
  await expect(other0).toBeVisible();
  await shot(page, `second-${theme}`);
  const { violations } = await new AxeBuilder({ page }).exclude('.view-cube').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
  const was = await points(page), shown = await hook<{ line: Px[]; others: Px[][] }>(page, 'dotsShown'), box = (await id(page, 'parts-view').boundingBox())!, other = shown.others[0]!, mid = other[Math.floor(other.length / 2)]!, own = shown.line[Math.floor(shown.line.length / 2)]!;
  expect(Math.abs(mid[1] - own[1]), 'the two lie apart').toBeGreaterThan(8);
  // A click on the blue line.
  await page.mouse.click(box.x + mid[0], box.y + mid[1]);
  await expect.poll(async () => { const { line } = await hook<{ line: Px[] }>(page, 'dotsShown'); return Math.abs(line[Math.floor(line.length / 2)]![1] - mid[1]); }).toBeLessThan(3);
  const taken = await points(page);
  expect(taken).not.toEqual(was);
  // None of the old dots is left beside the new ones.
  for (const [i, p] of taken.entries()) for (const q of taken.slice(i + 1)) expect(Math.hypot(...p.map((v, k) => v - q[k]!))).toBeGreaterThan(2);
  await shot(page, `taken-${theme}`);
  // Taken back in one step; and the same by its button.
  await id(page, 'tool-undo').click();
  await expect.poll(() => points(page)).toEqual(was);
  await other0.click();
  await expect.poll(() => points(page)).not.toEqual(was);
  // Off the model there is no line to the pointer.
  await page.mouse.move(box.x + 330, box.y + box.height - 60);
  await expect(canvas).not.toHaveAttribute('data-aim', 'on');
  expect(errors).toEqual([]);
});

test('a dot stays where it was put down, and Undo brings Snap to edges back', async ({ page }) => {
  await openObj(page, post());
  await id(page, 'tool-draw').click();
  await look(page, 'front');
  const click = async (x: number, y: number) => { const at = await spot(page, x, y); await page.mouse.click(at.x, at.y); }, snap = id(page, 'tool-snap');
  const shown = () => hook<{ line: Px[]; dots: Px[] }>(page, 'dotsShown'), told = async (n: number) => { await expect(id(page, 'tool-dots')).toContainText(`${n} dots`); await expect.poll(async () => (await shown()).dots.length).toBe(n); await page.waitForTimeout(400); };
  await click(0.42, 0.52);
  await click(0.48, 0.525);
  await told(2);
  const two = await shown();
  // Each of the next ones lies otherwise from the border: none moves the dots before it, nor the line between them.
  for (const [i, [x, y]] of ([[0.53, 0.518], [0.58, 0.45]] as const).entries()) {
    await click(x, y);
    await told(3 + i);
    const now = await shown();
    expect(now.dots.slice(0, 2)).toEqual(two.dots);
    expect(now.line.slice(0, two.line.length - 1)).toEqual(two.line.slice(0, -1));
  }
  const four = await shown();
  await expect(snap).toBeChecked();
  await snap.uncheck();
  await expect.poll(async () => (await shown()).line).not.toEqual(four.line);
  await id(page, 'tool-undo').click();
  await expect(snap).toBeChecked();
  await expect.poll(shown).toEqual(four);
});
