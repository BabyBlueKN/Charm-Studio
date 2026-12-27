/**
 * "Look at these" on the Print page (W-65, slice 4), with a stand-in for the owner's server and made layers. With the real Bambu Studio:
 * tools/bambu/look-check.ts and layers-page-check.ts. SHOTS=<folder> saves pictures.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { sampleCode } from '../src/printing/layersSample';
import { madeCode, type Body } from '../src/printing/madeCode';
import { split } from './balls';
import { axe, reach, settle, textSize } from './reach';

type W = { __charmStudio: { layers?: { ringAt(): { x: number; y: number; far: number } | null }; docStore: { project: { rootIds: string[]; nodes: Record<string, { brim?: string }> } }; commands: Record<string, (...a: unknown[]) => unknown>; kernel: { whenIdle: () => Promise<boolean> } } };
test.use({ actionTimeout: 30_000, storageState: { cookies: [], origins: [] } });
const id = (page: Page, name: string): Locator => page.getByTestId(name), JOB = 'd'.repeat(32);
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };
const rect = (x0: number, y0: number, x1: number, y1: number, more: Partial<Body> = {}): Body => ({ x0, y0, x1, y1, ...more });

interface Host { code: string; words: string[]; sent: number; /** Instead of done. */ state?: object }
async function host(page: Page): Promise<Host> {
  const h: Host = { code: sampleCode(), words: [], sent: 0 };
  await page.context().route('**/__charm_status', (r) => r.fulfill({ json: { slicer: true } }));
  await page.context().route(/\/__charm_slicer/, async (r) => {
    const q = r.request(), path = new URL(q.url()).pathname;
    if (path.endsWith('/stop')) return r.fulfill({ json: { state: 'stopped', of: 1, plates: [] } });
    if (q.method() === 'POST') { h.sent++; return r.fulfill({ status: 202, json: { job: JOB } }); }
    if (path.endsWith('/1')) { /* The first object of the file, by the number our files give it. */ const body = Buffer.from(h.code.replace(/label id: 10$/gm, 'label id: 1001')); return r.fulfill({ body, headers: { 'content-type': 'application/octet-stream', 'content-length': String(body.length) } }); }
    return r.fulfill({ json: h.state ?? { state: 'done', of: 1, plates: [{ plate: 1, bytes: 1, ...(h.words.length && { words: h.words }) }] } });
  });
  return h;
}
/** A thin tall column in the middle of the plate. */
async function column(page: Page) {
  await page.goto('/');
  await page.evaluate(async () => {
    const { docStore, commands, kernel } = (window as unknown as W).__charmStudio;
    commands.addPrimitive!(docStore, 'box', { params: { width: 8, depth: 8, height: 80 } });
    await kernel.whenIdle();
  });
  await id(page, 'tab-print').click();
  await expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 });
}
async function layers(page: Page) {
  await expect(id(page, 'layers-show')).toBeEnabled({ timeout: 90_000 });
  await id(page, 'layers-show').click();
  await expect(id(page, 'layers-stage')).toHaveAttribute('data-old', 'false', { timeout: 60_000 });
}
const row = (page: Page, kind: string): Locator => page.locator(`[data-testid=look-row][data-kind="${kind}"]`), ring = (page: Page) => page.evaluate(() => (window as unknown as W).__charmStudio.layers!.ringAt());
/** The column, two blocks that begin in the air, a bridge that is too long, and one that is not. */
const FAULTS = madeCode({ layers: 400, at: (z) => [rect(124, 124, 132, 132),
  ...(z > 5 && z < 9 ? [rect(60, 60, 72, 72, { id: 11 }), rect(180, 60, 186, 66, { id: 11 })] : []),
  ...(z < 8 ? [rect(60, 170, 66, 180, { id: 12 }), rect(106, 170, 112, 180, { id: 12 }), rect(160, 170, 166, 180, { id: 13 }), rect(178, 170, 184, 180, { id: 13 })] : z < 10 ? [rect(60, 170, 112, 180, { id: 12 }), rect(160, 170, 184, 180, { id: 13 })] : [])] });

test('nothing found is said, and that it is a calculation', async ({ page }) => {
  test.setTimeout(200_000);
  await host(page);
  await column(page);
  await layers(page);
  await expect(id(page, 'look-nothing')).toHaveText('Nothing found. This is a calculation, not a print.');
  await expect(id(page, 'look-row')).toHaveCount(0);
  // The other check knows the shapes only, so it does not say the same words here.
  await expect(id(page, 'problems')).toHaveCount(0);
  await shot(page, 'nothing');
});

test('the list, the way to each place by mouse and by keyboard, and what the "?" says', async ({ page }) => {
  test.setTimeout(300_000);
  const h = await host(page), errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  h.code = FAULTS;
  h.words = ['floating', 'other'];
  await column(page);
  await layers(page);
  // The worst first. That something floats is Bambu Studio's and ours: said once.
  await expect(id(page, 'look-row').locator('p')).toHaveText([/^A part starts in the air: lay it flat or hold it/, /^May be knocked over: Box/, /^Long bridge may sag/, /^Bambu Studio has a warning/]);
  expect(await ring(page)).toBeNull();
  const air = row(page, 'air'), show = air.getByTestId('look-show'), box = (await page.locator('.layers-canvas').boundingBox())!;
  const middle = async (far = 120) => { await expect.poll(async () => { const r = await ring(page); return !!r && Math.abs(r.x - box.width / 2) < 3 && Math.abs(r.y - box.height / 2) < 3 && r.far < far; }).toBe(true); };
  await show.click();
  await expect(id(page, 'layer-number')).toHaveValue('26');
  await expect(show).toHaveText('Next (1 of 2)');
  await middle();
  await shot(page, 'air');
  // By keyboard to the next one; the focus stays where it is.
  await show.focus();
  await page.keyboard.press('Enter');
  await expect(show).toHaveText('Next (2 of 2)');
  await expect(show).toBeFocused();
  await middle();
  await page.keyboard.press('Enter');
  await expect(show).toHaveText('Next (1 of 2)');
  await row(page, 'sags').getByTestId('look-show').click();
  await expect(show).toHaveText('Show me');
  await expect(id(page, 'layer-number')).toHaveValue('40');
  await middle(260);
  await shot(page, 'sags');
  // Whoever goes on by hand is left alone.
  await id(page, 'layer-number').fill('12');
  await id(page, 'layer-number').press('Enter');
  expect(await ring(page)).toBeNull();
  await expect(row(page, 'other').getByTestId('look-show')).toHaveCount(0);
  const why = air.getByTestId('look-why');
  await why.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.help-text:popover-open')).toContainText('2 pieces of it begin with nothing below');
  await expect(page.locator('.help-text:popover-open')).toContainText('Our estimate');
  await shot(page, 'help');
  await page.keyboard.press('Escape');
  await expect(page.locator('.help-text:popover-open')).toHaveCount(0);
  await expect(why).toBeFocused();
  expect(errors).toEqual([]);
});

test('a button puts right what the app can: support and a brim of a design', async ({ page }) => {
  test.setTimeout(300_000);
  const h = await host(page);
  h.code = FAULTS;
  await column(page);
  await layers(page);
  const nodes = () => page.evaluate(() => { const p = (window as unknown as W).__charmStudio.docStore.project; return p.nodes[p.rootIds[0]!]!; });
  await expect(row(page, 'falls').getByTestId('look-fix')).toHaveText('Add a brim');
  await expect(row(page, 'air').getByTestId('look-fix')).toHaveText('Add support');
  await row(page, 'falls').getByTestId('look-fix').click();
  await expect.poll(async () => (await nodes()).brim).toBe('full');
  // What is shown is from before: no more buttons until it is sliced again.
  await expect(id(page, 'layers-stage')).toHaveAttribute('data-old', 'true');
  await expect(id(page, 'look-fix')).toHaveCount(0);
  await layers(page);
  await expect(row(page, 'falls').getByTestId('look-fix')).toHaveCount(0);
  await row(page, 'air').getByTestId('look-fix').click();
  await expect(id(page, 'layers-stage')).toHaveAttribute('data-old', 'true');
  await layers(page);
  await expect(row(page, 'air').getByTestId('look-fix')).toHaveCount(0);
  expect(h.sent).toBe(3);
});

test('a split figure: support that was switched off, and each part on a plate of its own where that saves', async ({ page }) => {
  test.setTimeout(300_000);
  const h = await host(page);
  // Two parts, a filament each, changed in every layer.
  h.code = madeCode({ layers: 120, flush: 200, at: (z) => [rect(60, 60, 80, 80, { tool: 0 }), rect(100, 60, 120, 80, { id: 11, tool: 1 }), ...(z > 5 && z < 8 ? [rect(180, 180, 190, 190, { tool: 1 })] : [])] });
  await page.goto('/');
  await split(page);
  await id(page, 'tab-print').click();
  await id(page, 'print-printer').selectOption('N2S');
  await expect(id(page, 'print-colour').first()).toBeVisible({ timeout: 60_000 });
  await id(page, 'print-support').selectOption('none');
  await layers(page);
  await expect(row(page, 'air').getByTestId('look-fix')).toHaveText('Add support');
  const waste = row(page, 'waste');
  await expect(waste.locator('p').first()).toHaveText(/^\d+ of \d+ g is thrown away/);
  await expect(waste.getByTestId('look-fix')).toHaveText(/^One on each plate: saves about \d+ g$/);
  await shot(page, 'waste');
  await row(page, 'air').getByTestId('look-fix').click();
  await expect(id(page, 'layers-stage')).toHaveAttribute('data-old', 'true');
  await layers(page);
  await waste.getByTestId('look-fix').click();
  await expect(id(page, 'layers-stage')).toHaveAttribute('data-old', 'true');
  await id(page, 'view-choices').click();
  await expect(id(page, 'print-support')).not.toHaveValue('none');
});

test('Save looks at the layers first: nothing found goes out at once, else what was found and "Save anyway"', async ({ page }) => {
  test.setTimeout(300_000);
  const h = await host(page), got: string[] = [];
  page.on('download', (d) => got.push(d.suggestedFilename()));
  await column(page);
  const save = id(page, 'print-save');
  await save.click();
  await expect.poll(() => got.length, { timeout: 60_000 }).toBe(1);
  await expect(id(page, 'print-unchecked')).toBeHidden();
  await expect(id(page, 'save-held')).toHaveCount(0);
  // The same choices again: the answer counts still.
  await save.click();
  await expect.poll(() => got.length, { timeout: 60_000 }).toBe(2);
  expect(h.sent).toBe(1);
  // Another choice: looked at anew, and now there is something.
  h.code = FAULTS;
  await page.evaluate(() => { const { docStore, commands } = (window as unknown as W).__charmStudio; commands.setPrintExtras!(docStore, docStore.project.rootIds[0]!, { brim: 'full' }); });
  await expect(save).toBeEnabled({ timeout: 60_000 });
  await save.click();
  await expect(id(page, 'save-held')).toBeVisible({ timeout: 60_000 });
  await expect(save).toHaveText('Save anyway');
  await expect(id(page, 'save-found').first()).toContainText('starts in the air');
  await expect(id(page, 'look-at-these')).toBeVisible();
  expect([got.length, h.sent]).toEqual([2, 2]);
  await settle(page);
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
  expect((await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);
  await shot(page, 'save-held');
  await save.click();
  await expect.poll(() => got.length, { timeout: 60_000 }).toBe(3);
  await expect(id(page, 'save-held')).toHaveCount(0);
  // Held once more, and put right from there: nothing is saved by that.
  await save.click();
  await id(page, 'save-found').first().getByTestId('save-fix').click();
  await expect(id(page, 'save-held')).toHaveCount(0);
  await expect(save).toHaveText('Save for Bambu Studio');
  expect(got.length).toBe(3);
});

test('Save where the layers cannot be looked at: stopped it waits, else it is saved and said', async ({ page }) => {
  test.setTimeout(300_000);
  const h = await host(page), got: string[] = [];
  page.on('download', (d) => got.push(d.suggestedFilename()));
  h.state = { state: 'slicing', of: 1, plates: [] };
  await column(page);
  const save = id(page, 'print-save');
  await save.click();
  await expect(id(page, 'layers-says')).toContainText('Checking the layers');
  await expect(save).toBeDisabled();
  await shot(page, 'save-checking');
  await id(page, 'layers-stop').click();
  await expect(id(page, 'save-held')).toContainText('nothing is saved yet');
  expect(got.length).toBe(0);
  await save.click();
  await expect.poll(() => got.length, { timeout: 60_000 }).toBe(1);
  await expect(id(page, 'print-unchecked')).toContainText('This file was not checked');
  h.state = { state: 'failed', why: 'too-long' };
  await save.click();
  await expect.poll(() => got.length, { timeout: 60_000 }).toBe(2);
  await expect(id(page, 'print-unchecked')).toContainText('it took longer than ten minutes');
  await shot(page, 'save-unchecked');
});

test('Save for two printers looks at the plates of both, and holds both files', async ({ page }) => {
  test.setTimeout(400_000);
  const h = await host(page), got: string[] = [];
  page.on('download', (d) => got.push(d.suggestedFilename()));
  await page.goto('/');
  await split(page);
  await id(page, 'tab-print').click();
  await id(page, 'print-printer').selectOption('N2S');
  await expect(id(page, 'two-on')).toBeEnabled({ timeout: 90_000 });
  await id(page, 'two-on').check();
  await expect(id(page, 'two-side').nth(1).getByTestId('goes-where')).toBeVisible({ timeout: 120_000 });
  const save = id(page, 'print-save');
  await expect(save).toHaveText('Save both files');
  await expect(save).toBeEnabled({ timeout: 90_000 });
  h.code = FAULTS;
  await save.click();
  await expect(id(page, 'save-held')).toBeVisible({ timeout: 90_000 });
  expect([h.sent, got.length]).toEqual([2, 0]);
  await expect(id(page, 'save-found').first()).toContainText(/^(A1|X2D), plate 1: /);
  await expect(id(page, 'layers-facts')).toContainText('on the A1');
  await expect(id(page, 'layers-facts')).toContainText('on the X2D');
  await shot(page, 'save-two');
  await save.click();
  await expect.poll(() => got.length, { timeout: 60_000 }).toBe(2);
  expect(new Set(got).size).toBe(2);
});

for (const theme of ['light', 'dark'] as const) test(`it fits small windows, wide and large letters, ${theme}`, async ({ page }) => {
  test.setTimeout(400_000);
  const h = await host(page);
  await page.addInitScript((t) => localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })), theme);
  h.code = FAULTS;
  h.words = ['empty-layer', 'unsupported', 'other'];
  await column(page);
  await layers(page);
  await row(page, 'air').getByTestId('look-show').click();
  const whole = async (what: string) => { await settle(page); expect((await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`), what).toEqual([]); };
  await page.setViewportSize({ width: 1440, height: 900 });
  // One line each.
  const lines = await id(page, 'look-row').locator('p').evaluateAll((all) => all.map((e) => { const r = document.createRange(); r.selectNodeContents(e.firstChild!); return new Set([...r.getClientRects()].map((q) => Math.round(q.top))).size; }));
  expect(lines).toEqual(lines.map(() => 1));
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
  await whole('1440');
  await shot(page, `list-1440-${theme}`);
  await page.setViewportSize({ width: 1024, height: 768 });
  await whole('1024');
  await shot(page, `list-1024-${theme}`);
  const font = await page.addStyleTag({ content: '* { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' });
  await whole('1024 Verdana');
  await shot(page, `list-verdana-${theme}`);
  await textSize(page, 2);
  await whole('letters 200 %');
  await shot(page, `list-large-${theme}`);
  await textSize(page, 1);
  await font.evaluate((e) => (e as Element).remove());
});
