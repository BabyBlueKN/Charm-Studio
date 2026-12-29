/** Paint with filaments, in the 3D Splitter: both lists, by itself and by hand, before and after a split, kept, and in the file. SHOTS=<folder> saves pictures. */
import AxeBuilder from './axe';
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { bare as plain } from './bare';
import { openBalls } from './balls';
import { side } from './side';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1280, height: 800 } });
test.setTimeout(240_000);
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });
const id = (page: Page, name: string) => page.getByTestId(name);
const shot = async (page: Page, name: string): Promise<void> => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/paint-${name}.png` }); };

/** Two plain PLA: a blue that fits the body, and a red. Nothing green. */
const MINE = [{ productId: 'GFA00', colour: 'Blue', rolls: 1 }, { productId: 'GFA00', colour: 'Red', rolls: 1 }];
async function start(page: Page, owned: unknown[] = [], theme = 'light'): Promise<void> {
  await page.addInitScript(([list, t]) => {
    if (sessionStorage.getItem('begun')) return;
    sessionStorage.setItem('begun', '1');
    localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t }));
    if (list.length) localStorage.setItem('charm-studio:my-filaments', JSON.stringify(list));
  }, [owned, theme] as const);
  await page.goto('/');
  await openBalls(page);
  await expect(id(page, 'tool-paint')).toBeEnabled({ timeout: 60_000 });
  for (const x of await page.locator('.toasts button').all()) await x.click();
}
const rows = (page: Page) => id(page, 'paint-row');
async function open(page: Page): Promise<void> {
  await id(page, 'tool-paint').click();
  await expect(rows(page)).toHaveCount(3, { timeout: 90_000 });
}
/** Without the words beside a tool that was just used either. */
const bare = { style: `${plain.style} .tool-about { display: none !important; }` };
/** How many dots of the view are so near to a colour, by its share of red, green and blue: the light on it changes only how bright it is. */
async function dots(page: Page, [r, g, b]: readonly [number, number, number]): Promise<number> {
  const url = `data:image/png;base64,${(await id(page, 'parts-view').screenshot(bare)).toString('base64')}`;
  return page.evaluate(async ([u, want]) => {
    const i = new Image(); i.src = u; await i.decode();
    const c = new OffscreenCanvas(i.width, i.height).getContext('2d')!; c.drawImage(i, 0, 0);
    const d = c.getImageData(0, 0, i.width, i.height).data, l = Math.hypot(...want);
    let n = 0;
    for (let k = 0; k < d.length; k += 4) { const m = Math.hypot(d[k]!, d[k + 1]!, d[k + 2]!); if (m > 60 && (d[k]! * want[0]! + d[k + 1]! * want[1]! + d[k + 2]! * want[2]!) / (m * l) > 0.985) n++; }
    return n;
  }, [url, [r, g, b]] as const);
}
/** How many dots of the view look unlike in another picture of it. */
async function unlike(page: Page, before: Buffer): Promise<number> {
  const both = [before, await id(page, 'parts-view').screenshot(bare)].map((b) => `data:image/png;base64,${b.toString('base64')}`);
  return page.evaluate(async (urls) => {
    const [a, b] = await Promise.all(urls.map(async (u) => { const i = new Image(); i.src = u; await i.decode(); const c = new OffscreenCanvas(i.width, i.height).getContext('2d')!; c.drawImage(i, 0, 0); return c.getImageData(0, 0, i.width, i.height).data; }));
    let n = 0;
    for (let k = 0; k < a!.length; k += 4) if (Math.abs(a![k]! - b![k]!) + Math.abs(a![k + 1]! - b![k + 1]!) + Math.abs(a![k + 2]! - b![k + 2]!) > 12) n++;
    return n;
  }, both);
}
const GREEN = [20, 160, 45] as const;
async function middle(page: Page, dx = 0, dy = 0): Promise<[number, number]> { const b = (await id(page, 'parts-view').boundingBox())!, s = Math.min(b.width, b.height); return [b.x + b.width / 2 + dx * s, b.y + b.height / 2 + dy * s]; }
async function project(page: Page): Promise<{ colours: string[]; files: Record<string, Uint8Array> }> {
  await side(page, 'save', 'model-filaments');
  await id(page, 'project-printer').selectOption({ label: 'Bambu Lab A1' });
  const [file] = await Promise.all([page.waitForEvent('download', { timeout: 120_000 }), id(page, 'project-save').click()]);
  const files = unzipSync(readFileSync(await file.path()));
  return { files, colours: (JSON.parse(strFromU8(files['Metadata/project_settings.config']!)) as { filament_colour: string[] }).filament_colour.map((c) => c.slice(0, 7).toLowerCase()) };
}
async function fits(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
}

for (const theme of ['light', 'dark'] as const) test(`a whole model takes filaments out of all, shows them, and its file has just these (${theme})`, async ({ page }) => {
  await start(page, [], theme);
  await open(page);
  await expect(id(page, 'paint-from-all')).toHaveAttribute('aria-checked', 'true');
  await expect(id(page, 'paint-bambu')).toBeChecked();
  await expect(id(page, 'paint-match')).toHaveCount(0);
  await expect(rows(page).first()).toContainText(/PLA/);
  await shot(page, `all-${theme}`);
  await fits(page);
  await page.mouse.move(5, 5);
  const before = await id(page, 'parts-view').screenshot(bare);
  await id(page, 'paint-go').click(); await expect(id(page, 'paint-making')).toHaveCount(0, { timeout: 30_000 });
  await expect(id(page, 'look-printed')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => unlike(page, before), { timeout: 30_000 }).toBeGreaterThan(20_000);
  await shot(page, `printed-${theme}`);
  await id(page, 'look-original').click();
  await page.mouse.move(5, 5);
  await shot(page, `original-${theme}`);
  await expect.poll(() => unlike(page, before), { timeout: 30_000 }).toBeLessThan(100);
  await id(page, 'look-printed').click();
  // Another one for the first colour, by its row.
  await id(page, 'paint-row-open').first().click();
  await expect(id(page, 'paint-offer').first()).toBeVisible();
  await shot(page, `row-${theme}`);
  await fits(page);
  const name = await id(page, 'paint-offer').first().locator('b').innerText();
  await id(page, 'paint-offer').first().click();
  await expect(rows(page).first()).toContainText(name);
  await expect(rows(page).first()).toContainText('Chosen');
  // Without the preference another choice may come for the rest, but not for this one.
  await id(page, 'paint-bambu').uncheck();
  await expect(rows(page).first()).toContainText(name);
  const now = await rows(page).locator('.ink-pair i:last-child').evaluateAll((all) => all.map((e) => getComputedStyle(e).backgroundColor.match(/\d+/g)!.slice(0, 3).map((v) => Number(v).toString(16).padStart(2, '0')).join('')));
  await id(page, 'paint-done').click();
  await expect(id(page, 'paint-panel')).toHaveCount(0);
  expect((await project(page)).colours.sort()).toEqual([...new Set(now.map((c) => `#${c}`))].sort());
});

test('my filaments: what is missing is said and listed to buy, and choosing is up to me without matching', async ({ page }) => {
  await start(page, MINE);
  await open(page);
  await expect(id(page, 'paint-from-mine')).toHaveAttribute('aria-checked', 'true');
  await expect(id(page, 'paint-match')).toBeChecked();
  await expect(id(page, 'paint-not-mine').first()).toBeVisible();
  await expect(id(page, 'buy-list').getByRole('listitem').first()).toBeVisible();
  await shot(page, 'mine');
  await fits(page);
  const missing = rows(page).filter({ has: id(page, 'paint-not-mine') }), many = await missing.count();
  // The nearest there is, for each of them: then nothing is left to buy, and two of the colours are the same in print.
  expect(many).toBeGreaterThan(0);
  for (let left = many; left; left--) {
    await expect(id(page, 'buy-list').getByRole('listitem')).toHaveCount(left);
    if (!(await missing.first().getByTestId('paint-offer').count())) await missing.first().getByTestId('paint-row-open').click();
    await missing.first().getByTestId('paint-offer').filter({ hasText: 'nearest you have' }).click();
    await expect(missing).toHaveCount(left - 1);
  }
  await expect(id(page, 'buy-list')).toHaveCount(0);
  await expect(id(page, 'paint-same')).toContainText('2 colours print in');
  await id(page, 'paint-match').uncheck();
  const unset = rows(page).filter({ hasText: 'Not chosen yet' });
  await expect(unset.first()).toContainText('Choose a filament for Colour');
  await expect(id(page, 'buy-list')).toHaveCount(0);
  await shot(page, 'not-chosen');
  await fits(page);
  // Nothing is saved with a filament nobody chose.
  await id(page, 'paint-done').click();
  await side(page, 'save', 'model-filaments');
  await id(page, 'project-printer').selectOption({ label: 'Bambu Lab A1' });
  await expect(id(page, 'project-save')).toBeDisabled();
  await expect(id(page, 'project-said')).toContainText('Choose a filament first for Colour');
  await shot(page, 'not-saved');
  await id(page, 'tool-paint').click();
  // Every change is a step back.
  await id(page, 'undo').click();
  await expect(id(page, 'paint-match')).toBeChecked();
  for (let i = 0; i < many; i++) await id(page, 'undo').click();
  await expect(id(page, 'buy-list').getByRole('listitem')).toHaveCount(many);
});

test('by hand on the whole model: area, brush, stripe and part, undo and redo, through a cut, a reload, and into the file', async ({ page }) => {
  await start(page, []);
  await id(page, 'view-front').click();
  await page.waitForTimeout(600);
  await open(page);
  // A green one, out of all there are.
  await id(page, 'hand-area').click();
  await id(page, 'hand-other').click();
  await id(page, 'choice-search').fill('Bambu PLA Basic Bambu Green');
  await page.locator('.filament-groups .filament-colour').filter({ hasText: 'Bambu Green' }).first().click();
  await expect(id(page, 'filament-choice')).toHaveCount(0);
  const none = await dots(page, GREEN), undo = id(page, 'undo'), redo = id(page, 'redo');
  await page.mouse.move(...(await middle(page)));
  await page.waitForTimeout(1500);
  await shot(page, 'hand-lit');
  await fits(page);
  await page.mouse.click(...(await middle(page)));
  await expect(rows(page).filter({ hasText: 'Painted by hand' })).toHaveCount(1);
  // The pointer still rests on it, even when the browser says so again: the new colour is seen, no light over it.
  await page.mouse.move(...(await middle(page)));
  await page.waitForTimeout(1500);
  await shot(page, 'hand-area');
  await expect.poll(() => dots(page, GREEN), { timeout: 30_000 }).toBeGreaterThan(none + 20_000);
  await expect(rows(page).filter({ hasText: 'Painted by hand' })).toHaveCount(1);
  const area = await dots(page, GREEN);
  await undo.click();
  await expect.poll(() => dots(page, GREEN)).toBeLessThan(none + 500);
  await redo.click();
  await expect.poll(() => dots(page, GREEN)).toBeGreaterThan(area - 500);
  await undo.click();
  // A brush stroke is a smaller one.
  await id(page, 'hand-brush').click();
  await page.mouse.move(...(await middle(page, -0.1)));
  await page.mouse.down();
  await page.mouse.move(...(await middle(page, 0.1)), { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => dots(page, GREEN), { timeout: 30_000 }).toBeGreaterThan(none + 800);
  const stroke = await dots(page, GREEN);
  expect(stroke).toBeLessThan(area / 2);
  await shot(page, 'hand-brush');
  // While strokes are being painted the filament settings wait; a stroke that is missing keeps the panel open, and is said.
  const work = (state: object) => page.evaluate(async (to) => { const { useByHand } = (await import('/src/split/byHand.ts' as string)) as { useByHand: { setState(s: object): void } }; useByHand.setState(to); }, state);
  await work({ waiting: 1 });
  for (const name of ['paint-from-mine', 'paint-row-open', 'paint-again']) await expect(id(page, name).first()).toBeDisabled();
  await expect(id(page, 'hand-chip').first()).toBeEnabled();
  await work({ waiting: 0, failed: 1 });
  await id(page, 'paint-print').click();
  await expect(id(page, 'paint-missing')).toContainText('A stroke is missing');
  await expect(id(page, 'paint-panel')).toBeVisible();
  await shot(page, 'stroke-missing');
  await fits(page);
  // Matching otherwise does not touch it, nor does the other list.
  await id(page, 'paint-from-mine').click();
  await expect(rows(page).filter({ hasText: 'Painted by hand' })).toHaveCount(1);
  await expect.poll(() => dots(page, GREEN)).toBeGreaterThan(stroke - 300);
  await id(page, 'paint-from-all').click();
  await id(page, 'paint-done').click();
  // Cut across: both halves keep their paint. Off the page and back: so does the design.
  await side(page, 'cut', 'model-cut');
  await id(page, 'model-cut-flat').click();
  await id(page, 'model-cut-go').click();
  await expect(id(page, 'model-part')).toHaveCount(2);
  await expect(id(page, 'model-busy')).toHaveCount(0, { timeout: 60_000 });
  await id(page, 'tool-paint').click();
  // Nothing has to be chosen for it: the stroke is printed on parts too.
  await expect(id(page, 'paint-parts-painted')).toHaveAttribute('aria-checked', 'true');
  await expect.poll(() => dots(page, GREEN), { timeout: 60_000 }).toBeGreaterThan(300);
  const printed = id(page, 'look-printed'), byPart = id(page, 'by-part');
  await byPart.click();
  await expect(byPart).toHaveAttribute('aria-pressed', 'true');
  await expect(printed).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(() => dots(page, GREEN)).toBeLessThan(300);
  await printed.click();
  await expect(byPart).toHaveAttribute('aria-pressed', 'false');
  await expect(printed).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => dots(page, GREEN)).toBeGreaterThan(300);
  await shot(page, 'after-cut');
  await fits(page);
  await id(page, 'hand-part').click();
  await expect(id(page, 'hand-whole').or(id(page, 'hand-says')).first()).toBeVisible();
  await id(page, 'model-part').first().click();
  await id(page, 'hand-chip').first().click();
  await id(page, 'hand-whole').click();
  await expect(id(page, 'hand-says')).toContainText('Click a part');
  await expect.poll(() => rows(page).count(), { timeout: 30_000 }).toBeGreaterThan(3);
  const colours = await rows(page).locator('.ink-pair i:last-child').evaluateAll((all) => [...new Set(all.map((e) => `#${getComputedStyle(e).backgroundColor.match(/\d+/g)!.slice(0, 3).map((v) => Number(v).toString(16).padStart(2, '0')).join('')}`))].sort());
  await id(page, 'paint-done').click();
  const saved = await project(page);
  expect(saved.colours.sort()).toEqual(colours);
  await page.waitForTimeout(1500);
  await page.reload();
  await id(page, 'tab-splitter').click();
  await expect(id(page, 'kept-model').or(id(page, 'model-split')).first()).toBeVisible({ timeout: 60_000 });
  if (await id(page, 'kept-model').count()) await id(page, 'kept-model').first().click();
  await expect(id(page, 'model-part')).toHaveCount(2, { timeout: 90_000 });
  await expect(id(page, 'tool-paint')).toBeEnabled({ timeout: 90_000 });
  await id(page, 'tool-paint').click();
  await expect.poll(async () => (await rows(page).locator('.ink-pair i:last-child').evaluateAll((all) => [...new Set(all.map((e) => `#${getComputedStyle(e).backgroundColor.match(/\d+/g)!.slice(0, 3).map((v) => Number(v).toString(16).padStart(2, '0')).join('')}`))].sort())).join(), { timeout: 60_000 }).toBe(colours.join());
  await id(page, 'paint-again').click();
  await expect(rows(page)).toHaveCount(3, { timeout: 30_000 });
});

for (const [width, height] of [[768, 900], [1024, 640], [1440, 900], [390, 844]] as const) test(`fits a window of ${width} x ${height}`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  // On a phone the 3D Splitter is in the computer layout.
  await page.addInitScript(() => localStorage.setItem('charm-studio:computer-layout', 'yes'));
  await start(page, MINE, width === 1024 ? 'dark' : 'light');
  await open(page);
  await id(page, 'paint-go').click();
  await id(page, 'hand-brush').click();
  await page.waitForTimeout(800);
  await shot(page, `${width}`);
  await fits(page);
  const cut = await id(page, 'paint-panel').evaluate((p) => [...p.querySelectorAll<HTMLElement>('button, label, h3')].filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 1).map((e) => e.innerText));
  expect(cut).toEqual([]);
});

test('how a part is held is asked beside the button that saves, and the answer goes on with saving', async ({ page }) => {
  await start(page);
  await side(page, 'save', 'model-filaments');
  await id(page, 'inks-start').click();
  await project(page);
  // As when saving found support that cannot only touch its part (`beside.test.ts`): these balls have none.
  const ask = () => page.evaluate(async () => {
    const { useModel } = (await import('/src/split/model.ts' as string)) as { useModel: { getState(): { now: { parts: { key: string }[] } }; setState(s: object): void } }, { now } = useModel.getState();
    useModel.setState({ problem: 'The support of it', askHold: { of: now, keys: [now.parts[0]!.key], text: 'The support of it' } });
  });
  for (const answer of ['stuck-join', 'stuck-studio']) {
    await ask();
    const box = id(page, 'stuck-support');
    await expect(box).toBeInViewport();
    await expect(id(page, 'model-problem')).toHaveCount(0);
    const [q, save] = [(await box.boundingBox())!, (await id(page, 'project-save').boundingBox())!];
    expect(save.y - q.y - q.height).toBeGreaterThanOrEqual(0);
    expect(save.y - q.y - q.height).toBeLessThan(24);
    await shot(page, answer);
    await fits(page);
    await Promise.all([page.waitForEvent('download', { timeout: 120_000 }), id(page, answer).click()]);
    await expect(box).toHaveCount(0);
  }
  // Where that button is not in sight, it is said at the top.
  await ask();
  await id(page, 'side-cut').click();
  await expect(id(page, 'model-problem')).toBeVisible();
});

test('the 3D Editor has the same filaments, before and after a split, and going there and back changes nothing', async ({ page }) => {
  await start(page);
  await open(page);
  await id(page, 'paint-go').click();
  await expect(id(page, 'paint-making')).toHaveCount(0, { timeout: 30_000 });
  await expect(id(page, 'look-printed')).toHaveAttribute('aria-pressed', 'true');
  const chosen = async (): Promise<string[]> => [...new Set(await rows(page).locator('.ink-pair i:last-child').evaluateAll((all) => all.map((e) => `#${getComputedStyle(e).backgroundColor.match(/\d+/g)!.slice(0, 3).map((v) => Number(v).toString(16).padStart(2, '0')).join('')}`)))].sort();
  const want = await chosen();
  await id(page, 'paint-done').click();
  type Hook = { docStore: { project: { rootIds: string[]; nodes: Record<string, { filamentId?: string; paint?: { colours: { hex: string; filamentId: string }[] } }>; printing: { filaments: { id: string; hex: string }[] } } } };
  /** The colours of the filaments of each part there. */
  const there = (): Promise<string[][]> => page.evaluate(() => {
    const p = (window as unknown as { __charmStudio: Hook }).__charmStudio.docStore.project;
    return p.rootIds.map((i) => [...new Set((p.nodes[i]!.paint?.colours.map((c) => c.filamentId) ?? [p.nodes[i]!.filamentId]).map((f) => p.printing.filaments.find((x) => x.id === f)!.hex.toLowerCase()))].sort());
  });
  const toEditor = async (parts: number): Promise<void> => { await id(page, 'tab-editor').click(); await expect.poll(async () => (await there()).length, { timeout: 60_000 }).toBe(parts); await expect(id(page, 'shared-busy')).toHaveCount(0, { timeout: 60_000 }); };
  const back = async (): Promise<void> => { await id(page, 'tab-splitter').click(); await expect(id(page, 'model-split')).toBeVisible({ timeout: 60_000 }); await expect(id(page, 'shared-busy')).toHaveCount(0); await expect(id(page, 'model-busy')).toHaveCount(0, { timeout: 60_000 }); };
  await toEditor(1);
  expect(await there()).toEqual([want]);
  await page.waitForTimeout(1500);
  await shot(page, 'editor-whole');
  await back();
  await expect(id(page, 'look-printed')).toHaveAttribute('aria-pressed', 'true', { timeout: 60_000 });
  await shot(page, 'splitter-again');
  // Split: one filament for each part.
  await side(page, 'cut', 'model-cut');
  await id(page, 'model-cut-flat').click();
  await id(page, 'model-cut-go').click();
  await expect(id(page, 'model-part').first()).toBeVisible({ timeout: 60_000 });
  await expect(id(page, 'model-busy')).toHaveCount(0, { timeout: 60_000 });
  const parts = await id(page, 'model-part').count();
  await toEditor(parts);
  const split = await there();
  for (const p of split) { expect(p).toHaveLength(1); expect(want).toContain(p[0]); }
  await page.waitForTimeout(1500);
  await shot(page, 'editor-split');
  await back();
  await expect(id(page, 'model-part')).toHaveCount(parts);
  await expect(id(page, 'shared-ask')).toHaveCount(0);
  await expect(id(page, 'look-printed')).toHaveAttribute('aria-pressed', 'true', { timeout: 60_000 });
  // Nothing changed: the same parts in the same tab.
  await toEditor(parts);
  expect(await there()).toEqual(split);
  await expect(id(page, 'doc-tab')).toHaveCount(1);
});
