/** Edit and the steps beside it for a first-time user (owner, 2026-12-29: "make sure things are easy to find and easy to use"): one section open at a time, names whole, the same colors everywhere, and a word for what is gray. */
import { expect, test, type Page } from '@playwright/test';
import { axe, reach, settle } from './reach';
import { openCard } from './open';
import { placed, tile, toEdit, toPrint, toSplit } from './places';

type Hook = { docStore: { project: { rootIds: string[]; nodes: Record<string, { paint?: { colours: { hex: string; filamentId: string | null; near?: string }[] } }> } }; useApp: { getState(): { results: Map<string, { mesh?: { colours?: Uint8Array } }> } }; commands: { printWith(s: unknown, ids: string[], f: unknown): string } };
const id = (page: Page, name: string) => page.getByTestId(name);
const errors: string[] = [];
test.beforeEach(({ page }) => { errors.length = 0; page.on('pageerror', (e) => errors.push(e.message)); });
test.afterEach(() => { expect(errors, 'errors on the page').toEqual([]); });
const whole = async (page: Page) => { await settle(page); expect([...await axe(page), ...await reach(page)].map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]); };
/** A block in two colors, neither of them that of a filament. */
const block = () => {
  const v: string[] = [], f: string[] = [], up = [[0, 0], [30, 0], [30, 30], [0, 30]] as const;
  const quad = (p: readonly (readonly number[])[], rgb: string) => { for (const [x, y, z] of p) v.push(`v ${x} ${z} ${-y!} ${rgb}`); const n = v.length; f.push(`f ${n - 3} ${n - 2} ${n - 1}`, `f ${n - 3} ${n - 1} ${n}`); };
  const red = '0.8 0.13 0.27', blue = '0.27 0.52 0.79';
  for (const [a, b, rgb] of [[0, 20, blue], [20, 40, red]] as const) up.forEach(([x, y], i) => { const [u, w] = up[(i + 1) % 4]!; quad([[x, y, a], [u, w, a], [u, w, b], [x, y, b]], rgb); });
  quad([[0, 30, 0], [30, 30, 0], [30, 0, 0], [0, 0, 0]], blue);
  quad([[0, 0, 40], [30, 0, 40], [30, 30, 40], [0, 30, 40]], red);
  return { name: 'Block.obj', mimeType: 'application/octet-stream', buffer: Buffer.from([...v, ...f].join('\n')) };
};

test('of size, place and turn one is open at a time, a tool opens its own numbers, and a long name is there whole', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  // This browser remembers more of them as open, from before.
  await page.addInitScript(() => localStorage.setItem('charm-studio.collapsedSections', JSON.stringify(['+Position', '+Rotation'])));
  await page.goto('/');
  await toEdit(page);
  await expect(id(page, 'kernel-status')).toContainText('ready', { timeout: 60_000 });
  await id(page, 'rb-box').press('Enter');
  await placed(page);
  const open = () => page.locator('.inspector .section-toggle[aria-expanded="true"]').evaluateAll((all) => all.map((e) => e.getAttribute('data-testid')));
  await expect.poll(open).toEqual(['section-Dimensions']);
  // Folded, the others still say what they are.
  await expect(id(page, 'section-Rotation')).toContainText('0, 0, 0°');
  await id(page, 'tool-turn').click();
  await expect.poll(open).toEqual(['section-Rotation']);
  await id(page, 'tool-resize').click();
  await expect.poll(open).toEqual(['section-Dimensions']);
  await id(page, 'tool-move').click();
  await expect.poll(open).toEqual(['section-Position']);
  await id(page, 'pos-x').fill('12.34567');
  await id(page, 'pos-x').press('Enter');
  await expect(id(page, 'pos-x'), 'two decimals are enough to read').toHaveValue('12.35');
  await openCard(page, 'Dimensions');
  await expect.poll(open).toEqual(['section-Dimensions']);
  const name = id(page, 'part-name'), long = 'The left front paw of the big brown bear with the blue shirt, second try';
  await name.fill(long);
  await name.press('Enter');
  await expect(name).toHaveValue(long);
  expect(await name.evaluate((e) => [e.scrollWidth - e.clientWidth, e.scrollHeight - e.clientHeight].map((n) => Math.max(0, n - 1)))).toEqual([0, 0]);
  for (const theme of ['light', 'dark'] as const) for (const width of [1440, 1280]) {
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
    await page.setViewportSize({ width, height: 800 });
    await whole(page);
  }
});

test('Edit shows a model in its own colors until a filament is chosen, and a gray Save says where the work is', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto('/');
  await toSplit(page);
  await id(page, 'model-input').setInputFiles(block());
  await tile(page, 'prepare');
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 60_000 });
  await expect(id(page, 'model-busy')).toHaveCount(0);
  await expect(id(page, 'save')).toHaveAttribute('aria-disabled', 'true');
  await id(page, 'save').click({ force: true });
  await expect(page.getByText(/Kept on this computer by itself\. For/).first()).toBeVisible();
  // What was said about one step does not lie over the next.
  await toEdit(page);
  await expect(page.getByText(/Kept on this computer by itself\. For/)).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => (window.__charmStudio as unknown as Hook).docStore.project.rootIds.length), { timeout: 60_000 }).toBe(1);
  await placed(page);
  /** The colors that are drawn, and those that the model has, as the screen gets them. */
  const seen = () => page.evaluate(() => {
    const { docStore, useApp } = window.__charmStudio as unknown as Hook, node = docStore.project.rootIds[0]!, c = useApp.getState().results.get(node)?.mesh?.colours ?? new Uint8Array(), paint = docStore.project.nodes[node]!.paint!.colours;
    const linear = (hex: string) => [1, 3, 5].map((k) => { const v = parseInt(hex.slice(k, k + 2), 16) / 255; return Math.round(255 * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); });
    const drawn = new Set<string>();
    for (let i = 0; i < c.length; i += 3) drawn.add([c[i], c[i + 1], c[i + 2]].join());
    return { drawn: [...drawn].map((d) => d.split(',').map(Number)), own: paint.map((p) => linear(p.hex)), near: paint.map((p) => !!p.near) };
  });
  const same = (a: number[][], b: number[][]) => a.length === b.length && a.every((x) => b.some((y) => y.every((v, k) => Math.abs(v - x[k]!) <= 2)));
  const first = await seen();
  expect(first.near).toEqual([true, true]);
  expect(same(first.drawn, first.own), JSON.stringify(first)).toBe(true);
  await page.evaluate(() => { const w = window.__charmStudio as unknown as Hook; w.commands.printWith(w.docStore, [w.docStore.project.rootIds[0]!], { custom: null, productId: 'GFA00', name: 'Bambu PLA Basic', vendor: 'Bambu Lab', type: 'PLA', colourName: 'Green', colourCode: null, hex: '#00ae42', extruder: 1 }); });
  await placed(page);
  const chosen = await seen();
  expect(chosen.near).toEqual([false, false]);
  expect(chosen.drawn, 'one filament all over').toHaveLength(1);
  expect(same(chosen.drawn, chosen.own)).toBe(false);
});

test('in Print the name of the printer on top leads to the choice of it', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await toSplit(page);
  await id(page, 'model-input').setInputFiles(block());
  await tile(page, 'prepare');
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 60_000 });
  await toPrint(page);
  await id(page, 'print-printer').first().selectOption('N2S');
  await expect(id(page, 'print-on')).toContainText('A1', { timeout: 60_000 });
  await id(page, 'print-on').click();
  await expect(id(page, 'print-printer')).toBeFocused();
  await expect(id(page, 'print-printer')).toBeInViewport();
  await expect(id(page, 'print-save')).toBeInViewport();
});

test('a click on a shape puts it in a free place at once, and one that is dragged goes where it is let go', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('/');
  await toEdit(page);
  await expect(id(page, 'kernel-status')).toContainText('ready', { timeout: 60_000 });
  type At = { docStore: { project: { rootIds: string[]; nodes: Record<string, { transform: { position: number[] } }> } } };
  const at = () => page.evaluate(() => { const { project: p } = (window.__charmStudio as unknown as At).docStore; return p.rootIds.map((r) => p.nodes[r]!.transform.position.map((v) => Math.round(v))); });
  await id(page, 'rb-box').click();
  await expect.poll(async () => (await at()).length).toBe(1);
  await placed(page);
  // The next one is beside it, not in it.
  await id(page, 'rb-cylinder').click();
  await expect.poll(async () => (await at()).length).toBe(2);
  await placed(page);
  const [a, b] = await at();
  expect(Math.hypot(a![0]! - b![0]!, a![1]! - b![1]!)).toBeGreaterThan(15);
  expect(Math.hypot(b![0]!, b![1]!), 'and near the middle, in sight').toBeLessThan(60);
  await id(page, 'undo').click();
  await expect.poll(async () => (await at()).length).toBe(1);
  const view = page.locator('.viewport').first(), box = (await view.boundingBox())!;
  await id(page, 'rb-sphere').dragTo(view, { targetPosition: { x: box.width * 0.3, y: box.height * 0.7 } });
  await expect.poll(async () => (await at()).length).toBe(2);
  await placed(page);
  const ball = (await at())[1]!;
  expect(Math.hypot(ball[0]!, ball[1]!), 'where it was let go, not in the middle').toBeGreaterThan(25);
});

test('Prepare has one mark for its tools, Split shows which parts are chosen, and Paint says where its button leads', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await toSplit(page);
  await id(page, 'model-input').setInputFiles(block());
  await tile(page, 'prepare');
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 60_000 });
  await expect(id(page, 'model-busy')).toHaveCount(0);
  await expect(id(page, 'parts-one')).toContainText('Block is in one piece');
  await expect(page.locator('.ready-hand .help-mark')).toHaveCount(0);
  // Two in a row, so that all six are seen with little scrolling.
  const tops = await page.locator('.ready-hand .btn').evaluateAll((all) => all.map((e) => Math.round(e.getBoundingClientRect().top)));
  expect([tops[0], tops[2]]).toEqual([tops[1], tops[3]]);
  const tools = page.getByRole('button', { name: 'What do these tools do?' });
  await tools.click();
  for (const name of await page.locator('.ready-hand button').allInnerTexts()) await expect(page.locator('.help-line', { hasText: `${name.trim()}.` }).first()).toBeVisible();
  await page.keyboard.press('Escape');
  await whole(page);
  await tile(page, 'split');
  await expect(id(page, 'parts-natural')).toHaveClass(/on/);
  await id(page, 'parts-every').click();
  await expect(id(page, 'parts-every')).toHaveClass(/on/);
  await expect(id(page, 'parts-natural')).not.toHaveClass(/on/);
  await tile(page, 'paint');
  const go = id(page, 'paint-go'), row = id(page, 'paint-rows');
  await expect(go).toBeEnabled({ timeout: 60_000 });
  const before = (await row.boundingBox())!.y;
  await go.click();
  await expect(id(page, 'paint-is')).toBeVisible();
  await expect(id(page, 'paint-making')).toHaveCount(0, { timeout: 60_000 });
  expect(Math.abs((await row.boundingBox())!.y - before), 'nothing moves under the pointer').toBeLessThanOrEqual(1);
  await expect(id(page, 'paint-done')).toHaveText('Back to Split');
  await whole(page);
  await id(page, 'paint-done').click();
  await expect(id(page, 'tool-click')).toBeVisible();
});
