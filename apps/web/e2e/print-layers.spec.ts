/**
 * "Show the layers" on the Print page (W-65, slice 3), with a stand-in for the owner's server: Bambu Studio is not needed. With the real one:
 * tools/bambu/layers-page-check.ts. SHOTS=<folder> saves pictures.
 */
import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { sampleCode, type Sample } from '../src/printing/layersSample';
import { split } from './balls';
import { axe, reach, settle, textSize } from './reach';

type Lit = { measure(): { geometries: number; lines: number; ms: number; share: number } };
type W = { __charmStudio: { layers?: Lit; docStore: { project: { rootIds: string[] } }; commands: Record<string, (...a: unknown[]) => unknown>; kernel: { whenIdle: () => Promise<boolean> } } };
test.use({ actionTimeout: 30_000, storageState: { cookies: [], origins: [] } });
const id = (page: Page, name: string): Locator => page.getByTestId(name), JOB = 'c'.repeat(32);
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };

interface Host { sent: Buffer[]; stopped: number; /** Goes on slicing until it is let go. */ hold: boolean; sample: Sample; fail?: string }
/** The server of tools/slicer.ts, as far as the page sees it. */
async function host(page: Page, there = true): Promise<Host> {
  const h: Host = { sent: [], stopped: 0, hold: false, sample: {} };
  await page.context().route('**/__charm_status', (r) => r.fulfill({ json: there ? { slicer: true } : {} }));
  await page.context().route(/\/__charm_slicer/, async (r) => {
    const q = r.request(), path = new URL(q.url()).pathname;
    expect(q.headers()['x-charm-slicer']).toBe('1');
    if (path.endsWith('/stop')) { h.stopped++; return r.fulfill({ json: { state: 'stopped', of: 1, plates: [] } }); }
    if (q.method() === 'POST') { h.sent.push(q.postDataBuffer()!); return r.fulfill({ status: 202, json: { job: JOB } }); }
    if (path.endsWith('/1')) { const body = Buffer.from(sampleCode(h.sample)); return r.fulfill({ body, headers: { 'content-type': 'application/octet-stream', 'content-length': String(body.length) } }); }
    return r.fulfill({ json: h.fail ? { state: 'failed', why: h.fail, of: 1, plates: [] } : h.hold ? { state: 'slicing', of: 1, plates: [] } : { state: 'done', of: 1, plates: [{ plate: 1, bytes: 1 }] } });
  });
  return h;
}
async function cookieSet(page: Page) {
  await page.goto('/');
  await page.evaluate(async () => {
    const { docStore, commands, kernel } = (window as unknown as W).__charmStudio, r = (a: number, b: number, c: number, d: number) => ({ outer: [[a, b], [c, b], [c, d], [a, d]], holes: [] });
    commands.addCookieSet!(docStore, { name: 'Cross', artwork: { detail: [r(-1, -15, 1, 15), r(-12, -1, 12, 1)], silhouette: [r(-20, -25, 20, 25)], source: null } });
    await kernel.whenIdle();
  });
  await id(page, 'tab-print').click();
  await expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 });
}
async function layers(page: Page) {
  await expect(id(page, 'layers-show')).toBeEnabled({ timeout: 90_000 });
  await id(page, 'layers-show').click();
  await expect(id(page, 'layers-stage')).toBeVisible({ timeout: 60_000 });
}
const measure = (page: Page) => page.evaluate(() => (window as unknown as W).__charmStudio.layers?.measure());

test('without Bambu Studio there is no button, and the page says where to go', async ({ page }) => {
  test.setTimeout(200_000);
  const h = await host(page, false);
  await cookieSet(page);
  await expect(id(page, 'layers-elsewhere')).toContainText('Estimates only');
  await id(page, 'layers-elsewhere').getByRole('button').click();
  await expect(page.getByTestId('help-text')).toContainText('the computer that has Bambu Studio');
  await page.keyboard.press('Escape');
  await expect(id(page, 'layers-show')).toHaveCount(0);
  await expect(id(page, 'print-views')).toHaveCount(0);
  expect(h.sent).toEqual([]);
});

test('the layers of the file that is saved, through all of them, until something changes', async ({ page }) => {
  test.setTimeout(300_000);
  const h = await host(page), errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await cookieSet(page);
  await expect(id(page, 'layers-elsewhere')).toHaveCount(0);
  await layers(page);
  expect(h.sent).toHaveLength(1);
  // What was fetched is thrown away on the server.
  await expect.poll(() => h.stopped).toBe(1);

  await expect(id(page, 'layers-time')).toHaveText('2 h 9 min');
  await expect(id(page, 'layers-grams')).toHaveText('26 g');
  await expect(id(page, 'layers-changes')).toHaveText('40');
  await expect(id(page, 'layers-bin')).toContainText('Flushed at filament changes');
  await expect(id(page, 'layers-legend')).toContainText('Outside wall');
  await expect(id(page, 'layers-legend')).toContainText('Tower for filament changes');
  // All of it first; then by typing, by keyboard and by dragging.
  const slider = id(page, 'layer-slider'), number = id(page, 'layer-number'), lines = async () => (await measure(page))!.lines, whole = await lines();
  await expect(slider).toHaveAttribute('aria-valuetext', 'Layer 40 of 40, 8.0 mm above the plate');
  await number.fill('10');
  await number.press('Enter');
  await expect(id(page, 'layer-height')).toHaveText('2.0 mm above the plate');
  const part = await lines();
  // They are in the picture, and the plate too.
  expect((await measure(page))!.share).toBeGreaterThan(0.05);
  expect(part).toBeGreaterThan(0);
  expect(part).toBeLessThan(whole / 2);
  await slider.focus();
  await page.keyboard.press('ArrowRight');
  await expect(number).toHaveValue('11');
  expect(await lines()).toBeGreaterThan(part);
  await page.keyboard.press('Home');
  await expect(number).toHaveValue('1');
  await number.fill('9999');
  await number.press('Enter');
  await expect(number).toHaveValue('40');
  await number.fill('x');
  await number.press('Enter');
  await expect(number).toHaveValue('40');

  await id(page, 'layers-by-filament').click();
  await expect(id(page, 'layers-legend').locator('li')).toHaveCount(2);
  // Which change of colour flushes most, and the others behind the "?".
  await expect(id(page, 'layers-pairs')).toContainText(/^Most: .+ to .+, \d+ times/);
  await id(page, 'layers-pairs').getByRole('button').click();
  await expect(page.locator('.help-text:popover-open')).toContainText('only a print shows');
  await shot(page, 'pairs');
  await page.keyboard.press('Escape');

  // The file that is saved now is the one that was sliced.
  const [d] = await Promise.all([page.waitForEvent('download'), id(page, 'print-save').click()]);
  expect(readFileSync((await d.path())!).equals(h.sent[0]!)).toBe(true);
  await expect(id(page, 'print-said')).toContainText(`Saved ${d.suggestedFilename()}`);

  // Another tab and back: still there. The graphics card is given back meanwhile.
  await id(page, 'print-back').click();
  expect(await measure(page)).toBeUndefined();
  await expect(page.locator('.layers-canvas')).toHaveCount(0);
  await id(page, 'tab-print').click();
  await expect(id(page, 'layers-stage')).toHaveAttribute('data-old', 'false');
  expect(h.sent).toHaveLength(1);

  // Another choice: they turn grey, and the button offers them again.
  await id(page, 'view-choices').click();
  await expect(id(page, 'print-view')).toBeVisible();
  await id(page, 'print-quality-fast').click();
  await expect(id(page, 'layers-show')).toHaveText(/Show the layers again/);
  await id(page, 'view-layers').click();
  await expect(id(page, 'layers-stage')).toHaveAttribute('data-old', 'true');
  await expect(id(page, 'print-stage-note')).toHaveText('Something changed. These are the layers from before.');
  await layers(page);
  await expect(id(page, 'layers-stage')).toHaveAttribute('data-old', 'false');
  expect(h.sent).toHaveLength(2);
  expect(h.sent[1]!.equals(h.sent[0]!)).toBe(false);
  // Without settings there is nothing to slice.
  await id(page, 'view-choices').click();
  await id(page, 'print-quality-shapes').click();
  await id(page, 'layers-none').getByRole('button').click();
  await expect(page.getByTestId('help-text')).toContainText('Only the shapes are saved');
  await expect(id(page, 'layers-show')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('it can be stopped, a change stops it, and what goes wrong is said', async ({ page }) => {
  test.setTimeout(300_000);
  const h = await host(page);
  h.hold = true;
  await cookieSet(page);
  await id(page, 'layers-show').click();
  await expect(id(page, 'layers-says')).toHaveText('Bambu Studio is working out the layers…', { timeout: 60_000 });
  await id(page, 'layers-stop').click();
  await expect(id(page, 'layers-run')).toHaveCount(0);
  await expect.poll(() => h.stopped).toBe(1);
  await expect(id(page, 'layers-problem')).toHaveCount(0);

  await id(page, 'layers-show').click();
  await expect(id(page, 'layers-says')).toHaveText('Bambu Studio is working out the layers…', { timeout: 60_000 });
  await id(page, 'print-quality-fast').click();
  await expect(id(page, 'layers-run')).toHaveCount(0);
  await expect.poll(() => h.stopped).toBe(2);

  h.fail = 'not-sliced';
  await expect(id(page, 'layers-show')).toBeEnabled({ timeout: 60_000 });
  await id(page, 'layers-show').click();
  await expect(id(page, 'layers-problem')).toContainText('Bambu Studio could not work out the layers.', { timeout: 60_000 });
  await expect(id(page, 'print-save')).toBeEnabled();
});

test('parts one after another: the slider follows the print, not the height; texts of the file stay texts', async ({ page }) => {
  test.setTimeout(200_000);
  const h = await host(page);
  h.sample = { layers: 20, turns: 2 };
  await cookieSet(page);
  await layers(page);
  await expect(id(page, 'layer-of')).toHaveText('of 40');
  await expect(id(page, 'layers-stage')).toContainText('one after another');
  await id(page, 'layer-number').fill('20');
  await id(page, 'layer-number').press('Enter');
  await expect(id(page, 'layer-height')).toHaveText('4.0 mm above the plate');
  await id(page, 'layer-slider').press('ArrowRight');
  await expect(id(page, 'layer-height')).toHaveText('0.2 mm above the plate');
});

test('one row for each filament; where most is thrown away, alike shades can be printed as one, and that can be undone', async ({ page }) => {
  test.setTimeout(400_000);
  const h = await host(page), filaments = (b: Buffer): number => (JSON.parse(strFromU8(unzipSync(b)['Metadata/project_settings.config']!)) as { filament_colour: string[] }).filament_colour.length;
  h.sample = { layers: 40, flush: 80, grams: [30, 30] };
  await page.goto('/');
  // Orange, a red brown and amber.
  await split(page, ['0.93 0.42 0.1', '0.72 0.3 0.12', '0.95 0.6 0.2']);
  await id(page, 'tab-print').click();
  await id(page, 'print-printer').selectOption('N2S');
  await expect(id(page, 'print-colour').first()).toBeVisible({ timeout: 60_000 });
  await id(page, 'print-order-layers').click();
  await id(page, 'print-support').selectOption('none');
  const row = page.locator('[data-testid=print-colours] > .print-colour-list > li');
  await expect(row).toHaveCount(3);
  await layers(page);
  expect(filaments(h.sent[0]!)).toBe(3);
  // The order that is on has the figures of the slicer now, the others still the estimate.
  await id(page, 'view-choices').click();
  await expect(id(page, 'print-order-layers')).toHaveAttribute('data-about', 'false');
  await expect(id(page, 'print-order-normal')).toHaveAttribute('data-about', 'true', { timeout: 60_000 });
  await id(page, 'view-layers').click();
  await expect(id(page, 'layers-fewer').locator('p')).toHaveText(/^Print .+ in .+ too: saves about \d+ g and \d+ (minutes|hours)\.$/);
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
  await shot(page, 'fewer-1440');

  await id(page, 'layers-join').click();
  await expect(id(page, 'layers-stage')).toHaveAttribute('data-old', 'true');
  await expect(id(page, 'layers-side').getByTestId('print-joined')).toContainText('now printed in');
  // Undone, the layers are those of the choices again.
  await id(page, 'layers-side').getByTestId('print-join-undo').click();
  await expect(id(page, 'layers-stage')).toHaveAttribute('data-old', 'false');
  await expect(id(page, 'print-joined')).toHaveCount(0);
  await id(page, 'layers-join').click();
  await layers(page);
  await expect(id(page, 'layers-stage')).toHaveAttribute('data-old', 'false');
  expect(filaments(h.sent[1]!)).toBe(2);

  await id(page, 'view-choices').click();
  await expect(row).toHaveCount(2);
  const group = row.filter({ has: id(page, 'print-shades') });
  await expect(group.locator('.print-dots i')).toHaveCount(2);
  await id(page, 'print-shades').click();
  await expect(group.getByTestId('print-colour')).toHaveCount(2);
  await page.setViewportSize({ width: 1024, height: 768 });
  for (const what of ['choices', 'layers']) {
    await id(page, `view-${what}`).click();
    await settle(page);
    expect((await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`), what).toEqual([]);
  }
  const font = await page.addStyleTag({ content: '* { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' });
  await textSize(page, 2);
  for (const what of ['layers', 'choices']) {
    await id(page, `view-${what}`).click();
    await settle(page);
    expect((await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`), `${what}, 200 %`).toEqual([]);
    await shot(page, `fewer-large-${what}`);
  }
  await textSize(page, 1);
  await font.evaluate((e) => (e as Element).remove());
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
  // One shade can still be left out, or get its own.
  await group.getByTestId('print-colour').last().getByTestId('print-filament').click();
  await group.getByTestId('print-leave').check();
  await expect(group.getByTestId('print-colour').last()).toContainText('takes the nearest');
  await id(page, 'print-leave').uncheck();
});

for (const theme of ['light', 'dark'] as const) test(`nothing is cut off in small windows, with large letters and a wide font, ${theme}`, async ({ page }) => {
  test.setTimeout(400_000);
  const h = await host(page);
  await page.addInitScript((t) => localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })), theme);
  await cookieSet(page);
  const whole = async (what: string) => { await settle(page); expect((await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`), what).toEqual([]); };
  h.hold = true;
  const small = async (what: string) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    expect((await axe(page)).map((f) => `${f.what}: ${f.why}`), what).toEqual([]);
    await whole(`${what} 1440`);
    await shot(page, `${what}-1440-${theme}`);
    await page.setViewportSize({ width: 1024, height: 768 });
    await whole(`${what} 1024`);
    const font = await page.addStyleTag({ content: '* { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' });
    await whole(`${what} 1024 Verdana`);
    await textSize(page, 2);
    await whole(`${what} 1024 Verdana, letters 200 %`);
    await shot(page, `${what}-large-${theme}`);
    await textSize(page, 1);
    await font.evaluate((e) => (e as Element).remove());
  };
  await small('before');
  await id(page, 'layers-show').click();
  await expect(id(page, 'layers-says')).toContainText('working out', { timeout: 60_000 });
  await small('busy');
  h.hold = false;
  await expect(id(page, 'layers-stage')).toBeVisible({ timeout: 60_000 });
  await small('layers');
  await id(page, 'layers-by-filament').click();
  await id(page, 'view-choices').click();
  await id(page, 'print-quality-fast').click();
  await id(page, 'view-layers').click();
  await small('old');
});
